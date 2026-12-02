// Package calendar (D3 08, 2-2..2-11; D2 I.6 "Booking days"): remaining credit, the current or next
// month with the state of each day, booking a day (window + meal), the booked-day sheet with
// reschedule / cancel before the cut-off, and the "day booked" confirmation (2-4).
// Each day shows how it is received; the booking sheet and the booked-day sheet
// switch one day between delivery and pickup (spec I.6), and a delivery day of a pickup package
// pays its fee on the payment page, which comes back here.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import PhoneShell from "@/components/PhoneShell";
import LiveClient from "@/components/LiveClient";
import PackageCalendar from "@/components/customer/PackageCalendar";
import { StatusChip } from "@/components/customer/OrderBits";
import { hasUnreadNotifications } from "@/components/customer/shell";
import type { CalendarDto } from "@/components/customer/types";
import { Icon } from "@/components/icons";
import { getT } from "@/i18n/server";
import { customerMessages } from "@/i18n/messages/customer";
import WindowRange from "@/components/customer/WindowRange";
import { fmtDate, riyadhDateString } from "@/lib/time";
import { requireCustomer } from "@/server/auth";
import { bookingPins, mealsOffToday, pendingPurchasePaymentId } from "@/server/services/customer-views";
import { isServiceError } from "@/server/services/errors";
import { getOrderForCustomer, type CustomerOrderDetail } from "@/server/services/orders";
import { calendar, type CalendarView } from "@/server/services/packages";
import { bookPackageDayAction, cancelPackageDayAction, reschedulePackageDayAction, switchPackageDayAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(customerMessages);
  return { title: t("cust.tab.packages") };
}

const BOOKING_CHIP: Record<string, string> = { pending: "ye", preparing: "gr", ready: "bl", on_the_way: "bl", delivered: "gr" };

