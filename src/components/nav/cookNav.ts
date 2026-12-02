// Home cook sidebar (D3 desktop screens 10-12). On a phone the four `main` items form the bottom bar
// and the whole list opens as a drawer.
import type { NavItem } from "@/components/SideNav";
import type { TFunction } from "@/i18n/config";

export interface CookBadges {
  /** new (pending) orders waiting for the cook's answer */
  orders?: number;
  chats?: number;
}

export function cookNav(t: TFunction, badges?: CookBadges): NavItem[] {
  return [
    { href: "/cook", icon: "grid", label: t("cook.nav.dashboard"), exact: true, main: true, short: t("cook.navShort.dashboard") },
    { href: "/cook/orders", icon: "receipt", label: t("cook.nav.orders"), badge: badges?.orders || undefined, badgeTone: "dk", main: true },
    { href: "/cook/calendar", icon: "cal", label: t("cook.nav.calendar"), main: true, short: t("cook.navShort.calendar") },
    { href: "/cook/menu", icon: "list", label: t("cook.nav.menu"), main: true },
    { href: "/cook/packages", icon: "box", label: t("cook.nav.packages") },
    { href: "/cook/hours", icon: "clock", label: t("cook.nav.hours") },
    { href: "/cook/wallet", icon: "wallet", label: t("cook.nav.wallet") },
    { href: "/cook/reports", icon: "chart", label: t("cook.nav.reports") },
    { href: "/cook/chats", icon: "chat", label: t("cook.nav.chats"), badge: badges?.chats || undefined },
    { href: "/cook/ratings", icon: "star", label: t("cook.ratings.title") },
    { href: "/cook/featured", icon: "ads", label: t("cook.nav.featured") },
    { href: "/cook/settings", icon: "gear", label: t("cook.nav.settings") },
  ];
}
