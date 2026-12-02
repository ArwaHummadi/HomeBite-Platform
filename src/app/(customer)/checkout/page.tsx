// Checkout (D3 06, 1-18 pickup, 1-21 cash, 3-5): address choice re-quotes on the server, allergy
// alert (rule 9), summary, payment method, confirm. Login required.
// On a wide screen the addresses are cards in two columns and the summary, the payment
// method and the confirm button stay in view beside them; on a phone the order is unchanged.
import type { Metadata } from "next";
import { displayName } from "@/domain/names";
import Link from "next/link";
import PhoneShell from "@/components/PhoneShell";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import { readCartCookieState } from "@/components/customer/cartCookie";
import { customerFormTexts } from "@/components/customer/errors";
import { SubmitBtn } from "@/components/FormBits";
import { Icon } from "@/components/icons";
import { Avatar, Money } from "@/components/ui";
import { ALLERGIES, labelOf } from "@/domain/lists";
import { getT } from "@/i18n/server";
import { customerMessages } from "@/i18n/messages/customer";
import { fmtAmount } from "@/lib/money";
import { fmtDate, fmtHhmm } from "@/lib/time";
import { requireCustomer } from "@/server/auth";
import { listAddresses } from "@/server/services/accounts";
import { errorCode } from "@/server/services/errors";
import { quoteOrder, type Quote } from "@/server/services/quotes";
import { placeOrderAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(customerMessages);
  return { title: t("cust.checkout.title") };
}

