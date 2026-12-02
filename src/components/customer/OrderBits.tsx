// Server-safe pieces of the order screens (D3 07, 4-1, 4-2, 4-5, 4-7): status chip, the order
// card of the list, the progress strip and the vertical timeline with times.
import Link from "next/link";
import { Icon } from "@/components/icons";
import { Avatar, Money } from "@/components/ui";
import { STATUS_CHIP, type OrderStatusKey } from "@/domain/statuses";
import type { TFunction } from "@/i18n/config";
import { fmtDate, fmtDateTime, fmtHhmm } from "@/lib/time";
import type { CustomerOrderView, OrderView } from "@/server/services/orders";

type L = "ar" | "en";

export function StatusChip({ o, t }: { o: OrderView; t: TFunction }) {
  if (o.paymentPending) return <span className="chip am">{t("status.awaitingPayment")}</span>;
  if (o.status === "pending") return <span className="chip ye">{t("cust.orders.awaitingCook")}</span>;
  return <span className={`chip ${STATUS_CHIP[o.status as OrderStatusKey]}`}>{t(`status.${o.status}`)}</span>;
}

/** "#1068 · فوري · توصيل" or "#1063 · الأحد 18 أكتوبر · 12:00–2:00 م · توصيل". */
export function orderSub(o: OrderView, t: TFunction, locale: L): string {
  const when = o.displayType === "instant" ? t("common.instant") : `${t("common.scheduled")} · ${fmtDate(o.scheduledDate ?? "", locale)}${o.windowStart ? ` · ${fmtHhmm(o.windowStart, locale)}–${fmtHhmm(o.windowEnd ?? o.windowStart, locale)}` : ""}`;
  return `#${o.id} · ${when} · ${o.fulfillmentType === "pickup" ? t("common.pickup") : t("common.delivery")}`;
}

export function itemsLine(o: OrderView, locale: L): string {
  return o.items.map((i) => `${i.name} × ${i.quantity}`).join(locale === "ar" ? "، " : ", ");
}

export function cookTitle(o: OrderView): string {
  return o.purchase ? `${o.purchase.packageName} · ${o.cook.kitchenName}` : o.cook.kitchenName;
}

const STEPS_DELIVERY: OrderStatusKey[] = ["pending", "preparing", "ready", "on_the_way", "delivered"];
const STEPS_PICKUP: OrderStatusKey[] = ["pending", "preparing", "ready", "delivered"];

export function Progress({ o, t }: { o: OrderView; t: TFunction }) {
  const steps = o.fulfillmentType === "pickup" ? STEPS_PICKUP : STEPS_DELIVERY;
  const idx = steps.indexOf(o.status as OrderStatusKey);
  const final = o.status === "rejected" || o.status === "cancelled";
  const pct = final ? 0 : Math.round(((idx + 0.6) / steps.length) * 100);
  return (
    <>
      <div className="prog" style={{ marginTop: 12 }}>
        <i style={{ width: `${pct}%`, background: final ? "#D5DAD4" : undefined }} />
      </div>
      <div className="steps">
        {steps.map((s, i) => {
          const label = s === "ready" && o.fulfillmentType === "pickup" ? t("cust.orders.stepReadyPickup") : s === "delivered" && o.fulfillmentType === "pickup" ? t("cust.orders.stepPickedUp") : t(`cust.orders.step.${s}`);
          return i === idx ? <b key={s}>{label}</b> : <span key={s}>{label}</span>;
        })}
      </div>
    </>
  );
}

