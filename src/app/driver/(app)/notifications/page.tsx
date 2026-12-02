// Driver notifications (D2 I.9): derived from the business timestamps; opening the page marks
// everything seen. Each item is a sentence built from its kind and data.
import type { Metadata } from "next";
import Link from "next/link";
import PhoneShell from "@/components/PhoneShell";
import { Icon } from "@/components/icons";
import { Empty } from "@/components/ui";
import type { TFunction } from "@/i18n/config";
import { driverMessages } from "@/i18n/messages/driver";
import { getT } from "@/i18n/server";
import { fmtAmount } from "@/lib/money";
import { fmtAgo, fmtDate, fmtHhmm } from "@/lib/time";
import { notifications } from "@/server/services";
import type { NotificationItem } from "@/server/services/notifications";
import { driverPage } from "@/app/driver/_lib/shell";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(driverMessages);
  return { title: `${t("common.notifications")} · ${t("drv.portal")}` };
}

const ICONS: Record<string, string> = { account_approved: "shield", order_claimed: "car", payout_recorded: "coins", wallet_adjustment: "wallet", chat_message: "chat" };

function sentence(n: NotificationItem, t: TFunction, locale: "ar" | "en"): string {
  const d = n.data;
  const s = (k: string) => (d[k] === null || d[k] === undefined ? "" : String(d[k]));
  switch (n.kind) {
    case "account_approved":
      return t("drv.notif.account_approved");
    case "order_claimed": {
      const when = s("date") ? ` · ${fmtDate(s("date"), locale)}${s("window") ? ` ${fmtHhmm(s("window"), locale)}` : ""}` : "";
      return t("drv.notif.order_claimed", { id: s("orderId"), cook: s("cook") }) + when;
    }
    case "payout_recorded":
      return t("drv.notif.payout_recorded", { amount: fmtAmount(Math.abs(Number(d.amount ?? 0))) }) + (s("description") ? ` · ${s("description")}` : "");
    case "wallet_adjustment":
      return t("drv.notif.wallet_adjustment", { amount: fmtAmount(d.amount ?? 0) }) + (s("description") ? ` · ${s("description")}` : "");
    case "chat_message":
      return t("drv.notif.chat_message", { name: s("name"), count: s("count"), id: s("orderId") });
    default:
      return n.kind;
  }
}

export default async function DriverNotificationsPage() {
  const { driver, t, locale, tabs } = await driverPage("/driver/notifications");
  const items = await notifications.listNotifications("driver", driver.id, 100);
  await notifications.markSeen("driver", driver.id);
  return (
    <PhoneShell back="/driver" title={t("common.notifications")} tabs={tabs} desk="mid">
      {items.length === 0 ? <Empty icon="bell">{t("drv.notif.empty")}</Empty> : null}
      {items.length ? (
        <div className="glass list" data-test="notifications">
          {items.map((n) => (
            <Link key={n.id} href={n.href} className="li" style={{ textDecoration: "none" }}>
              <span className="nic">
                <Icon name={ICONS[n.kind] ?? "bell"} />
              </span>
              <div className="sp" style={{ minWidth: 0 }}>
                <div className="sm" style={{ fontWeight: n.isUnread ? 700 : 500 }}>
                  {sentence(n, t, locale)}
                </div>
                <div className="xs muted">{fmtAgo(n.at, locale)}</div>
              </div>
              {n.isUnread ? <span className="udot" /> : null}
            </Link>
          ))}
        </div>
      ) : null}
    </PhoneShell>
  );
}
