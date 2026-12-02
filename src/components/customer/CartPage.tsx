"use client";
// Cart screen (D3 04, 1-17, 3-4): lines with steppers, notes, instant / scheduled with the next
// seven days and the fixed windows (settings), delivery / pickup, and a quote from the server
// (fee, distance, preparation time, problems). The server prices everything again at checkout.
// - a quantity change needs no server call. The subtotal and the total update at once from the
//   quote's unit prices and fee (the fee depends on the distance only); the server is asked again
//   only when the meals, the day, the window, the address or the fulfilment change. Each line has a
//   remove (✕) button with «تراجع».
// - a line never goes above the portions left on the order's day or the per-order cap.
// - a closed kitchen shows one card with «طلب لوقت لاحق», not two warnings and a dead button.
// On a wide screen the details (meals, notes, when, how) and the summary with the button
// sit side by side; the summary stays in view (sticky). On a phone the order of the blocks is the same.
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { Money } from "@/components/ui";
import { useLocale, useT } from "@/i18n/client";
import { ALLERGIES, labelOf } from "@/domain/lists";
import { MAX_QTY_PER_MEAL_IN_ORDER } from "@/domain/daily-quantity";
import { addDays, fmtDate, fmtHhmm, WEEKDAYS_SHORT, weekdayOf } from "@/lib/time";
import WindowRange from "./WindowRange";
import { clearCart, readCart, readLoc, setQty, useCart, writeCart, type Cart, type CartItem } from "./cart";
import { mealsCountText, slotDayLabel } from "./MenuList";
import type { CartQuoteInput, CartQuoteResult } from "./types";

export interface CartPageProps {
  today: string;
  windows: { start: string; end: string; name: string }[];
  leadHours: number;
  me: { addresses: { id: number; label: string; district: string }[]; defaultAddressId: number | null } | null;
  quote: (input: CartQuoteInput) => Promise<CartQuoteResult>;
}

/** How long «تراجع» stays after a meal is removed, in milliseconds. */
const UNDO_MS = 6000;
/** Wait after the last change before asking the server again, in milliseconds. */
const QUOTE_DEBOUNCE_MS = 250;
/** Problems that the "order for later" button solves (the kitchen is closed now, or the day is closed or full). */
const LATER_PROBLEMS = ["cook_closed", "day_closed", "capacity_full"];

