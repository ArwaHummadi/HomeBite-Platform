// Edit a meal; delete only when nobody ordered it, otherwise it is deactivated (D3 3.1).
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import ActionForm from "@/components/auth/ActionForm";
import { ConfirmSubmit } from "@/components/FormBits";
import { Icon } from "@/components/icons";
import { Hidden } from "@/components/ui";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { requireApprovedCook } from "@/server/auth";
import { isServiceError } from "@/server/services/errors";
import { cookBadges, getCookMeal, type CookMealRow } from "@/server/services/cook-views";
import CookShell from "../../CookShell";
import { cookFormTexts } from "../../_shared/texts";
import { deleteMealAction, saveMealAction } from "../actions";
import MealForm from "../MealForm";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(cookMessages);
  return { title: `${t("cook.menu.editMeal")} · ${t("cook.portal")}` };
}

export default async function EditMealPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const mealId = Number(id);
  const cook = await requireApprovedCook(`/cook/menu/${id}`);
  if (!Number.isInteger(mealId) || mealId <= 0) notFound();
  let meal: CookMealRow;
  try {
    meal = await getCookMeal(cook.id, mealId);
  } catch (e) {
    if (isServiceError(e) && e.code === "not_found") notFound();
    throw e;
  }
  const { t, locale } = await getT(cookMessages);
  const badges = await cookBadges(cook.id);
  const texts = cookFormTexts(t);
  return (
    <CookShell
      cook={cook}
      title={t("cook.menu.editMeal")}
      intro={meal.name}
      badges={badges}
      actions={
        <Link className="btn l" href="/cook/menu">
          <Icon name="back" /> {t("cook.nav.menu")}
        </Link>
      }
    >
      <div className="row" style={{ gap: 16, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div className="glass" style={{ flex: "2 1 520px", padding: "18px 20px" }}>
          <MealForm meal={meal} action={saveMealAction.bind(null, meal.id)} t={t} locale={locale} texts={texts} />
        </div>
        <div className="glass" style={{ flex: "1 1 280px", padding: "18px 20px" }}>
          <div className="card-h">
            <b>{t("cook.menu.deleteTitle")}</b>
          </div>
          <p className="muted sm" style={{ margin: "0 0 12px", lineHeight: 1.7 }}>
            {meal.referenced ? t("cook.menu.deleteReferenced") : t("cook.menu.deleteFree")}
          </p>
          <ActionForm action={deleteMealAction} texts={texts}>
            <Hidden name="mealId" value={meal.id} />
            <ConfirmSubmit sheet={false} className="btn soft w" confirmClassName="btn red w" label={meal.referenced ? t("cook.menu.deactivate") : t("common.delete")} confirmLabel={t("common.confirm")} cancelLabel={t("common.cancel")} message={meal.referenced ? t("cook.menu.deleteReferenced") : t("cook.menu.deleteConfirm")} />
          </ActionForm>
        </div>
      </div>
    </CookShell>
  );
}
