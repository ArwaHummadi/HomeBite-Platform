// Administrator sidebar (D3 desktop screens 17-19). On a phone the four `main` items form the bottom
// bar and the whole list opens as a drawer.
import type { NavItem } from "@/components/SideNav";
import type { TFunction } from "@/i18n/config";

export interface AdminBadges {
  /** cooks + drivers waiting for approval */
  approvals?: number;
  /** refunds waiting for approval */
  refunds?: number;
}

export function adminNav(t: TFunction, badges?: AdminBadges): NavItem[] {
  return [
    { href: "/admin", icon: "grid", label: t("adm.nav.dashboard"), exact: true, main: true, short: t("adm.navShort.dashboard") },
    { href: "/admin/approvals", icon: "shield", label: t("adm.nav.approvals"), badge: badges?.approvals || undefined, main: true },
    { href: "/admin/orders", icon: "receipt", label: t("adm.nav.orders"), main: true },
    { href: "/admin/refunds", icon: "refund", label: t("adm.nav.refunds"), badge: badges?.refunds || undefined, main: true, short: t("adm.navShort.refunds") },
    { href: "/admin/settlement", icon: "coins", label: t("adm.nav.settlement") },
    { href: "/admin/reports", icon: "chart", label: t("adm.nav.reports") },
    { href: "/admin/featured", icon: "ads", label: t("adm.nav.featured") },
    { href: "/admin/accounts", icon: "users", label: t("adm.nav.accounts") },
    { href: "/admin/cities", icon: "map", label: t("adm.nav.cities") },
    { href: "/admin/settings", icon: "gear", label: t("adm.nav.settings") },
    { href: "/admin/audit", icon: "file", label: t("adm.nav.audit") },
  ];
}
