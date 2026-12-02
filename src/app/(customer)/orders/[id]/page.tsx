// Order detail and tracking (D3 1-20/1-22/3-7 placed, 4-2 detail, 4-3/4-4 cancel, 4-5 on the way).
// On a wide screen the detail is two columns: the order (status, items, payment,
// timeline) and, in view beside it, the driver with the live location, the PIN and the actions. The
// blocks are groups with an `order`, so a phone shows them in the same order as before (.keep-order).
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import PhoneShell from "@/components/PhoneShell";
import LiveClient from "@/components/LiveClient";
import ConfirmSheet from "@/components/customer/ConfirmSheet";
import { cookTitle, itemsLine, orderSub, Progress, StatusChip, Timeline } from "@/components/customer/OrderBits";
import { Icon } from "@/components/icons";
import { Avatar, Money } from "@/components/ui";
import DriverTrackingCard from "@/components/tracking/DriverTrackingCard";
import { vehicleLabel } from "@/domain/vehicle";
import { getT } from "@/i18n/server";
import { customerMessages } from "@/i18n/messages/customer";
import { fmtAmount } from "@/lib/money";
import { fmtDateTime } from "@/lib/time";
import { requireCustomer } from "@/server/auth";
import { isServiceError } from "@/server/services/errors";
import { getOrderForCustomer, type CustomerOrderDetail } from "@/server/services/orders";
import { noDriverYetFor } from "@/server/services/dispatch";
import { trackingForCustomer } from "@/server/services/locations";
import { cancelOrderAction, switchToPickupAction } from "./actions";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const [{ id }, { t }] = await Promise.all([params, getT(customerMessages)]);
  return { title: t("common.orderNo", { id }) };
}

async function load(customerId: number, idRaw: string): Promise<CustomerOrderDetail> {
  const id = Number(idRaw);
  if (!Number.isInteger(id) || id <= 0) notFound();
  try {
    return await getOrderForCustomer(customerId, id);
  } catch (e) {
    if (isServiceError(e) && e.code === "not_found") notFound();
    throw e;
  }
}

