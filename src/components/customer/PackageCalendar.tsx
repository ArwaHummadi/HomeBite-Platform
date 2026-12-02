"use client";
// Package calendar (D3 08, 2-7..2-11): month grid with the day states, the booking sheet (window +
// meal), the booked-day sheet (reschedule / cancel before the cut-off) and the message sheets for
// closed, full or unavailable days. Every decision is re-checked by the packages service.
//
// Spec I.6: the booking sheet has a «توصيل | استلام» switch preset from the purchase,
// and a booked day can change its method until the cut-off. What the change does with the money is
// explained before confirming (src/domain/package-day.ts, the same rules as the server): a delivery
// day of a pickup package shows its fee and goes to the payment page; a pickup day of a delivery
// package says that the prepaid fee is not refunded.
import { useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { switchEffect, type DayFeeState, type DayMethod, type SwitchEffect } from "@/domain/package-day";
import { useLocale, useT } from "@/i18n/client";
import { fmtAmount } from "@/lib/money";
import { fmtDate, WEEKDAYS } from "@/lib/time";
import { MessageSheet, Sheet } from "./Overlay";
import WindowRange from "./WindowRange";
import type { BookingResult, CalendarBookingDto, CalendarDayDto, CalendarDto, CalendarMealDto } from "./types";

export interface CalendarActions {
  book: (date: string, windowStart: string, mealId: number, method: DayMethod, addressId: number | null) => Promise<BookingResult>;
  reschedule: (orderId: number, date: string, windowStart: string, mealId: number) => Promise<BookingResult>;
  cancel: (orderId: number) => Promise<BookingResult>;
  /** One booked day switches between delivery and pickup */
  switchMethod: (orderId: number, method: DayMethod, addressId: number | null) => Promise<BookingResult>;
}

type Mode = { kind: "idle" } | { kind: "book"; date: string } | { kind: "details"; date: string } | { kind: "cancel"; date: string } | { kind: "switch"; date: string } | { kind: "message"; date: string; state: CalendarDayDto["state"] };

const STATUS_CHIP: Record<string, string> = { pending: "ye", preparing: "am", ready: "bl", on_the_way: "bl", delivered: "gr", rejected: "rd", cancelled: "rd" };

export default function PackageCalendar({ data, actions, bookedBase }: { data: CalendarDto; actions: CalendarActions; /** after a new booking go to `${bookedBase}${orderId}` (D3 2-4) */ bookedBase?: string }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>({ kind: "idle" });
  const [reschedule, setReschedule] = useState<{ orderId: number; mealId: number; from: string } | null>(null);
  const [win, setWin] = useState<string | null>(null);
  const [mealId, setMealId] = useState<number | null>(null);
  const [mealMsg, setMealMsg] = useState<CalendarMealDto | null>(null);
  const [method, setMethod] = useState<DayMethod>(data.purchaseMethod);
  const firstAddress = data.deliveryOptions.find((o) => !o.outOfRadius)?.addressId ?? null;
  const [addrId, setAddrId] = useState<number | null>(firstAddress);
  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<ReactNode>(null);
  const [pending, start] = useTransition();

  const dayOf = (date: string) => data.days.find((d) => d.date === date)!;
  const longDate = (d: string) => fmtDate(d, locale, { weekday: "long", day: "numeric", month: "long" });
  const windowText = (s: string, e: string) => <WindowRange start={s} end={e} locale={locale} />;
  const weekdayList = (days: number[]) => days.map((d) => WEEKDAYS[locale][d]).join(locale === "ar" ? " و" : ", ");
  const sar = (n: number) => `${fmtAmount(n)} ${t("common.sar")}`;
  const methodName = (m: DayMethod) => t(m === "delivery" ? "cust.day.delivery" : "cust.day.pickup");
  const close = () => {
    if (pending) return;
    setMode({ kind: "idle" });
    setMealMsg(null);
    setErr(null);
  };

  const openBooking = (day: CalendarDayDto) => {
    setErr(null);
    setMealMsg(null);
    setWin(day.bookableWindows[0] ?? null);
    setMealId(reschedule ? reschedule.mealId : (firstAvailableMeal(day) ?? null));
    setMethod(data.purchaseMethod);
    setAddrId(firstAddress);
    setMode({ kind: "book", date: day.date });
  };
  const firstAvailableMeal = (day: CalendarDayDto) => data.meals.find((m) => mealOk(m, day))?.mealId;
  const offToday = (m: CalendarMealDto, day: CalendarDayDto) => day.date === data.today && !m.availableToday;
  // a meal that ran out on this day (daily quantity) stays tappable to explain why; a booking moved inside its own day keeps its portion
  const soldOut = (m: CalendarMealDto, day: CalendarDayDto) => day.soldOut.includes(m.mealId) && !(reschedule && reschedule.from === day.date && reschedule.mealId === m.mealId);
  const mealOk = (m: CalendarMealDto, day: CalendarDayDto) => m.isActive && !offToday(m, day) && !soldOut(m, day) && (m.weekdays.length === 0 || m.weekdays.includes(day.weekday)) && (m.remainingQuantity === null || m.remainingQuantity > 0 || (reschedule !== null && reschedule.mealId === m.mealId));

  const tap = (day: CalendarDayDto) => {
    if (day.state === "past") return;
    if (day.booking) {
      if (reschedule && reschedule.orderId === day.booking.orderId) return;
      setErr(null);
      setMode({ kind: "details", date: day.date });
      return;
    }
    if (day.state === "bookable") {
      openBooking(day);
      return;
    }
    setMode({ kind: "message", date: day.date, state: day.state });
  };

  const run = (fn: () => Promise<BookingResult>, done: (r: Extract<BookingResult, { ok: true }>) => ReactNode, toSuccess = false) =>
    start(async () => {
      setErr(null);
      const r = await fn();
      if (!r.ok) {
        setErr(t(`err.${r.error}`));
        return;
      }
      setMode({ kind: "idle" });
      setReschedule(null);
      // a delivery day of a pickup package pays its fee on the payment page, which comes back here
      if (r.payUrl) {
        router.push(r.payUrl);
        return;
      }
      if (toSuccess && bookedBase && r.orderId) {
        router.push(`${bookedBase}${r.orderId}`);
        return;
      }
      setNotice(done(r));
      router.refresh();
    });

  // ---------------------------------------------------------------- The method of one day
  const chosenOption = data.deliveryOptions.find((o) => o.addressId === addrId) ?? null;
  /** What choosing `to` means for this day (new booking: feeState none). */
  const effectOf = (to: DayMethod, booking: CalendarBookingDto | null): SwitchEffect =>
    switchEffect({
      purchaseMethod: data.purchaseMethod,
      to,
      feeState: (booking?.feeState ?? "none") as DayFeeState,
      paidAmount: booking?.feeAmount ?? 0,
      prepaidFeePerDelivery: data.prepaidFee,
      feeNow: data.purchaseMethod === "pickup" && to === "delivery" ? (chosenOption?.fee ?? null) : null,
    });
  /** A delivery day of a pickup package needs a saved address inside the delivery range. */
  const needsAddress = (to: DayMethod) => data.purchaseMethod === "pickup" && to === "delivery";
  const addressReady = (to: DayMethod) => !needsAddress(to) || (chosenOption !== null && !chosenOption.outOfRadius);

  const methodSwitch = (value: DayMethod, onChange: (m: DayMethod) => void) => (
    <>
      <div className="sm" style={{ fontWeight: 600, margin: "2px 0 6px" }} id="day-method-label">
        {t("cust.day.method")}
      </div>
      <div className="seg" role="radiogroup" aria-labelledby="day-method-label" style={{ marginBottom: 8 }}>
        {(["delivery", "pickup"] as DayMethod[]).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={value === m} className={value === m ? "on" : ""} onClick={() => onChange(m)} data-method={m}>
            <Icon name={m === "delivery" ? "car" : "bag"} size={16} /> {methodName(m)}
          </button>
        ))}
      </div>
    </>
  );

  const pickupLine = (
    <div className="row xs muted" style={{ gap: 6, marginBottom: 8, flexWrap: "wrap" }}>
      <Icon name="bag" size={14} />
      <span className="sp">{t("cust.day.pickupLine", { cook: data.cookName, district: data.kitchen.district })}</span>
      <a className="link" href={data.kitchen.mapsHref} target="_blank" rel="noreferrer">
        {t("common.location")}
      </a>
    </div>
  );

  const addressPicker = (
    <>
      <div className="sm" style={{ fontWeight: 600, margin: "2px 0 6px" }}>
        {t("cust.day.chooseAddress")}
      </div>
      {data.deliveryOptions.length === 0 ? (
        <div className="alert am" style={{ marginBottom: 8, flexWrap: "wrap" }}>
          <Icon name="pin" />
          <span className="sp">{t("cust.day.noAddress")}</span>
          <Link href={`/account/addresses/new?next=${encodeURIComponent(data.selfPath)}`} className="btn l sm">
            {t("cust.day.addAddress")}
          </Link>
        </div>
      ) : (
        <div className="list" style={{ padding: 0, marginBottom: 8 }} role="radiogroup" aria-label={t("cust.day.chooseAddress")}>
          {data.deliveryOptions.map((o) => (
            <button
              key={o.addressId}
              type="button"
              role="radio"
              aria-checked={addrId === o.addressId}
              aria-disabled={o.outOfRadius}
              className={`li ${o.outOfRadius ? "dis" : ""}`.trim()}
              style={{ width: "100%", background: "none", border: 0, borderBottom: "1px solid var(--line)", font: "inherit", color: "inherit", textAlign: "start", cursor: o.outOfRadius ? "default" : "pointer" }}
              onClick={() => (o.outOfRadius ? undefined : setAddrId(o.addressId))}
              data-address={o.label}
            >
              <span className={`rd ${addrId === o.addressId ? "on" : ""}`.trim()} />
              <span className="sp" style={{ minWidth: 0 }}>
                <b className="sm">{o.label}</b>
                <span className="xs muted" style={{ display: "block" }}>
                  {o.district} · {t("cust.cart.approxKm", { km: o.distanceKm })}
                </span>
              </span>
              {o.outOfRadius ? <span className="chip am">{t("cust.day.outOfRadius")}</span> : <b className="sm n">{sar(o.fee)}</b>}
            </button>
          ))}
          <Link href={`/account/addresses/new?next=${encodeURIComponent(data.selfPath)}`} className="li xs" style={{ color: "var(--gd)", fontWeight: 600, textDecoration: "none" }}>
            <Icon name="plus" size={14} /> {t("cust.day.addAddress")}
          </Link>
        </div>
      )}
    </>
  );

  /** The lines under the switch: where the day goes and what happens to its fee. */
  const effectLines = (to: DayMethod, booking: CalendarBookingDto | null) => {
    if (to === "delivery" && booking?.feeState === "refunded") {
      return (
        <div className="alert am" style={{ marginBottom: 8 }} data-testid="day-fee-refunded">
          <Icon name="alert" />
          <span>{t("cust.day.refundedBlocked")}</span>
        </div>
      );
    }
    const e = effectOf(to, booking);
    if (to === "pickup") {
      return (
        <>
          {pickupLine}
          {e.kind === "prepaid_kept" ? (
            <div className="alert am" style={{ marginBottom: 8 }} data-testid="day-fee-kept">
              <Icon name="alert" />
              <span>{t("cust.day.keptNote")}</span>
            </div>
          ) : e.kind === "paid_kept" ? (
            <div className="alert am" style={{ marginBottom: 8 }} data-testid="day-fee-kept">
              <Icon name="alert" />
              <span>{t("cust.day.paidKeptNote")}</span>
            </div>
          ) : e.kind === "drop_unpaid" ? (
            <div className="alert ye" style={{ marginBottom: 8 }}>
              <Icon name="info" />
              <span>{t("cust.day.dropNote")}</span>
            </div>
          ) : null}
        </>
      );
    }
    if (data.purchaseMethod === "delivery") {
      return (
        <div className="alert gr" style={{ marginBottom: 8 }}>
          <Icon name="car" />
          <span>{t("cust.day.prepaidLine", { label: data.purchaseAddressLabel ?? "" })}</span>
        </div>
      );
    }
    return (
      <>
        {addressPicker}
        {e.kind === "paid_reused" ? (
          <div className="alert gr" style={{ marginBottom: 8 }} data-testid="day-fee-reused">
            <Icon name="card" />
            <span>{t("cust.day.paidReusedNote")}</span>
          </div>
        ) : null}
        {e.kind === "pay_now" ? (
          <div className="alert gr" style={{ marginBottom: 8 }} data-testid="day-fee-line">
            <Icon name="card" />
            <span>{t("cust.day.payLine", { fee: fmtAmount(e.amount) })}</span>
          </div>
        ) : null}
      </>
    );
  };

  const confirmBooking = () => {
    if (mode.kind !== "book" || !win || !mealId) return;
    const date = mode.date;
    if (reschedule) run(() => actions.reschedule(reschedule.orderId, date, win, mealId), () => t("cust.cal.rescheduled", { date: longDate(date) }));
    else run(() => actions.book(date, win, mealId, method, needsAddress(method) ? addrId : null), () => t("cust.cal.booked", { date: longDate(date) }), true);
  };

  // ---------------------------------------------------------------- grid
  const letters = t("cust.cal.weekdayLetters").split(",");
  const blanks = data.days.length ? data.days[0].weekday : 0;
  const cellClass = (d: CalendarDayDto) => {
    const sel = (mode.kind !== "idle" && mode.kind !== "message" && mode.date === d.date) || (reschedule && reschedule.from === d.date);
    let cls = "";
    if (d.booking) cls = d.booking.status === "delivered" ? "done" : d.booking.status === "cancelled" || d.booking.status === "rejected" ? "" : "bk";
    else if (d.state === "past") cls = "past";
    else if (d.state === "closed") cls = "closed";
    else if (d.state !== "bookable") cls = "na";
    if (d.date === data.today && !d.booking && d.state !== "bookable") cls = `today ${cls}`.trim();
    if (d.date === data.today && d.state === "bookable") cls = "today";
    if (sel) cls = `${cls} sel`.trim();
    if (mode.kind === "message" && mode.date === d.date) cls = `${cls} tap`.trim(); // D3 2-5: the tapped unavailable day
    return cls;
  };
  const monthTitle = fmtDate(`${data.year}-${String(data.month).padStart(2, "0")}-01`, locale, { month: "long", year: "numeric" });

  const mealPicker = (day: CalendarDayDto) => (
    <div className="mpick" style={{ flexWrap: "wrap" }}>
      {data.meals.map((m) => {
        const ok = mealOk(m, day);
        const why = !m.isActive ? t("cust.cal.mealInactive") : offToday(m, day) ? t("common.notAvailableToday") : m.weekdays.length && !m.weekdays.includes(day.weekday) ? t("cust.cal.onlyDays", { days: weekdayList(m.weekdays) }) : m.remainingQuantity === 0 ? t("cust.cal.quantityUsed") : soldOut(m, day) ? t("cust.day.soldOut") : m.remainingQuantity !== null ? t("cust.cal.remainingQty", { n: m.remainingQuantity }) : "";
        // An unavailable meal stays tappable to explain why (D3 2-11) but cannot be chosen.
        return (
          <button key={m.mealId} type="button" className={mealId === m.mealId ? "on" : ""} aria-disabled={!ok} onClick={() => (ok ? setMealId(m.mealId) : setMealMsg(m))} style={{ flex: "0 0 calc((100% - 16px) / 3)", minWidth: 0, opacity: ok ? 1 : 0.5 }} data-meal={m.name} data-available={ok ? "1" : "0"}>
            {m.imageUrl ? <img loading="lazy" decoding="async" src={m.imageUrl} alt="" /> : <span style={{ display: "block", height: 52, borderRadius: 11, background: "#E5EAE3", marginBottom: 4 }} />}
            {mealId === m.mealId ? (
              <span className="cb" style={{ position: "absolute", top: 10, insetInlineEnd: 10, borderRadius: "50%" }}>
                <Icon name="check" />
              </span>
            ) : null}
            {m.name}
            {why ? <small>{why}</small> : null}
          </button>
        );
      })}
    </div>
  );

  return (
    <>
      {notice ? (
        <div className="alert gr" style={{ marginBottom: 8 }} role="status">
          <Icon name="checkc" />
          <span>{notice}</span>
        </div>
      ) : null}
      {reschedule ? (
        <div className="alert ye" style={{ marginBottom: 8 }}>
          <Icon name="cal" />
          <span className="sp">{t("cust.cal.pickNewDay", { date: longDate(reschedule.from) })}</span>
          <button type="button" className="linkbtn" onClick={() => setReschedule(null)}>
            {t("common.cancel")}
          </button>
        </div>
      ) : null}
      <div className="glass" style={{ padding: "8px 10px 8px" }}>
        <div className="row" style={{ padding: "0 6px 4px" }}>
          <b style={{ fontSize: 16 }}>{monthTitle}</b>
          <span className="sp" />
          {data.monthOffset === 0 ? (
            <Link href="?m=1" className="iconbtn" style={{ width: 30, height: 30 }} aria-label={t("cust.cal.nextMonth")}>
              <Icon name="chevl" />
            </Link>
          ) : (
            <Link href="?m=0" className="iconbtn" style={{ width: 30, height: 30, transform: "scaleX(-1)" }} aria-label={t("cust.cal.prevMonth")}>
              <Icon name="chevl" />
            </Link>
          )}
        </div>
        <div className="calg cmp" data-testid="calendar">
          {letters.map((l, i) => (
            <span key={`w${i}`} className="wd">
              {l}
            </span>
          ))}
          {Array.from({ length: blanks }).map((_, i) => (
            <span key={`b${i}`} />
          ))}
          {data.days.map((d) => {
            const cls = cellClass(d);
            const tappable = d.state !== "past";
            return (
              <button key={d.date} type="button" className={`d ${cls}`.trim()} disabled={!tappable} onClick={() => tap(d)} data-date={d.date} data-state={d.booking ? "booked" : d.state} data-method={d.booking?.method} aria-label={d.booking ? `${longDate(d.date)} · ${methodName(d.booking.method)}` : longDate(d.date)}>
                <span className="n">{Number(d.date.slice(8, 10))}</span>
              </button>
            );
          })}
        </div>
        <div className="legend">
          <span>
            <i style={{ background: "#C9E6C6" }} />
            {t("cust.cal.legendBooked")}
          </span>
          <span>
            <i style={{ background: "#EEF3EC", border: "1px dashed #8FBF8E" }} />
            {t("cust.cal.legendDelivered")}
          </span>
          <span>
            <i style={{ background: "#fff", border: "1px solid #B9C1BA" }} />
            {t("cust.cal.legendAvailable")}
          </span>
          <span>
            <i style={{ background: "#D5DAD4" }} />
            {t("cust.cal.legendUnavailable")}
          </span>
        </div>
      </div>

      {mode.kind === "book"
        ? (() => {
            const day = dayOf(mode.date);
            const e = effectOf(method, null);
            const payNow = !reschedule && e.kind === "pay_now";
            const ready = !!win && !!mealId && (reschedule !== null || addressReady(method));
            return (
              <Sheet onClose={close} dock>
                <div className="row" style={{ marginBottom: 8 }}>
                  <b style={{ fontSize: 19 }}>{longDate(day.date)}</b>
                  <span className="sp" />
                  <span className="xs muted">{t("cust.cal.changeUntil", { hours: data.cutoffHours })}</span>
                </div>
                <div className="seg" style={{ marginBottom: 8 }}>
                  {data.windows.map((w) => {
                    const ok = day.bookableWindows.includes(w.start);
                    return (
                      <button key={w.start} type="button" className={win === w.start ? "on" : ""} disabled={!ok} style={{ opacity: ok ? 1 : 0.4 }} onClick={() => setWin(w.start)} data-window={w.start}>
                        {windowText(w.start, w.end)}
                      </button>
                    );
                  })}
                </div>
                {mealPicker(day)}
                {/* a moved booking keeps its method; it is changed from the booked-day sheet */}
                {reschedule ? null : (
                  <div style={{ marginTop: 10 }}>
                    {methodSwitch(method, setMethod)}
                    {effectLines(method, null)}
                  </div>
                )}
                {err ? (
                  <div className="form-err mt" role="alert">
                    {err}
                  </div>
                ) : null}
                <button type="button" className="btn g w lg" style={{ marginTop: 10 }} disabled={pending || !ready} onClick={confirmBooking} data-testid="book-confirm">
                  {pending ? t("common.loading") : reschedule ? t("cust.cal.confirmReschedule") : payNow ? t("cust.day.bookPayBtn", { amount: sar(e.amount) }) : t("cust.day.bookBtn")}
                </button>
              </Sheet>
            );
          })()
        : null}

      {mode.kind === "details"
        ? (() => {
            const day = dayOf(mode.date);
            const b = day.booking!;
            return (
              <Sheet onClose={close} dock>
                <div className="row" style={{ marginBottom: 4 }}>
                  <b style={{ fontSize: 20 }}>{longDate(day.date)}</b>
                  <span className="sp" />
                  <span className={`chip ${STATUS_CHIP[b.status] ?? ""}`.trim()}>{t(`status.${b.status}`)}</span>
                </div>
                <div className="list" style={{ padding: 0 }}>
                  <div className="li">
                    <span className="sp">{t("common.order")}</span>
                    <Link className="link n" href={`/orders/${b.orderId}`}>
                      #{b.orderId}
                    </Link>
                  </div>
                  <div className="li">
                    <span className="sp">{t("common.window")}</span>
                    <span>{windowText(b.windowStart, b.windowEnd)}</span>
                  </div>
                  <div className="li">
                    <span className="sp">{t("cust.cal.meal")}</span>
                    <span>{b.mealName}</span>
                  </div>
                  <div className="li" data-testid="day-method">
                    <span className="sp">{t("cust.day.method")}</span>
                    <span>
                      <Icon name={b.method === "delivery" ? "car" : "bag"} size={14} /> {methodName(b.method)}
                      {b.method === "delivery" && b.addressLabel ? ` · ${b.addressLabel}` : ""}
                    </span>
                    {b.feeState === "paid" ? <span className="chip gr">{t("cust.day.feePaidChip")}</span> : b.feeState === "due" ? <span className="chip am">{t("cust.day.feeDueChip")}</span> : null}
                  </div>
                  {b.pin && b.status !== "delivered" ? (
                    <div className="li">
                      <span className="sp">{t("common.pin")}</span>
                      <b className="n" style={{ letterSpacing: ".14em" }}>
                        {b.pin}
                      </b>
                    </div>
                  ) : null}
                </div>
                {b.feeState === "due" && b.feePaymentId ? (
                  <div className="alert am" style={{ marginTop: 8, flexWrap: "wrap" }} data-testid="day-fee-due">
                    <Icon name="card" />
                    <span className="sp">{t("cust.day.feeDue", { minutes: data.payMinutes })}</span>
                    <Link href={`/pay/${b.feePaymentId}`} className="btn g sm">
                      {t("cust.day.payFee")} · {sar(b.feeAmount)}
                    </Link>
                  </div>
                ) : null}
                <div className={`alert ${b.canChange ? "gr" : "ye"}`} style={{ marginTop: 8 }}>
                  <Icon name="info" />
                  <span>{b.canChange ? t("cust.cal.canChange", { hours: data.cutoffHours }) : t("cust.cal.cannotChange")}</span>
                </div>
                {b.canChange ? (
                  <>
                    <button
                      type="button"
                      className="btn l lg w"
                      style={{ marginTop: 12 }}
                      onClick={() => {
                        setErr(null);
                        setMethod(b.method === "delivery" ? "pickup" : "delivery");
                        setAddrId(firstAddress);
                        setMode({ kind: "switch", date: day.date });
                      }}
                      data-testid="change-method"
                    >
                      <Icon name={b.method === "delivery" ? "bag" : "car"} /> {t("cust.day.changeMethod")}
                    </button>
                    <div className="row" style={{ gap: 8, marginTop: 8 }}>
                      <button
                        type="button"
                        className="btn l lg sp"
                        onClick={() => {
                          setReschedule({ orderId: b.orderId, mealId: b.mealId, from: day.date });
                          setMode({ kind: "idle" });
                        }}
                      >
                        <Icon name="edit" /> {t("cust.cal.reschedule")}
                      </button>
                      <button type="button" className="btn soft lg sp" style={{ color: "var(--red)" }} onClick={() => setMode({ kind: "cancel", date: day.date })}>
                        <Icon name="x" /> {t("cust.cal.cancelBooking")}
                      </button>
                    </div>
                  </>
                ) : null}
              </Sheet>
            );
          })()
        : null}

      {mode.kind === "switch"
        ? (() => {
            const day = dayOf(mode.date);
            const b = day.booking!;
            const same = method === b.method;
            const blocked = method === "delivery" && b.feeState === "refunded";
            const e = effectOf(method, b);
            const ready = !same && !blocked && addressReady(method);
            const label = e.kind === "pay_now" ? t("cust.day.switchPayBtn", { amount: sar(e.amount) }) : method === "pickup" ? t("cust.day.switchToPickupBtn") : t("cust.day.switchToDeliveryBtn");
            const done = (_r: Extract<BookingResult, { ok: true }>) => t("cust.day.switched", { date: longDate(day.date), method: methodName(method) });
            return (
              <Sheet onClose={close} dock>
                <div className="row" style={{ marginBottom: 8 }}>
                  <b style={{ fontSize: 19 }}>{t("cust.day.switchTitle", { date: longDate(day.date) })}</b>
                </div>
                {methodSwitch(method, setMethod)}
                {same ? null : effectLines(method, b)}
                {err ? (
                  <div className="form-err mt" role="alert">
                    {err}
                  </div>
                ) : null}
                <div className="row" style={{ gap: 8, marginTop: 10 }}>
                  <button type="button" className="btn soft lg sp" disabled={pending} onClick={() => setMode({ kind: "details", date: day.date })}>
                    {t("cust.cal.back")}
                  </button>
                  <button type="button" className="btn g lg sp" disabled={pending || !ready} onClick={() => run(() => actions.switchMethod(b.orderId, method, needsAddress(method) ? addrId : null), done)} data-testid="switch-confirm">
                    {pending ? t("common.loading") : label}
                  </button>
                </div>
              </Sheet>
            );
          })()
        : null}

      {mode.kind === "cancel"
        ? (() => {
            const day = dayOf(mode.date);
            const b = day.booking!;
            const lines: ReactNode[] = [t("cust.cal.cancelText")];
            if (b.feeState === "paid") lines.push(t("cust.day.cancelRefund", { amount: fmtAmount(b.feeAmount) }));
            return (
              <MessageSheet
                icon="cal"
                tone="am"
                title={t("cust.cal.cancelTitle", { date: longDate(day.date) })}
                lines={lines}
                error={err}
                onClose={close}
                buttons={[
                  { label: pending ? t("common.loading") : t("cust.cal.cancelYes"), cls: "red", disabled: pending, onClick: () => run(() => actions.cancel(b.orderId), (r) => (r.refund ? t("cust.day.cancelledRefund", { date: longDate(day.date), amount: fmtAmount(r.refund) }) : t("cust.cal.cancelled", { date: longDate(day.date) }))) },
                  { label: t("cust.cal.back"), cls: "soft", disabled: pending, onClick: () => setMode({ kind: "details", date: day.date }) },
                ]}
              />
            );
          })()
        : null}

      {mode.kind === "message" ? (
        <MessageSheet
          icon={mode.state === "closed" ? "cal" : mode.state === "full" ? "alert" : "info"}
          tone={mode.state === "full" ? "" : mode.state === "closed" ? "ne" : "am"}
          title={t(`cust.cal.msg.${mode.state}.title`)}
          lines={[t(`cust.cal.msg.${mode.state}.text`, { date: longDate(mode.date), hours: data.leadHours, cook: data.cookName }), t("cust.cal.pickAnother")]}
          onClose={close}
          buttons={[{ label: t("cust.cal.chooseAnother"), cls: "g", onClick: close }]}
        />
      ) : null}

      {mealMsg && mode.kind === "book"
        ? (() => {
            const day = dayOf(mode.date);
            const weekdayIssue = mealMsg.weekdays.length > 0 && !mealMsg.weekdays.includes(day.weekday);
            const usedUp = !weekdayIssue && mealMsg.remainingQuantity === 0;
            const soldOutDay = !weekdayIssue && !usedUp && soldOut(mealMsg, day);
            return (
              <MessageSheet
                icon="info"
                tone="am"
                title={weekdayIssue ? t("cust.cal.msg.mealNa.title", { meal: mealMsg.name, weekday: WEEKDAYS[locale][day.weekday] }) : usedUp ? t("cust.cal.msg.mealUsed.title", { meal: mealMsg.name }) : soldOutDay ? t("cust.day.soldOut") : t("err.meal_unavailable")}
                lines={weekdayIssue ? [t("cust.cal.msg.mealNa.text", { meal: mealMsg.name, days: weekdayList(mealMsg.weekdays) }), t("cust.cal.msg.mealNa.hint")] : usedUp ? [t("cust.cal.msg.mealUsed.text", { meal: mealMsg.name })] : soldOutDay ? [t("cust.day.soldOutText", { meal: mealMsg.name })] : [mealMsg.isActive && offToday(mealMsg, day) ? t("common.notAvailableToday") : t("cust.cal.mealInactive")]}
                onClose={() => setMealMsg(null)}
                buttons={[{ label: t("cust.cal.pickOtherMeal"), cls: "g", onClick: () => setMealMsg(null) }]}
              />
            );
          })()
        : null}
    </>
  );
}
