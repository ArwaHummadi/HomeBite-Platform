"use client";
// Kitchen menu with the add/remove steppers, the allergy warnings (rule 9), the one-cook-per-cart
// conflict sheet (D3 3-2) and the floating cart bar (D3 03).
// - meals grouped by category (fixed CATEGORIES order) with a sticky row of category chips.
// - never more than the portions left today (MEAL.daily_quantity) or the per-order cap; the
//   meal shows «المتبقي اليوم: n» when few portions are left.
// - a closed kitchen stays fully browsable; only an "add now" opens the closed-kitchen window
//   with three choices: order for later, browse the menu, browse other kitchens.
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { useNotice } from "@/components/Notice";
import { Money } from "@/components/ui";
import { useLocale, useT } from "@/i18n/client";
import { labelOf, ALLERGIES, CATEGORIES } from "@/domain/lists";
import { MAX_QTY_PER_MEAL_IN_ORDER, maxOrderable, showPortionsLeft } from "@/domain/daily-quantity";
import { slotForMeal, type OrderSlot } from "@/domain/opening";
import { addDays, fmtDate, fmtHhmm, riyadhDateString, WEEKDAYS } from "@/lib/time";
import { cartCount, cartSubtotal, useCart, writeCart, type Cart } from "./cart";
import { MessageSheet } from "./Overlay";
import Overlay from "./Overlay";

export interface MenuMeal {
  id: number;
  name: string;
  description: string;
  category: string;
  price: number;
  imageUrl: string | null;
  prepTimeMinutes: number | null;
  allergens: string[];
  allergyMatches: string[];
  weekdays: number[];
  availableToday: boolean;
  todayWeekdayOk: boolean;
  /** portions left today; null = the cook set no daily quantity */
  portionsLeftToday: number | null;
}

export interface MenuCook {
  id: number;
  slug: string;
  kitchenName: string;
  openNow: boolean;
  /** lines of the closed-kitchen window, written on the server («لا تُستقبل طلبات فورية الآن…») */
  closedLines: string[];
  /** bookable slots of the coming week, nearest first (closed kitchen only) */
  laterSlots: OrderSlot[];
}

export function mealsCountText(t: (k: string, v?: Record<string, string | number>) => string, n: number): string {
  if (n === 1) return t("cust.meals.one");
  if (n === 2) return t("cust.meals.two");
  if (n >= 3 && n <= 10) return t("cust.meals.few", { n });
  return t("cust.meals.many", { n });
}

/** "اليوم" / "غداً" / "الأحد 16 نوفمبر" for a slot date. */
export function slotDayLabel(t: (k: string) => string, date: string, locale: "ar" | "en", today: string = riyadhDateString()): string {
  if (date === today) return t("common.today");
  if (date === addDays(today, 1)) return t("common.tomorrow");
  return fmtDate(date, locale);
}

const OTHER = "__other";

