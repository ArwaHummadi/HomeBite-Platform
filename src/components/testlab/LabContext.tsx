"use client";
// Shared state of the Test Lab page: the chosen order, cook and driver (kept in the address bar so a
// reload or a shared link opens the same view), the console lines, and the JSON helper every tab
// uses to call /api/testlab/*. Every call that changes something prints one console line:
//   12:04:31 POST /api/testlab/offers/3301 expire -> 200 (34 ms) offer expired; tick: 1 wave(s)
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DEFAULT_LAB_TAB, isLabTab } from "./tabs-meta";
import { useLabLang } from "./kit";

export interface LogLine {
  id: number;
  at: string;
  method: string;
  path: string;
  status: number;
  ms: number;
  text: string;
  error: boolean;
}

export interface ApiResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
}

interface CallOptions {
  method?: "GET" | "POST" | "DELETE";
  body?: unknown;
  /** do not print a console line when it works (polling) */
  quiet?: boolean;
  /** a short label for the console line, e.g. "expire" */
  label?: string;
}

interface LabValue {
  tab: string;
  setTab: (id: string) => void;
  orderId: number | null;
  setOrderId: (id: number | null) => void;
  cookId: number | null;
  setCookId: (id: number | null) => void;
  driverId: number | null;
  setDriverId: (id: number | null) => void;
  log: LogLine[];
  clearLog: () => void;
  note: (text: string, error?: boolean) => void;
  api: <T = Record<string, unknown>>(path: string, opts?: CallOptions) => Promise<ApiResult<T>>;
  /** short message about the last action (shown at the bottom of the page for a few seconds) */
  toast: { text: string; error: boolean } | null;
  /** increases after every successful change, so the polling views reload at once */
  version: number;
}

const Ctx = createContext<LabValue | null>(null);

const LOG_KEEP = 200;

function hhmmss(d = new Date()): string {
  return d.toTimeString().slice(0, 8);
}

/** A one-line summary of an answer for the console. */
function summarise(data: unknown): string {
  if (!data || typeof data !== "object") return "";
  const d = data as Record<string, unknown>;
  if (d.ok === false) {
    const detail = d.detail ? ` ${JSON.stringify(d.detail)}` : "";
    return `${String(d.error ?? "error")}${detail}`;
  }
  const r = d.result as Record<string, unknown> | string | undefined;
  if (typeof r === "string") return r;
  if (r && typeof r.result === "string") return r.result;
  if (r) return JSON.stringify(r).slice(0, 300);
  return "ok";
}

