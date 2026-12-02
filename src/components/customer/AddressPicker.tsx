"use client";
// Home page position picker (D3 02 header, 1-12 sheet): saved addresses,
// "locate me" or a point chosen on a map. It only says where the customer is; delivery or
// self-pickup is chosen in the cart. The choice goes into the URL (?lat&lng&addr) so the
// server renders the list, and into localStorage["hb_loc"] so the next visit starts from it.
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Icon } from "@/components/icons";
import { useT } from "@/i18n/client";
import { locQuery, readLoc, writeLoc, type SavedLoc } from "./cart";
import { Sheet } from "./Overlay";

// The map loads in the browser only, and only when the customer opens it.
const MapPick = dynamic(() => import("@/components/MapPick"), { ssr: false, loading: () => <div className="skel" style={{ height: 240, borderRadius: 12 }} /> });

export interface PickerAddress {
  id: number;
  label: string;
  district: string;
  streetDetails: string;
  lat: number;
  lng: number;
}

export default function AddressPicker({
  addresses,
  current,
  hasParams,
  loggedIn,
  variant = "header",
}: {
  addresses: PickerAddress[];
  /** position resolved by the server from the URL (or the default address) */
  current: SavedLoc | null;
  hasParams: boolean;
  loggedIn: boolean;
  /** header = the "التوصيل إلى" block; card = the landing card with the big button (D3 01) */
  variant?: "header" | "card";
}) {
  const t = useT();
  const router = useRouter();
  const sp = useSearchParams();
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [mapPoint, setMapPoint] = useState<{ lat: number; lng: number } | null>(null);

  // No position in the URL: come back to the last choice of this browser (ARCHITECTURE "/").
  useEffect(() => {
    if (hasParams) return;
    const saved = readLoc();
    if (saved) router.replace(`/?${locQuery(saved)}`);
  }, [hasParams, router]);

  const go = (loc: SavedLoc) => {
    writeLoc(loc);
    setOpen(false);
    const extra = { q: sp.get("q") ?? undefined, cat: sp.get("cat") ?? undefined, sort: sp.get("sort") ?? undefined };
    router.push(`/?${locQuery(loc, extra)}`);
  };

  const locate = (addr: "me" | "pickup") => {
    setErr(null);
    if (addr === "pickup" && current) {
      go({ lat: current.lat, lng: current.lng, addr: "pickup", label: t("common.pickup") });
      return;
    }
    if (!navigator.geolocation) {
      setErr(t("loc.unsupported"));
      return;
    }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setBusy(false);
        go({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), addr, label: addr === "pickup" ? t("common.pickup") : t("cust.home.myLocation") });
      },
      () => {
        setBusy(false);
        setErr(t("loc.denied"));
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  const isOn = (addr: string) => current?.addr === addr;
  const currentLabel = current ? (current.addr === "pickup" ? t("common.pickup") : current.label) : t("cust.home.choosePosition");

  const trigger =
    variant === "header" ? (
      <button type="button" onClick={() => setOpen(true)} style={{ background: "none", border: 0, padding: 0, textAlign: "start", font: "inherit", color: "inherit", cursor: "pointer", minWidth: 0 }}>
        <div className="xs muted">{t("cust.home.location")}</div>
        <div className="row" style={{ gap: 4, fontWeight: 700, fontSize: 17 }}>
          <Icon name="pin" />
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 220 }}>{currentLabel}</span>
          <Icon name="chevd" />
        </div>
      </button>
    ) : (
      <div className="glass" style={{ padding: 10 }}>
        <div className="row" style={{ padding: "4px 8px 10px", gap: 8 }}>
          <Icon name="pin" />
          <span style={{ fontSize: 15.5, fontWeight: 600 }}>{currentLabel}</span>
          <span className="sp" />
          <button type="button" className="chip gr" style={{ border: 0, cursor: "pointer", font: "inherit" }} onClick={() => locate("me")} disabled={busy}>
            <Icon name="locate" /> {busy ? t("common.loading") : t("common.locateMe")}
          </button>
        </div>
        <button type="button" className="btn g w lg" onClick={() => setOpen(true)}>
          {t("cust.home.showNearby")}
        </button>
        {err ? (
          <div className="err" style={{ color: "var(--red)", fontSize: 12.5, marginTop: 6 }}>
            {err}
          </div>
        ) : null}
      </div>
    );

  return (
    <>
      {trigger}
      {open ? (
        <Sheet onClose={() => setOpen(false)}>
          <b style={{ fontSize: 20 }}>{t("cust.home.location")}</b>
          <div className="list" style={{ padding: 0, marginTop: 6 }}>
            {addresses.map((a) => (
              <button key={a.id} type="button" className="li" style={rowBtn} onClick={() => go({ lat: a.lat, lng: a.lng, addr: String(a.id), label: a.label })}>
                <span className={`rd ${isOn(String(a.id)) ? "on" : ""}`.trim()} />
                <div className="sp" style={{ textAlign: "start" }}>
                  <b>{a.label}</b>
                  <div className="xs muted">
                    {a.district} · {a.streetDetails}
                  </div>
                </div>
                <Icon name="pin" />
              </button>
            ))}
            <button type="button" className="li" style={rowBtn} onClick={() => locate("me")} disabled={busy}>
              <span className={`rd ${isOn("me") ? "on" : ""}`.trim()} />
              <div className="sp" style={{ textAlign: "start" }}>
                <b>{busy ? t("common.loading") : t("common.locateMe")}</b>
                <div className="xs muted">{t("cust.home.locateHint")}</div>
              </div>
              <Icon name="locate" />
            </button>
            <button type="button" className="li" style={rowBtn} onClick={() => setMapOpen((v) => !v)} aria-expanded={mapOpen} data-testid="pick-on-map">
              <span className={`rd ${current?.label === t("cust.home.mapLocation") ? "on" : ""}`.trim()} />
              <div className="sp" style={{ textAlign: "start" }}>
                <b>{t("cust.home.pickOnMap")}</b>
                <div className="xs muted">{t("cust.home.pickOnMapHint")}</div>
              </div>
              <Icon name="map" />
            </button>
            {mapOpen ? (
              <div className="li" style={{ display: "block" }}>
                <MapPick value={mapPoint ?? (current && current.addr !== "pickup" ? { lat: current.lat, lng: current.lng } : null)} onChange={setMapPoint} height={240} />
                <button type="button" className="btn g w" style={{ marginTop: 10 }} disabled={!mapPoint} onClick={() => mapPoint && go({ lat: mapPoint.lat, lng: mapPoint.lng, addr: "me", label: t("cust.home.mapLocation") })}>
                  {t("cust.home.useThisPlace")}
                </button>
              </div>
            ) : null}
            {loggedIn ? (
              <Link href="/account/addresses/new" className="li" style={{ color: "var(--gd)", fontWeight: 600, textDecoration: "none" }}>
                <Icon name="plus" /> {t("cust.addr.addNew")}
              </Link>
            ) : (
              <Link href="/login" className="li" style={{ color: "var(--gd)", fontWeight: 600, textDecoration: "none" }}>
                <Icon name="user" /> {t("cust.home.loginForAddresses")}
              </Link>
            )}
          </div>
          {err ? (
            <div className="form-err" role="alert" style={{ marginTop: 8 }}>
              {err}
            </div>
          ) : null}
        </Sheet>
      ) : null}
    </>
  );
}

const rowBtn: React.CSSProperties = { width: "100%", background: "none", border: 0, borderBottom: "1px solid var(--line)", font: "inherit", color: "inherit", cursor: "pointer", padding: "10px 0" };
