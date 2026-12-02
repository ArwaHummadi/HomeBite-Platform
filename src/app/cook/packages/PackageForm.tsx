// Package form (D2 I.6 rules 10-13): name, description, meals count, price, validity (default and
// maximum from the settings) and the eligible meals with an optional fixed quantity per meal.
import ActionForm, { FieldErr, type FormAction } from "@/components/auth/ActionForm";
import { SubmitBtn } from "@/components/FormBits";
import PackageQuantityCounter from "@/components/cook/PackageQuantityCounter";
import { Icon } from "@/components/icons";
import { PACKAGE_LIMITS } from "@/domain/limits";
import { Field, Input, Money, Textarea } from "@/components/ui";
import type { Locale, TFunction } from "@/i18n/config";
import type { CookMealRow } from "@/server/services/cook-views";
import type { CookPackageRow } from "@/server/services/packages";

export default function PackageForm({ pkg, meals, defaults, action, t, locale, texts }: { pkg: CookPackageRow | null; meals: CookMealRow[]; defaults: { validityDefault: number; validityMax: number; maxMeals: number }; action: FormAction; t: TFunction; locale: Locale; texts: Record<string, string> }) {
  const chosen = new Map((pkg?.meals ?? []).map((m) => [m.mealId, m.quantity]));
  // meals of the package that are not active any more still show, so the cook can see and remove them
  const rows = [...meals.filter((m) => m.isActive || chosen.has(m.id))];
  return (
    <ActionForm action={action} texts={texts}>
      <div className="grid2">
        <Field label={t("cook.packages.name")}>
          <Input name="name" required minLength={PACKAGE_LIMITS.nameMin} maxLength={PACKAGE_LIMITS.nameMax} defaultValue={pkg?.name ?? ""} />
          <FieldErr name="name" />
        </Field>
        <Field label={t("cook.packages.price")} hint={t("cook.packages.priceHint")}>
          <Input name="price" type="number" min={PACKAGE_LIMITS.priceMin} max={PACKAGE_LIMITS.priceMax} step={PACKAGE_LIMITS.priceStep} inputMode="decimal" required defaultValue={pkg ? pkg.price : ""} />
          <FieldErr name="price" />
        </Field>
        <Field label={t("cook.packages.mealsCount")} hint={t("cook.packages.mealsCountHint", { max: defaults.maxMeals })}>
          <Input name="mealsCount" type="number" min={PACKAGE_LIMITS.mealsMin} max={defaults.maxMeals} step={1} inputMode="numeric" required defaultValue={pkg?.mealsCount ?? ""} />
          <FieldErr name="mealsCount" />
        </Field>
        <Field label={t("cook.packages.validity")} hint={t("cook.packages.validityHint", { def: defaults.validityDefault, max: defaults.validityMax })}>
          <Input name="validityDays" type="number" min={PACKAGE_LIMITS.validityMin} max={defaults.validityMax} step={1} inputMode="numeric" defaultValue={pkg?.validityDays ?? ""} placeholder={String(defaults.validityDefault)} />
          <FieldErr name="validityDays" />
        </Field>
      </div>
      <Field label={t("common.description")} hint={t("cook.packages.descriptionHint")}>
        <Textarea name="description" maxLength={PACKAGE_LIMITS.descriptionMax} rows={3} defaultValue={pkg?.description ?? ""} />
        <FieldErr name="description" />
      </Field>
      <div className="sec">{t("cook.packages.eligibleMeals")}</div>
      <div className="alert gr mb">
        <Icon name="info" />
        <span>{t("cook.packages.eligibleHint")}</span>
      </div>
      <FieldErr name="meals" />
      {rows.length === 0 ? <div className="empty">{t("cook.packages.noMeals")}</div> : null}
      <div className="tbl-wrap">
      <table className="tbl mb">
        <thead>
          <tr>
            <th style={{ width: 36 }} />
            <th>{t("cook.menu.meal")}</th>
            <th>{t("common.price")}</th>
            <th>{t("cook.packages.fixedQuantity")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => (
            <tr key={m.id} style={m.isActive ? undefined : { opacity: 0.6 }}>
              <td>
                <input type="checkbox" name={`meal_${m.id}`} defaultChecked={chosen.has(m.id)} style={{ width: 20, height: 20 }} aria-label={m.name} />
              </td>
              <td>
                <div className="row" style={{ gap: 10 }}>
                  {m.imageUrl ? <img className="ph" src={m.imageUrl} width={36} height={36} alt="" style={{ borderRadius: 10 }} /> : null}
                  <b>{m.name}</b>
                  {!m.isActive ? <span className="chip rd">{t("cook.packages.mealInactive")}</span> : null}
                </div>
              </td>
              <td>
                <Money value={m.price} locale={locale} className="" />
              </td>
              <td>
                <Input name={`qty_${m.id}`} type="number" min={PACKAGE_LIMITS.fixedQuantityMin} step={1} inputMode="numeric" defaultValue={chosen.get(m.id) ?? ""} placeholder={t("cook.packages.anyQuantity")} style={{ width: 130, minHeight: 40 }} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <PackageQuantityCounter
        initial={{ total: pkg?.mealsCount ?? null, meals: (pkg?.meals ?? []).map((m) => ({ fixedQty: m.quantity })) }}
        texts={{ over: t("cook.packages.qty.over"), under: t("cook.packages.qty.under"), ok: t("cook.packages.qty.ok"), none: t("cook.packages.qty.none") }}
      />
      <FieldErr name="quantity" />
      <label className="row mb" style={{ gap: 10, cursor: "pointer" }}>
        <input type="checkbox" name="isActive" defaultChecked={pkg ? pkg.isActive : true} style={{ width: 20, height: 20 }} />
        <span>
          <b>{t("cook.packages.active")}</b>
          <span className="muted sm" style={{ display: "block" }}>
            {t("cook.packages.activeHint")}
          </span>
        </span>
      </label>
      <SubmitBtn className="btn g w lg" pendingText={t("common.loading")}>
        {pkg ? t("cook.menu.saveChanges") : t("cook.packages.addPackage")}
      </SubmitBtn>
    </ActionForm>
  );
}
