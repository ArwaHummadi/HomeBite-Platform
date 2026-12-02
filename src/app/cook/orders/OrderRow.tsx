// Server-rendered pieces of the cook's order list (D3 10): the expandable row head, the detail block
// (`.odet` with the `.og` grid, items, notes) and the actions allowed in each status.
import Link from "next/link";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import { ConfirmSubmit, SubmitBtn } from "@/components/FormBits";
import Expandable from "@/components/cook/Expandable";
import PinEntry from "@/components/cook/PinEntry";
import { Icon } from "@/components/icons";
import { Chip, Field, Hidden, Input, Money, Stars } from "@/components/ui";
import type { Locale, TFunction } from "@/i18n/config";
import { fmtAmount } from "@/lib/money";
import { fmtDate, fmtDateTime, fmtHhmm } from "@/lib/time";
import type { OrderView } from "@/server/services/orders";
import { fmtWindow, itemsSummary, mapsHref, orderWhen, StatusChip, TypeChip } from "../_shared/bits";
import { acceptAction, pickupPinAction, readyAction, rejectAction } from "./actions";

export interface OrderRowCtx {
  t: TFunction;
  locale: Locale;
  texts: Record<string, string>;
  pinLength: number;
}

function paymentLine(o: OrderView, t: TFunction): { main: string; sub: string } {
  if (o.orderType === "package") {
    // A package day switched to delivery pays its own delivery fee by card
    if (o.deliveryFeeDue) return { main: t("cook.orders.prepaid"), sub: t("cook.day.feeDue") };
    if (o.payment && o.payment.status === "paid" && o.fulfillmentType === "delivery") return { main: t("cook.orders.prepaid"), sub: t("cook.day.feePaid") };
    return { main: t("cook.orders.prepaid"), sub: t("cook.orders.inPackagePrice") };
  }
  if (!o.payment) return { main: "—", sub: "" };
  const method = t(o.payment.method === "card" ? "common.card" : "common.cash");
  if (o.payment.method === "cash") return { main: method, sub: o.status === "delivered" ? t("common.paid") : t("cook.orders.cashOnDelivery") };
  return { main: method, sub: o.payment.status === "pending" || o.payment.status === "failed" ? t("common.unpaid") : t("common.paid") };
}

/** A package order shows this instead of a price: the meal value stored on it was never paid on its own. */
function packageLabel(o: OrderView, t: TFunction): string {
  return o.purchase ? `${t("cook.orders.fromPackageShort")} · ${t("common.packageNo", { id: o.purchase.id })}` : t("cook.orders.fromPackageShort");
}

