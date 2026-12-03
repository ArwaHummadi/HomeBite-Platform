// Code -> text maps for the administrator forms. Actions return codes (FormState); the pages build
// this map with t() and hand it to <ActionForm> / <ConfirmAction>. Pure, usable on both sides.
import { formTexts } from "@/components/auth/formState";
import type { TFunction } from "@/i18n/config";

export const ERROR_CODES = [
  "generic",
  "not_found",
  "forbidden",
  "invalid_state",
  "validation",
  "payment_pending",
  "amount_exceeds",
  "capacity_full",
  "cook_closed",
  "day_closed",
  "out_of_radius",
  "lead_time",
  "cutoff_passed",
  "no_credit",
  "meal_unavailable",
  "quantity_used",
  "bad_pin",
  "already_rated",
  "offer_taken",
  "driver_unavailable",
  "int_required",
  "decimal_required",
  "invalid_choice",
  "windows_required",
  "unknown_key",
  "required",
  "invalid",
  "positive",
  "nonzero",
  "min",
  "range",
  "dates",
  "featured_overlap",
  "order_running",
  "exceeds_balance",
  "refund_busy",
] as const;

/** Every service / setting error code plus the auth form codes, as texts of the current language. */
export function adminTexts(t: TFunction, extra: Record<string, string> = {}): Record<string, string> {
  const out = formTexts(t);
  for (const c of ERROR_CODES) out[c] = t(`err.${c}`);
  out.saved = t("adm.saved");
  out.done = t("adm.done");
  return { ...out, ...extra };
}

export function str(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v.trim() : "";
}
