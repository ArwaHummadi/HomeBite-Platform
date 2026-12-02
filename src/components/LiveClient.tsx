"use client";
// Live updates. One WebSocket per browser tab, shared by every live part of
// the page: each useLive() subscribes to rooms and event types, and either handles the event in place
// (onEvent, e.g. a chat message or a driver position) or asks for a refresh of the current route.
// - Refreshes are coalesced: one per burst of events, at least a second apart, none while the tab is
//   hidden (one catch-up refresh when it is shown again). "location" events never refresh the page.
// - When the socket cannot connect, the page is refreshed every `pollSeconds` instead (the shortest
//   interval asked for), only while the tab is visible.
// - Everything is cleaned up when the last subscriber leaves: timers stopped, socket closed after a
//   short pause (so moving between two live pages keeps the same connection). No timer is leaked.
// Usage: <LiveClient rooms={["order:55"]} types={["order","chat"]} pollSeconds={5} />
import { useEffect, useRef, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { createRefreshScheduler, eventMatches, refreshTypesFor, wantsRefresh } from "@/lib/live";

export interface LiveEventMessage {
  type: string;
  rooms: string[];
  data?: Record<string, unknown>;
  at?: string;
}

/** Wait before falling back to polling when the socket does not open. */
const FALLBACK_MS = 3000;
/** Keep the socket this long after the last subscriber left (next page may need it). */
const LINGER_MS = 5000;
const RETRY_MAX_MS = 30_000;

interface Sub {
  rooms: string[];
  types: string[];
  refreshTypes: string[] | null;
  pollSeconds: number;
  onEvent: (e: LiveEventMessage) => void;
  refresh: (() => void) | null;
}

/** Rooms the server joins by itself (personal feeds); they are never unsubscribed. */
function isPersonalRoom(r: string): boolean {
  return !r.startsWith("order:") && !r.startsWith("chat:");
}

class LiveHub {
  private subs = new Set<Sub>();
  private ws: WebSocket | null = null;
  private open = false;
  private everOpened = false;
  private retry = 1000;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private lingerTimer: ReturnType<typeof setTimeout> | null = null;
  private fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private pollEvery = 0;
  private statusListeners = new Set<() => void>();
  private refresher = createRefreshScheduler({
    now: () => Date.now(),
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
    isHidden: () => document.visibilityState === "hidden",
  });
  private onVisibility = () => {
    if (document.visibilityState === "visible") this.refresher.visible();
  };

  /** True while the socket is open (a page may poll by itself only when it is not). */
  isOpen(): boolean {
    return this.open;
  }

  onStatus(fn: () => void): () => void {
    this.statusListeners.add(fn);
    return () => {
      this.statusListeners.delete(fn);
    };
  }

  private emitStatus(): void {
    for (const fn of this.statusListeners) fn();
  }

  add(sub: Sub): () => void {
    if (this.subs.size === 0) document.addEventListener("visibilitychange", this.onVisibility);
    this.subs.add(sub);
    if (this.lingerTimer) clearTimeout(this.lingerTimer);
    this.lingerTimer = null;
    if (!this.ws && !this.reconnectTimer) this.connect();
    else if (this.open && sub.rooms.length) this.send({ sub: sub.rooms });
    if (!this.open && !this.fallbackTimer && !this.pollTimer) {
      this.fallbackTimer = setTimeout(() => {
        this.fallbackTimer = null;
        this.updatePolling();
      }, FALLBACK_MS);
    }
    this.updatePolling();
    return () => this.remove(sub);
  }

  private remove(sub: Sub): void {
    if (!this.subs.delete(sub)) return;
    if (this.open) {
      const still = new Set([...this.subs].flatMap((s) => s.rooms));
      const leave = sub.rooms.filter((r) => !still.has(r) && !isPersonalRoom(r));
      if (leave.length) this.send({ unsub: leave });
    }
    if (this.subs.size === 0) {
      document.removeEventListener("visibilitychange", this.onVisibility);
      this.refresher.cancel();
      this.stopPolling();
      if (this.fallbackTimer) clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
      this.lingerTimer = setTimeout(() => this.shutdown(), LINGER_MS);
    } else {
      this.updatePolling();
    }
  }

  private send(msg: unknown): void {
    if (this.ws && this.open) this.ws.send(JSON.stringify(msg));
  }

  private connect(): void {
    if (this.subs.size === 0 || this.ws) return;
    let ws: WebSocket;
    try {
      ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
    } catch {
      this.updatePolling();
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      const reconnect = this.everOpened;
      this.open = true;
      this.emitStatus();
      this.everOpened = true;
      this.retry = 1000;
      if (this.fallbackTimer) clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
      const rooms = [...new Set([...this.subs].flatMap((s) => s.rooms))];
      if (rooms.length) this.send({ sub: rooms });
      this.updatePolling();
      // events may have been missed while the connection was down: one refresh catches up
      if (reconnect) this.requestRefreshFor(null);
    };
    ws.onmessage = (ev) => {
      let msg: LiveEventMessage;
      try {
        msg = JSON.parse(String(ev.data)) as LiveEventMessage;
      } catch {
        return;
      }
      if (msg.type === "hello" || msg.type === "subscribed") return;
      let refresh: (() => void) | null = null;
      for (const s of this.subs) {
        if (!eventMatches(msg, s.types, s.rooms)) continue;
        try {
          s.onEvent(msg);
        } catch (e) {
          console.error(e);
        }
        if (s.refresh && wantsRefresh(msg.type, s.refreshTypes)) refresh = s.refresh;
      }
      if (refresh) this.refresher.request(refresh);
    };
    ws.onclose = () => {
      this.open = false;
      this.emitStatus();
      this.ws = null;
      if (this.subs.size === 0) return;
      this.updatePolling();
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = null;
        this.connect();
      }, (this.retry = Math.min(this.retry * 2, RETRY_MAX_MS)));
    };
    ws.onerror = () => ws.close();
  }

  /** Refresh through the first subscriber that refreshes on `type` (null: any refreshing subscriber). */
  private requestRefreshFor(type: string | null): void {
    for (const s of this.subs) {
      if (s.refresh && (type === null || wantsRefresh(type, s.refreshTypes))) {
        this.refresher.request(s.refresh);
        return;
      }
    }
  }

  /** Polling only while the socket is down (after the first fallback wait) and somebody asked for it. */
  private updatePolling(): void {
    const waiting = !this.open && !this.fallbackTimer;
    const every = waiting ? Math.min(...[...this.subs].filter((s) => s.refresh && s.pollSeconds > 0).map((s) => s.pollSeconds)) : Infinity;
    if (!Number.isFinite(every)) {
      this.stopPolling();
      return;
    }
    if (this.pollTimer && this.pollEvery === every) return;
    this.stopPolling();
    this.pollEvery = every;
    this.pollTimer = setInterval(() => {
      if (document.visibilityState === "visible") this.requestRefreshFor(null);
    }, every * 1000);
  }

  private stopPolling(): void {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = null;
    this.pollEvery = 0;
  }

  private shutdown(): void {
    this.lingerTimer = null;
    if (this.subs.size) return;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    const ws = this.ws;
    this.ws = null;
    this.open = false;
    this.emitStatus();
    this.everOpened = false;
    if (ws) {
      ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
      ws.close();
    }
  }
}