export default async function CheckoutPage({ searchParams }: { searchParams: Promise<{ address?: string }> }) {
  const me = await requireCustomer("/checkout");
  const [sp, { t, locale }, cartState, addresses] = await Promise.all([searchParams, getT(customerMessages), readCartCookieState(), listAddresses(me.id)]);
  const cart = cartState.state === "ok" ? cartState.cart : null;

  // A cart cookie that cannot be read (damaged, or quantities over the limits of an older version)
  // is not an empty cart: say so and send the customer back to the cart to check it.
  if (cartState.state === "invalid") {
    return (
      <PhoneShell back="/cart" title={t("cust.checkout.title")}>
        <div className="empty">
          <div className="erricon am">
            <Icon name="alert" />
          </div>
          <div>{t("cust.checkout.cartUnreadable")}</div>
          <Link href="/cart" className="btn g mt">
            {t("cust.checkout.backToCart")}
          </Link>
        </div>
      </PhoneShell>
    );
  }

  if (!cart) {
    return (
      <PhoneShell back="/cart" title={t("cust.checkout.title")}>
        <div className="empty">
          <div>{t("cust.cart.empty")}</div>
          <Link href="/" className="btn g mt">
            {t("cust.cart.browse")}
          </Link>
        </div>
      </PhoneShell>
    );
  }

  const def = addresses.find((a) => a.isDefault) ?? addresses[0];
  const fulfillment: "delivery" | "pickup" = sp.address === "pickup" ? "pickup" : sp.address ? "delivery" : cart.fulfillment;
  const fromParam = sp.address && sp.address !== "pickup" ? Number(sp.address) : NaN;
  const addressId = fulfillment === "pickup" ? undefined : Number.isInteger(fromParam) && addresses.some((a) => a.id === fromParam) ? fromParam : addresses.some((a) => a.id === cart.addressId) ? cart.addressId! : def?.id;

  let quote: Quote | null = null;
  let quoteError: string | null = null;
  try {
    quote = await quoteOrder({ customerId: me.id, cookId: cart.cookId, items: cart.items, fulfillmentType: fulfillment, addressId, orderType: cart.orderType, scheduledDate: cart.scheduledDate, windowStart: cart.windowStart, windowEnd: cart.windowEnd });
  } catch (e) {
    quoteError = errorCode(e);
  }
  const texts = customerFormTexts(t);
  const problems = quote ? quote.problems : [];
  const canPlace = quote !== null && problems.length === 0;
  const allergyLines = quote ? quote.lines.filter((l) => l.allergyMatches.length) : [];
  const list = (keys: string[]) => keys.map((k) => labelOf(ALLERGIES, k, locale)).join(locale === "ar" ? "، " : ", ");

  return (
    <PhoneShell back="/cart" title={t("cust.checkout.title")} right={<span className="ph-only"><Avatar name={displayName(me)} size={40} /></span>}>
      <div className="dk2">
      <div className="dk-main">
      <div className="sec">{fulfillment === "pickup" ? t("cust.checkout.pickupFrom") : t("cust.home.deliverTo")}</div>
      {fulfillment === "pickup" && quote ? (
        <div className="glass row" style={{ padding: "12px 14px", marginBottom: 8 }}>
          <div className="nic">
            <Icon name="pin" />
          </div>
          <div className="sp">
            <b>{t("cust.checkout.kitchenOf", { cook: quote.cook.kitchenName })}</b>
            <div className="xs muted">{quote.cook.district}</div>
          </div>
          <a className="btn l sm" href={`https://www.google.com/maps?q=${quote.cook.latitude},${quote.cook.longitude}`} target="_blank" rel="noreferrer">
            <Icon name="map" /> {t("common.location")}
          </a>
        </div>
      ) : null}
      <div className="glass list dk-cards">
        {addresses.map((a) => {
          const on = fulfillment === "delivery" && addressId === a.id;
          return (
            <Link key={a.id} href={`/checkout?address=${a.id}`} className="li" style={{ textDecoration: "none" }} data-address={a.label}>
              <span className={`rd ${on ? "on" : ""}`.trim()} />
              <div className="sp">
                <b>{a.label}</b>
                <div className="xs muted">
                  {a.district}، {a.cityName[locale]} · {a.streetDetails}
                  {on && quote?.distanceKm !== null && quote ? ` · ${t("cust.checkout.distanceFromCook", { km: quote.distanceKm })}` : ""}
                </div>
              </div>
              <Icon name="pin" />
            </Link>
          );
        })}
        <Link href="/checkout?address=pickup" className="li" style={{ textDecoration: "none" }} data-address="pickup">
          <span className={`rd ${fulfillment === "pickup" ? "on" : ""}`.trim()} />
          <div className="sp">
            <b>{t("common.pickup")}</b>
            <div className="xs muted">{t("cust.home.pickupHint")}</div>
          </div>
          <Icon name="bag" />
        </Link>
        <Link href="/account/addresses/new?next=/checkout" className="li" style={{ color: "var(--gd)", fontWeight: 600, textDecoration: "none" }}>
          <Icon name="plus" /> {t("cust.addr.addNew")}
        </Link>
      </div>

      {allergyLines.length ? (
        <div className="alert rdw" style={{ marginTop: 10 }}>
          <Icon name="alert" />
          <span>
            <b>{t("cust.checkout.allergyTitle")}</b> {allergyLines.map((l) => t("cust.checkout.allergyLine", { meal: l.name, list: list(l.allergyMatches) })).join(" ")}
          </span>
        </div>
      ) : null}

      </div>

      <div className="dk-side sticky">
      {quote ? (
        <>
          <div className="sec">{t("cust.checkout.summary", { cook: quote.cook.kitchenName })}</div>
          <div className="glass" style={{ padding: "12px 16px" }}>
            <div className="row" style={{ gap: 6, marginBottom: 6, flexWrap: "wrap" }}>
              <span className="chip gr">{cart.orderType === "instant" ? t("cust.cart.now") : `${fmtDate(cart.scheduledDate!, locale)} · ${fmtHhmm(cart.windowStart!, locale)}–${fmtHhmm(cart.windowEnd!, locale)}`}</span>
              <span className="chip gr">{fulfillment === "pickup" ? t("common.pickup") : t("common.delivery")}</span>
            </div>
            {quote.lines.map((l) => (
              <div key={l.mealId} className="row sm">
                <span>
                  {l.name} × <span className="n">{l.quantity}</span>
                </span>
                <span className="sp" />
                <span className="n">{fmtAmount(l.lineTotal)}</span>
              </div>
            ))}
            {fulfillment === "delivery" ? (
              <div className="row sm">
                <span>
                  {t("common.deliveryFee")}
                  {quote.distanceKm !== null ? ` (${t("cust.cart.approxKm", { km: quote.distanceKm })})` : ""}
                </span>
                <span className="sp" />
                <span className="n">{fmtAmount(quote.deliveryFee)}</span>
              </div>
            ) : null}
            <div className="row" style={{ marginTop: 6, paddingTop: 6, borderTop: "1px solid var(--line)" }}>
              <b>{t("common.total")}</b>
              <span className="sp" />
              <b style={{ fontSize: 19 }}>
                <Money value={quote.total} locale={locale} className="" />
              </b>
            </div>
            {quote.prepMinutes ? (
              <div className="xs muted" style={{ marginTop: 2 }}>
                <Icon name="clock" size={14} /> {t("cust.cart.prepTime", { n: quote.prepMinutes })}
              </div>
            ) : null}
          </div>
        </>
      ) : null}

      {quoteError ? (
        <div className="alert am mt">
          <Icon name="alert" />
          <span>{texts[quoteError] ?? texts.generic}</span>
        </div>
      ) : null}
      {problems.map((p) => (
        <div key={p} className="alert am mt" data-problem={p}>
          <Icon name={p === "cook_closed" ? "clock" : "alert"} />
          <span>{p === "validation" ? t("cust.cart.chooseAddress") : t(`err.${p}`)}</span>
        </div>
      ))}

      <ActionForm action={placeOrderAction} texts={texts}>
        <input type="hidden" name="fulfillment" value={fulfillment} />
        <input type="hidden" name="addressId" value={fulfillment === "delivery" && addressId ? addressId : ""} />
        <FieldErr name="addressId" />
        <div className="sec">{t("cust.checkout.payment")}</div>
        <div className="glass list">
          <label className="li" style={{ cursor: "pointer" }}>
            <input type="radio" name="paymentMethod" value="card" defaultChecked style={{ width: 20, height: 20, margin: 0, accentColor: "var(--gd)" }} />
            <Icon name="card" />
            <b className="sp">{t("common.card")}</b>
          </label>
          <label className="li" style={{ cursor: "pointer" }}>
            <input type="radio" name="paymentMethod" value="cash" style={{ width: 20, height: 20, margin: 0, accentColor: "var(--gd)" }} />
            <Icon name="cash" />
            <span className="sp">{fulfillment === "pickup" ? t("cust.checkout.cashOnPickup") : t("cust.checkout.cashOnDelivery")}</span>
          </label>
        </div>
        <div style={{ marginTop: 12 }}>
          <SubmitBtn className="btn g w lg" pendingText={t("common.loading")} disabled={!canPlace}>
            {quote ? t("cust.checkout.confirm", { amount: `${fmtAmount(quote.total)} ${t("common.sar")}` }) : t("cust.checkout.confirmPlain")}
          </SubmitBtn>
        </div>
      </ActionForm>
      </div>
      </div>
    </PhoneShell>
  );
}
