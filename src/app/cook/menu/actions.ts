"use server";
// Manage Menu (D2 I.4): create / edit a meal, availability days, "not available today", active flag
// and delete (deactivate when the meal was ordered, D3 3.1). Writes go through cook-views.ts.
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/components/auth/formState";
import { zodFields } from "@/components/auth/formState";
import { DAILY_QUANTITY_MAX, DAILY_QUANTITY_MIN } from "@/domain/daily-quantity";
import { MEAL_LIMITS } from "@/domain/limits";
import { ALLERGIES, CATEGORIES } from "@/domain/lists";
import { checkUpload, idSchema } from "@/lib/validation";
import { requireApprovedCook } from "@/server/auth";
import { flashNotice } from "@/server/notice";
import * as menu from "@/server/services/cook-views";
import { errorCode } from "@/server/services/errors";
import { file, refreshCook, serviceFormState, str, strs } from "../_shared/actions";

const mealForm = z.object({
  name: z.string().trim().min(MEAL_LIMITS.nameMin).max(MEAL_LIMITS.nameMax),
  description: z.string().trim().max(MEAL_LIMITS.descriptionMax),
  category: z.enum(CATEGORIES.map((c) => c.key) as [string, ...string[]]),
  price: z.coerce.number().min(MEAL_LIMITS.priceMin).max(MEAL_LIMITS.priceMax),
  prepTimeMinutes: z.preprocess((v) => (v === "" ? null : v), z.coerce.number().int().min(MEAL_LIMITS.prepMin).max(MEAL_LIMITS.prepMax).nullable()),
  allergens: z.array(z.string()).transform((a) => a.filter((k) => ALLERGIES.some((x) => x.key === k))),
  weekdays: z.array(z.coerce.number().int().min(0).max(6)),
  isActive: z.boolean(),
  // optional daily limit; empty = no limit
  dailyQuantity: z.preprocess((v) => (v === "" ? null : v), z.coerce.number().int().min(DAILY_QUANTITY_MIN).max(DAILY_QUANTITY_MAX).nullable()),
});

/** Create (mealId null) or update a meal; bound with the id by the form. */
export async function saveMealAction(mealId: number | null, _prev: FormState, fd: FormData): Promise<FormState> {
  const cook = await requireApprovedCook();
  const parsed = mealForm.safeParse({
    name: str(fd, "name"),
    description: str(fd, "description"),
    category: str(fd, "category"),
    price: str(fd, "price"),
    prepTimeMinutes: str(fd, "prepTimeMinutes"),
    allergens: strs(fd, "allergens"),
    weekdays: strs(fd, "weekdays"),
    isActive: fd.get("isActive") === "on",
    dailyQuantity: str(fd, "dailyQuantity").trim(),
  });
  const fields = parsed.success ? {} : zodFields(parsed.error);
  const image = file(fd, "image");
  // The photo is required. On edit, the photo the meal already has counts.
  let hasPhoto = image !== null;
  if (!hasPhoto && mealId !== null) {
    try {
      hasPhoto = !!(await menu.getCookMeal(cook.id, mealId)).imageUrl;
    } catch (e) {
      return serviceFormState(e);
    }
  }
  const imageProblem = image || !hasPhoto ? await checkUpload(image, "image") : null; // real type and size
  if (imageProblem) fields.image = imageProblem === "required" ? "photo_required" : imageProblem;
  if (!parsed.success || Object.keys(fields).length) return { fields };
  const input: menu.MealInput = { ...parsed.data, imageFile: image };
  try {
    if (mealId === null) {
      await menu.createMeal(cook.id, input);
    } else {
      await menu.updateMeal(cook.id, mealId, input);
    }
  } catch (e) {
    return serviceFormState(e);
  }
  refreshCook();
  if (mealId === null) {
    await flashNotice("cook.menu.notice.created"); // one-time toast, not a ?notice in the URL
    redirect("/cook/menu");
  }
  return { ok: "saved" };
}

const todayForm = z.object({ mealId: idSchema, available: z.enum(["1", "0"]) });

/** "Toggle Meal Availability Today": resets by itself tomorrow (meal.unavailable_on). */
export async function setMealTodayAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const cook = await requireApprovedCook();
  const p = todayForm.safeParse({ mealId: str(fd, "mealId"), available: str(fd, "available") });
  if (!p.success) return { error: "validation" };
  try {
    await menu.setMealAvailableToday(cook.id, p.data.mealId, p.data.available === "1");
  } catch (e) {
    return serviceFormState(e);
  }
  refreshCook();
  return { ok: p.data.available === "1" ? "mealResumed" : "mealPaused" }; // toast
}

/** Active / hidden in the menu (toggle). */
export async function setMealActiveAction(mealId: number, next: boolean): Promise<{ error?: string } | void> {
  const cook = await requireApprovedCook();
  if (!Number.isInteger(mealId) || typeof next !== "boolean") return { error: "validation" };
  try {
    await menu.setMealActive(cook.id, mealId, next);
  } catch (e) {
    return { error: errorCode(e) };
  }
  refreshCook();
}

export async function deleteMealAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const cook = await requireApprovedCook();
  const p = idSchema.safeParse(str(fd, "mealId"));
  if (!p.success) return { error: "validation" };
  let deleted: boolean;
  try {
    ({ deleted } = await menu.deleteMeal(cook.id, p.data));
  } catch (e) {
    return serviceFormState(e);
  }
  refreshCook();
  await flashNotice(deleted ? "cook.menu.notice.deleted" : "cook.menu.notice.deactivated");
  redirect("/cook/menu");
}