let hub: LiveHub | null = null;
function liveHub(): LiveHub {
  hub ??= new LiveHub();
  return hub;
}

export function useLive(opts: { rooms?: string[]; types?: string[]; onEvent?: (e: LiveEventMessage) => void; refresh?: boolean; refreshTypes?: string[]; pollSeconds?: number }) {
  const router = useRouter();
  const onEvent = useRef(opts.onEvent);
  onEvent.current = opts.onEvent;
  const roomsKey = (opts.rooms ?? []).join(",");
  const typesKey = (opts.types ?? []).join(",");
  const refreshTypesKey = opts.refreshTypes ? opts.refreshTypes.join(",") : null;
  const refresh = opts.refresh ?? true;
  const poll = opts.pollSeconds ?? 0;

  useEffect(() => {
    const types = typesKey ? typesKey.split(",") : [];
    return liveHub().add({
      rooms: roomsKey ? roomsKey.split(",") : [],
      types,
      refreshTypes: refreshTypesFor(types, refreshTypesKey === null ? undefined : refreshTypesKey ? refreshTypesKey.split(",") : []),
      pollSeconds: refresh ? poll : 0,
      onEvent: (e) => onEvent.current?.(e),
      refresh: refresh ? () => router.refresh() : null,
    });
  }, [roomsKey, typesKey, refreshTypesKey, refresh, poll, router]);
}

/** True while the live socket is open. Server render and the first paint say false. */
export function useLiveConnected(): boolean {
  return useSyncExternalStore(
    (cb) => liveHub().onStatus(cb),
    () => liveHub().isOpen(),
    () => false,
  );
}

export default function LiveClient(props: { rooms?: string[]; types?: string[]; refreshTypes?: string[]; pollSeconds?: number }) {
  useLive(props);
  return null;
}
