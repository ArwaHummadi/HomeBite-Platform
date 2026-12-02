// My orders (D3 07, 4-1 current, 4-7 previous;: pending package orders appear too).
import type { Metadata } from "next";
import Link from "next/link";
import PhoneShell from "@/components/PhoneShell";
import LiveClient from "@/components/LiveClient";
import { OrderCard } from "@/components/customer/OrderBits";
import { hasUnreadNotifications, tabsFor } from "@/components/customer/shell";
import { Icon } from "@/components/icons";
import { Empty } from "@/components/ui";
import { getT } from "@/i18n/server";
import { customerMessages } from "@/i18n/messages/customer";
import { riyadhDateString } from "@/lib/time";
import { requireCustomer } from "@/server/auth";
import ShowMore from "@/components/ShowMore";
import { PAGE_SIZE, readLimit } from "@/lib/page-sizes";
import { countCustomerOrders, listCustomerOrders } from "@/server/services/orders";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(customerMessages);
  return { title: t("cust.tab.orders") };
}

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ tab?: string; limit?: string }> }) {
  const me = await requireCustomer("/orders");
  const [sp, { t, locale }] = await Promise.all([searchParams, getT(customerMessages)]);
  const scope = sp.tab === "previous" ? "previous" : "active";
  const limit = readLimit(sp.limit, PAGE_SIZE.customerOrders);
  const [orders, total, tabs, unread] = await Promise.all([listCustomerOrders(me.id, scope, limit), countCustomerOrders(me.id, scope), tabsFor(t, me.id), hasUnreadNotifications(me.id)]);
  const today = riyadhDateString();
  const upcoming = scope === "active" ? orders.filter((o) => o.scheduledDate && o.scheduledDate > today) : [];
  const current = scope === "active" ? orders.filter((o) => !upcoming.includes(o)) : orders;

  return (
    <PhoneShell tabs={tabs}>
      <LiveClient rooms={[`customer:${me.id}`]} types={["order", "notification"]} pollSeconds={15} />
      <div className="row" style={{ margin: "0 0 10px" }}>
        <b style={{ fontSize: 30 }}>{t("cust.tab.orders")}</b>
        <span className="sp" />
        <Link href="/notifications" className="iconbtn ph-only" aria-label={t("common.notifications")}>
          <Icon name="bell" />
          {unread ? <i className="dot" /> : null}
        </Link>
      </div>
      <div className="seg" style={{ marginBottom: 12 }}>
        <Link href="/orders" className={scope === "active" ? "on" : ""}>
          {t("cust.orders.current")}
        </Link>
        <Link href="/orders?tab=previous" className={scope === "previous" ? "on" : ""}>
          {t("cust.orders.previous")}
        </Link>
      </div>
      {orders.length === 0 ? (
        <Empty icon="bag">
          <div>{scope === "active" ? t("cust.orders.noneActive") : t("cust.orders.nonePrevious")}</div>
          <Link href="/" className="btn g mt">
            {t("cust.cart.browse")}
          </Link>
        </Empty>
      ) : null}
      {/* a grid of cards on a wide screen */}
      <div className="dk-grid">
        {current.map((o) => (
          <OrderCard key={o.id} o={o} t={t} locale={locale} payHref={o.paymentPending && o.payment ? `/pay/${o.payment.id}` : null} />
        ))}
      </div>
      {upcoming.length ? <div className="sec">{t("cust.orders.upcoming")}</div> : null}
      <div className="dk-grid">
        {upcoming.map((o) => (
          <OrderCard key={o.id} o={o} t={t} locale={locale} payHref={o.paymentPending && o.payment ? `/pay/${o.payment.id}` : null} />
        ))}
      </div>
      <ShowMore shown={orders.length} total={total} pageSize={PAGE_SIZE.customerOrders} limit={limit} params={{ tab: sp.tab }} />
    </PhoneShell>
  );
}
