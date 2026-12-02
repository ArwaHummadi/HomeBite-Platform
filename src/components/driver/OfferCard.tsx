"use client";
// One instant offer (D2 I.5 step 8, D3 14 "عرض فوري جديد"): pickup at the cook, drop-off district,
// the fee the driver earns, a countdown ring to the offer's expiry, and accept / reject. Accept is
// atomic on the server: when another driver was first the card says so (offer_taken).
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { respondOfferAction } from "@/app/driver/actions";
import { Sheet } from "@/components/customer/Overlay";
import { Icon } from "@/components/icons";
import { useLocale, useT } from "@/i18n/client";
import { fmtAmount } from "@/lib/money";
import { fmtDate, fmtHhmm } from "@/lib/time";

export interface OfferPlain {
  offerId: number;
  orderId: number;
  offeredAt: string;
  expiresAt: string;
  orderType: "instant" | "scheduled" | "package";
  scheduledDate: string | null;
  windowStart: string | null;
  windowEnd: string | null;
  deliveryFee: number;
  itemsCount: number;
  paymentMethod: "card" | "cash" | null;
  cookName: string;
  cookDistrict: string;
  customerDistrict: string | null;
  distanceKm: number | null;
  distanceToCookKm: number | null;
}

function mmss(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export default function OfferCard({ offer }: { offer: OfferPlain }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  // The clock is read only in the browser, after the first paint: the server and the first browser render
  // both show the full countdown, so the two never differ.
  const [now, setNow] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [taken, setTaken] = useState(false);
  const [confirmReject, setConfirmReject] = useState(false);

  const expires = new Date(offer.expiresAt).getTime();
  const offered = new Date(offer.offeredAt).getTime();
  const total = Math.max(1000, expires - offered);
  const left = Math.max(0, now === null ? total : expires - now);
  const pct = Math.round((left / total) * 100);
  const expired = left <= 0 && !taken;

  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (!expired) return;
    const id = setTimeout(() => router.refresh(), 1500); // the expired card leaves the list
    return () => clearTimeout(id);
  }, [expired, router]);

  // Once another driver took the order the buttons give way to the message, then the card leaves the list
  useEffect(() => {
    if (!taken) return;
    const id = setTimeout(() => router.refresh(), 2000);
    return () => clearTimeout(id);
  }, [taken, router]);

  const respond = (accept: boolean) => {
    setError(null);
    setConfirmReject(false);
    start(async () => {
      const r = await respondOfferAction({ offerId: offer.offerId, accept });
      if (!r.ok && r.error === "offer_taken") setTaken(true);
      else if (!r.ok) setError(r.error === "offer_taken" ? t("err.offer_taken") : r.error === "invalid_state" ? t("drv.offers.expired") : r.error === "driver_busy" ? t("err.driver_busy") : r.error === "driver_unavailable" ? t("err.driver_unavailable") : t("common.error.generic"));
      else if (!accept) router.refresh();
    });
  };

  const scheduled = offer.orderType !== "instant" && offer.scheduledDate && offer.windowStart && offer.windowEnd;
  return (
    <div className="glass" style={{ padding: "14px 16px", background: "linear-gradient(140deg,#B6DDB2,#D3EA9E)", border: 0, borderRadius: 26, marginBottom: 10 }} data-test="offer" data-offer-id={offer.offerId}>
      <div className="row">
        <span className="chip wh">{t("drv.offers.new")}</span>
        {offer.paymentMethod === "cash" ? (
          <span className="chip wh">
            <Icon name="cash" /> {t("drv.offers.cashCollect")}
          </span>
        ) : null}
        <span className="sp" />
        <div className="ring" style={{ width: 56, height: 56, background: `conic-gradient(var(--ink) 0 ${pct}%, rgba(255,255,255,.75) ${pct}% 100%)` }} aria-label={t("drv.offers.timeLeft")}>
          <span className="n" style={{ width: 42, height: 42, fontSize: 13.5 }}>
            {mmss(left)}
          </span>
        </div>
      </div>
      <div className="row" style={{ marginTop: 8, alignItems: "flex-start" }}>
        <div className="tl">
          <i />
          <s />
          <i className="sq" />
        </div>
        <div className="sp" style={{ minWidth: 0 }}>
          <div className="xs" style={{ color: "#2C3A2F" }}>
            {t("drv.offers.pickup")} · {offer.distanceToCookKm !== null ? t("drv.offers.away", { km: offer.distanceToCookKm }) : t("drv.offers.noPosition")}
          </div>
          <b style={{ fontSize: 17 }}>
            {offer.cookName} · {offer.cookDistrict}
          </b>
          <div className="xs" style={{ color: "#2C3A2F", marginTop: 8 }}>
            {t("drv.offers.dropoff")}
            {offer.distanceKm !== null ? ` · ${t("drv.offers.distance", { km: offer.distanceKm })}` : ""}
          </div>
          <b style={{ fontSize: 17 }}>{offer.customerDistrict ?? t("common.delivery")}</b>
        </div>
        <div style={{ textAlign: "center" }}>
          <div className="xs">{t("drv.offers.earn")}</div>
          <b className="n" style={{ fontSize: 32, lineHeight: 1.1, display: "block" }}>
            {fmtAmount(offer.deliveryFee)}
          </b>
          <div className="xs">{t("common.sar")}</div>
        </div>
      </div>
      <div className="xs" style={{ color: "#2C3A2F", marginTop: 8 }}>
        {t("drv.offers.items", { n: offer.itemsCount })} · {offer.paymentMethod === "cash" ? t("drv.offers.cashCollect") : t("drv.offers.paidByCard")}
        {scheduled ? ` · ${fmtDate(offer.scheduledDate!, locale)} ${fmtHhmm(offer.windowStart!, locale)}–${fmtHhmm(offer.windowEnd!, locale)}` : ""}
      </div>
      {error ? (
        <div className="form-err" role="alert" style={{ marginTop: 10, marginBottom: 0 }}>
          {error}
        </div>
      ) : null}
      {taken ? (
        <div className="alert ye" style={{ marginTop: 10 }} role="status" data-test="offer-taken">
          <Icon name="info" />
          <span>{t("drv.offers.takenByOther")}</span>
        </div>
      ) : expired ? (
        <div className="alert ye" style={{ marginTop: 10 }}>
          <Icon name="clock" />
          <span>{t("drv.offers.expired")}</span>
        </div>
      ) : (
        <div className="row" style={{ marginTop: 12, gap: 8 }}>
          <button type="button" className="btn l" style={{ flex: 1 }} disabled={pending} onClick={() => setConfirmReject(true)}>
            {t("drv.offers.reject")}
          </button>
          <button type="button" className="btn" style={{ flex: 2 }} disabled={pending} onClick={() => respond(true)}>
            {pending ? t("common.loading") : t("drv.offers.accept")}
          </button>
        </div>
      )}
      {confirmReject ? (
        <Sheet onClose={() => setConfirmReject(false)}>
          <div className="errs" style={{ paddingBottom: 10 }}>
            <b className="errt">{t("drv.offers.rejectTitle")}</b>
            <p className="errm">{t("drv.offers.rejectText")}</p>
            <button type="button" className="btn red w lg" disabled={pending} onClick={() => respond(false)} data-testid="reject-confirm">
              {t("drv.offers.rejectYes")}
            </button>
            <button type="button" className="btn soft w lg" style={{ marginTop: 8 }} onClick={() => setConfirmReject(false)}>
              {t("common.cancel")}
            </button>
          </div>
        </Sheet>
      ) : null}
    </div>
  );
}
