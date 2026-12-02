"use client";
// The one location sender and the one offer listener of the driver portal.
// Mounted once by the layout of the logged-in driver pages
// (src/app/driver/(app)/layout.tsx), so it keeps running while the driver moves between Home, the
// order, the chat, the wallet and the other tabs.
// - Location (D2 I.7): while the server says so (driver available, or a delivery in progress), the
//   browser watches its position and POSTs it at most once per `intervalSeconds` (setting
//   location_update_interval_seconds); the same point is repeated on each tick so the driver stays
//   "fresh" for the offer rules. The server answers whether to keep sending; the runtime asks again
//   after a page change, an order event of the driver or the availability switch.
// - Answers: 429 = this point is skipped (rate limit); 401/403 = the session ended, so the driver
//   goes to the login page; other failures are shown with their reason and a "Try again" button.
// - Offers: a new offer anywhere but Home shows a banner with the countdown and a short vibration,
//   and the page refreshes so the tab badge counts it (offers stay on the site only).
import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { useLive } from "@/components/LiveClient";
import { Icon } from "@/components/icons";
import { useT } from "@/i18n/client";

export type LocationStatus = "off" | "waiting" | "sending" | "error" | "unsupported";
export type LocationProblem = "denied" | "insecure" | "unsupported" | "no_fix" | "session" | "server";

export interface DriverRuntimeValue {
  status: LocationStatus;
  problem: LocationProblem | null;
  /** time (ms) of the last point the server stored, from the page or the last answer */
  lastStoredAt: number | null;
  /** accuracy in metres of the last browser position */
  accuracy: number | null;
  /** the server wants positions now */
  tracking: boolean;
  /** setting location_freshness_minutes */
  freshnessMinutes: number;
  /** restart the position watch after a problem */
  retry: () => void;
  /** ask the server again whether to send (after the availability switch) */
  recheck: () => void;
}

const RuntimeCtx = createContext<DriverRuntimeValue | null>(null);

/** The runtime of the current driver page, or null outside the logged-in driver pages. */
export function useDriverRuntime(): DriverRuntimeValue | null {
  return useContext(RuntimeCtx);
}

/** Never send faster than this, whatever the setting says (seconds). */
const MIN_INTERVAL_SECONDS = 5;
/** Points closer in time than the interval minus this margin are not sent twice (ms). */
const SEND_MARGIN_MS = 250;
const GEO_OPTIONS: PositionOptions = { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 };
/** Short buzz when a new offer arrives (only where the browser allows it). */
const OFFER_VIBRATION_MS = [200, 100, 200];
/** Layer of the offer banner: above the tab bar, under the confirmation sheets. */
const BANNER_Z = 40;
const LOCATION_API = "/api/driver/location";

