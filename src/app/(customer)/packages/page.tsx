// My packages (D3 2-1 active, 2-12 previous; D2 I.6): remaining meals, expiry, delivery or pickup,
// the next booking and the "book a day" button that opens the package calendar.
import type { Metadata } from "next";
import Link from "next/link";
import PhoneShell from "@/components/PhoneShell";
import LiveClient from "@/components/LiveClient";
import { hasUnreadNotifications, tabsFor } from "@/components/customer/shell";
import { Icon } from "@/components/icons";
import { Avatar, Empty } from "@/components/ui";
import type { TFunction } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { customerMessages } from "@/i18n/messages/customer";
import WindowRange from "@/components/customer/WindowRange";
import { fmtDate } from "@/lib/time";
import ShowMore from "@/components/ShowMore";
import { PAGE_SIZE, readLimit } from "@/lib/page-sizes";
import { requireCustomer } from "@/server/auth";
import { pendingPurchasePaymentIds } from "@/server/services/customer-views";
import { listCustomerPurchases, type PurchaseRow } from "@/server/services/packages";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(customerMessages);
  return { title: t("cust.pkg.title") };
}

const STATUS_TONE: Record<string, string> = { active: "gr", pending: "am", completed: "gr", expired: "", cancelled: "rd" };

export default async function PackagesPage({ searchParams }: { searchParams: Promise<{ tab?: string; limit?: string }> }) {
  const me = await requireCustomer("/packages");
  const [sp, { t, locale }] = await Promise.all([searchParams, getT(customerMessages)]);
  const scope = sp.tab === "previous" ? "previous" : "active";
  const [lists, tabs, unread] = await Promise.all([listCustomerPurchases(me.id), tabsFor(t, me.id), hasUnreadNotifications(me.id)]);
  const all = scope === "active" ? lists.active : lists.previous;
  const limit = readLimit(sp.limit, PAGE_SIZE.customerPackages);
  const rows = all.slice(0, limit);
  const payIds = await pendingPurchasePaymentIds(me.id, rows.filter((p) => p.paymentPending).map((p) => p.id));
  const longDate = (d: string) => fmtDate(d, locale, { day: "numeric", month: "long", year: "numeric" });

  return (
    <PhoneShell tabs={tabs}>
      <LiveClient rooms={[`customer:${me.id}`]} types={["order", "refresh", "notification"]} pollSeconds={30} />
      <div className="row" style={{ margin: "0 0 10px" }}>
        <b style={{ fontSize: 30 }}>{t("cust.pkg.title")}</b>
        <span className="sp" />
        <Link href="/notifications" className="iconbtn ph-only" aria-label={t("common.notifications")}>
          <Icon name="bell" />
          {unread ? <i className="dot" /> : null}
        </Link>
      </div>
      <div className="seg" style={{ marginBottom: 12 }}>
        <Link href="/packages" className={scope === "active" ? "on" : ""}>
          {t("cust.pkg.active")}
        </Link>
        <Link href="/packages?tab=previous" className={scope === "previous" ? "on" : ""}>
          {t("cust.pkg.previous")}
        </Link>
      </div>

      {rows.length === 0 ? (
        <Empty icon="box">
          <div>{scope === "active" ? t("cust.pkg.noneActive") : t("cust.pkg.nonePrevious")}</div>
          {scope === "active" ? (
            <>
              <div className="xs" style={{ marginTop: 6 }}>
                {t("cust.pkg.browseHint")}
              </div>
              <Link href="/" className="btn g mt">
                {t("cust.cart.browse")}
              </Link>
            </>
          ) : null}
        </Empty>
      ) : null}

      <div className="dk-grid">
        {rows.map((p) => (
          <PurchaseCard key={p.id} p={p} t={t} locale={locale} payId={payIds.get(p.id) ?? null} longDate={longDate} />
        ))}
      </div>
      <ShowMore shown={rows.length} total={all.length} pageSize={PAGE_SIZE.customerPackages} limit={limit} params={{ tab: sp.tab }} />
    </PhoneShell>
  );
}

