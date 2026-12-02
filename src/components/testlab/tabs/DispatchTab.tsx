"use client";
// Offering one order to drivers: where the order stands in plain words, the drivers who have the
// offer now (answer for them), one button to send the next offers without waiting, and who would
// get the order next and why not the others.
import type { DispatchView } from "@/server/testlab/dispatch";
import { fmtIn, useLab, useNow, usePoll } from "../LabContext";
import OrderPicker from "../OrderPicker";
import NextWave from "../NextWave";
import { More, Steps, useL, useNames } from "../kit";
import { RESPONSE_CHIP } from "../texts";

const POLL_MS = 2000;

export default function DispatchTab() {
  const { orderId, setOrderId, driverId, setDriverId, api, setTab } = useLab();
  const L = useL();
  const names = useNames();
  const { data, serverOffsetMs } = usePoll<{ dispatch: DispatchView }>(orderId ? `/api/testlab/orders/${orderId}/dispatch` : null, POLL_MS);
  const now = useNow(serverOffsetMs);
  const v = data?.dispatch ?? null;
  const o = v?.order ?? null;

  const run = (action: string) => orderId && void api(`/api/testlab/orders/${orderId}/dispatch`, { body: { action }, label: action });
  const offer = (id: number, action: string, who: string) => void api(`/api/testlab/offers/${id}`, { body: { action }, label: `${action} offer #${id}${who ? ` as ${who}` : ""}` });

  const live = (v?.offers ?? []).filter((x) => x.response === "pending" && Date.parse(x.expiresAt) > now);
  const past = (v?.offers ?? []).filter((x) => !live.includes(x));
  const canSend = !!o && (o.dispatchable || o.dispatchState === "waving" || o.dispatchState === "cooldown");

  return (
    <div>
      <Steps
        steps={[
          L("اختيار طلب توصيل من القائمة.", "Choose a delivery order from the list."),
          L("السائقون الذين وصلهم العرض يظهرون أدناه: يمكن القبول أو الرفض بدل السائق.", "The drivers who have the offer appear below: accept or reject for the driver."),
          L("«إرسال العرض التالي الآن» يعرض الطلب على السائقين التاليين دون انتظار المهلة.", "«Send the next offer now» offers the order to the next drivers without waiting."),
        ]}
      />
      <div className="tl-card">
        <OrderPicker value={orderId} onChange={setOrderId} />
      </div>

      {o && v ? (
        <>
          <div className="tl-card">
            <h2>
              {L("الطلب", "Order")} <span className="n">#{o.id}</span> · {o.cook} ← {o.customer}
            </h2>
            <div className="tl-row">
              <span className="tl-chip blue">{names.order(o.status)}</span>
              <span className="tl-chip">{names.fulfillment(o.fulfillmentType)}</span>
              {o.driver ? (
                <span className="tl-chip green">
                  {L("السائق", "Driver")}: {o.driver.name}
                </span>
              ) : (
                <span className="tl-chip amber">{names.dispatch(o.dispatchState)}</span>
              )}
              {o.cooldownEndsAt && !o.driver ? (
                <span className="tl-muted">
                  {L("يُعاد العرض بعد", "offered again in")} <b className="n">{fmtIn(Date.parse(o.cooldownEndsAt) - now)}</b>
                </span>
              ) : null}
            </div>
            {o.driver ? (
              <div className="tl-notice" style={{ marginTop: 12 }}>
                {L(`قبِل السائق ${o.driver.name} الطلب.`, `${o.driver.name} accepted the order.`)}
              </div>
            ) : o.fulfillmentType !== "delivery" ? (
              <p className="tl-muted" style={{ marginTop: 10 }}>
                {L("هذا طلب استلام من المطبخ؛ لا يحتاج إلى سائق.", "This is a pickup order; it needs no driver.")}
              </p>
            ) : (
              <>
                <div className="tl-row" style={{ marginTop: 12 }}>
                  <button type="button" className="tl-btn go" disabled={!canSend} onClick={() => run("next_wave")}>
                    {L("إرسال العرض التالي الآن", "Send the next offer now")}
                  </button>
                </div>
                {!o.dispatchable && o.dispatchState !== "waving" && o.dispatchState !== "cooldown" ? (
                  <p className="tl-muted" style={{ marginTop: 8 }}>
                    {o.status === "pending"
                      ? L("لم تقبل الأسرة الطلب بعد؛ يبدأ العرض على السائقين بعد قبولها.", "The cook has not accepted yet; offers start after the cook accepts.")
                      : L("لا يُعرض هذا الطلب على السائقين الآن. الطلب المجدول وطلب الباقة يُعرضان بعد ضغط الأسرة على «جاهز».", "This order is not being offered now. Scheduled and package orders are offered after the cook presses «Ready».")}
                  </p>
                ) : null}
                <More>
                  <div className="tl-row">
                    <button type="button" className="tl-btn sm warn" disabled={!live.length} onClick={() => run("expire_offers")}>
                      {L("إنهاء مهلة العروض الحالية", "End the current offers' time")}
                    </button>
                    <button type="button" className="tl-btn sm" disabled={o.dispatchState !== "cooldown"} onClick={() => run("end_cooldown")}>
                      {L("إنهاء الاستراحة", "End the pause")}
                    </button>
                    <button type="button" className="tl-btn sm bad" disabled={o.dispatchState !== "waving" && o.dispatchState !== "cooldown"} onClick={() => run("stop")}>
                      {L("إيقاف العرض على السائقين", "Stop offering")}
                    </button>
                  </div>
                </More>
              </>
            )}
          </div>

          {!o.driver && o.fulfillmentType === "delivery" ? (
            <div className="tl-card">
              <h2>{L("السائقون الذين لديهم العرض الآن", "Drivers who have the offer now")}</h2>
              {live.length === 0 ? <p className="tl-empty">{L("لا يوجد عرض مفتوح الآن.", "No open offer now.")}</p> : null}
              {live.map((x) => (
                <div className="tl-row" key={x.id} style={{ padding: "8px 0", borderBottom: "1px solid #EDF1EB" }}>
                  <b>{x.driverName}</b>
                  {x.distanceKm !== null ? <span className="tl-chip n">{x.distanceKm} km</span> : null}
                  <span className="tl-muted">
                    {L("تنتهي المهلة بعد", "time left")} <b className="n">{fmtIn(Date.parse(x.expiresAt) - now)}</b>
                  </span>
                  <span style={{ flex: 1 }} />
                  <button type="button" className="tl-btn sm go" onClick={() => offer(x.id, "accept", x.driverName)}>
                    {L("قبول بدل السائق", "Accept for the driver")}
                  </button>
                  <button type="button" className="tl-btn sm bad" onClick={() => offer(x.id, "reject", x.driverName)}>
                    {L("رفض بدل السائق", "Reject for the driver")}
                  </button>
                </div>
              ))}
            </div>
          ) : null}

          {!o.driver && o.fulfillmentType === "delivery" ? (
            <div className="tl-card">
              <h2>{L("من يصله العرض التالي؟", "Who gets the next offer?")}</h2>
              <NextWave preview={v.preview} selectedDriverId={driverId} onSelect={setDriverId} />
              <p className="tl-muted" style={{ marginTop: 10 }}>
                {L("لتغيير النتيجة: نقل السائق أو جعله متاحاً من «السائقون على الخريطة».", "To change the result: move a driver or make the driver available in «Drivers on the map».")}{" "}
                <button type="button" className="tl-btn sm" onClick={() => setTab("map")}>
                  {L("فتح الخريطة", "Open the map")}
                </button>
              </p>
            </div>
          ) : null}

          {past.length ? (
            <div className="tl-card">
              <h2>{L("العروض السابقة", "Earlier offers")}</h2>
              {past.map((x) => (
                <div className="tl-row" key={x.id} style={{ padding: "4px 0" }}>
                  <span>{x.driverName}</span>
                  <span className={`tl-chip ${RESPONSE_CHIP[x.response] === "grey" ? "" : (RESPONSE_CHIP[x.response] ?? "")}`}>{x.response === "pending" ? names.offer("expired") : names.offer(x.response)}</span>
                </div>
              ))}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
