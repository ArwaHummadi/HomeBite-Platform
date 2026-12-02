"use server";
// Packages of the cook (D2 I.6 rules 10-13): create / edit, active toggle. The service validates
// the eligible meals (same cook), the fixed quantities and the validity against the settings.
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/components/auth/formState";
import { zodFields } from "@/components/auth/formState";
import { PACKAGE_LIMITS } from "@/domain/limits";
import { requireApprovedCook } from "@/server/auth";
import { flashNotice } from "@/server/notice";
import * as packages from "@/server/services/packages";
import { errorCode } from "@/server/services/errors";
import { refreshCook, serviceFormState, str } from "../_shared/actions";

const pkgForm = z.object({
  name: z.string().trim().min(PACKAGE_LIMITS.nameMin).max(PACKAGE_LIMITS.nameMax),
  description: z.string().trim().max(PACKAGE_LIMITS.descriptionMax),
  mealsCount: z.coerce.number().int().min(PACKAGE_LIMITS.mealsMin), // the upper limit is the setting max_meals_per_package, checked in the service
  price: z.coerce.number().min(PACKAGE_LIMITS.priceMin).max(PACKAGE_LIMITS.priceMax),
  validityDays: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().min(PACKAGE_LIMITS.validityMin).optional()),
  isActive: z.boolean(),
});

function mealsOf(fd: FormData): { mealId: number; quantity: number | null }[] {
  const out: { mealId: number; quantity: number | null }[] = [];
  for (const [key, value] of fd.entries()) {
    if (!key.startsWith("meal_") || value !== "on") continue;
    const mealId = Number(key.slice(5));
    if (!Number.isInteger(mealId)) continue;
    const q = str(fd, `qty_${mealId}`).trim();
    out.push({ mealId, quantity: q === "" ? null : Number(q) });
  }
  return out;
}

export async function savePackageAction(packageId: number | null, _prev: FormState, fd: FormData): Promise<FormState> {
  const cook = await requireApprovedCook();
  const parsed = pkgForm.safeParse({ name: str(fd, "name"), description: str(fd, "description"), mealsCount: str(fd, "mealsCount"), price: str(fd, "price"), validityDays: str(fd, "validityDays"), isActive: fd.get("isActive") === "on" });
  if (!parsed.success) return { fields: zodFields(parsed.error) };
  const meals = mealsOf(fd);
  if (meals.some((m) => m.quantity !== null && (!Number.isInteger(m.quantity) || m.quantity < 1))) return { fields: { quantity: "min_value:1" } };
  const input: packages.PackageInput = { ...parsed.data, meals };
  try {
    if (packageId === null) await packages.createPackage(cook.id, input);
    else await packages.updatePackage(cook.id, packageId, input);
  } catch (e) {
    return serviceFormState(e);
  }
  refreshCook();
  if (packageId === null) {
    await flashNotice("cook.packages.notice.created"); // one-time toast
    redirect("/cook/packages");
  }
  return { ok: "saved" };
}

/** Packages are never deleted (bought packages keep their data): active on / off. */
export async function setPackageActiveAction(packageId: number, next: boolean): Promise<{ error?: string } | void> {
  const cook = await requireApprovedCook();
  if (!Number.isInteger(packageId) || typeof next !== "boolean") return { error: "validation" };
  try {
    await packages.deactivatePackage(cook.id, packageId, next);
  } catch (e) {
    return { error: errorCode(e) };
  }
  refreshCook();
}
