// Meal form (D3 12 side panel): name, description, category, price, photo, preparation time,
// availability weekdays (none = every day), allergens and the active flag.
import ActionForm, { FieldErr, type FormAction } from "@/components/auth/ActionForm";
import { SubmitBtn } from "@/components/FormBits";
import FileInput from "@/components/FileInput";
import ChipPicker from "@/components/cook/ChipPicker";
import RequiredFileGuard from "@/components/cook/RequiredFileGuard";
import { Icon } from "@/components/icons";
import { Field, Input, Select, Textarea } from "@/components/ui";
import { DAILY_QUANTITY_MAX, DAILY_QUANTITY_MIN } from "@/domain/daily-quantity";
import { ALLERGIES, CATEGORIES } from "@/domain/lists";
import { MEAL_LIMITS } from "@/domain/limits";
import type { Locale, TFunction } from "@/i18n/config";
import { WEEKDAYS } from "@/lib/time";
import type { CookMealRow } from "@/server/services/cook-views";

export default function MealForm({ meal, action, t, locale, texts }: { meal: CookMealRow | null; action: FormAction; t: TFunction; locale: Locale; texts: Record<string, string> }) {
  const weekdayOptions = WEEKDAYS[locale].map((label, key) => ({ key: String(key), label }));
  const allergenOptions = ALLERGIES.map((a) => ({ key: a.key, label: a[locale] }));
  return (
    <ActionForm action={action} texts={texts}>
      <div className="row mb" style={{ gap: 14 }}>
        {meal?.imageUrl ? <img className="ph" src={meal.imageUrl} width={76} height={76} alt="" style={{ borderRadius: 18 }} /> : <span className="nic" style={{ width: 76, height: 76, borderRadius: 18 }}><Icon name="menu" size={30} /></span>}
        <Field label={t("cook.menu.photo")} hint={t("cook.menu.photoHint")} className="sp" >
          <FileInput name="image" kind="image" />
          {meal?.imageUrl ? null : <RequiredFileGuard name="image" code="photo_required" />}
          <FieldErr name="image" />
        </Field>
      </div>
      <Field label={t("cook.menu.name")}>
        <Input name="name" required minLength={MEAL_LIMITS.nameMin} maxLength={MEAL_LIMITS.nameMax} defaultValue={meal?.name ?? ""} />
        <FieldErr name="name" />
      </Field>
      <Field label={t("common.description")} hint={t("cook.menu.descriptionHint")}>
        <Textarea name="description" maxLength={MEAL_LIMITS.descriptionMax} rows={3} defaultValue={meal?.description ?? ""} />
        <FieldErr name="description" />
      </Field>
      <div className="grid3">
        <Field label={t("cook.menu.price")}>
          <Input name="price" type="number" min={MEAL_LIMITS.priceMin} max={MEAL_LIMITS.priceMax} step={MEAL_LIMITS.priceStep} inputMode="decimal" required defaultValue={meal ? meal.price : ""} />
          <FieldErr name="price" />
        </Field>
        <Field label={t("cook.menu.prepTime")} hint={t("cook.menu.prepTimeHint")}>
          <Input name="prepTimeMinutes" type="number" min={MEAL_LIMITS.prepMin} max={MEAL_LIMITS.prepMax} step={MEAL_LIMITS.prepStep} inputMode="numeric" defaultValue={meal?.prepTimeMinutes ?? ""} />
          <FieldErr name="prepTimeMinutes" />
        </Field>
        <Field label={t("cook.menu.category")}>
          <Select name="category" required defaultValue={meal?.category ?? ""}>
            <option value="" disabled>
              {t("cook.menu.selectCategory")}
            </option>
            {CATEGORIES.map((c) => (
              <option key={c.key} value={c.key}>
                {c[locale]}
              </option>
            ))}
          </Select>
          <FieldErr name="category" />
        </Field>
      </div>
      <Field label={t("cook.menu.dailyQuantity")} hint={t("cook.menu.dailyQuantityHint")}>
        <Input name="dailyQuantity" type="number" min={DAILY_QUANTITY_MIN} max={DAILY_QUANTITY_MAX} step={1} inputMode="numeric" defaultValue={meal?.dailyQuantity ?? ""} />
        <FieldErr name="dailyQuantity" />
      </Field>
      <Field label={t("cook.menu.weekdays")} hint={t("cook.menu.weekdaysHint")}>
        <ChipPicker name="weekdays" options={weekdayOptions} initial={(meal?.weekdays ?? []).map(String)} />
        <FieldErr name="weekdays" />
      </Field>
      <Field label={t("cook.menu.allergens")} hint={t("cook.menu.allergensHint")}>
        <ChipPicker name="allergens" options={allergenOptions} initial={meal?.allergens ?? []} onTone="gr" />
        <FieldErr name="allergens" />
      </Field>
      <label className="row mb" style={{ gap: 10, cursor: "pointer" }}>
        <input type="checkbox" name="isActive" defaultChecked={meal ? meal.isActive : true} style={{ width: 20, height: 20 }} />
        <span>
          <b>{t("cook.menu.active")}</b>
          <span className="muted sm" style={{ display: "block" }}>
            {t("cook.menu.activeHint")}
          </span>
        </span>
      </label>
      <div className="alert gr mb">
        <Icon name="info" />
        <span>{t("cook.menu.todayHint")}</span>
      </div>
      <SubmitBtn className="btn g w lg" pendingText={t("common.loading")}>
        {meal ? t("cook.menu.saveChanges") : t("cook.menu.addMeal")}
      </SubmitBtn>
    </ActionForm>
  );
}