export function LabProvider({ initialTab, initialOrder, children }: { initialTab: string | null; initialOrder: number | null; children: ReactNode }) {
  const [tab, setTabState] = useState(isLabTab(initialTab) ? initialTab! : DEFAULT_LAB_TAB);
  const [orderId, setOrderId] = useState<number | null>(initialOrder);
  const [cookId, setCookId] = useState<number | null>(null);
  const [driverId, setDriverId] = useState<number | null>(null);
  const [log, setLog] = useState<LogLine[]>([]);
  const [version, setVersion] = useState(0);
  const seq = useRef(0);
  const lang = useLabLang();
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const say = useCallback((text: string, error: boolean) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ text, error });
    toastTimer.current = setTimeout(() => setToast(null), error ? 7000 : 2500);
  }, []);

  const push = useCallback((line: Omit<LogLine, "id">) => {
    seq.current += 1;
    const next = { ...line, id: seq.current };
    setLog((l) => (l.length >= LOG_KEEP ? [...l.slice(l.length - LOG_KEEP + 1), next] : [...l, next]));
  }, []);

  const note = useCallback((text: string, error = false) => push({ at: hhmmss(), method: "", path: "", status: 0, ms: 0, text, error }), [push]);

  const api = useCallback(
    async <T,>(path: string, opts: CallOptions = {}): Promise<ApiResult<T>> => {
      const method = opts.method ?? (opts.body === undefined ? "GET" : "POST");
      const started = performance.now();
      let status = 0;
      let data: unknown = null;
      try {
        const res = await fetch(path, {
          method,
          cache: "no-store",
          headers: method === "GET" ? undefined : { "content-type": "application/json" },
          body: method === "GET" ? undefined : JSON.stringify(opts.body ?? {}),
        });
        status = res.status;
        data = await res.json().catch(() => null);
      } catch (err) {
        data = { ok: false, error: "network", detail: { message: err instanceof Error ? err.message : String(err) } };
      }
      const ms = Math.round(performance.now() - started);
      const ok = status >= 200 && status < 300 && !!data && (data as { ok?: boolean }).ok !== false;
      const error = ok ? null : String((data as { error?: string } | null)?.error ?? (status === 404 ? "not_found" : "error"));
      if (!ok || !opts.quiet) {
        const hint = error === "locked" || error === "no_key" ? " (reload the page to type the passcode)" : "";
        push({ at: hhmmss(), method, path: path.split("?")[0], status, ms, text: `${opts.label ? `${opts.label} ` : ""}${summarise(data)}${hint}`, error: !ok });
      }
      if (method !== "GET" && !opts.quiet) {
        if (ok) say(lang === "ar" ? "تم التنفيذ" : "Done", false);
        else {
          const why = error === "locked" || error === "no_key" ? (lang === "ar" ? "انتهت الجلسة؛ يُرجى إعادة تحميل الصفحة وكتابة رمز الدخول" : "the session ended; reload the page and type the passcode") : summarise(data);
          say(`${lang === "ar" ? "تعذّر التنفيذ" : "It did not work"}: ${why}`, true);
        }
      }
      if (ok && method !== "GET") setVersion((v) => v + 1);
      return { ok, status, data: ok ? (data as T) : null, error };
    },
    [push, say, lang],
  );

  // keep ?tab=&order= in the address bar (no history entry)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    q.set("tab", tab);
    if (orderId) q.set("order", String(orderId));
    else q.delete("order");
    window.history.replaceState(null, "", `${window.location.pathname}?${q.toString()}`);
  }, [tab, orderId]);

  const value = useMemo<LabValue>(
    () => ({ tab, setTab: setTabState, orderId, setOrderId, cookId, setCookId, driverId, setDriverId, log, clearLog: () => setLog([]), note, api, toast, version }),
    [tab, orderId, cookId, driverId, log, note, api, toast, version],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLab(): LabValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useLab outside LabProvider");
  return v;
}

/** The server time of an answer: `now` at the top, or inside the first object that has one (map, dispatch). */
function serverNow(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (typeof d.now === "string") return d.now;
  for (const v of Object.values(d)) {
    if (v && typeof v === "object" && typeof (v as { now?: unknown }).now === "string") return (v as { now: string }).now;
  }
  return null;
}

/**
 * Loads `path` now, again every `ms` while the browser tab is visible, and at once after any change
 * made from the lab. `path` null = nothing to load.
 */
export function usePoll<T>(path: string | null, ms: number): { data: T | null; error: string | null; reload: () => void; serverOffsetMs: number } {
  const { api, version } = useLab();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!path) {
      setData(null);
      return;
    }
    let alive = true;
    // one request at a time per effect run; a newer run (after a change) starts its own at once
    let inFlight = false;
    const load = async () => {
      if (inFlight || document.hidden) return;
      inFlight = true;
      const r = await api<T>(path, { quiet: true });
      inFlight = false;
      if (!alive) return;
      if (r.ok) {
        setData(r.data);
        setError(null);
        const now = serverNow(r.data);
        if (now) setOffset(Date.parse(now) - Date.now());
      } else setError(r.error);
    };
    void load();
    const id = setInterval(() => void load(), ms);
    const onShow = () => !document.hidden && void load();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      alive = false;
      clearInterval(id);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [path, ms, api, version, nonce]);

  return { data, error, reload: () => setNonce((n) => n + 1), serverOffsetMs: offset };
}

/** Re-renders every second (live countdowns). */
export function useNow(serverOffsetMs = 0): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return now + serverOffsetMs;
}

/** "1:05", "12 s", "3 h 4 min", "2 d" until (positive) or since (negative) a time. */
export function fmtIn(ms: number): string {
  const past = ms < 0;
  const s = Math.round(Math.abs(ms) / 1000);
  let txt: string;
  if (s < 60) txt = `${s} s`;
  else if (s < 3600) txt = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  else if (s < 86_400) txt = `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
  else txt = `${Math.floor(s / 86_400)} d ${Math.floor((s % 86_400) / 3600)} h`;
  return past ? `${txt} ago` : txt;
}

export function fmtClock(iso: string | null | undefined): string {
  if (!iso) return "-";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "-" : d.toTimeString().slice(0, 8);
}
