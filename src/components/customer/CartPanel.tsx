"use client";
// The cart beside the menu on a wide screen.
// The kitchen page shows it in a sticky side column instead of the phone's floating cart bar: the
// meals with the same steppers and remove button as the cart page, the subtotal, «الآن | لاحقاً»,
// «توصيل | استلام» and the button to the cart. It reads and writes the same browser cart (cart.ts) and
// keeps the same limits as the menu (portions left today, the per-order cap); the cart page and the
// checkout still quote and check everything on the server.
import Link from "next/link";
import { Icon } from "@/components/icons";
import { Money } from "@/components/ui";
import { MAX_QTY_PER_MEAL_IN_ORDER, maxOrderable } from "@/domain/daily-quantity";
import type { OrderSlot } from "@/domain/opening";
import { addDays, fmtHhmm } from "@/lib/time";
import { useLocale, useT } from "@/i18n/client";
import { cartCount, cartSubtotal, setQty, useCart, writeCart, type Cart } from "./cart";
import { windowBookable } from "./CartPage";
import { mealsCountText, slotDayLabel } from "./MenuList";

export interface CartPanelProps {
  cook: { id: number; kitchenName: string; laterSlots: OrderSlot[] };
  /** portions left today per meal id (null = no daily quantity) */
  portionsLeft: Record<number, number | null>;
  windows: { start: string; end: string }[];
  leadHours: number;
  today: string;
  defaultAddressId?: number;
}

