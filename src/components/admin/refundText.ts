// Text of a refund's failure reason: a provider failure is stored as a short code
// ("gateway:no_gateway_reference") and shown as a sentence; an administrator's own rejection reason
// is free text and shown as typed. Never raw technical text.
import type { TFunction } from "@/i18n/config";

const KNOWN = ["no_gateway_reference", "unknown_reference", "error"];

export function refundFailureText(reason: string | null | undefined, t: TFunction): string {
  if (!reason) return "";
  const code = reason.startsWith("gateway:") ? reason.slice("gateway:".length) : /^(no_gateway_reference|unknown_reference)$/.test(reason) ? reason : /^moyasar_\d{3}$/.test(reason) ? "http_" + reason.slice(-3) : null;
  if (code === null) return reason;
  if (code.startsWith("http_")) return t("adm.ref.fail.http", { code: code.slice(5) });
  return t(`adm.ref.fail.${KNOWN.includes(code) ? code : "error"}`);
}

/** True when the refund failed at the payment provider, so "try again" makes sense. */
export function refundRetryable(status: string, reason: string | null | undefined): boolean {
  return status === "failed" && !!reason && reason.startsWith("gateway:");
}

const AUTO_REASONS = ["customer", "order_rejected", "switched_to_pickup", "payment_timeout", "timeout", "cook", "admin_cancelled", "package_cancelled", "day_fee_unused", "ad_ended", "cook_suspended"];

/** A reason written by the system is a code; it is shown as a sentence. An administrator's reason is shown as typed. */
export function refundReasonText(reason: string, t: TFunction): string {
  return AUTO_REASONS.includes(reason) ? t(`adm.ref.reason.${reason}`) : reason;
}
