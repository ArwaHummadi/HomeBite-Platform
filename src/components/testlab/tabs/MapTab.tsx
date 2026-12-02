"use client";
// Drivers on the map: choose a driver, then click the map to put the driver there (or drag the
// driver's circle). Each driver has one switch: available or unavailable. Placing a driver also
// keeps the place fixed, so a real phone logged in as that driver does not move it back.
import dynamic from "next/dynamic";
import { useMemo } from "react";
import type { LatLng } from "@/lib/geo";
import type { MapDriver, MapState } from "@/server/testlab/map";
import { useLab, usePoll } from "../LabContext";
import { More, Steps, useL, useNames } from "../kit";
import type { ViewCook, ViewDriver } from "../MapView";

const MapView = dynamic(() => import("../MapView"), { ssr: false, loading: () => <div className="tl-map tl-pad tl-muted">…</div> });

/** How often the map asks for fresh data (tool constant). */
const MAP_POLL_MS = 3000;

export default function MapTab() {
  const { driverId, setDriverId, api } = useLab();
  const L = useL();
  const names = useNames();
  const { data } = usePoll<{ map: MapState }>("/api/testlab/map", MAP_POLL_MS);
  const m = data?.map ?? null;

  const act = (id: number, body: Record<string, unknown>, label: string) => void api(`/api/testlab/drivers/${id}`, { body, label: `${label} #${id}` });
  const place = (id: number, p: LatLng) => act(id, { action: "place", lat: Number(p.lat.toFixed(6)), lng: Number(p.lng.toFixed(6)), hold: true }, "place");

  const drivers = m?.drivers ?? [];
  const selected = drivers.find((d) => d.id === driverId) ?? null;
  const viewDrivers = useMemo<ViewDriver[]>(() => drivers.map((d) => ({ id: d.id, name: d.name, state: d.state, position: d.position, held: false, sim: d.simulating, info: `${d.name}\n${names.driver(d.state)}` })), [drivers, names]);
  const viewCooks = useMemo<ViewCook[]>(() => (m?.cooks ?? []).map((c) => ({ id: c.id, name: c.name, position: c.position, approved: c.approved, info: `${c.name}\n${c.district}` })), [m?.cooks]);

  const row = (d: MapDriver) => (
    <div key={d.id} className={`tl-drv ${d.id === driverId ? "sel" : ""}`} onClick={() => setDriverId(d.id === driverId ? null : d.id)} role="button" tabIndex={0} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setDriverId(d.id)} aria-pressed={d.id === driverId}>
      <div className="tl-row">
        <span className={`tl-dot ${d.state}`} aria-hidden />
        <span className="nm">{d.name}</span>
        {d.orders.length ? <span className="tl-chip purple">{L(`${d.orders.length} طلب`, `${d.orders.length} order(s)`)}</span> : null}
      </div>
      <div className="tl-muted" style={{ fontSize: 13 }}>
        {d.position ? names.driver(d.state) : L("لا موقع له بعد: يُختار ثم يُضغط على الخريطة", "no place yet: choose the driver, then click the map")}
      </div>
      <div className="tl-row" style={{ marginTop: 6 }} onClick={(e) => e.stopPropagation()}>
        <button type="button" className={`tl-btn sm ${d.available ? "on" : ""}`} onClick={() => act(d.id, { action: "availability", available: !d.available }, d.available ? "set unavailable" : "set available")}>
          {d.available ? L("متاح ✓ (اضغط لجعله غير متاح)", "Available ✓ (press to switch off)") : L("غير متاح (اضغط لجعله متاحاً)", "Unavailable (press to switch on)")}
        </button>
      </div>
    </div>
  );

  return (
    <div>
      <Steps
        steps={[
          L("اختيار السائق من القائمة (أو الضغط على دائرته في الخريطة).", "Choose a driver in the list (or click the driver's circle on the map)."),
          L("الضغط على أي مكان في الخريطة: ينتقل السائق إليه. يمكن أيضاً سحب دائرة السائق.", "Click anywhere on the map: the driver moves there. The driver's circle can also be dragged."),
          L("زر «متاح / غير متاح» يحدد هل تصل العروض إلى السائق.", "The «Available / Unavailable» button decides whether the driver gets offers."),
        ]}
        note={m ? L(`يُعرض الطلب على السائق المتاح إذا كان ضمن ${m.rules.radiusKm} كم من المطبخ.`, `An available driver gets an order when within ${m.rules.radiusKm} km of the kitchen.`) : undefined}
      />
      <div className="tl-split">
        <aside className="tl-side">
          {selected ? (
            <div className="tl-hint">{L(`السائق المختار: ${selected.name}. يُرجى الضغط على الخريطة لنقله.`, `Chosen driver: ${selected.name}. Click the map to move the driver.`)}</div>
          ) : (
            <div className="tl-hint">{L("يُرجى اختيار سائق أولاً.", "Choose a driver first.")}</div>
          )}
          <div className="tl-drivers" aria-label={L("السائقون", "drivers")}>
            {drivers.length === 0 ? <div className="tl-pad tl-muted">{m ? L("لا يوجد سائقون.", "No drivers.") : "…"}</div> : null}
            {drivers.map(row)}
          </div>
          <div className="tl-legend">
            <span>
              <i className="tl-dot available" />
              {L("متاح", "available")}
            </span>
            <span>
              <i className="tl-dot unavailable" />
              {L("غير متاح", "unavailable")}
            </span>
            <span>
              <i className="tl-dot stale" />
              {L("موقع قديم", "old location")}
            </span>
            <span>
              <i className="tl-dot busy" />
              {L("مشغول", "busy")}
            </span>
            <span>
              <i className="tl-dot cook" />
              {L("مطبخ", "kitchen")}
            </span>
          </div>
          {selected ? (
            <More label={L(`خيارات إضافية للسائق ${selected.name}`, `More options for ${selected.name}`)}>
              <div className="tl-row">
                <button type="button" className="tl-btn sm" disabled={!selected.position} onClick={() => act(selected.id, { action: "ping" }, "ping")}>
                  {L("تحديث الموقع الآن", "Refresh the location now")}
                </button>
                <button type="button" className="tl-btn sm warn" disabled={!selected.position} onClick={() => act(selected.id, { action: "stale" }, "make stale")}>
                  {L("جعل الموقع قديماً", "Make the location old")}
                </button>
                <button type="button" className="tl-btn sm" onClick={() => act(selected.id, { action: "logout", loggedOut: !selected.loggedOutAt }, selected.loggedOutAt ? "log in" : "log out")}>
                  {selected.loggedOutAt ? L("إلغاء تسجيل الخروج", "Undo the logout") : L("تسجيل خروج السائق", "Log the driver out")}
                </button>
                {selected.hold ? (
                  <button type="button" className="tl-btn sm" onClick={() => act(selected.id, { action: "hold", on: false }, "release")}>
                    {L("السماح لهاتف السائق بتحريكه", "Let the driver's phone move the driver")}
                  </button>
                ) : null}
              </div>
              <p className="tl-muted" style={{ marginTop: 8, fontSize: 13 }}>
                {L("الموقع القديم = لم يرسل هاتف السائق موقعه منذ مدة، فلا تصله العروض.", "Old location = the driver's phone has not sent a place for a while, so no offers arrive.")}
              </p>
            </More>
          ) : null}
        </aside>
        <section className="tl-mapcol">
          <MapView cooks={viewCooks} drivers={viewDrivers} customer={null} selectedCookId={null} selectedDriverId={driverId} radiusKm={null} draggable onDriverDrop={place} onMapClick={(p) => driverId && place(driverId, p)} onDriverClick={(id) => setDriverId(id)} fitKey={`all|${m ? 1 : 0}`} />
        </section>
      </div>
    </div>
  );
}
