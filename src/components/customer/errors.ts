// Code -> text maps for the customer forms: the auth form codes plus every service error code
// (ARCHITECTURE "Errors": the page maps codes to t("err.<code>")).
import { formTexts } from "@/components/auth/formState";
import type { TFunction } from "@/i18n/config";

export const SERVICE_CODES = ["not_found", "forbidden", "invalid_state", "capacity_full", "cook_closed", "day_closed", "out_of_radius", "lead_time", "cutoff_passed", "no_credit", "meal_unavailable", "quantity_used", "bad_pin", "already_rated", "payment_pending", "amount_exceeds", "offer_taken", "driver_unavailable", "validation", "generic", "cart_empty", "wrong", "too_small", "daily_quantity"] as const;

export function customerFormTexts(t: TFunction): Record<string, string> {
  const out = formTexts(t);
  for (const c of SERVICE_CODES) out[c] = t(`err.${c}`);
  out.validation = t("common.error.invalid");
  out.saved = t("cust.account.saved");
  out.passwordChanged = t("cust.account.passwordChanged");
  return out;
}