function PurchaseCard({ p, t, locale, payId, longDate }: { p: PurchaseRow; t: TFunction; locale: "ar" | "en"; payId: number | null; longDate: (d: string) => string }) {
  const previous = p.status === "completed" || p.status === "expired";
  const used = p.totalMeals - p.remainingMeals;
  const pct = p.totalMeals > 0 ? Math.round(((previous ? used : p.remainingMeals) / p.totalMeals) * 100) : 0;
  const receive = p.fulfillmentType === "pickup" ? t("common.pickup") : t("cust.pkg.deliveryTo", { label: p.address?.label ?? "" });
  return (
    <div className="glass" style={{ padding: 16, marginBottom: 10 }} data-purchase={p.id} data-package={p.packageName}>
      <div className="row">
        {p.cook.logoUrl ? <img loading="lazy" decoding="async" className="logo" src={p.cook.logoUrl} width={48} height={48} alt="" style={{ width: 48, height: 48, borderRadius: 14 }} /> : <Avatar name={p.cook.kitchenName} size={48} />}
        <div className="sp" style={{ minWidth: 0 }}>
          <b style={{ fontSize: 19 }}>{p.packageName}</b>
          <div className="xs muted">
            <Link href={`/cooks/${p.cook.slug}`} style={{ textDecoration: "none" }}>
              {p.cook.kitchenName}
            </Link>
          </div>
        </div>
        <span className={`chip ${STATUS_TONE[p.status] ?? ""}`.trim()}>{t(`cust.pkg.status.${p.status}`)}</span>
      </div>
      <div className="row" style={{ margin: "14px 0 6px", flexWrap: "wrap" }}>
        <b style={{ fontSize: previous ? 15 : 17 }}>{previous ? t("cust.pkg.used", { n: used, total: p.totalMeals }) : t("cust.pkg.remaining", { n: p.remainingMeals, total: p.totalMeals })}</b>
        <span className="sp" />
        <span className="xs muted">{p.status === "expired" ? t("cust.pkg.expiredOn", { date: longDate(p.expiresAt) }) : p.status === "completed" ? t("cust.pkg.validUntil", { date: longDate(p.expiresAt) }) : t("cust.pkg.expires", { date: longDate(p.expiresAt) })}</span>
      </div>
      <div className="prog" style={{ height: previous ? 8 : 10 }}>
        <i style={{ width: `${pct}%` }} />
      </div>

      {!previous ? (
        <div className="list" style={{ padding: 0, marginTop: 8 }}>
          <div className="li">
            <Icon name="pin" />
            <span className="sp sm">{t("cust.pkg.fulfillment")}</span>
            <span className="sm">{receive}</span>
          </div>
          <div className="li">
            <Icon name="cal" />
            <span className="sp sm">{t("cust.pkg.nextBooking")}</span>
            <span className="sm">
              {p.nextBooking ? (
                <>
                  {fmtDate(p.nextBooking.date, locale, { weekday: "long", day: "numeric", month: "long" })} · <WindowRange start={p.nextBooking.windowStart} end={p.nextBooking.windowEnd} locale={locale} />
                </>
              ) : (
                t("cust.pkg.noNext")
              )}
            </span>
          </div>
          {p.nextBooking ? (
            <div className="li">
              <Icon name="box" />
              <span className="sp sm">{t("cust.pkg.nextMeal")}</span>
              <span className="sm">{p.nextBooking.mealName}</span>
            </div>
          ) : null}
        </div>
      ) : null}

      {p.status === "pending" ? (
        <>
          <div className="alert am" style={{ marginTop: 10 }}>
            <Icon name="card" />
            <span>{t("cust.pkg.paymentPending")}</span>
          </div>
          {payId ? (
            <Link href={`/pay/${payId}`} className="btn g w lg" style={{ marginTop: 10 }}>
              <Icon name="card" /> {t("cust.orders.completePayment")}
            </Link>
          ) : null}
        </>
      ) : p.status === "active" ? (
        <Link href={`/packages/${p.id}`} className="btn g w lg" style={{ marginTop: 12 }} data-testid="book-day">
          <Icon name="cal" /> {t("cust.pkg.bookDay")}
        </Link>
      ) : (
        <Link href={`/packages/${p.id}`} className="btn l w" style={{ marginTop: 12 }}>
          <Icon name="cal" /> {t("cust.pkg.openCalendar")}
        </Link>
      )}
    </div>
  );
}
