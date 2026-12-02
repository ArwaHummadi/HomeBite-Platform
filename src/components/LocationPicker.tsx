"use client";
// "Locate me" plus manual entry: browser geolocation, or a pasted Google Maps link /
// typed coordinates for people on a computer. Writes hidden inputs latitude/longitude/maps_link for a
// server action form. Used by the customer address form and the cook's registration and settings.
//
// same props and hidden inputs as before:
// - after "locate me" the accuracy shows («الموقع تقريبي (± 35 م)»); a rough fix opens the paste box;
// - «التحقق على الخريطة» opens the pin in Google Maps, the raw coordinates stay small and grey;
// - a Google Maps link can be pasted, short share links (maps.app.goo.gl) included;
// - on a computer (mouse, no touch) the paste box is open from the start with a hint, because
//   locating from a computer is often far off (it uses the network address).
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import { useT } from "@/i18n/client";
import { asUrl, isGoogleMapsHost, isShortMapsLink, mapsLinkOf, parseMapsText, type LatLngPoint } from "@/lib/maps-link";
import { resolveMapsLinkAction } from "./location-actions";

// The map loads in the browser only, and only on pages that show a location field.
const MapPick = dynamic(() => import("./MapPick"), { ssr: false, loading: () => <div className="skel" style={{ height: 260, borderRadius: 12 }} /> });

/** A located point less accurate than this many metres is called approximate and opens the paste box. */
export const LOCATE_ACCURACY_WARN_M = 100;
/** Time limit of the browser's location request, in milliseconds. */
const LOCATE_TIMEOUT_MS = 10_000;
/** Wait after typing before a pasted short link is followed, in milliseconds. */
const RESOLVE_DEBOUNCE_MS = 400;

export default function LocationPicker({ initial, names = { lat: "latitude", lng: "longitude", link: "maps_link" } }: { initial?: { lat: number; lng: number } | null; names?: { lat: string; lng: string; link: string } }) {
  const t = useT();
  const [pos, setPos] = useState<LatLngPoint | null>(initial ?? null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [manual, setManual] = useState(false);
  const [desktop, setDesktop] = useState(false);
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resolving, setResolving] = useState(false);
  const resolveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resolveRound = useRef(0);

  // A mouse without touch = a computer: open the paste box at once (unless a point is already set).
  useEffect(() => {
    const isDesktop = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    setDesktop(isDesktop);
    return () => {
      if (resolveTimer.current) clearTimeout(resolveTimer.current);
    };
    // once, on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const locate = () => {
    setErr(null);
    if (!navigator.geolocation) {
      setErr(t("loc.c.unsupported"));
      return;
    }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const meters = Math.round(p.coords.accuracy);
        setPos({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) });
        setAccuracy(Number.isFinite(meters) ? meters : null);
        setBusy(false);
      },
      () => {
        setErr(t("loc.c.denied"));
        setBusy(false);
      },
      { enableHighAccuracy: true, timeout: LOCATE_TIMEOUT_MS },
    );
  };

  const resolveShort = (s: string) => {
    const round = ++resolveRound.current;
    setResolving(true);
    resolveMapsLinkAction(s)
      .then((r) => {
        if (round !== resolveRound.current) return;
        if (r.ok) {
          setPos(r.point);
          setAccuracy(null);
          setErr(null);
        } else setErr(t(r.error === "rate_limited" ? "err.rate_limited" : r.error === "network" ? "loc.c.linkNetwork" : "loc.c.linkNoPosition"));
      })
      .catch(() => {
        if (round === resolveRound.current) setErr(t("loc.c.linkNetwork"));
      })
      .finally(() => {
        if (round === resolveRound.current) setResolving(false);
      });
  };

  const onText = (s: string) => {
    setText(s);
    if (resolveTimer.current) clearTimeout(resolveTimer.current);
    resolveRound.current++;
    setResolving(false);
    const p = parseMapsText(s);
    if (p) {
      setPos(p);
      setAccuracy(null);
      setErr(null);
      return;
    }
    const url = asUrl(s);
    if (url && (isShortMapsLink(url) || isGoogleMapsHost(url.hostname))) {
      setErr(null);
      resolveTimer.current = setTimeout(() => resolveShort(s.trim()), RESOLVE_DEBOUNCE_MS);
      return;
    }
    setErr(s.trim() ? t("loc.c.parseError") : null);
  };

  const link = pos ? mapsLinkOf(pos) : "";
  const rough = accuracy !== null && accuracy > LOCATE_ACCURACY_WARN_M;
  return (
    <div className="field">
      <label>{t("common.location")}</label>
      <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
        <button type="button" className="btn g sm" onClick={locate} disabled={busy}>
          <Icon name="locate" /> {busy ? t("common.loading") : t("loc.c.locate")}
        </button>
        <button type="button" className="btn l sm" onClick={() => setManual((v) => !v)} aria-expanded={manual}>
          <Icon name="map" /> {pos ? t("loc.c.notMine") : t("loc.c.manual")}
        </button>
      </div>
      {pos ? (
        <div className="loc-ok" data-testid="location-set">
          <span className="chip gr">
            <Icon name="check" /> {t("loc.c.set")}
          </span>
          {accuracy !== null ? <span className={`chip ${rough ? "am" : ""}`.trim()}>{t("loc.c.accuracy", { m: accuracy })}</span> : null}
          <a className="btn l sm" href={link} target="_blank" rel="noreferrer">
            <Icon name="map" /> {t("loc.c.checkOnMap")}
          </a>
          <span className="loc-coords">
            {pos.lat.toFixed(5)}, {pos.lng.toFixed(5)}
          </span>
        </div>
      ) : null}
      {rough ? (
        <div className="alert am" style={{ marginTop: 8 }}>
          <Icon name="alert" />
          <span>{t("loc.c.roughHint", { m: accuracy! })}</span>
        </div>
      ) : null}
      <div className="mt">
        <MapPick
          value={pos}
          onChange={(p) => {
            setPos(p);
            setAccuracy(null);
            setErr(null);
          }}
        />
        <small className="muted sm" style={{ display: "block", marginTop: 4 }}>
          {t(desktop ? "loc.c.mapHintDesktop" : "loc.c.mapHint")}
        </small>
      </div>
      {manual ? (
        <div className="mt">
          <input className="in ltr" placeholder="https://maps.app.goo.gl/…  ·  27.0123, 49.6578" value={text} onChange={(e) => onText(e.target.value)} aria-label={t("loc.c.pasteLabel")} inputMode="url" autoComplete="off" />
          <small className="muted sm" style={{ display: "block", marginTop: 4 }}>
            {resolving ? t("loc.c.resolving") : t("loc.c.pasteHint")}
          </small>
        </div>
      ) : null}
      {err ? (
        <span className="err" role="alert">
          {err}
        </span>
      ) : null}
      <input type="hidden" name={names.lat} value={pos?.lat ?? ""} />
      <input type="hidden" name={names.lng} value={pos?.lng ?? ""} />
      <input type="hidden" name={names.link} value={link} />
    </div>
  );
}