/** Whether a window of that day still respects the lead time (also used by the kitchen's cart panel). */
export function windowBookable(date: string, start: string, leadHours: number): boolean {
  return new Date(`${date}T${start}:00+03:00`).getTime() - Date.now() >= leadHours * 3_600_000;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export default function CartPage({ today, windows, leadHours, me, quote }: CartPageProps) {
  const t = useT();
  const locale = useLocale();
  const cart = useCart();
  const [q, setQ] = useState<CartQuoteResult | null>(null);
  const [pending, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [removed, setRemoved] = useState<{ item: CartItem; index: number; snapshot: Cart } | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => setHydrated(true), []);
  useEffect(() => () => {
    if (undoTimer.current) clearTimeout(undoTimer.current);
  }, []);

  // The server is asked again only when something other than a quantity changes.
  const key = cart
    ? JSON.stringify([cart.cookId, cart.items.map((i) => i.mealId).sort((a, b) => a - b), cart.fulfillment, cart.addressId, cart.orderType, cart.scheduledDate, cart.windowStart])
    : "";
  useEffect(() => {
    if (!cart || !cart.items.length) {
      setQ(null);
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const current = readCart() ?? cart;
      const loc = readLoc();
      const input: CartQuoteInput = {
        cookId: current.cookId,
        items: current.items.map((i) => ({ mealId: i.mealId, quantity: Math.min(i.qty, MAX_QTY_PER_MEAL_IN_ORDER) })),
        fulfillmentType: current.fulfillment,
        addressId: me && current.addressId ? current.addressId : undefined,
        latLng: loc ? { lat: loc.lat, lng: loc.lng } : undefined,
        orderType: current.orderType,
        scheduledDate: current.scheduledDate,
        windowStart: current.windowStart,
        windowEnd: current.windowEnd,
      };
      start(async () => {
        try {
          setQ(await quote(input));
        } catch {
          setQ({ ok: false, error: "network" });
        }
      });
    }, QUOTE_DEBOUNCE_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const removeLine = useCallback((c: Cart, it: CartItem) => {
    const index = c.items.findIndex((i) => i.mealId === it.mealId);
    setRemoved({ item: it, index, snapshot: c });
    writeCart({ ...c, items: c.items.filter((i) => i.mealId !== it.mealId) });
    if (undoTimer.current) clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setRemoved(null), UNDO_MS);
  }, []);

  const undo = () => {
    if (!removed) return;
    const cur = readCart();
    if (cur && cur.cookId === removed.snapshot.cookId) {
      if (!cur.items.some((i) => i.mealId === removed.item.mealId)) {
        const items = [...cur.items];
        items.splice(Math.min(removed.index, items.length), 0, removed.item);
        writeCart({ ...cur, items });
      }
    } else {
      writeCart(removed.snapshot);
    }
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setRemoved(null);
  };

  const undoToast =
    removed && hydrated
      ? createPortal(
          <div className="toasts" role="status">
            <div className="toast ok">
              <Icon name="check" />
              <span style={{ flex: 1 }}>{t("cust.cart.removed", { meal: removed.item.name })}</span>
              <button type="button" className="toast-undo" onClick={undo}>
                {t("cust.cart.undo")}
              </button>
              <button type="button" className="toast-x" aria-label={t("common.close")} onClick={() => setRemoved(null)}>
                <Icon name="x" />
              </button>
            </div>
          </div>,
          document.body,
        )
      : null;

  if (!hydrated) return <div className="empty">{t("common.loading")}</div>;
  if (!cart || !cart.items.length) {
    return (
      <>
        <div className="empty">
          <div className="nic" style={{ margin: "0 auto 10px", width: 48, height: 48 }}>
            <Icon name="bag" size={24} />
          </div>
          <div>{t("cust.cart.empty")}</div>
          <Link href="/" className="btn g mt">
            {t("cust.cart.browse")}
          </Link>
        </div>
        {undoToast}
      </>
    );
  }

  const update = (next: Cart) => writeCart(next);
  // Meals that no longer exist, or a kitchen that is gone, from the failed quote
  const stale = q && !q.ok ? (q.stale ?? null) : null;
  const kitchenGone = stale?.kitchenGone ?? false;
  const missingIds = stale?.missingMealIds ?? [];
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const dayHasWindow = (d: string) => windows.some((w) => windowBookable(d, w.start, leadHours)) && blockOf(d) === null;
  const quoteOk = q && q.ok ? q : null;
  // The reason a day cannot be chosen, from the server (closed, full, daily quantity used up, meal not offered)
  const blockOf = (d: string): string | null => quoteOk?.dayBlocks.find((x) => x.date === d)?.block ?? null;
  const cartMealIds = cart.items.map((i) => i.mealId);
  const laterSlot = quoteOk?.laterSlots.find((sl) => !sl.soldOutMealIds?.some((id) => cartMealIds.includes(id))) ?? null;
  const toSlot = (slot: { date: string; windowStart: string; windowEnd: string }) => update({ ...cart, orderType: "scheduled", scheduledDate: slot.date, windowStart: slot.windowStart, windowEnd: slot.windowEnd });
  const pickScheduled = () => {
    if (laterSlot) {
      toSlot(laterSlot);
      return;
    }
    const firstDay = days.find(dayHasWindow) ?? days[1];
    const firstWin = windows.find((w) => windowBookable(firstDay, w.start, leadHours)) ?? windows[0];
    update({ ...cart, orderType: "scheduled", scheduledDate: cart.scheduledDate ?? firstDay, windowStart: cart.windowStart ?? firstWin?.start, windowEnd: cart.windowEnd ?? firstWin?.end });
  };
  const pickDay = (d: string) => {
    const ok = windows.find((w) => w.start === cart.windowStart && windowBookable(d, w.start, leadHours)) ?? windows.find((w) => windowBookable(d, w.start, leadHours));
    update({ ...cart, scheduledDate: d, windowStart: ok?.start, windowEnd: ok?.end });
  };

  // ---- local figures: the quote gives unit prices, limits and the fee; quantities are local
  const lineInfo = (mealId: number) => quoteOk?.lines.find((l) => l.mealId === mealId);
  const unitOf = (it: CartItem) => lineInfo(it.mealId)?.unitPrice ?? it.price;
  const maxOf = (it: CartItem) => lineInfo(it.mealId)?.maxQuantity ?? MAX_QTY_PER_MEAL_IN_ORDER;
  const overLeft = (it: CartItem) => {
    const left = lineInfo(it.mealId)?.portionsLeft ?? null;
    return left !== null && it.qty > left;
  };
  const subtotal = round2(cart.items.reduce((s, it) => s + unitOf(it) * it.qty, 0));
  const allergyLines = quoteOk ? quoteOk.lines.filter((l) => l.allergyMatches.length && cart.items.some((i) => i.mealId === l.mealId)) : [];
  const needsAddress = quoteOk ? quoteOk.problems.includes("validation") : false;
  let problems = quoteOk ? quoteOk.problems.filter((p) => p !== "validation" && p !== "daily_quantity") : [];
  // one cause, one message: a closed kitchen for an order "now" hides "the day is closed"
  if (problems.includes("cook_closed")) problems = problems.filter((p) => p !== "day_closed" && p !== "capacity_full");
  if (cart.items.some(overLeft)) problems.push("daily_quantity");
  const laterProblem = problems.find((p) => LATER_PROBLEMS.includes(p)) ?? null;
  const otherProblems = problems.filter((p) => p !== laterProblem);
  // a quote that could not be made (e.g. a meal that no longer exists) blocks the checkout too
  const blocking = problems.length > 0 || (q !== null && !q.ok);
  const fee = cart.fulfillment === "pickup" ? 0 : quoteOk && !needsAddress ? quoteOk.deliveryFee : null;
  const total = round2(subtotal + (fee ?? 0));
  const addr = me?.addresses.find((a) => a.id === cart.addressId);
  const count = cart.items.reduce((s, i) => s + i.qty, 0);

  return (
    <div className="dk2">
      <div className="dk-main">
      <div className="glass list cart-lines">
        {cart.items.map((it) => {
          const info = lineInfo(it.mealId);
          const max = maxOf(it);
          const over = overLeft(it);
          const atMax = it.qty >= max;
          return (
            <div key={it.mealId} className="li" data-meal={it.name}>
              {it.image ? <img loading="lazy" decoding="async" className="ph" src={it.image} width={52} height={52} alt="" style={{ width: 52, height: 52 }} /> : <span className="ph" style={{ width: 52, height: 52, display: "block" }} />}
              <div className="sp line-info">
                <b>{it.name}</b>
                <div className="xs muted">
                  <span className="n">{unitOf(it).toFixed(2)}</span> × <span className="n">{it.qty}</span>
                </div>
                {info && info.allergyMatches.length ? (
                  <div className="allergy nw">
                    <Icon name="alert" />
                    <span>{info.allergyMatches.map((k) => labelOf(ALLERGIES, k, locale)).join(locale === "ar" ? "، " : ", ")}</span>
                  </div>
                ) : null}
                {info && !info.available ? <span className="chip rd">{t("err.meal_unavailable")}</span> : null}
                {missingIds.includes(it.mealId) ? (
                  <span className="chip rd" role="status" data-testid="line-missing">
                    {t("cust.cart.mealGone")}
                  </span>
                ) : null}
                {(info && !info.available) || missingIds.includes(it.mealId) ? (
                  <button type="button" className="btn soft sm" style={{ marginTop: 6 }} onClick={() => removeLine(cart, it)} data-testid="line-remove">
                    <Icon name="x" size={14} /> {t("cust.cart.removeFromCart")}
                  </button>
                ) : null}
                {info && info.available && over ? (
                  <span className="chip rd" role="status">
                    {info.portionsLeft === 0 ? t("cust.cart.soldOutDay") : t("cust.cart.leftForDay", { n: info.portionsLeft ?? 0 })}
                  </span>
                ) : null}
                {!over && atMax && it.qty > 1 ? (
                  <div className="xs" style={{ color: "var(--amber)", fontWeight: 600 }} role="status">
                    {info?.portionsLeft === max ? t("cust.menu.leftReached", { n: max }) : t("cust.menu.maxPerOrder", { n: max })}
                  </div>
                ) : null}
              </div>
              <div className="line-ctl">
                <span className="qty">
                  <button type="button" aria-label={t("cust.menu.addOne")} onClick={() => update(setQty(cart, it.mealId, Math.min(it.qty + 1, max)))} disabled={atMax}>
                    <i>
                      <Icon name="plus" />
                    </i>
                  </button>
                  <span className="n">{it.qty}</span>
                  <button type="button" aria-label={t("cust.menu.removeOne")} onClick={() => (it.qty > 1 ? update(setQty(cart, it.mealId, it.qty - 1)) : removeLine(cart, it))}>
                    <i>
                      <Icon name="minus" />
                    </i>
                  </button>
                </span>
                <span className="price n" style={{ minWidth: 48, textAlign: "end" }}>
                  {round2(unitOf(it) * it.qty).toFixed(2)}
                </span>
                <button type="button" className="line-x" aria-label={t("cust.cart.removeMeal", { meal: it.name })} onClick={() => removeLine(cart, it)}>
                  <Icon name="x" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {allergyLines.length ? (
        <div className="alert rdw" style={{ marginTop: 8 }}>
          <Icon name="alert" />
          <span>
            <b>{t("cust.checkout.allergyTitle")}</b> {allergyLines.map((l) => t("cust.checkout.allergyLine", { meal: l.name, list: l.allergyMatches.map((k) => labelOf(ALLERGIES, k, locale)).join(locale === "ar" ? "، " : ", ") })).join(" ")}
          </span>
        </div>
      ) : null}

      <div className="sec">{t("cust.cart.notes")}</div>
      <div className="field" style={{ margin: 0 }}>
        <textarea className="in" rows={2} maxLength={500} placeholder={t("cust.cart.notesHint")} aria-label={t("cust.cart.notes")} value={cart.notes} onChange={(e) => update({ ...cart, notes: e.target.value })} style={{ minHeight: 56 }} />
      </div>

      <div className="sec">{t("cust.cart.when")}</div>
      <div className="seg">
        <button type="button" className={cart.orderType === "instant" ? "on" : ""} onClick={() => update({ ...cart, orderType: "instant", scheduledDate: undefined, windowStart: undefined, windowEnd: undefined })}>
          {t("cust.cart.now")}
        </button>
        <button type="button" className={cart.orderType === "scheduled" ? "on" : ""} onClick={pickScheduled}>
          {t("cust.cart.later")}
        </button>
      </div>
      {cart.orderType === "scheduled" ? (
        <>
          <div className="row" style={{ gap: 6, marginTop: 10, overflowX: "auto", paddingBottom: 2 }}>
            {days.map((d, i) => {
              const off = !dayHasWindow(d);
              const on = cart.scheduledDate === d;
              const why = blockOf(d);
              const reason = why ? t(`cust.cart.dayBlock.${why}`) : t("cust.cart.dayOff");
              return (
                <button key={d} type="button" className={`dayc ${on ? "on" : ""} ${off ? "off" : ""}`.trim()} disabled={off} title={off ? reason : undefined} aria-label={off ? `${fmtDate(d, locale, { weekday: "long", day: "numeric", month: "long" })} · ${reason}` : undefined} onClick={() => pickDay(d)} style={{ font: "inherit", cursor: off ? "default" : "pointer", minWidth: 44 }}>
                  <small>{i === 0 ? t("common.today") : i === 1 ? t("common.tomorrow") : WEEKDAYS_SHORT[locale][weekdayOf(d)]}</small>
                  <b className="n">{Number(d.slice(8, 10))}</b>
                  <em>{off ? reason : fmtDate(d, locale, { month: "short" })}</em>
                </button>
              );
            })}
          </div>
          <div className="row" style={{ gap: 6, marginTop: 8, flexWrap: "wrap" }}>
            {windows.map((w) => {
              const ok = cart.scheduledDate ? windowBookable(cart.scheduledDate, w.start, leadHours) : false;
              const on = cart.windowStart === w.start;
              return (
                <button key={w.start} type="button" className={`pill ${on ? "on" : ""}`.trim()} disabled={!ok} style={{ opacity: ok ? 1 : 0.45 }} onClick={() => update({ ...cart, windowStart: w.start, windowEnd: w.end })}>
                  {w.name ? `${w.name} · ` : ""}
                  <WindowRange start={w.start} end={w.end} locale={locale} />
                </button>
              );
            })}
          </div>
          <div className="xs muted mt">{t("cust.cart.leadHint", { hours: leadHours })}</div>
        </>
      ) : null}

      <div className="sec">{t("cust.cart.how")}</div>
      <div className="seg">
        <button type="button" className={cart.fulfillment === "delivery" ? "on" : ""} onClick={() => update({ ...cart, fulfillment: "delivery", addressId: cart.addressId ?? me?.defaultAddressId ?? undefined })}>
          {t("common.delivery")}
        </button>
        <button type="button" className={cart.fulfillment === "pickup" ? "on" : ""} onClick={() => update({ ...cart, fulfillment: "pickup" })}>
          {t("common.pickup")}
        </button>
      </div>
      {cart.fulfillment === "delivery" && me && me.addresses.length ? (
        <div className="row" style={{ gap: 6, marginTop: 8, flexWrap: "wrap" }}>
          {me.addresses.map((a) => (
            <button key={a.id} type="button" className={`pill ${cart.addressId === a.id ? "on" : ""}`.trim()} onClick={() => update({ ...cart, addressId: a.id })}>
              <Icon name="pin" /> {a.label}
            </button>
          ))}
        </div>
      ) : null}
      </div>

      <div className="dk-side sticky">
      <div className="glass" style={{ padding: "12px 16px", marginTop: 14 }}>
        <div className="row sm">
          <span>{t("common.subtotal")}</span>
          <span className="sp" />
          <Money value={subtotal} locale={locale} className="" />
        </div>
        <div className="row sm" style={{ marginTop: 4 }}>
          <span>
            {t("common.deliveryFee")}
            {quoteOk && quoteOk.distanceKm !== null && cart.fulfillment === "delivery" ? ` (${t("cust.cart.approxKm", { km: quoteOk.distanceKm })})` : ""}
          </span>
          <span className="sp" />
          {pending && cart.fulfillment === "delivery" ? <span className="spin" role="status" aria-label={t("common.loading")} /> : null}
          {fee !== null ? <Money value={fee} locale={locale} className="" /> : <span className="xs muted">{t("cust.cart.feeAtCheckout")}</span>}
        </div>
        <div className="row" style={{ marginTop: 6, paddingTop: 8, borderTop: "1px solid var(--line)" }}>
          <b style={{ fontSize: 19 }}>{t("common.total")}</b>
          <span className="sp" />
          <b style={{ fontSize: 21 }}>
            <Money value={total} locale={locale} className="" />
          </b>
        </div>
        <div className="xs muted" style={{ marginTop: 2 }}>
          {cart.fulfillment === "pickup" ? (
            <>
              <Icon name="pin" size={14} /> {t("cust.cart.pickupFrom", { cook: cart.kitchenName, district: quoteOk?.cookDistrict ?? "" })}
            </>
          ) : quoteOk?.prepMinutes ? (
            <>
              <Icon name="clock" size={14} /> {t("cust.cart.prepTime", { n: quoteOk.prepMinutes })}
            </>
          ) : addr ? (
            <>
              <Icon name="pin" size={14} /> {addr.label} · {addr.district}
            </>
          ) : null}
        </div>
      </div>

      {q && !q.ok && kitchenGone ? (
        <div className="alert am mt" role="alert" data-testid="kitchen-gone">
          <Icon name="alert" />
          <span style={{ flex: 1 }}>
            {t("cust.cart.kitchenGone")}
            <button type="button" className="btn g sm w" style={{ marginTop: 8 }} onClick={() => clearCart()}>
              {t("cust.cart.clearCart")}
            </button>
          </span>
        </div>
      ) : q && !q.ok && missingIds.length === 0 ? (
        <div className="alert am mt" role="alert">
          <Icon name="alert" />
          <span>{q.error === "network" ? t("common.error.network") : q.error === "validation" ? t("cust.cart.checkLines") : t(`err.${q.error}`)}</span>
        </div>
      ) : null}
      {laterProblem ? (
        <div className="alert am mt closed-card" role="status" data-problem={laterProblem}>
          <Icon name="clock" />
          <span style={{ flex: 1 }}>
            <b>{t(`err.${laterProblem}`)}</b>
            {laterSlot ? (
              <>
                <br />
                {t("cust.closed.nearest", { day: slotDayLabel(t, laterSlot.date, locale, today), time: fmtHhmm(laterSlot.windowStart, locale) })}
                <button type="button" className="btn g sm w" style={{ marginTop: 8 }} onClick={() => toSlot(laterSlot)}>
                  <Icon name="cal" /> {cart.orderType === "instant" ? t("cust.closed.orderLater") : t("cust.cart.pickNearest")}
                </button>
              </>
            ) : (
              <>
                <br />
                {t("cust.closed.noSlot")}
              </>
            )}
          </span>
        </div>
      ) : null}
      {otherProblems.map((p) => (
        <div key={p} className="alert am mt" data-problem={p}>
          <Icon name="alert" />
          <span>{t(`err.${p}`)}</span>
        </div>
      ))}
      {needsAddress && cart.fulfillment === "delivery" ? (
        <div className="alert ye mt">
          <Icon name="info" />
          <span>{me ? t("cust.cart.chooseAddress") : t("cust.cart.addressAtCheckout")}</span>
        </div>
      ) : null}

      <div className="xs muted center mt">{t("cust.cart.oneCook", { count: mealsCountText(t, count), cook: cart.kitchenName })}</div>
      {blocking ? (
        <>
          <span className="btn w lg off" style={{ marginTop: 10 }} aria-disabled>
            {t("cust.cart.checkout")}
          </span>
          {/* The reason the button is off */}
          <div className="xs center mt" style={{ color: "var(--amber)", fontWeight: 600 }} role="status" data-testid="checkout-blocked">
            {kitchenGone ? t("cust.cart.blockedKitchen") : missingIds.length || quoteOk?.lines.some((l) => !l.available) ? t("cust.cart.blockedMeal") : t("cust.cart.blockedProblem")}
          </div>
        </>
      ) : (
        <Link href="/checkout" className="btn g w lg" style={{ marginTop: 10 }}>
          {t("cust.cart.checkout")}
        </Link>
      )}
      </div>
      {undoToast}
    </div>
  );
}
