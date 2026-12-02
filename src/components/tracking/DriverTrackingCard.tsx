"use client";
// The customer's live tracking card while the order is on the way:
// the driver's name, the approximate distance to the delivery address,
// «آخر تحديث» and a button that opens the driver's spot in Google Maps (no map service in the page,
// D2 I.3). The first point comes from the server; every new point arrives over the order room
// (`location` events) and updates the card in place, without a page refresh. When no point has come
// for TRACKING_STALE_INTERVALS update intervals the card says the location is not up to date.
import { useEffect, useState } from "react";
import { useLive } from "@/components/LiveClient";
import { Icon } from "@/components/icons";
import { trackingStale } from "@/domain/dispatch-rules";
import { useLocale, useT } from "@/i18n/client";
import { fmtElapsedSeconds } from "@/lib/duration";
import { haversineKm, mapsLink, roundKm, type LatLng } from "@/lib/geo";

/** "Just now" below this many seconds. */
const JUST_NOW_SECONDS = 5;
/** The "n seconds ago" text is refreshed this often (ms). */
const TICK_MS = 1000;

export interface TrackingPoint extends LatLng {
  /** ISO time the point was recorded */
  at: string;
}

export default function DriverTrackingCard({ orderId, driverName, destination, initialPoint, intervalSeconds }: { orderId: number; driverName: string; destination: LatLng | null; initialPoint: TrackingPoint | null; intervalSeconds: number }) {
  const t = useT();
  const locale = useLocale();
  const [point, setPoint] = useState<TrackingPoint | null>(initialPoint);
  // the time is only known in the browser (no server/client text mismatch on the first render)
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(id);
  }, []);

  useLive({
    rooms: [`order:${orderId}`],
    types: ["location"],
    refresh: false,
    onEvent: (e) => {
      const d = e.data ?? {};
      const lat = Number(d.lat);
      const lng = Number(d.lng);
      if (Number(d.orderId) !== orderId || !Number.isFinite(lat) || !Number.isFinite(lng) || typeof d.at !== "string") return;
      setPoint((p) => (p && Date.parse(p.at) > Date.parse(d.at as string) ? p : { lat, lng, at: d.at as string }));
    },
  });

  const at = point ? new Date(point.at) : null;
  const stale = now !== null && trackingStale(at, new Date(now), intervalSeconds);
  const seconds = now !== null && at ? Math.max(0, (now - at.getTime()) / 1000) : null;
  const km = point && destination ? roundKm(haversineKm(point, destination)) : null;
  const dot = !point || stale ? "var(--amber)" : "#2F8A47";

  return (
    <div className="glass" style={{ padding: "12px 14px", marginTop: 10 }} data-test="driver-tracking" data-stale={stale ? "1" : "0"}>
      <div className="row" style={{ gap: 8 }}>
        <span className="nic">
          <Icon name="pin" />
        </span>
        <div className="sp" style={{ minWidth: 0 }}>
          <div className="xs muted">{t("trk.title")}</div>
          <b>{driverName}</b>
        </div>
        {point && seconds !== null ? (
          <span className="xs" style={{ display: "inline-flex", alignItems: "center", gap: 5, color: stale ? "var(--amber)" : "var(--muted)" }}>
            <span className="dot8" style={{ background: dot }} />
            {seconds < JUST_NOW_SECONDS ? t("trk.updatedNow") : t("trk.updated", { time: fmtElapsedSeconds(seconds, locale) })}
          </span>
        ) : null}
      </div>
      {point ? (
        <>
          {km !== null ? (
            <div style={{ fontSize: 20, fontWeight: 700, margin: "8px 0 0" }} data-test="driver-distance">
              {t("trk.distance", { km })}
            </div>
          ) : null}
          {stale ? (
            <div className="alert am" style={{ marginTop: 8 }}>
              <Icon name="alert" />
              <span>{t("trk.stale")}</span>
            </div>
          ) : null}
          <a className="btn l w" style={{ marginTop: 10 }} href={mapsLink(point)} target="_blank" rel="noopener noreferrer">
            <Icon name="map" /> {t("trk.open")}
          </a>
        </>
      ) : (
        <div className="xs muted" style={{ marginTop: 8 }}>
          {t("trk.waiting")}
        </div>
      )}
    </div>
  );
}