export function Timeline({ o, t, locale }: { o: OrderView; t: TFunction; locale: L }) {
  const events: { label: string; at: Date | null; square?: boolean }[] = [
    { label: t("cust.orders.ev.placed"), at: o.placedAt },
    { label: t("cust.orders.ev.accepted"), at: o.acceptedAt },
    { label: t("cust.orders.ev.ready"), at: o.readyAt },
  ];
  if (o.fulfillmentType === "delivery") events.push({ label: t("cust.orders.ev.pickedUp"), at: o.pickedUpAt });
  events.push({ label: o.fulfillmentType === "pickup" ? t("cust.orders.ev.collected") : t("cust.orders.ev.delivered"), at: o.deliveredAt, square: true });
  if (o.cancelledAt) events.push({ label: o.status === "rejected" ? t("cust.orders.ev.rejected") : t("cust.orders.ev.cancelled"), at: o.cancelledAt, square: true });
  const shown = events.filter((e) => e.at || (!o.cancelledAt && e.label !== ""));
  return (
    <div className="glass" style={{ padding: "12px 16px", marginTop: 10 }}>
      {shown.map((e, i) => (
        <div key={i} className="row" style={{ alignItems: "flex-start", gap: 12, opacity: e.at ? 1 : 0.45 }}>
          <div className="tl">
            <i className={e.square ? "sq" : ""} style={e.at ? undefined : { borderColor: "#B9C1BA" }} />
            {i < shown.length - 1 ? <s style={{ height: 26 }} /> : null}
          </div>
          <div style={{ paddingTop: 2 }}>
            <div className="sm" style={{ fontWeight: 600 }}>
              {e.label}
            </div>
            <div className="xs muted">{e.at ? fmtDateTime(e.at, locale) : "—"}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function OrderCard({ o, t, locale, payHref }: { o: CustomerOrderView; t: TFunction; locale: L; payHref?: string | null }) {
  return (
    <div className="glass" style={{ padding: "14px 16px", marginBottom: 10 }} data-order={o.id}>
      <Link href={`/orders/${o.id}`} className="row" style={{ textDecoration: "none" }}>
        {o.cook.logoUrl ? <img loading="lazy" decoding="async" className="logo" src={o.cook.logoUrl} width={44} height={44} alt="" style={{ width: 44, height: 44, borderRadius: 12 }} /> : <Avatar name={o.cook.kitchenName} size={44} />}
        <div className="sp" style={{ minWidth: 0 }}>
          <b style={{ fontSize: 17 }}>{cookTitle(o)}</b>
          <div className="xs muted">{orderSub(o, t, locale)}</div>
        </div>
        <StatusChip o={o} t={t} />
      </Link>
      <div className="row sm" style={{ marginTop: 10 }}>
        <span className="sp">{itemsLine(o, locale)}</span>
        {o.orderType === "package" || o.purchase ? <b>{o.purchase ? `${t("cust.orders.fromPackageShort")} · ${t("common.packageNo", { id: o.purchase.id })}` : t("cust.orders.fromPackageShort")}</b> : <b><Money value={o.totalAmount} locale={locale} className="" /></b>}
      </div>
      {o.status === "on_the_way" && o.driver ? (
        <>
          <Progress o={o} t={t} />
          {o.deliveryPin ? (
            <div className="pinc" style={{ marginTop: 12 }}>
              <div className="sp">
                <b>{t("common.pin")}</b>
                <div className="xs" style={{ color: "#4F4710" }}>
                  {t("cust.orders.pinDriverHint")}
                </div>
              </div>
              <span className="code">{o.deliveryPin}</span>
            </div>
          ) : null}
          <div className="row xs muted" style={{ marginTop: 6, gap: 6 }}>
            <Icon name="car" />
            <span className="sp">{t("cust.orders.driverLine", { name: o.driver.fullName })}</span>
          </div>
        </>
      ) : null}
      {o.awaitingDriver && o.status !== "on_the_way" ? (
        <div className="row xs muted" style={{ marginTop: 6, gap: 6 }}>
          <span className="chip bl">{t("status.awaitingDriver")}</span>
        </div>
      ) : null}
      {o.paymentPending && payHref ? (
        <Link href={payHref} className="btn g w" style={{ marginTop: 10 }}>
          <Icon name="card" /> {t("cust.orders.completePayment")}
        </Link>
      ) : null}
      {o.canRate ? (
        <Link href={`/orders/${o.id}/rate`} className="btn g w" style={{ marginTop: 10 }}>
          <Icon name="star" /> {!o.driver ? t("cust.orders.rateCook") : o.cookRated ? t("cust.orders.rateDriver") : o.driverRated ? t("cust.orders.rateCook") : t("cust.orders.rateBoth")}
        </Link>
      ) : null}
    </div>
  );
}
