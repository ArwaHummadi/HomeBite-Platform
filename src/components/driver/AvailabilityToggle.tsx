"use client";
// Availability switch of the driver's home (D2 I.7 "Toggle Availability", D3 14 header). Optimistic:
// the switch flips at once and comes back if the action fails. Both outcomes are said in a toast:
// what the new state means, or why it did not change. After a change the
// location sender of the page (DriverRuntime) asks the server again whether to send.
import { useEffect, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { setAvailabilityAction } from "@/app/driver/actions";
import { useNotice } from "@/components/Notice";
import { Sheet } from "@/components/customer/Overlay";
import { Toggle } from "@/components/ui";
import { useT } from "@/i18n/client";
import { useDriverRuntime } from "./DriverRuntime";

export default function AvailabilityToggle({ initial, pendingOffers = 0 }: { initial: boolean; pendingOffers?: number }) {
  const t = useT();
  const notice = useNotice();
  const runtime = useDriverRuntime();
  const [on, setOn] = useState(initial);
  const [pending, start] = useTransition();
  const [confirmOff, setConfirmOff] = useState(false);
  useEffect(() => setOn(initial), [initial]);

  // Turning the status off withdraws the pending offers, so it asks first when there are some
  const ask = () => {
    if (on && pendingOffers > 0) setConfirmOff(true);
    else flip();
  };

  const flip = () => {
    setConfirmOff(false);
    const next = !on;
    setOn(next);
    start(async () => {
      let ok = false;
      try {
        ok = (await setAvailabilityAction(next)).ok;
      } catch (e) {
        unstable_rethrow(e); // an ended session still goes to the login page
        ok = false;
      }
      if (ok) {
        runtime?.recheck();
        notice.ok(t(next ? "drv.home.nowAvailable" : "drv.home.nowUnavailable"));
      } else {
        setOn(!next);
        notice.error(t("drv.home.toggleFailed"));
      }
    });
  };

  return (
    <div className="glass row" style={{ padding: "7px 12px", borderRadius: 999, gap: 8 }} data-test="availability" data-on={on ? "1" : "0"}>
      <b className="sm" style={{ color: on ? "var(--ink)" : "var(--muted)" }}>{on ? t("drv.home.available") : t("drv.home.unavailable")}</b>
      <Toggle on={on} onClick={ask} disabled={pending} label={t("drv.home.toggleLabel")} />
      {confirmOff ? (
        <Sheet onClose={() => setConfirmOff(false)}>
          <div className="errs" style={{ paddingBottom: 10 }}>
            <b className="errt">{t("drv.home.offConfirmTitle")}</b>
            <p className="errm">{t("drv.home.offConfirmText", { n: pendingOffers })}</p>
            <button type="button" className="btn red w lg" onClick={flip} data-testid="availability-off-confirm">
              {t("drv.home.offConfirmYes")}
            </button>
            <button type="button" className="btn soft w lg" style={{ marginTop: 8 }} onClick={() => setConfirmOff(false)}>
              {t("common.cancel")}
            </button>
          </div>
        </Sheet>
      ) : null}
    </div>
  );
}
