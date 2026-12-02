// Notifications (D3 5-1; D2 I.9): derived from the business timestamps of the customer's orders,
// packages, refunds and unread messages; one sentence per kind, newest first. Opening the page
// marks everything as seen.
import type { Metadata } from "next";
import Link from "next/link";
import PhoneShell from "@/components/PhoneShell";
import LiveClient from "@/components/LiveClient";
import { tabsFor } from "@/components/customer/shell";
import { Icon } from "@/components/icons";
import { Empty } from "@/components/ui";
import type { TFunction } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { customerMessages } from "@/i18n/messages/customer";
import { fmtAmount } from "@/lib/money";
import { fmtAgo, fmtDate } from "@/lib/time";
import { requireCustomer } from "@/server/auth";
import ShowMore from "@/components/ShowMore";
import { LIMIT_CAP, PAGE_SIZE, readLimit } from "@/lib/page-sizes";
import { listNotifications, markSeen, type NotificationItem } from "@/server/services/notifications";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(customerMessages);
  return { title: t("common.notifications") };
}

const ICONS: Record<string, string> = {
  order_accepted: "check",
  order_ready: "bag",
  order_on_the_way: "car",
  order_delivered: "star",
  order_rejected: "x",
  order_cancelled: "x",
  driver_assigned: "user",
  no_driver: "clock",
  purchase_activated: "box",
  package_expiring: "cal",
  package_expired: "cal",
  refund_succeeded: "refund",
  chat_message: "chat",
};

/** Reason of a rejection or cancellation: a known code is translated, a cook's typed reason is shown as typed. */
function reasonText(reason: string, t: TFunction): string {
  const key = `cust.reason.${reason}`;
  const s = t(key);
  return s === key ? reason : s;
}

function sentence(n: NotificationItem, t: TFunction, locale: "ar" | "en"): string {
  const d = n.data;
  const s = (k: string) => (d[k] === null || d[k] === undefined ? "" : String(d[k]));
  const order = { id: s("orderId"), cook: s("cook") };
  const reason = s("reason") ? ` · ${reasonText(s("reason"), t)}` : "";
  switch (n.kind) {
    case "order_accepted":
      return t("cust.notif.order_accepted", order);
    case "order_ready":
      return t(s("fulfillmentType") === "pickup" ? "cust.notif.order_ready_pickup" : "cust.notif.order_ready_delivery", order);
    case "order_on_the_way":
      return t("cust.notif.order_on_the_way", order);
    case "order_delivered":
      return t("cust.notif.order_delivered", order);
    case "order_rejected":
      return t("cust.notif.order_rejected", order) + reason;
    case "order_cancelled":
      return t("cust.notif.order_cancelled", order) + reason;
    case "driver_assigned":
      return t("cust.notif.driver_assigned", { id: s("orderId"), driver: s("driver") });
    case "no_driver":
      return t("cust.notif.no_driver", order);
    case "purchase_activated":
      return t("cust.notif.purchase_activated", { package: s("package"), n: s("remaining"), date: s("expiresAt") ? fmtDate(s("expiresAt"), locale, { day: "numeric", month: "long" }) : "" });
    case "package_expiring":
      return t("cust.notif.package_expiring", { package: s("package"), n: s("remaining"), date: s("expiresAt") ? fmtDate(s("expiresAt"), locale, { day: "numeric", month: "long" }) : "" });
    case "package_expired":
      return t("cust.notif.package_expired", { package: s("package") });
    case "refund_succeeded":
      return t("cust.notif.refund_succeeded", { amount: `${fmtAmount(d.amount ?? 0)} ${t("common.sar")}` }) + (s("orderId") ? t("cust.notif.refund_order", { id: s("orderId") }) : "");
    case "chat_message":
      return Number(d.count ?? 1) > 1 ? t("cust.notif.chat_many", { count: s("count"), name: s("name") }) : t("cust.notif.chat_one", { name: s("name") });
    default:
      return n.kind;
  }
}

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ limit?: string }> }) {
  const me = await requireCustomer("/notifications");
  const { t, locale } = await getT(customerMessages);
  const sp = await searchParams;
  const limit = readLimit(sp.limit, PAGE_SIZE.customerNotifications);
  // the whole (capped) list is derived once; the page shows the first `limit` and «عرض المزيد» raises it
  const [all, tabs] = await Promise.all([listNotifications("customer", me.id, LIMIT_CAP), tabsFor(t, me.id)]);
  const items = all.slice(0, limit);
  await markSeen("customer", me.id);
  return (
    <PhoneShell back="/" title={t("common.notifications")} tabs={tabs} desk="mid">
      <LiveClient rooms={[`customer:${me.id}`]} types={["notification"]} pollSeconds={30} />
      {items.length === 0 ? <Empty icon="bell">{t("cust.notif.empty")}</Empty> : null}
      {items.length ? (
        <div className="glass list" data-testid="notifications">
          {items.map((n) => (
            <Link key={n.id} href={n.href} className="li" style={{ textDecoration: "none" }} data-kind={n.kind}>
              <span className="nic">
                <Icon name={ICONS[n.kind] ?? "bell"} />
              </span>
              <div className="sp" style={{ minWidth: 0 }}>
                <div className="sm" style={{ fontWeight: n.isUnread ? 700 : 500 }}>
                  {sentence(n, t, locale)}
                </div>
                <div className="xs muted">{fmtAgo(n.at, locale)}</div>
              </div>
              {n.isUnread ? <i className="udot" /> : null}
            </Link>
          ))}
        </div>
      ) : null}
      <ShowMore shown={items.length} total={all.length} pageSize={PAGE_SIZE.customerNotifications} limit={limit} />
    </PhoneShell>
  );
}