function mmss(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export default function DriverRuntime({
  driverId,
  intervalSeconds,
  freshnessMinutes,
  initialTracking,
  initialLastAt,
  children,
}: {
  driverId: number;
  intervalSeconds: number;
  freshnessMinutes: number;
  initialTracking: boolean;
  initialLastAt: string | null;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [tracking, setTracking] = useState(initialTracking);
  const [status, setStatus] = useState<LocationStatus>(initialTracking ? "waiting" : "off");
  const [problem, setProblem] = useState<LocationProblem | null>(null);
  const [lastStoredAt, setLastStoredAt] = useState<number | null>(initialLastAt ? Date.parse(initialLastAt) : null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [watchRound, setWatchRound] = useState(0);
  const ended = useRef(false);

  // the layout rendered again (e.g. after the availability switch): take the server's new answer
  useEffect(() => setTracking(initialTracking), [initialTracking]);
  useEffect(() => {
    if (!initialLastAt) return;
    const at = Date.parse(initialLastAt);
    setLastStoredAt((prev) => (prev === null || at > prev ? at : prev));
  }, [initialLastAt]);

  const toLogin = useCallback(() => {
    if (ended.current) return;
    ended.current = true;
    setStatus("error");
    setProblem("session");
    router.replace("/driver/login");
  }, [router]);

  const recheck = useCallback(async () => {
    try {
      const res = await fetch(LOCATION_API, { cache: "no-store" });
      if (res.status === 401 || res.status === 403) return toLogin();
      if (!res.ok) return;
      const body = (await res.json()) as { tracking?: boolean };
      setTracking(!!body.tracking);
    } catch {
      /* offline: the next page change or event asks again */
    }
  }, [toLogin]);

  // a page change may follow an accepted offer, a collected or a delivered order
  const firstPath = useRef(true);
  useEffect(() => {
    if (firstPath.current) {
      firstPath.current = false;
      return;
    }
    void recheck();
  }, [pathname, recheck]);

  // order events of the driver (assigned, cancelled, switched to pickup) may change the answer
  useLive({ rooms: [`driver:${driverId}`], types: ["order"], refresh: false, onEvent: () => void recheck() });

  // ---------------------------------------------------------------- the location sender
  useEffect(() => {
    if (!tracking) {
      setStatus("off");
      setProblem((p) => (p === "session" ? p : null)); // nothing is sent, so there is no location problem to show
      return;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setStatus("unsupported");
      setProblem("unsupported");
      return;
    }
    if (typeof window !== "undefined" && window.isSecureContext === false) {
      setStatus("error");
      setProblem("insecure");
      return;
    }
    setStatus("waiting");
    setProblem((p) => (p === "session" ? p : null));
    const everyMs = Math.max(MIN_INTERVAL_SECONDS, intervalSeconds) * 1000;
    let stopped = false;
    let busy = false;
    let sentAt = 0;
    let last: { lat: number; lng: number } | null = null;

    const send = async () => {
      if (!last || stopped || busy) return;
      if (Date.now() - sentAt < everyMs - SEND_MARGIN_MS) return; // at most once per interval
      sentAt = Date.now();
      busy = true;
      try {
        const res = await fetch(LOCATION_API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(last) });
        if (stopped) return;
        if (res.status === 429) return; // too many points: this one is skipped, the next tick goes through
        if (res.status === 401 || res.status === 403) return toLogin();
        if (!res.ok) {
          setStatus("error");
          setProblem("server");
          return;
        }
        const body = (await res.json()) as { stored?: boolean; tracking?: boolean; at?: string | null };
        if (body.stored) {
          setStatus("sending");
          setProblem(null);
          if (body.at) setLastStoredAt(Date.parse(body.at));
        }
        if (body.tracking === false) setTracking(false);
      } catch {
        if (!stopped) {
          setStatus("error");
          setProblem("server");
        }
      } finally {
        busy = false;
      }
    };

    const watch = navigator.geolocation.watchPosition(
      (pos) => {
        last = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setAccuracy(Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null);
        setProblem((p) => (p === "denied" || p === "no_fix" ? null : p));
        void send();
      },
      (err) => {
        if (stopped) return;
        if (err.code === 1) {
          // PERMISSION_DENIED (also what browsers answer on an insecure page)
          setStatus("error");
          setProblem("denied");
        } else if (!last) {
          // POSITION_UNAVAILABLE or TIMEOUT before any position: no GPS
          setStatus("error");
          setProblem("no_fix");
        }
      },
      GEO_OPTIONS,
    );
    const timer = setInterval(() => void send(), everyMs);
    return () => {
      stopped = true;
      navigator.geolocation.clearWatch(watch);
      clearInterval(timer);
    };
  }, [tracking, intervalSeconds, watchRound, toLogin]);

  const retry = useCallback(() => {
    setProblem(null);
    setWatchRound((n) => n + 1);
    void recheck();
  }, [recheck]);

  // ---------------------------------------------------------------- offers on other pages
  const [banner, setBanner] = useState<{ orderId: number; expiresAt: number } | null>(null);
  useLive({
    rooms: [`driver:${driverId}`],
    types: ["offer"],
    onEvent: (e) => {
      const d = e.data ?? {};
      const orderId = Number(d.orderId);
      if (d.event === "new" && typeof d.expiresAt === "string") {
        setBanner({ orderId, expiresAt: Date.parse(d.expiresAt) });
        try {
          navigator.vibrate?.(OFFER_VIBRATION_MS);
        } catch {
          /* not allowed before a tap on some browsers */
        }
      } else if (d.event === "withdrawn" || d.event === "taken") {
        setBanner((b) => (b && b.orderId === orderId ? null : b));
      }
    },
  });

  const value = useMemo<DriverRuntimeValue>(() => ({ status, problem, lastStoredAt, accuracy, tracking, freshnessMinutes, retry, recheck: () => void recheck() }), [status, problem, lastStoredAt, accuracy, tracking, freshnessMinutes, retry, recheck]);

  return (
    <RuntimeCtx.Provider value={value}>
      {children}
      {banner && pathname !== "/driver" ? <OfferBanner expiresAt={banner.expiresAt} onDone={() => setBanner(null)} /> : null}
    </RuntimeCtx.Provider>
  );
}

/** «عرض توصيل جديد · ينتهي خلال 0:42» at the top of any driver page except Home. */
function OfferBanner({ expiresAt, onDone }: { expiresAt: number; onDone: () => void }) {
  const t = useT();
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => setHost(document.body), []);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const left = expiresAt - now;
  useEffect(() => {
    if (left <= 0) onDone();
  }, [left, onDone]);
  if (!host || left <= 0) return null;
  return createPortal(
    <div style={{ position: "fixed", top: 0, insetInline: 0, maxWidth: 520, margin: "0 auto", padding: "calc(env(safe-area-inset-top) + 10px) 12px 0", zIndex: BANNER_Z, pointerEvents: "none" }}>
      <div className="alert gr" role="status" aria-live="polite" style={{ alignItems: "center", boxShadow: "0 10px 30px rgba(22,32,26,.16)", pointerEvents: "auto" }} data-test="offer-banner">
        <Icon name="car" />
        <b className="sp sm">{t("drv.banner.offer", { time: mmss(left) })}</b>
        <Link className="btn g sm" href="/driver" onClick={onDone}>
          {t("drv.banner.view")}
        </Link>
        <button type="button" className="iconbtn" style={{ width: 34, height: 34 }} onClick={onDone} aria-label={t("common.close")}>
          <Icon name="x" />
        </button>
      </div>
    </div>,
    host,
  );
}