export default async function PackageCalendarPage({ params, searchParams }: { params: Promise<{ purchaseId: string }>; searchParams: Promise<{ m?: string; booked?: string }> }) {
  const [{ purchaseId: raw }, sp] = await Promise.all([params, searchParams]);
  const purchaseId = Number(raw);
  if (!Number.isInteger(purchaseId) || purchaseId <= 0) notFound();
  const me = await requireCustomer(`/packages/${purchaseId}`);
  const { t, locale } = await getT(customerMessages);
  const offset: 0 | 1 = sp.m === "1" ? 1 : 0;
  let view: CalendarView;
  try {
    view = await calendar(purchaseId, me.id, offset);
  } catch (e) {
    if (isServiceError(e) && (e.code === "not_found" || e.code === "forbidden")) notFound();
    throw e;
  }
  const p = view.purchase;
  const longDate = (d: string) => fmtDate(d, locale, { weekday: "long", day: "numeric", month: "long" });
  const windowText = (s: string, e: string) => <WindowRange start={s} end={e} locale={locale} />;
  const remainingText = t("cust.pkg.remaining", { n: p.remainingMeals, total: p.totalMeals });

  // ---------------------------------------------------------------- 2-4: day booked
  const bookedId = Number(sp.booked);
  if (sp.booked && Number.isInteger(bookedId) && bookedId > 0) {
    let o: CustomerOrderDetail | null = null;
    try {
      o = await getOrderForCustomer(me.id, bookedId);
    } catch (e) {
      if (!isServiceError(e)) throw e;
    }
    const booking = view.bookings.find((b) => b.orderId === bookedId);
    if (o && o.purchaseId === purchaseId) {
      return (
        <PhoneShell>
          <LiveClient rooms={[`order:${o.id}`]} types={["order"]} pollSeconds={20} />
          <div style={{ paddingTop: 24 }} data-testid="booked">
            <div className="okicon">
              <Icon name="check" />
            </div>
            <h1 className="center" style={{ fontSize: 28, margin: "14px 0 2px" }}>
              {t("cust.cal.bookedTitle")}
            </h1>
            <p className="muted center" style={{ margin: "0 0 14px" }}>
              {t("cust.cal.bookedSub", { id: o.id, package: p.packageName, cook: p.cook.kitchenName })}
            </p>
            <div className="glass list">
              <div className="li">
                <span className="sp">{t("cust.cal.day")}</span>
                <b>{o.scheduledDate ? longDate(o.scheduledDate) : ""}</b>
              </div>
              <div className="li">
                <span className="sp">{t("common.window")}</span>
                <span>{o.windowStart ? windowText(o.windowStart, o.windowEnd ?? o.windowStart) : ""}</span>
              </div>
              <div className="li">
                <span className="sp">{t("cust.cal.meal")}</span>
                <span>{o.items.map((i) => i.name).join(locale === "ar" ? "، " : ", ")}</span>
              </div>
              <div className="li">
                <span className="sp">{o.fulfillmentType === "pickup" ? t("cust.checkout.pickupFrom") : t("cust.home.deliverTo")}</span>
                <span>{o.fulfillmentType === "pickup" ? `${t("cust.checkout.kitchenOf", { cook: o.cook.kitchenName })} · ${o.cook.district}` : o.address ? `${o.address.label} · ${o.address.district}` : ""}</span>
              </div>
              {o.deliveryFeeDue && o.payment ? (
                <div className="li" data-testid="booked-fee-due">
                  <span className="sp">{t("cust.day.feeDueChip")}</span>
                  <Link href={`/pay/${o.payment.id}`} className="btn g sm">
                    {t("cust.day.payFee")}
                  </Link>
                </div>
              ) : null}
              <div className="li">
                <span className="sp">{t("common.status")}</span>
                <StatusChip o={o} t={t} />
              </div>
              {o.deliveryPin ? (
                <div className="li">
                  <span className="sp">{t("common.pin")}</span>
                  <b className="n" style={{ letterSpacing: ".14em" }}>
                    {o.deliveryPin}
                  </b>
                </div>
              ) : null}
              <div className="li">
                <span className="sp">{t("cust.cal.credit")}</span>
                <b>{remainingText}</b>
              </div>
            </div>
            <div className={`alert ${booking?.canChange === false ? "ye" : "gr"}`} style={{ marginTop: 12 }}>
              <Icon name="info" />
              <span>{booking?.canChange === false ? t("cust.cal.cannotChange") : t("cust.cal.canChange", { hours: view.cutoffHours })}</span>
            </div>
            <Link href={`/packages/${purchaseId}`} className="btn w lg" style={{ marginTop: 12 }} data-testid="back-to-calendar">
              {t("cust.cal.backToCalendar")}
            </Link>
          </div>
        </PhoneShell>
      );
    }
  }

  // ---------------------------------------------------------------- 08 / 2-2: the calendar
  const [pins, unread, payId, offToday] = await Promise.all([bookingPins(me.id, purchaseId), hasUnreadNotifications(me.id), p.paymentPending ? pendingPurchasePaymentId(me.id, purchaseId) : Promise.resolve(null), mealsOffToday(view.meals.map((m) => m.mealId))]);
  const today = riyadhDateString();
  const data: CalendarDto = {
    purchaseId,
    year: view.year,
    month: view.month,
    monthOffset: view.monthOffset,
    today,
    days: view.days.map((d) => ({ date: d.date, weekday: d.weekday, state: d.state, booking: d.booking ? { ...d.booking, pin: pins.get(d.booking.orderId) ?? null } : null, bookableWindows: d.bookableWindows, soldOut: d.soldOut })),
    windows: view.windows.map((w) => ({ start: w.start, end: w.end, name: w.name })),
    meals: view.meals.map((m) => ({ mealId: m.mealId, name: m.name, imageUrl: m.imageUrl, weekdays: m.weekdays, fixedQuantity: m.fixedQuantity, remainingQuantity: m.remainingQuantity, isActive: m.isActive, availableToday: !offToday.has(m.mealId) })),
    leadHours: view.leadHours,
    cutoffHours: view.cutoffHours,
    remainingMeals: p.remainingMeals,
    active: p.status === "active",
    cookName: p.cook.kitchenName,
    purchaseMethod: p.fulfillmentType,
    purchaseAddressLabel: p.address?.label ?? null,
    prepaidFee: view.prepaidFeePerDelivery,
    deliveryOptions: view.deliveryOptions,
    kitchen: { district: view.kitchen.district, mapsHref: view.kitchen.mapsHref },
    payMinutes: view.payMinutes,
    selfPath: `/packages/${purchaseId}`,
  };
  const pct = p.totalMeals > 0 ? Math.round((p.remainingMeals / p.totalMeals) * 100) : 0;
  const receive = p.fulfillmentType === "pickup" ? t("common.pickup") : t("cust.pkg.deliveryTo", { label: p.address?.label ?? "" });
  const upcoming = view.bookings.filter((b) => b.status !== "delivered" && b.date >= today).sort((a, b) => a.date.localeCompare(b.date) || a.windowStart.localeCompare(b.windowStart));
  // Days received by the other method than the purchase (shown in the header line)
  const otherMethodDays = view.bookings.filter((b) => b.method !== p.fulfillmentType && b.status !== "cancelled" && b.status !== "rejected").length;

  return (
    <PhoneShell
      back="/packages"
      title={<span style={{ fontSize: 24 }}>{p.packageName}</span>}
      right={
        <Link href="/notifications" className="iconbtn ph-only" aria-label={t("common.notifications")}>
          <Icon name="bell" />
          {unread ? <i className="dot" /> : null}
        </Link>
      }
    >
      <LiveClient rooms={[`customer:${me.id}`]} types={["order", "refresh"]} pollSeconds={30} />
      {/* wide screen: the large calendar, and beside it the booking panel (.dk-dock, where
          the booking sheets open) with the hint and the bookings */}
      <div className="dk2">
      <div className="dk-main">
      <div className="glass row" style={{ padding: "9px 14px", background: "linear-gradient(120deg,#F7EED6,#E8D8AE)", border: 0, borderRadius: 22 }} data-testid="credit">
        <div className="ring" style={{ background: `conic-gradient(var(--ink) 0 ${pct}%,rgba(255,255,255,.75) ${pct}% 100%)` }}>
          <span>
            {p.remainingMeals}/{p.totalMeals}
          </span>
        </div>
        <div style={{ minWidth: 0 }}>
          <b style={{ fontSize: 18 }}>{remainingText}</b>
          <div className="xs" style={{ color: "#5A4D2C" }}>
            {p.cook.kitchenName} · {receive}
            {otherMethodDays ? ` · ${t("cust.day.headerSwitched", { n: otherMethodDays })}` : ""} · {t("cust.pkg.expires", { date: fmtDate(p.expiresAt, locale, { day: "numeric", month: "long" }) })}
          </div>
        </div>
      </div>

      {p.status !== "active" ? (
        <div className={`alert ${p.status === "pending" ? "am" : "ye"}`} style={{ marginTop: 8, flexWrap: "wrap" }}>
          <Icon name={p.status === "pending" ? "card" : "info"} />
          <span className="sp">{t(`cust.cal.inactive.${p.status}`)}</span>
          {payId ? (
            <Link href={`/pay/${payId}`} className="btn g sm">
              {t("cust.orders.completePayment")}
            </Link>
          ) : null}
        </div>
      ) : null}

      <div style={{ marginTop: 8 }}>
        <PackageCalendar
          data={data}
          actions={{ book: bookPackageDayAction.bind(null, purchaseId), reschedule: reschedulePackageDayAction.bind(null, purchaseId), cancel: cancelPackageDayAction.bind(null, purchaseId), switchMethod: switchPackageDayAction.bind(null, purchaseId) }}
          bookedBase={`/packages/${purchaseId}?booked=`}
        />
      </div>
      </div>

      <div className="dk-side sticky">
      <div className="dk-dock" />
      {p.status === "active" ? (
        <div className="glass row" style={{ padding: "14px 16px", marginTop: 10, gap: 10 }}>
          <Icon name="info" />
          <span className="sm">{t("cust.cal.pickHint")}</span>
        </div>
      ) : null}

      {upcoming.length ? (
        <>
          <div className="sec">{t("cust.cal.myBookings")}</div>
          <div className="glass list" data-testid="bookings">
            {upcoming.map((b) => (
              <Link key={b.orderId} href={`/orders/${b.orderId}`} className="li" style={{ textDecoration: "none" }} data-booking={b.date}>
                <Icon name="cal" />
                <div className="sp">
                  <b className="sm">
                    {fmtDate(b.date, locale, { weekday: "long", day: "numeric", month: "long" })} · {windowText(b.windowStart, b.windowEnd)}
                  </b>
                  <div className="xs muted">
                    {b.mealName} · <Icon name={b.method === "delivery" ? "car" : "bag"} size={12} /> {t(b.method === "delivery" ? "cust.day.delivery" : "cust.day.pickup")}
                  </div>
                </div>
                {b.feeState === "due" ? <span className="chip am">{t("cust.day.feeDueChip")}</span> : null}
                <span className={`chip ${BOOKING_CHIP[b.status] ?? ""}`.trim()}>{t(`status.${b.status}`)}</span>
              </Link>
            ))}
          </div>
        </>
      ) : null}
      </div>
      </div>
    </PhoneShell>
  );
}
