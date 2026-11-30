// Driver tab bar (D3 phone screens 14-15): العروض · المجدولة · المحفظة · المحادثات · حسابي
import type { TabItem } from "@/components/TabBar";
import type { TFunction } from "@/i18n/config";

export function driverTabs(t: TFunction, badges?: { offers?: number; chats?: number }): TabItem[] {
  return [
    { href: "/driver", icon: "car", label: t("drv.tab.offers"), badge: badges?.offers, match: ["/driver/orders"] },
    { href: "/driver/scheduled", icon: "cal", label: t("drv.tab.scheduled") },
    { href: "/driver/wallet", icon: "wallet", label: t("drv.tab.wallet"), match: ["/driver/history"] },
    { href: "/driver/chats", icon: "chat", label: t("drv.tab.chats"), badge: badges?.chats },
    { href: "/driver/account", icon: "user", label: t("drv.tab.account"), match: ["/driver/notifications"] },
  ];
}
