// Add a package (D2 "Add Package").
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Icon } from "@/components/icons";
import { int } from "@/domain/settings";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { requireApprovedCook } from "@/server/auth";
import { getSettings } from "@/server/settings";
import { cookBadges, listCookMeals } from "@/server/services/cook-views";
import CookShell from "../../CookShell";
import { cookFormTexts } from "../../_shared/texts";
import { savePackageAction } from "../actions";
import PackageForm from "../PackageForm";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(cookMessages);
  return { title: `${t("cook.packages.addPackage")} · ${t("cook.portal")}` };
}

export default async function NewPackagePage() {
  const cook = await requireApprovedCook("/cook/packages/new");
  if (cook.accountStatus === "suspended") redirect("/cook/packages"); // no new package while suspended
  const { t, locale } = await getT(cookMessages);
  const [meals, badges, settings] = await Promise.all([listCookMeals(cook.id), cookBadges(cook.id), getSettings()]);
  return (
    <CookShell
      cook={cook}
      title={t("cook.packages.addPackage")}
      intro={t("cook.packages.formIntro")}
      badges={badges}
      actions={
        <Link className="btn l" href="/cook/packages">
          <Icon name="back" /> {t("cook.nav.packages")}
        </Link>
      }
    >
      <div className="glass" style={{ padding: "18px 20px", maxWidth: 860 }}>
        <PackageForm pkg={null} meals={meals} defaults={{ validityDefault: int(settings, "package_validity_default_days"), validityMax: int(settings, "package_validity_max_days"), maxMeals: int(settings, "max_meals_per_package") }} action={savePackageAction.bind(null, null)} t={t} locale={locale} texts={cookFormTexts(t)} />
      </div>
    </CookShell>
  );
}
