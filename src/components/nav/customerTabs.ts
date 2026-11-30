// Customer tab bar (D3 phone screens): الرئيسية · طلباتي · الباقات · المحادثات · حسابي
import type { TabItem } from "@/components/TabBar";
import type { TFunction } from "@/i18n/config";

export function customerTabs(t: TFunction, badges?: { chats?: number }): TabItem[] {
  return [
    { href: "/", icon: "home", label: t("cust.tab.home"), match: ["/cooks", "/cart", "/checkout"] },
    { href: "/orders", icon: "bag", label: t("cust.tab.orders") },
    { href: "/packages", icon: "box", label: t("cust.tab.packages") },
    { href: "/chats", icon: "chat", label: t("cust.tab.chats"), badge: badges?.chats },
    { href: "/account", icon: "user", label: t("cust.tab.account"), match: ["/notifications"] },
  ];
}
