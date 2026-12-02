// Edit a package (D2 "Edit Package"; deleting = deactivating, bought packages keep their data).
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { Chip } from "@/components/ui";
import { int } from "@/domain/settings";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { requireApprovedCook } from "@/server/auth";
import { getSettings } from "@/server/settings";
import { isServiceError } from "@/server/services/errors";
import * as packages from "@/server/services/packages";
import { cookBadges, listCookMeals } from "@/server/services/cook-views";
import CookShell from "../../CookShell";
import { cookFormTexts } from "../../_shared/texts";
import { savePackageAction } from "../actions";
import PackageForm from "../PackageForm";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(cookMessages);
  return { title: `${t("cook.packages.editPackage")} · ${t("cook.portal")}` };
}

export default async function EditPackagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const packageId = Number(id);
  const cook = await requireApprovedCook(`/cook/packages/${id}`);
  if (!Number.isInteger(packageId) || packageId <= 0) notFound();
  let pkg: packages.CookPackageRow;
  try {
    pkg = await packages.getCookPackage(cook.id, packageId);
  } catch (e) {
    if (isServiceError(e) && e.code === "not_found") notFound();
    throw e;
  }
  const { t, locale } = await getT(cookMessages);
  const [meals, badges, settings] = await Promise.all([listCookMeals(cook.id), cookBadges(cook.id), getSettings()]);
  return (
    <CookShell
      cook={cook}
      title={t("cook.packages.editPackage")}
      intro={pkg.name}
      badges={badges}
      actions={
        <Link className="btn l" href="/cook/packages">
          <Icon name="back" /> {t("cook.nav.packages")}
        </Link>
      }
    >
      <div className="row mb" style={{ gap: 8, flexWrap: "wrap" }}>
        <Chip tone={pkg.isActive ? "gr" : "rd"}>{pkg.isActive ? t("cook.packages.active") : t("cook.packages.inactive")}</Chip>
        <Chip>{t("cook.packages.purchasesCount", { n: pkg.purchases })}</Chip>
        {pkg.activePurchases ? <Chip tone="bl">{t("cook.packages.activeCount", { n: pkg.activePurchases })}</Chip> : null}
      </div>
      {pkg.activePurchases ? (
        <div className="alert ye mb">
          <Icon name="info" />
          <span>{t("cook.packages.editWarning")}</span>
        </div>
      ) : null}
      <div className="glass" style={{ padding: "18px 20px", maxWidth: 860 }}>
        <PackageForm pkg={pkg} meals={meals} defaults={{ validityDefault: int(settings, "package_validity_default_days"), validityMax: int(settings, "package_validity_max_days"), maxMeals: int(settings, "max_meals_per_package") }} action={savePackageAction.bind(null, pkg.id)} t={t} locale={locale} texts={cookFormTexts(t)} />
      </div>
    </CookShell>
  );
}