export default function CartPanel({ cook, portionsLeft, windows, leadHours, today, defaultAddressId }: CartPanelProps) {
  const t = useT();
  const locale = useLocale();
  const cart = useCart();
  const mine = cart && cart.cookId === cook.id && cart.items.length ? cart : null;

  if (!mine) {
    const other = cart && cart.items.length ? cart : null;
    return (
      <div className="glass cart-panel" data-testid="cart-panel">
        <b style={{ fontSize: 19 }}>{t("cust.cart.title")}</b>
        <div className="empty" style={{ padding: "22px 6px 8px" }}>
          <div className="nic" style={{ margin: "0 auto 10px", width: 48, height: 48 }}>
            <Icon name="bag" size={24} />
          </div>
          {other ? (
            <>
              <div>{t("cust.panel.otherCook", { count: mealsCountText(t, cartCount(other)), cook: other.kitchenName })}</div>
              <Link href="/cart" className="btn l sm mt">
                {t("cust.cart.view")}
              </Link>
            </>
          ) : (
            <>
              <div>{t("cust.panel.empty")}</div>
              <div className="xs" style={{ marginTop: 4 }}>
                {t("cust.panel.emptyHint")}
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  const scheduled = mine.orderType === "scheduled";
  const maxOf = (mealId: number) => (scheduled ? MAX_QTY_PER_MEAL_IN_ORDER : maxOrderable(portionsLeft[mealId] ?? null));
  const update = (next: Cart) => writeCart(next);

  /** "Later": the nearest slot of a closed kitchen, or the first window that still respects the lead time. */
  const firstSlot = (): OrderSlot | null => {
    if (cook.laterSlots.length) return cook.laterSlots[0];
    for (let i = 0; i < 7; i++) {
      const d = addDays(today, i);
      const w = windows.find((x) => windowBookable(d, x.start, leadHours));
      if (w) return { date: d, windowStart: w.start, windowEnd: w.end };
    }
    return null;
  };
  const pickLater = () => {
    if (scheduled) return;
    const slot = firstSlot();
    if (slot) update({ ...mine, orderType: "scheduled", scheduledDate: slot.date, windowStart: slot.windowStart, windowEnd: slot.windowEnd });
  };

  return (
    <div className="glass cart-panel" data-testid="cart-panel">
      <div className="row" style={{ gap: 8 }}>
        <b style={{ fontSize: 19 }}>{t("cust.cart.title")}</b>
        <span className="sp" />
        <span className="xs muted" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "60%" }}>
          {mine.kitchenName}
        </span>
      </div>

      <div className="list cart-lines" style={{ padding: 0, marginTop: 4 }}>
        {mine.items.map((it) => {
          const max = maxOf(it.mealId);
          return (
            <div key={it.mealId} className="li">
              {it.image ? <img loading="lazy" decoding="async" className="ph" src={it.image} width={44} height={44} alt="" style={{ width: 44, height: 44, borderRadius: 12 }} /> : <span className="ph" style={{ width: 44, height: 44, borderRadius: 12, display: "block" }} />}
              <div className="sp line-info">
                <b className="sm">{it.name}</b>
                <div className="xs muted">
                  <span className="n">{it.price.toFixed(2)}</span> × <span className="n">{it.qty}</span> = <span className="n">{(Math.round(it.price * it.qty * 100) / 100).toFixed(2)}</span>
                </div>
              </div>
              <div className="line-ctl">
                <span className="qty">
                  <button type="button" aria-label={t("cust.menu.addOne")} onClick={() => update(setQty(mine, it.mealId, Math.min(it.qty + 1, max)))} disabled={it.qty >= max}>
                    <i>
                      <Icon name="plus" />
                    </i>
                  </button>
                  <span className="n">{it.qty}</span>
                  <button type="button" aria-label={t("cust.menu.removeOne")} onClick={() => update(setQty(mine, it.mealId, it.qty - 1))}>
                    <i>
                      <Icon name="minus" />
                    </i>
                  </button>
                </span>
                <button type="button" className="line-x" aria-label={t("cust.cart.removeMeal", { meal: it.name })} onClick={() => update(setQty(mine, it.mealId, 0))}>
                  <Icon name="x" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="row sm" style={{ paddingTop: 8, borderTop: "1px solid var(--line)" }}>
        <span>{t("common.subtotal")}</span>
        <span className="sp" />
        <b>
          <Money value={cartSubtotal(mine)} locale={locale} className="" />
        </b>
      </div>

      <div className="sec" style={{ margin: "12px 2px 6px" }}>
        {t("cust.cart.when")}
      </div>
      <div className="seg">
        <button type="button" className={!scheduled ? "on" : ""} aria-pressed={!scheduled} onClick={() => update({ ...mine, orderType: "instant", scheduledDate: undefined, windowStart: undefined, windowEnd: undefined })}>
          {t("cust.cart.now")}
        </button>
        <button type="button" className={scheduled ? "on" : ""} aria-pressed={scheduled} onClick={pickLater}>
          {t("cust.panel.later")}
        </button>
      </div>
      {scheduled && mine.scheduledDate && mine.windowStart ? (
        <div className="xs" style={{ marginTop: 6 }}>
          <Icon name="cal" size={14} /> {t("cust.panel.scheduledFor", { day: slotDayLabel(t, mine.scheduledDate, locale, today), time: fmtHhmm(mine.windowStart, locale) })} ·{" "}
          <Link href="/cart" className="link">
            {t("cust.panel.changeInCart")}
          </Link>
        </div>
      ) : null}

      <div className="sec" style={{ margin: "12px 2px 6px" }}>
        {t("cust.cart.how")}
      </div>
      <div className="seg">
        <button type="button" className={mine.fulfillment === "delivery" ? "on" : ""} aria-pressed={mine.fulfillment === "delivery"} onClick={() => update({ ...mine, fulfillment: "delivery", addressId: mine.addressId ?? defaultAddressId })}>
          {t("common.delivery")}
        </button>
        <button type="button" className={mine.fulfillment === "pickup" ? "on" : ""} aria-pressed={mine.fulfillment === "pickup"} onClick={() => update({ ...mine, fulfillment: "pickup" })}>
          {t("common.pickup")}
        </button>
      </div>

      <Link href="/cart" className="btn g w lg" style={{ marginTop: 14 }}>
        {t("cust.cart.checkout")}
      </Link>
    </div>
  );
}
