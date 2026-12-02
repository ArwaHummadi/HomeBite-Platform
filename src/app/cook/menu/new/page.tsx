// Add a meal (D2 "Manage Menu").
import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { requireApprovedCook } from "@/server/auth";
import { cookBadges } from "@/server/services/cook-views";
import CookShell from "../../CookShell";
import { cookFormTexts } from "../../_shared/texts";
import { saveMealAction } from "../actions";
import MealForm from "../MealForm";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(cookMessages);
  return { title: `${t("cook.menu.addMeal")} · ${t("cook.portal")}` };
}

export default async function NewMealPage() {
  const cook = await requireApprovedCook("/cook/menu/new");
  const { t, locale } = await getT(cookMessages);
  const badges = await cookBadges(cook.id);
  return (
    <CookShell
      cook={cook}
      title={t("cook.menu.addMeal")}
      intro={t("cook.menu.formIntro")}
      badges={badges}
      actions={
        <Link className="btn l" href="/cook/menu">
          <Icon name="back" /> {t("cook.nav.menu")}
        </Link>
      }
    >
      <div className="glass" style={{ padding: "18px 20px", maxWidth: 760 }}>
        <MealForm meal={null} action={saveMealAction.bind(null, null)} t={t} locale={locale} texts={cookFormTexts(t)} />
      </div>
    </CookShell>
  );
}