/** Accept + reject pair (head of a new order, and the dashboard). */
export function AcceptReject({ o, ctx, withReason = false }: { o: OrderView; ctx: OrderRowCtx; withReason?: boolean }) {
  const { t, texts } = ctx;
  return (
    <div className="row" style={{ gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
      <ActionForm action={rejectAction} texts={texts} feedback="toast" className={withReason ? "stack" : undefined} style={withReason ? { minWidth: 260 } : undefined}>
        <Hidden name="orderId" value={o.id} />
        {withReason ? (
          <Field label={t("cook.orders.rejectReason")}>
            <Input name="reason" maxLength={300} placeholder={t("cook.orders.rejectReasonHint")} />
            <FieldErr name="reason" />
          </Field>
        ) : null}
        <ConfirmSubmit sheet={false} className="btn soft sm" confirmClassName="btn red sm" label={t("cook.orders.reject")} confirmLabel={t("cook.orders.rejectConfirm")} cancelLabel={t("common.cancel")} message={withReason ? t("cook.orders.rejectWarning") : undefined} />
      </ActionForm>
      <ActionForm action={acceptAction} texts={texts} feedback="toast">
        <Hidden name="orderId" value={o.id} />
        <SubmitBtn className="btn sm" pendingText={t("common.loading")}>
          <Icon name="check" /> {t("cook.orders.accept")}
        </SubmitBtn>
      </ActionForm>
    </div>
  );
}

/** Actions of the detail block by status (D2 I.5 steps 7-11). */
export function OrderActions({ o, ctx }: { o: OrderView; ctx: OrderRowCtx }) {
  const { t, texts, pinLength } = ctx;
  return (
    <div className="row" style={{ gap: 10, flexWrap: "wrap", alignItems: "flex-start" }}>
      <Link className="btn l sm" href={`/cook/chats/${o.customerId}`}>
        <Icon name="chat" /> {t("cook.orders.chatCustomer")}
      </Link>
      <Link className="btn l sm" href={`/cook/orders/${o.id}`}>
        <Icon name="receipt" /> {t("cook.orders.openPage")}
      </Link>
      <span className="sp" />
      {o.status === "pending" ? <AcceptReject o={o} ctx={ctx} withReason /> : null}
      {o.status === "preparing" ? (
        <ActionForm action={readyAction} texts={texts} feedback="toast">
          <Hidden name="orderId" value={o.id} />
          <SubmitBtn className="btn sm" pendingText={t("common.loading")}>
            <Icon name="check" /> {t("cook.orders.ready")}
          </SubmitBtn>
        </ActionForm>
      ) : null}
      {o.status === "ready" && o.fulfillmentType === "pickup" ? (
        <ActionForm action={pickupPinAction} texts={texts} feedback="toast" className="card p" style={{ background: "#F7F9F6" }}>
          <Hidden name="orderId" value={o.id} />
          <div className="sec" style={{ marginTop: 0 }}>{t("cook.orders.pinTitle")}</div>
          <PinEntry length={pinLength} />
          <FieldErr name="pin" />
          <SubmitBtn className="btn sm mt" pendingText={t("common.loading")}>
            <Icon name="check" /> {t("cook.orders.confirmPickup")}
          </SubmitBtn>
        </ActionForm>
      ) : null}
      {o.status === "ready" && o.fulfillmentType === "delivery" ? (
        o.deliveryFeeDue ? (
          <Chip tone="am" icon="card">
            {t("cook.day.feeDue")}
          </Chip>
        ) : (
          <Chip tone={o.driver ? "bl" : "am"} icon={o.driver ? "car" : "clock"}>
            {o.driver ? t("cook.orders.waitingDriverPickup", { name: o.driver.fullName }) : t("status.awaitingDriver")}
          </Chip>
        )
      ) : null}
    </div>
  );
}

/** The `.odet` content: customer, address, time, payment, driver, items, notes and actions. */
export function OrderDetail({ o, ctx }: { o: OrderView; ctx: OrderRowCtx }) {
  const { t, locale } = ctx;
  const pay = paymentLine(o, t);
  const isPackage = o.orderType === "package";
  const city = locale === "ar" ? o.address?.cityName.ar : o.address?.cityName.en;
  return (
    <>
      <div className="og">
        <div>
          <small>{t("common.customer")}</small>
          <b>{o.customer.fullName}</b>
          {o.customer.phone ? (
            <span className="n" style={{ direction: "ltr" }}>
              <a className="link" href={`tel:${o.customer.phone}`}>
                {o.customer.phone}
              </a>
            </span>
          ) : null}
        </div>
        <div>
          <small>{o.fulfillmentType === "delivery" ? t("common.address") : t("cook.orders.fulfillment")}</small>
          {o.address ? (
            <>
              <b>
                {o.address.district}، {city}
              </b>
              <span>
                {o.address.streetDetails}
                {o.distanceKm !== null ? ` · ${t("cook.orders.distance", { km: fmtAmount(o.distanceKm).replace(/\.00$/, "") })}` : ""}
              </span>
              <a className="link sm" href={mapsHref(o.address)} target="_blank" rel="noreferrer">
                <Icon name="map" /> {t("common.openInMaps")}
              </a>
            </>
          ) : (
            <>
              <b>{t("common.pickup")}</b>
              <span>{t("cook.orders.pickupHint")}</span>
            </>
          )}
        </div>
        <div>
          <small>{o.scheduledDate ? t("cook.orders.deliveryTime") : t("cook.orders.placedAt")}</small>
          {o.scheduledDate ? (
            <>
              <b>{fmtWindow(o.windowStart, o.windowEnd, locale)}</b>
              <span>
                {fmtDate(o.scheduledDate, locale)}
                {o.windowStart ? ` · ${t("cook.orders.readyBefore", { time: fmtHhmm(o.windowStart, locale) })}` : ""}
              </span>
            </>
          ) : (
            <>
              <b>{fmtDateTime(o.placedAt, locale)}</b>
              <span>{t("cook.orders.instantHint")}</span>
            </>
          )}
        </div>
        <div>
          <small>{t("cook.orders.type")}</small>
          <b>{t(o.displayType === "instant" ? "common.instant" : "common.scheduled")}</b>
          {o.purchase ? <span>{t("common.fromPackage", { name: o.purchase.packageName, n: o.purchase.totalMeals - o.purchase.remainingMeals, total: o.purchase.totalMeals })}</span> : <span>{t(o.fulfillmentType === "delivery" ? "common.delivery" : "common.pickup")}</span>}
        </div>
        <div>
          <small>{t("cook.orders.payment")}</small>
          <b>{pay.main}</b>
          <span>{pay.sub}</span>
        </div>
        <div>
          <small>{t("common.driver")}</small>
          {o.fulfillmentType === "pickup" ? (
            <b>{t("cook.orders.noDriverNeeded")}</b>
          ) : o.driver ? (
            <>
              <b>{o.driver.fullName}</b>
              <span>
                {o.driver.phone ? (
                  <a className="link n" href={`tel:${o.driver.phone}`}>
                    {o.driver.phone}
                  </a>
                ) : null}
                {o.driver.plateNumber ? ` · ${o.driver.plateNumber}` : ""}
              </span>
            </>
          ) : (
            <>
              <b>{t("cook.orders.noDriverYet")}</b>
              <span>{o.awaitingDriver ? t("status.awaitingDriver") : "—"}</span>
            </>
          )}
        </div>
        <div>
          <small>{t("common.status")}</small>
          <b>
            <StatusChip status={o.status} t={t} />
          </b>
          {o.cancelReason && (o.status === "rejected" || o.status === "cancelled") ? <span>{t(`cook.orders.reason.${o.cancelReason}`) === `cook.orders.reason.${o.cancelReason}` ? o.cancelReason : t(`cook.orders.reason.${o.cancelReason}`)}</span> : null}
          {o.deliveredAt ? <span>{fmtDateTime(o.deliveredAt, locale)}</span> : null}
        </div>
        <div>
          <small>{t("common.notes")}</small>
          <b style={{ fontWeight: 500 }}>{o.customerNotes || "—"}</b>
        </div>
      </div>
      <div className="tbl-wrap">
      <table className="tbl mb">
        <thead>
          <tr>
            <th colSpan={2}>{t("common.subtotal")}</th>
            <th className="r">{t("common.quantity")}</th>
            <th className="r">{isPackage ? "" : t("common.price")}</th>
            <th className="r">{isPackage ? "" : t("common.total")}</th>
          </tr>
        </thead>
        <tbody>
          {o.items.map((it) => (
            <tr key={it.id}>
              <td style={{ width: 52 }}>{it.imageUrl ? <img className="ph" src={it.imageUrl} width={40} height={40} alt="" style={{ borderRadius: 10 }} /> : null}</td>
              <td>
                <b>{it.name}</b>
              </td>
              <td className="r">× {it.quantity}</td>
              <td className="r">{isPackage ? null : <Money value={it.unitPrice} locale={locale} className="" />}</td>
              <td className="r">{isPackage ? <span className="muted sm">{t("cook.orders.fromPackageShort")}</span> : <Money value={it.lineTotal} locale={locale} />}</td>
            </tr>
          ))}
          {isPackage ? null : (
            <tr>
              <td colSpan={4} className="muted">
                {t("common.subtotal")}
              </td>
              <td className="r">
                <Money value={o.subtotal} locale={locale} className="" />
              </td>
            </tr>
          )}
          {o.fulfillmentType === "delivery" && !(isPackage && o.deliveryFee <= 0) ? (
            <tr>
              <td colSpan={4} className="muted">
                {t("common.deliveryFee")}
              </td>
              <td className="r">
                <Money value={o.deliveryFee} locale={locale} className="" />
              </td>
            </tr>
          ) : null}
          <tr>
            <td colSpan={4}>
              <b>{t("common.total")}</b>
            </td>
            <td className="r">{isPackage ? <b>{packageLabel(o, t)}</b> : <Money value={o.totalAmount} locale={locale} />}</td>
          </tr>
        </tbody>
      </table>
      </div>
      {o.status === "delivered" ? (
        <div className="row sm" style={{ gap: 8, flexWrap: "wrap", marginBottom: 10 }} data-testid="order-rating">
          <b>{t("cook.orders.customerRating")}:</b>
          {o.cookRating ? (
            <>
              <Stars value={o.cookRating.stars} />
              <span className="n">{o.cookRating.stars}</span>
              {o.cookRating.comment ? <span className="muted">{o.cookRating.comment}</span> : null}
            </>
          ) : (
            <span className="muted">{t("cook.orders.notRatedYet")}</span>
          )}
        </div>
      ) : null}
      <OrderActions o={o} ctx={ctx} />
    </>
  );
}

/** One `.ord` row with its detail (new pending orders are highlighted, D3 10). */
export default function OrderRow({ o, ctx, defaultOpen = false }: { o: OrderView; ctx: OrderRowCtx; defaultOpen?: boolean }) {
  const { t, locale } = ctx;
  const isNew = o.status === "pending";
  const pay = paymentLine(o, t);
  const isPackage = o.orderType === "package";
  return (
    <Expandable
      kind="ord"
      isNew={isNew}
      defaultOpen={defaultOpen}
      head={
        <>
          <div className="c1">
            {isNew ? (
              <Chip tone="wh" className="mb" >
                {t("cook.orders.newOrder")}
              </Chip>
            ) : null}
            <b className="n" style={{ display: "block" }}>
              #{o.id}
            </b>
            <div className="xs muted">{orderWhen(o, locale, t)}</div>
          </div>
          <div className="c2">
            <b>{o.customer.fullName}</b>
            <div className="xs muted">{o.fulfillmentType === "pickup" ? t("common.pickup") : (o.address?.district ?? "")}</div>
          </div>
          <div className="c3">
            <TypeChip order={o} t={t} />
          </div>
          <div className="c4 sm">
            {itemsSummary(o)}
            {o.purchase ? <div className="xs muted">{t("common.fromPackage", { name: o.purchase.packageName, n: o.purchase.totalMeals - o.purchase.remainingMeals, total: o.purchase.totalMeals })}</div> : null}
            {o.cookRating ? (
              <div className="xs">
                <Stars value={o.cookRating.stars} />
              </div>
            ) : null}
          </div>
          <div className="c5">
            <b>{isPackage ? packageLabel(o, t) : <Money value={o.totalAmount} locale={locale} />}</b>
            <div className="xs muted">{pay.sub || pay.main}</div>
          </div>
        </>
      }
      actions={
        isNew ? (
          <AcceptReject o={o} ctx={ctx} />
        ) : (
          <span className="row" style={{ gap: 6, justifyContent: "flex-end", flexWrap: "wrap" }}>
            {o.awaitingDriver ? (
              <Chip tone="am" icon="clock">
                {t("status.awaitingDriver")}
              </Chip>
            ) : null}
            <StatusChip status={o.status} t={t} />
          </span>
        )
      }
    >
      <OrderDetail o={o} ctx={ctx} />
    </Expandable>
  );
}
