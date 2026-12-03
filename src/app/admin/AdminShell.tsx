// Desktop shell of the administrator pages (D3 17-19). Usage:
//   const admin = await requireAdmin("/admin/orders");
//   return <AdminShell admin={admin} title={t("adm.nav.orders")} badges={{ approvals: n }}>...</AdminShell>;
import type { ReactNode } from "react";
import { displayName } from "@/domain/names";
import DeskShell from "@/components/DeskShell";
import { adminNav, type AdminBadges } from "@/components/nav/adminNav";
import { getT } from "@/i18n/server";
import { adminMessages } from "@/i18n/messages/admin";

export default async function AdminShell({
  admin,
  title,
  intro,
  actions,
  badges,
  children,
}: {
  admin: { firstName: string; lastName: string };
  title: ReactNode;
  intro?: ReactNode;
  actions?: ReactNode;
  badges?: AdminBadges;
  children: ReactNode;
}) {
  const { t } = await getT(adminMessages);
  return (
    <DeskShell portalLabel={t("adm.portal")} nav={adminNav(t, badges)} me={{ name: displayName(admin), sub: t("adm.role") }} title={title} intro={intro} actions={actions} logout={{ href: "/admin/logout", label: t("common.logout") }}>
      {children}
    </DeskShell>
  );
}