export default function MenuList({
  cook,
  meals,
  defaultFulfillment,
  defaultAddressId,
  othersHref,
  initialCategory,
}: {
  cook: MenuCook;
  meals: MenuMeal[];
  defaultFulfillment: "delivery" | "pickup";
  defaultAddressId?: number;
  /** "browse other kitchens": the home list at the same browsing position */
  othersHref: string;
  /** category key to open at (from the home category filter) */
  initialCategory?: string;
}) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const notice = useNotice();
  const cart = useCart();
  const [conflict, setConflict] = useState<{ meal: MenuMeal } | null>(null);
  // the closed-kitchen window; `replace` = the new cart replaces a cart of another kitchen
  const [closed, setClosed] = useState<{ meal: MenuMeal; replace: boolean } | null>(null);
  const mine = cart && cart.cookId === cook.id ? cart : null;
  const scheduled = mine?.orderType === "scheduled";

  const qtyOf = (mealId: number) => mine?.items.find((i) => i.mealId === mealId)?.qty ?? 0;
  /** Today's limits apply to an order for now; a scheduled cart is checked for its own day in the cart. */
  const maxOf = (m: MenuMeal) => (scheduled ? MAX_QTY_PER_MEAL_IN_ORDER : maxOrderable(m.portionsLeftToday));

  const item = (meal: MenuMeal) => ({ mealId: meal.id, name: meal.name, price: meal.price, qty: 1, image: meal.imageUrl });
  const startCart = (meal: MenuMeal): Cart => ({
    cookId: cook.id,
    slug: cook.slug,
    kitchenName: cook.kitchenName,
    items: [item(meal)],
    fulfillment: defaultFulfillment,
    addressId: defaultFulfillment === "delivery" ? defaultAddressId : undefined,
    orderType: "instant",
    notes: "",
  });
  const withOneMore = (base: Cart, meal: MenuMeal, max: number): Cart => {
    const exists = base.items.find((i) => i.mealId === meal.id);
    return { ...base, items: exists ? base.items.map((i) => (i.mealId === meal.id ? { ...i, qty: Math.min(i.qty + 1, max) } : i)) : [...base.items, item(meal)] };
  };

  /** "Add now" path: a closed kitchen opens the window instead of adding an instant order. */
  const add = (meal: MenuMeal) => {
    if (cart && cart.cookId !== cook.id && cart.items.length) {
      setConflict({ meal });
      return;
    }
    if (!cook.openNow && !scheduled) {
      setClosed({ meal, replace: false });
      return;
    }
    if (!mine) {
      writeCart(startCart(meal));
      return;
    }
    if (qtyOf(meal.id) >= maxOf(meal)) return;
    writeCart(withOneMore(mine, meal, maxOf(meal)));
  };
  const remove = (meal: MenuMeal) => {
    if (!mine) return;
    writeCart({ ...mine, items: mine.items.map((i) => (i.mealId === meal.id ? { ...i, qty: i.qty - 1 } : i)).filter((i) => i.qty > 0) });
  };

  /** "طلب لوقت لاحق": add the meal and switch the cart to scheduled at the nearest slot the meal is offered on. */
  const orderLater = (meal: MenuMeal, replace: boolean, slot: OrderSlot) => {
    const base = replace || !mine ? startCart(meal) : withOneMore(mine, meal, MAX_QTY_PER_MEAL_IN_ORDER);
    writeCart({ ...base, orderType: "scheduled", scheduledDate: slot.date, windowStart: slot.windowStart, windowEnd: slot.windowEnd });
    setClosed(null);
    notice.ok(t("cust.closed.scheduledToast", { day: slotDayLabel(t, slot.date, locale), time: fmtHhmm(slot.windowStart, locale) }));
  };

  const weekdayList = (days: number[]) => days.map((d) => WEEKDAYS[locale][d]).join(locale === "ar" ? " و" : ", ");
  const count = cartCount(mine);

  // ---- Groups in the fixed CATEGORIES order; a meal with an unknown key goes to "other"
  const groups = useMemo(() => {
    const known = CATEGORIES.map((c) => ({ key: c.key, label: c[locale], meals: meals.filter((m) => m.category === c.key) })).filter((g) => g.meals.length);
    const rest = meals.filter((m) => !CATEGORIES.some((c) => c.key === m.category));
    return rest.length ? [...known, { key: OTHER, label: t("cust.menu.otherCategory"), meals: rest }] : known;
  }, [meals, locale, t]);
  const [active, setActive] = useState<string>(groups.some((g) => g.key === initialCategory) ? initialCategory! : (groups[0]?.key ?? ""));
  const sectionRefs = useRef(new Map<string, HTMLElement>());
  const jumping = useRef(false);

  const jumpTo = (key: string, smooth = true) => {
    const el = sectionRefs.current.get(key);
    if (!el) return;
    setActive(key);
    jumping.current = true;
    el.scrollIntoView({ block: "start", behavior: smooth && !window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto" });
    window.setTimeout(() => (jumping.current = false), 600);
  };

  // open at the category chosen on the home page (?cat=)
  useEffect(() => {
    if (initialCategory && groups.some((g) => g.key === initialCategory) && groups[0]?.key !== initialCategory) jumpTo(initialCategory, false);
    // once, on the first render of this menu
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // the chip of the section being read follows the scroll
  useEffect(() => {
    if (groups.length < 2) return;
    let frame = 0;
    const onScroll = () => {
      if (jumping.current || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        let current = groups[0].key;
        for (const g of groups) {
          const el = sectionRefs.current.get(g.key);
          if (el && el.getBoundingClientRect().top <= window.innerHeight * 0.3) current = g.key;
        }
        setActive(current);
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [groups]);

  const row = (m: MenuMeal) => {
    const left = m.portionsLeftToday;
    const soldOut = left === 0;
    const todayBlocked = !m.availableToday || !m.todayWeekdayOk || soldOut;
    // today's reasons do not block a scheduled cart, nor a closed kitchen (its window schedules the order)
    const disabled = todayBlocked && cook.openNow && !scheduled;
    const q = qtyOf(m.id);
    const max = maxOf(m);
    const atMax = q > 0 && q >= max && !(!cook.openNow && !scheduled);
    const matches = m.allergyMatches.map((k) => labelOf(ALLERGIES, k, locale)).join(locale === "ar" ? "، " : ", ");
    const others = m.allergens.filter((k) => !m.allergyMatches.includes(k)).map((k) => labelOf(ALLERGIES, k, locale));
    return (
      <div key={m.id} className={`li ${disabled ? "dis" : ""}`.trim()} data-meal={m.name}>
        {m.imageUrl ? <img className="ph" src={m.imageUrl} width={78} height={78} alt="" loading="lazy" decoding="async" style={{ width: 78, height: 78 }} /> : <span className="ph" style={{ width: 78, height: 78, display: "block" }} />}
        <div className="sp" style={{ minWidth: 0 }}>
          <b>{m.name}</b>
          <div className="xs muted">
            {m.description}
            {m.prepTimeMinutes ? ` · ${t("cust.menu.prep", { n: m.prepTimeMinutes })}` : ""}
          </div>
          <div className="row" style={{ gap: 6, marginTop: 4, flexWrap: "wrap" }}>
            <Money value={m.price} locale={locale} />
            {others.length ? <span className="chip am">{t("common.allergyWarning", { list: others.join(locale === "ar" ? "، " : ", ") })}</span> : null}
            {!m.availableToday ? <span className="chip">{t("common.notAvailableToday")}</span> : null}
            {m.availableToday && !m.todayWeekdayOk ? <span className="chip">{t("common.availableOn", { days: weekdayList(m.weekdays) })}</span> : null}
            {m.availableToday && m.todayWeekdayOk && soldOut ? <span className="chip">{t("cust.menu.soldOutToday")}</span> : null}
            {m.availableToday && m.todayWeekdayOk && showPortionsLeft(left) ? (
              <span className="chip am" data-left={left}>
                {t("cust.menu.leftToday", { n: left! })}
              </span>
            ) : null}
          </div>
        </div>
        <div className="act">
          {disabled ? null : q > 0 ? (
            <span className="stepper">
              <button type="button" aria-label={t("cust.menu.addOne")} onClick={() => add(m)} disabled={atMax} aria-disabled={atMax || undefined}>
                <i>
                  <Icon name="plus" />
                </i>
              </button>
              <b className="n">{q}</b>
              <button type="button" aria-label={t("cust.menu.removeOne")} onClick={() => remove(m)}>
                <i>
                  <Icon name="minus" />
                </i>
              </button>
            </span>
          ) : (
            <button type="button" className="plus" aria-label={t("cust.menu.add", { name: m.name })} onClick={() => add(m)}>
              <Icon name="plus" />
            </button>
          )}
        </div>
        {atMax ? (
          <div className="allergy-row">
            <div className="xs" style={{ color: "var(--amber)", fontWeight: 600 }} role="status">
              {left !== null && max === left ? t("cust.menu.leftReached", { n: left }) : t("cust.menu.maxPerOrder", { n: max })}
            </div>
          </div>
        ) : null}
        {m.allergyMatches.length ? (
          <div className="allergy-row">
            <div className="allergy">
              <Icon name="alert" />
              <span>{t("cust.menu.allergyMine", { list: matches })}</span>
            </div>
          </div>
        ) : null}
      </div>
    );
  };

  const closedMeal = closed?.meal ?? null;
  const closedSlot = closedMeal ? slotForMeal(cook.laterSlots, closedMeal.weekdays, closedMeal.id) : null;

  return (
    <>
      {groups.length > 1 ? (
        <nav className="cat-chips hscroll" aria-label={t("cust.menu.categories")}>
          {groups.map((g) => (
            <button key={g.key} type="button" className={`pill ${active === g.key ? "on" : ""}`.trim()} aria-current={active === g.key || undefined} onClick={() => jumpTo(g.key)}>
              {g.label}
            </button>
          ))}
        </nav>
      ) : null}

      {groups.map((g) => (
        <section
          key={g.key}
          id={`cat-${g.key}`}
          className="menu-sec"
          ref={(el) => {
            if (el) sectionRefs.current.set(g.key, el);
            else sectionRefs.current.delete(g.key);
          }}
        >
          {groups.length > 1 ? <h2 className="sec">{g.label}</h2> : null}
          <div className="glass list menu">{g.meals.map(row)}</div>
        </section>
      ))}
      {meals.length === 0 ? (
        <div className="glass list menu">
          <div className="empty">{t("cust.menu.empty")}</div>
        </div>
      ) : null}

      {count > 0 ? (
        <Overlay>
          <div className="bar-fade" aria-hidden />
          <div className="cart-bar" data-testid="cart-bar">
            <div className="sp" style={{ minWidth: 0 }}>
              <div className="xs" style={{ color: "#C9D2CA" }}>
                {t("cust.cart.countFrom", { count: mealsCountText(t, count), cook: cook.kitchenName })}
                {mine?.orderType === "scheduled" && mine.scheduledDate ? ` · ${slotDayLabel(t, mine.scheduledDate, locale)}` : ""}
              </div>
              <b style={{ fontSize: 18 }}>
                <Money value={cartSubtotal(mine)} locale={locale} className="" />
              </b>
            </div>
            <Link href="/cart" className="btn g">
              {t("cust.cart.view")}
            </Link>
          </div>
        </Overlay>
      ) : null}

      {conflict && cart ? (
        <MessageSheet
          icon="bag"
          tone="am"
          title={t("cust.cart.conflictTitle")}
          lines={[t("cust.cart.conflictText", { count: mealsCountText(t, cartCount(cart)), old: cart.kitchenName, new: cook.kitchenName })]}
          onClose={() => setConflict(null)}
          buttons={[
            {
              label: t("cust.cart.startNew", { cook: cook.kitchenName }),
              cls: "g",
              onClick: () => {
                const meal = conflict.meal;
                setConflict(null);
                // a closed kitchen cannot take an order for now: ask through the closed window first
                if (!cook.openNow) setClosed({ meal, replace: true });
                else writeCart(startCart(meal));
              },
            },
            { label: t("cust.cart.keepMine"), cls: "soft", onClick: () => setConflict(null) },
          ]}
        />
      ) : null}

      {closed && closedMeal ? (
        <MessageSheet
          icon="clock"
          tone="am"
          title={t("cust.closed.title")}
          lines={[...cook.closedLines, closedSlot ? t("cust.closed.nearest", { day: slotDayLabel(t, closedSlot.date, locale), time: fmtHhmm(closedSlot.windowStart, locale) }) : t("cust.closed.noSlot")]}
          onClose={() => setClosed(null)}
          buttons={[
            ...(closedSlot ? [{ label: t("cust.closed.orderLater"), cls: "g", onClick: () => orderLater(closedMeal, closed.replace, closedSlot) }] : []),
            { label: t("cust.closed.browseMenu"), cls: closedSlot ? "l" : "g", onClick: () => setClosed(null) },
            { label: t("cust.closed.browseOthers"), cls: "soft", onClick: () => router.push(othersHref) },
          ]}
        />
      ) : null}
    </>
  );
}
