// Code -> text map for the cook portal forms: the shared auth codes plus every ServiceError code
// (err.<code>) and the validation detail codes the services use (min, positive, range, sum, wrong…).
import { formTexts } from "@/components/auth/formState";
import type { TFunction } from "@/i18n/config";

const SERVICE_CODES = ["not_found", "forbidden", "invalid_state", "capacity_full", "cook_closed", "day_closed", "out_of_radius", "lead_time", "cutoff_passed", "no_credit", "meal_unavailable", "quantity_used", "bad_pin", "already_rated", "payment_pending", "amount_exceeds", "offer_taken", "driver_unavailable", "validation"] as const;

export function cookFormTexts(t: TFunction): Record<string, string> {
  const out = formTexts(t);
  for (const c of SERVICE_CODES) out[c] = t(`err.${c}`);
  out.min = t("cook.form.min");
  out.hours_invalid = t("cook.form.hoursInvalid");
  out.hours_same = t("cook.form.hoursSame");
  out.capacity_below = t("cook.form.capacityBelow");
  out.past_day = t("cook.form.pastDay");
  out.positive = t("cook.form.positive");
  out.range = t("cook.form.range");
  out.sum = t("cook.form.sum");
  out.photo_required = t("cook.form.photoRequired");
  out.qty_over = t("cook.form.qtyOver");
  out.qty_under = t("cook.form.qtyUnder");
  out.none_selected = t("cook.form.noneSelected");
  out.wrong = t("cook.form.wrongPassword");
  out.too_small = out.password; // the password rule with its length
  out.too_big = t("cook.form.tooLong");
  out.saved = t("cook.form.saved");
  out.sent = t("cook.form.saved");
  // order actions, shown as toasts
  out.accepted = t("cook.orders.toast.accepted");
  out.rejected = t("cook.orders.toast.rejected");
  out.ready = t("cook.orders.toast.ready");
  out.delivered = t("cook.orders.toast.delivered");
  out.followHours = t("cook.hours.followHoursDone");
  out.mealPaused = t("cook.menu.toast.paused");
  out.mealResumed = t("cook.menu.toast.resumed");
  return out;
}
