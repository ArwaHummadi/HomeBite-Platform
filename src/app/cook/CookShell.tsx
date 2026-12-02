// Desktop shell of the cook portal pages: sidebar with the cook navigation and the logged-in
// kitchen (name, city, approval state, logo). Usage in a page:
//   const cook = await requireApprovedCook("/cook/orders");
//   return <CookShell cook={cook} title={t("cook.nav.orders")} badges={{ orders: n }}>...</CookShell>;
import type { ReactNode } from "react";
import DeskShell from "@/components/DeskShell";
import { cookNav, type CookBadges } from "@/components/nav/cookNav";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { fileUrl } from "@/server/providers/storage";

/** The fields of HOME_COOK (with its city) that the shell shows; currentCook() returns a superset. */
export interface CookShellCook {
  kitchenName: string;
  logo: string | null;
  approvalStatus: "pending" | "approved" | "rejected";
  city: { nameAr: string; nameEn: string };
}

export default async function CookShell({
  cook,
  title,
  intro,
  actions,
  badges,
  children,
}: {
  cook: CookShellCook;
  title: ReactNode;
  intro?: ReactNode;
  actions?: ReactNode;
  badges?: CookBadges;
  children: ReactNode;
}) {
  const { t, locale } = await getT(cookMessages);
  const city = locale === "ar" ? cook.city.nameAr : cook.city.nameEn;
  return (
    <DeskShell
      portalLabel={t("cook.portal")}
      nav={cookNav(t, badges)}
      me={{ name: cook.kitchenName, sub: `${city} · ${t(`approval.${cook.approvalStatus}`)}`, avatar: await fileUrl(cook.logo) }}
      title={title}
      intro={intro}
      actions={actions}
      logout={{ href: "/cook/logout", label: t("common.logout") }}
    >
      {children}
    </DeskShell>
  );
}
