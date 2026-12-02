"use client";
// The cart from the home page. On a phone, when the cart has meals,
// the same dark cart strip as the kitchen page sits right above the tab bar: «3 وجبات من مطبخ ·
// 54 ر.س · عرض السلة». On a wide screen the top bar's cart icon (with its count) does this job, so
// the strip is hidden there (globals.css).
import Link from "next/link";
import { Money } from "@/components/ui";
import { useLocale, useT } from "@/i18n/client";
import { cartCount, cartSubtotal, useCart } from "./cart";
import { mealsCountText, slotDayLabel } from "./MenuList";
import Overlay from "./Overlay";

export default function HomeCartBar() {
  const t = useT();
  const locale = useLocale();
  const cart = useCart();
  const count = cartCount(cart);
  if (!cart || count === 0) return null;
  return (
    <Overlay>
      <div className="home-cart">
        <Link href="/cart" className="cart-bar" data-testid="home-cart-bar" aria-label={`${t("cust.cart.view")}: ${t("cust.cart.countFrom", { count: mealsCountText(t, count), cook: cart.kitchenName })}`}>
          <div className="sp" style={{ minWidth: 0 }}>
            <div className="xs" style={{ color: "#C9D2CA", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {t("cust.cart.countFrom", { count: mealsCountText(t, count), cook: cart.kitchenName })}
              {cart.orderType === "scheduled" && cart.scheduledDate ? ` · ${slotDayLabel(t, cart.scheduledDate, locale)}` : ""}
            </div>
            <b style={{ fontSize: 18 }}>
              <Money value={cartSubtotal(cart)} locale={locale} className="" />
            </b>
          </div>
          <span className="btn g">{t("cust.cart.view")}</span>
        </Link>
      </div>
    </Overlay>
  );
}
