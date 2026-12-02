// Cook notifications (D2 I.9): derived from the business timestamps (notifications service);
// opening the page marks everything as seen.
import type { Metadata } from "next";
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";
import { Empty } from "@/components/ui";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { fmtAmount } from "@/lib/money";
import { fmtAgo, fmtDate, fmtDateTime } from "@/lib/time";
import { requireApprovedCook } from "@/server/auth";
import * as notifications from "@/server/services/notifications";
import { cookBadges } from "@/server/services/cook-views";
import CookShell from "../CookShell";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(cookMessages);
  return { title: `${t("common.notifications")} · ${t("cook.portal")}` };
}

const ICONS: Record<string, IconName | string> = {
  account_approved: "shield",
  new_order: "receipt",
  order_cancelled: "x",
  order_timeout: "clock",
  no_driver: "car",
  capacity_full: "alert",
  package_bought: "box",
  payout_recorded: "card",
  wallet_adjustment: "coins",
  chat_message: "chat",
};

export default async function CookNotificationsPage() {
  const cook = await requireApprovedCook("/cook/notifications");
  const { t, locale } = await getT(cookMessages);
  const [items, badges] = await Promise.all([notifications.listNotifications("cook", cook.id, 100), cookBadges(cook.id)]);
  await notifications.markSeen("cook", cook.id);
  const unread = items.filter((i) => i.isUnread).length;
  const now = new Date();
  const text = (i: notifications.NotificationItem): string => {
    const d = i.data;
    const vars: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(d)) vars[k] = v === null ? "" : v;
    if (typeof d.amount === "number") vars.amount = fmtAmount(Math.abs(d.amount));
    if (typeof d.date === "string") vars.date = fmtDate(d.date, locale);
    if (typeof d.orderType === "string") vars.type = t(d.orderType === "instant" ? "common.instant" : "common.scheduled");
    if (i.kind === "order_cancelled" && typeof d.reason === "string") vars.reason = t(`cook.orders.reason.${d.reason}`) === `cook.orders.reason.${d.reason}` ? d.reason : t(`cook.orders.reason.${d.reason}`);
    if (i.kind === "wallet_adjustment" && typeof d.amount === "number" && d.amount < 0) return t("cook.notif.wallet_deduction", vars);
    if (i.kind === "new_order" && d.orderType === "package") return t("cook.notif.new_package_order", vars);
    const key = `cook.notif.${i.kind}`;
    const s = t(key, vars);
    return s === key ? i.kind : s;
  };
  return (
    <CookShell cook={cook} title={t("common.notifications")} intro={unread ? t("cook.notif.unread", { n: unread }) : t("cook.notif.allSeen")} badges={badges}>
      <div className="glass" style={{ padding: "6px 14px" }}>
        {items.length === 0 ? (
          <Empty icon="bell">{t("cook.notif.empty")}</Empty>
        ) : (
          <div className="list" style={{ padding: 0 }}>
            {items.map((i) => (
              <Link key={i.id} href={i.href} className="li" style={{ textDecoration: "none" }}>
                <span className="nic">
                  <Icon name={ICONS[i.kind] ?? "bell"} />
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: i.isUnread ? 700 : 500, lineHeight: 1.6 }}>{text(i)}</div>
                  <div className="xs muted" title={fmtDateTime(i.at, locale)}>
                    {fmtAgo(i.at, locale, now)}
                  </div>
                </div>
                {i.isUnread ? <span className="udot" /> : null}
              </Link>
            ))}
          </div>
        )}
      </div>
    </CookShell>
  );
}