export default async function OrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ placed?: string; cancelled?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const me = await requireCustomer(`/orders/${id}`);
  const [o, { t, locale }] = await Promise.all([load(me.id, id), getT(customerMessages)]);
  const pay = o.payment;
  const payText = pay ? (pay.method === "cash" ? (o.fulfillmentType === "pickup" ? t("cust.checkout.cashOnPickup") : t("cust.checkout.cashOnDelivery")) : `${pay.cardType ? t(`cust.card.${pay.cardType}`) : t("common.card")}${pay.cardLast4 ? ` •••• ${pay.cardLast4}` : ""} · ${pay.status === "pending" ? t("common.unpaid") : pay.status === "paid" ? t("common.paid") : t(`cust.pay.${pay.status}`)}`) : "";
  const whereText = o.fulfillmentType === "pickup" ? t("cust.checkout.kitchenOf", { cook: o.cook.kitchenName }) + ` · ${o.cook.district}` : o.address ? `${o.address.label} · ${o.address.district}` : "";
  const pinHint = o.fulfillmentType === "pickup" ? t("cust.orders.pinCookHint") : t("cust.orders.pinDriverHint");
  const live = <LiveClient rooms={[`order:${o.id}`]} types={["order", "location", "chat"]} pollSeconds={10} />;
  const prepMinutes = o.items.length ? null : null;
  // A package order has no price of its own: the meal value stored on it is a consumption value that
  // nobody paid. Only a delivery fee paid for that day is a real amount.
  const isPackage = o.orderType === "package";
  const packageText = o.purchase ? `${t("cust.orders.fromPackageShort")} · ${t("common.packageNo", { id: o.purchase.id })}` : t("cust.orders.fromPackageShort");

  // ---------------------------------------------------------------- 1-20 / 1-22 / 3-7: just placed
  if (sp.placed && (o.status === "pending" || o.status === "preparing")) {
    return (
      <PhoneShell>
        {live}
        <div style={{ paddingTop: 24 }}>
          <div className="okicon">
            <Icon name="check" />
          </div>
          <h1 className="center" style={{ fontSize: 28, margin: "14px 0 2px" }}>
            {t("cust.orders.placedTitle")}
          </h1>
          <p className="muted center" style={{ margin: "0 0 14px" }}>
            {t("common.orderNo", { id: o.id })} · {o.cook.kitchenName}
          </p>
          <div className="glass list">
            <div className="li">
              <span className="sp">{t("common.status")}</span>
              <StatusChip o={o} t={t} />
            </div>
            <div className="li">
              <span className="sp">{t("common.total")}</span>
              <b>{isPackage ? packageText : <Money value={o.totalAmount} locale={locale} className="" />}</b>
            </div>
            <div className="li">
              <span className="sp">{t("cust.orders.payment")}</span>
              <span>{payText}</span>
            </div>
            <div className="li">
              <span className="sp">{o.fulfillmentType === "pickup" ? t("cust.checkout.pickupFrom") : t("cust.home.deliverTo")}</span>
              <span>{whereText}</span>
            </div>
            {o.scheduledDate ? (
              <div className="li">
                <span className="sp">{t("common.window")}</span>
                <span>{orderSub(o, t, locale).split(" · ").slice(1, -1).join(" · ")}</span>
              </div>
            ) : null}
          </div>
          {o.deliveryPin ? (
            <div className="pinc" style={{ marginTop: 12 }} data-testid="pin">
              <div className="sp">
                <b>{t("common.pin")}</b>
                <div className="xs" style={{ color: "#4F4710" }}>
                  {pinHint}
                </div>
              </div>
              <span className="code">{o.deliveryPin}</span>
            </div>
          ) : null}
          <Link href="/orders" className="btn w lg" style={{ marginTop: 14 }}>
            {t("cust.orders.followInMyOrders")}
          </Link>
          <Link href={`/orders/${o.id}`} className="btn l w" style={{ marginTop: 8 }}>
            {t("common.details")}
          </Link>
        </div>
      </PhoneShell>
    );
  }

  // ---------------------------------------------------------------- 4-4: just cancelled
  if (sp.cancelled && o.status === "cancelled") {
    const refund = o.refunds[0];
    return (
      <PhoneShell>
        <div style={{ paddingTop: 24 }}>
          <div className="erricon" style={{ width: 84, height: 84 }}>
            <Icon name="x" />
          </div>
          <h1 className="center" style={{ fontSize: 28, margin: "14px 0 2px" }}>
            {t("cust.orders.cancelledTitle")}
          </h1>
          <p className="muted center" style={{ margin: "0 0 14px" }}>
            {t("common.orderNo", { id: o.id })} · {o.cook.kitchenName}
          </p>
          <div className="glass list">
            <div className="li">
              <span className="sp">{t("common.status")}</span>
              <span className="chip red">{t("status.cancelled")}</span>
            </div>
            {refund ? (
              <>
                <div className="li">
                  <span className="sp">{t("cust.orders.refundAmount")}</span>
                  <b>
                    <Money value={refund.amount} locale={locale} className="" />
                  </b>
                </div>
                <div className="li">
                  <span className="sp">{t("cust.orders.refundTo")}</span>
                  <span>
                    {refund.payment.cardType ? t(`cust.card.${refund.payment.cardType}`) : t("common.card")} {refund.payment.cardLast4 ? <span className="n">•••• {refund.payment.cardLast4}</span> : null}
                  </span>
                </div>
                <div className="li">
                  <span className="sp">{t("cust.orders.refundStatus")}</span>
                  <span className={`chip ${refund.status === "succeeded" ? "gr" : refund.status === "failed" ? "rd" : "ye"}`}>{t(`cust.refund.${refund.status}`)}</span>
                </div>
              </>
            ) : o.purchase ? (
              <div className="li">
                <span className="sp">{t("cust.orders.creditReturned")}</span>
                <Icon name="checkc" />
              </div>
            ) : null}
          </div>
          <Link href="/" className="btn w lg" style={{ marginTop: 14 }}>
            {t("cust.orders.backHome")}
          </Link>
        </div>
      </PhoneShell>
    );
  }

  // ---------------------------------------------------------------- 4-2 / 4-5: detail and tracking
  const driverVisible = o.status === "on_the_way" && o.driver;
  // The live driver card while on the way; «لم يقبل أي سائق الطلب بعد» after a cycle without a driver
  const [tracking, noDriver] = await Promise.all([o.status === "on_the_way" ? trackingForCustomer(me.id, o.id) : null, o.awaitingDriver ? noDriverYetFor([o.id]) : new Set<number>()]);
  const title = o.status === "on_the_way" ? t("cust.orders.trackTitle") : t("cust.orders.detailTitle");
  const refundable = pay && pay.method === "card" && pay.status !== "pending" && pay.status !== "failed";
  // the amount that goes back on a cancellation: the whole order, or only the paid delivery fee of a package day
  const refundBack = isPackage ? o.deliveryFee : o.totalAmount;
  const cancelLines = [t(refundable && refundBack > 0 ? "cust.orders.cancelTextRefund" : "cust.orders.cancelText", { id: o.id, cook: o.cook.kitchenName, amount: `${fmtAmount(refundBack)} ${t("common.sar")}` })];
  return (
    <PhoneShell back="/orders" title={title}>
      {live}
      <div className="dk2 keep-order">
      <div className="dk-main">
      <div style={{ order: 1 }}>
      <div className="glass" style={{ padding: "14px 16px" }}>
        <div className="row">
          {o.cook.logoUrl ? <img loading="lazy" decoding="async" className="logo" src={o.cook.logoUrl} width={44} height={44} alt="" style={{ width: 44, height: 44, borderRadius: 12 }} /> : <Avatar name={o.cook.kitchenName} size={44} />}
          <div className="sp" style={{ minWidth: 0 }}>
            <b style={{ fontSize: 17 }}>{cookTitle(o)}</b>
            <div className="xs muted">{orderSub(o, t, locale)}</div>
          </div>
          <StatusChip o={o} t={t} />
        </div>
        {o.status === "on_the_way" ? (
          <div style={{ fontSize: 22, fontWeight: 700, margin: "12px 0 0" }}>{t("cust.orders.onTheWayTitle")}</div>
        ) : o.status === "ready" ? (
          <div style={{ fontSize: 20, fontWeight: 700, margin: "12px 0 0" }}>{o.fulfillmentType === "pickup" ? t("cust.orders.readyPickupTitle") : t("cust.orders.readyTitle")}</div>
        ) : null}
        {o.status !== "rejected" && o.status !== "cancelled" ? <Progress o={o} t={t} /> : null}
        {o.purchase && o.mealNumber ? (
          <div className="xs muted" style={{ marginTop: 8 }}>
            <Icon name="box" size={14} /> {t("common.fromPackage", { name: o.purchase.packageName, n: o.mealNumber, total: o.purchase.totalMeals })}
          </div>
        ) : null}
        {o.awaitingDriver ? (
          <div className="row" style={{ marginTop: 8, gap: 6 }}>
            <span className="chip bl">{t("status.awaitingDriver")}</span>
            {noDriver.has(o.id) ? <span className="xs muted" data-test="no-driver-yet">{t("trk.noDriverYet")}</span> : null}
          </div>
        ) : null}
      </div>

      {o.pendingPrompt ? (
        <div className="alert ye" style={{ marginTop: 10, flexWrap: "wrap" }}>
          <Icon name="clock" />
          <span className="sp">{t("cust.orders.pendingPrompt")}</span>
          <div className="row" style={{ gap: 8, width: "100%", marginTop: 6 }}>
            <ConfirmSheet label={t("cust.orders.cancelOrder")} className="btn red sm sp" title={t("cust.orders.cancelTitle")} lines={cancelLines} confirmLabel={t("cust.orders.cancelYes")} cancelLabel={t("cust.cal.back")} action={cancelOrderAction.bind(null, o.id)} />
          </div>
        </div>
      ) : null}
      {o.paymentPending && pay ? (
        <div className="alert am" style={{ marginTop: 10 }}>
          <Icon name="card" />
          <span className="sp">{t("cust.orders.paymentPendingText")}</span>
          <Link href={`/pay/${pay.id}`} className="btn g sm">
            {t("cust.orders.completePayment")}
          </Link>
        </div>
      ) : null}
      {o.deliveryFeeDue && pay ? (
        <div className="alert am" style={{ marginTop: 10 }} data-testid="order-fee-due">
          <Icon name="card" />
          <span className="sp">{t("cust.day.orderFeeDue")}</span>
          <Link href={`/pay/${pay.id}`} className="btn g sm">
            {t("cust.day.payFee")}
          </Link>
        </div>
      ) : null}
      </div>

      <div style={{ order: 3 }}>
      <div className="glass" style={{ padding: "12px 16px", marginTop: 10 }}>
        {o.items.map((i) => (
          <div key={i.id} className="row sm">
            <span>
              {i.name} × <span className="n">{i.quantity}</span>
            </span>
            <span className="sp" />
            {isPackage ? null : <span className="n">{fmtAmount(i.lineTotal)}</span>}
          </div>
        ))}
        {o.fulfillmentType === "delivery" && !(isPackage && o.deliveryFee <= 0) ? (
          <div className="row sm">
            <span>
              {t("common.deliveryFee")}
              {o.distanceKm !== null ? ` (${t("cust.cart.approxKm", { km: o.distanceKm })})` : ""}
            </span>
            <span className="sp" />
            <span className="n">{fmtAmount(o.deliveryFee)}</span>
          </div>
        ) : null}
        <div className="row" style={{ marginTop: 6, paddingTop: 6, borderTop: "1px solid var(--line)" }}>
          <b>{t("common.total")}</b>
          <span className="sp" />
          <b style={{ fontSize: 19 }}>{isPackage || o.purchase ? packageText : <Money value={o.totalAmount} locale={locale} className="" />}</b>
        </div>
      </div>

      <div className="glass list" style={{ marginTop: 10 }}>
        {pay ? (
          <div className="li">
            <span className="sp">{t("cust.orders.payment")}</span>
            <span>{payText}</span>
          </div>
        ) : null}
        <div className="li">
          <span className="sp">{o.fulfillmentType === "pickup" ? t("cust.checkout.pickupFrom") : t("cust.home.deliverTo")}</span>
          <span className="sm" style={{ textAlign: "end" }}>
            {whereText}
          </span>
        </div>
        {o.customerNotes ? (
          <div className="li">
            <span className="sp">{t("cust.orders.yourNotes")}</span>
            <span className="sm" style={{ textAlign: "end" }}>
              {o.customerNotes}
            </span>
          </div>
        ) : null}
        {o.cancelReason && (o.status === "rejected" || o.status === "cancelled") ? (
          <div className="li">
            <span className="sp">{t("common.reason")}</span>
            <span className="sm" style={{ textAlign: "end" }}>
              {t(`cust.reason.${o.cancelReason}`) === `cust.reason.${o.cancelReason}` ? o.cancelReason : t(`cust.reason.${o.cancelReason}`)}
            </span>
          </div>
        ) : null}
      </div>

      </div>
      <div style={{ order: 5 }}>
      {o.refunds.length ? (
        <>
          <div className="sec">{t("cust.orders.refunds")}</div>
          <div className="glass list">
            {o.refunds.map((r) => (
              <div key={r.id} className="li">
                <div className="sp">
                  <b className="sm">
                    <Money value={r.amount} locale={locale} className="" />
                  </b>
                  <div className="xs muted">{fmtDateTime(r.requestedAt, locale)}</div>
                </div>
                <span className={`chip ${r.status === "succeeded" ? "gr" : r.status === "failed" ? "rd" : "ye"}`}>{t(`cust.refund.${r.status}`)}</span>
              </div>
            ))}
          </div>
        </>
      ) : null}

      <Timeline o={o} t={t} locale={locale} />

      </div>
      </div>

      <div className="dk-side sticky">
      <div style={{ order: 2 }}>
      {driverVisible && o.driver ? (
        <>
          <div className="sec">{t("common.driver")}</div>
          <div className="glass row" style={{ padding: "12px 14px" }}>
            <Avatar name={o.driver.fullName} size={42} />
            <div className="sp" style={{ minWidth: 0 }}>
              <b>{o.driver.fullName}</b>
              <div className="xs muted">
                {vehicleLabel(o.driver.vehicleType, locale)}
                {o.driver.plateNumber ? ` · ${o.driver.plateNumber}` : ""}
              </div>
            </div>
            <Link href={`/orders/${o.id}/chat`} className="iconbtn" aria-label={t("cust.orders.chatDriver")}>
              <Icon name="chat" />
            </Link>
            {o.driver.phone ? (
              <a href={`tel:${o.driver.phone}`} className="iconbtn g" aria-label={t("cust.orders.callDriver")}>
                <Icon name="phone" />
              </a>
            ) : null}
          </div>
          {tracking ? <DriverTrackingCard orderId={o.id} driverName={tracking.driverName} destination={tracking.destination} initialPoint={tracking.point} intervalSeconds={tracking.intervalSeconds} /> : null}
        </>
      ) : o.canChatDriver && o.driver ? (
        <div className="glass row" style={{ padding: "10px 14px", marginTop: 10 }}>
          <Icon name="car" />
          <span className="sp sm">{t("cust.orders.driverLine", { name: o.driver.fullName })}</span>
          <Link href={`/orders/${o.id}/chat`} className="btn l sm">
            <Icon name="chat" /> {t("cust.orders.chatDriver")}
          </Link>
        </div>
      ) : null}

      </div>
      <div style={{ order: 4 }}>
      {o.deliveryPin && o.status !== "delivered" && o.status !== "rejected" && o.status !== "cancelled" ? (
        <div className="pinc" style={{ marginTop: 10 }} data-testid="pin">
          <div className="sp">
            <b>{t("common.pin")}</b>
            <div className="xs" style={{ color: "#4F4710" }}>
              {pinHint}
            </div>
          </div>
          <span className="code">{o.deliveryPin}</span>
        </div>
      ) : null}

      </div>
      <div style={{ order: 6 }}>
      <div className="row" style={{ gap: 8, marginTop: 12, flexWrap: "wrap" }}>
        <Link href={`/chats/${o.cookId}`} className="btn l lg sp">
          <Icon name="chat" /> {t("cust.cook.chat")}
        </Link>
        {o.canCancel && !o.pendingPrompt ? (
          <ConfirmSheet label={<><Icon name="x" /> {t("cust.orders.cancelOrder")}</>} className="btn soft lg sp" style={{ color: "var(--red)" }} title={t("cust.orders.cancelTitle")} lines={cancelLines} confirmLabel={t("cust.orders.cancelYes")} cancelLabel={t("cust.cal.back")} action={cancelOrderAction.bind(null, o.id)} />
        ) : null}
      </div>
      {o.canSwitchToPickup ? (
        <div className="mt">
          <ConfirmSheet label={<><Icon name="bag" /> {t("cust.orders.switchToPickup")}</>} className="btn l w" icon="bag" tone="ne" confirmCls="g" title={t("cust.orders.switchTitle")} lines={[t("cust.orders.switchText", { cook: o.cook.kitchenName, district: o.cook.district }), ...(o.deliveryFee > 0 && refundable ? [t("cust.orders.switchRefund", { amount: `${fmtAmount(o.deliveryFee)} ${t("common.sar")}` })] : [])]} confirmLabel={t("cust.orders.switchYes")} action={switchToPickupAction.bind(null, o.id)} />
        </div>
      ) : null}
      {o.canRate && !(o.cookRated && (o.driverRated || !o.driver)) ? (
        <Link href={`/orders/${o.id}/rate`} className="btn g w lg" style={{ marginTop: 10 }}>
          <Icon name="star" /> {o.driver ? t("cust.orders.rateBoth") : t("cust.orders.rateCook")}
        </Link>
      ) : null}
      {prepMinutes}
      </div>
      </div>
      </div>
    </PhoneShell>
  );
}
