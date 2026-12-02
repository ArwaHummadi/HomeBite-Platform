// E-mail builders. Every notification kind has a subject and a body in src/i18n/messages/mail.ts;
// this file picks the recipient's language, fills the placeholders and wraps the text in one small
// HTML layout with a link back to the relevant page (D2 I.9, D3 3.2 "correct recipients").
import { translate, type Locale } from "@/i18n/config";
import { mailMessages } from "@/i18n/messages/mail";
import { appUrl } from "@/server/url";
import { fmtDate } from "@/lib/time";

export type MailKind =
  // customer
  | "order_placed"
  | "order_accepted"
  | "order_rejected"
  | "order_ready"
  | "order_on_the_way"
  | "order_delivered"
  // self-pickup: the customer collected the order at the kitchen (no driver to rate)
  | "order_picked_up"
  | "order_cancelled"
  | "driver_assigned"
  | "no_driver"
  | "order_reminder"
  | "purchase_activated"
  | "package_expiring"
  | "package_expired"
  | "refund_succeeded"
  | "chat_message"
  // customer: a package day's delivery fee was not paid in time, the day is a pickup again
  | "day_fee_unpaid"
  // cook
  | "new_order"
  // a day booked from a package: no amount, the meal is prepaid by the package
  | "new_package_order"
  | "order_switched_pickup"
  | "order_timeout"
  | "capacity_full"
  | "package_bought"
  | "booking_changed"
  // One package day switched between delivery and pickup
  | "booking_method_changed"
  | "featured_activated"
  // 2026-12 review: refunds and their source, a package stopped by the administrator, an ad ended
  | "refund_created"
  | "refund_rejected"
  | "refund_succeeded_cash"
  | "refund_charged"
  | "package_cancelled"
  | "featured_ended"
  // driver: an accepted delivery was cancelled, switched to pickup, or moved to another day
  | "delivery_cancelled"
  | "delivery_rescheduled"
  // cook and driver
  | "application_received"
  | "account_approved"
  | "account_rejected"
  | "account_suspended"
  // suspension with a computed grace: the cook (last day of service) and each active package holder
  | "cook_suspended_grace"
  | "kitchen_closing"
  | "account_reactivated"
  | "payout_recorded"
  | "wallet_adjustment"
  // every portal (the reset link mail uses the same layout)
  | "password_reset"
  | "password_changed"
  // administrators (notifyAdmins)
  | "admin_new_application"
  | "admin_pending_refund"
  | "admin_refund_failed";

/** A placeholder value; a {ar, en} pair is resolved in the recipient's language. */
export type MailVar = string | number | { ar: string; en: string };
export type MailVars = Record<string, MailVar>;

export function resolveVars(vars: MailVars, locale: Locale): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(vars)) out[k] = typeof v === "object" ? v[locale] : v;
  return out;
}

export interface BuiltMail {
  subject: string;
  html: string;
  text: string;
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Resolves a sub-sentence key such as "mail.order_ready.pickup" in the recipient's language. */
export function mailPhrase(key: string, locale: Locale, vars: MailVars = {}): string {
  return translate(mailMessages, locale, key, resolveVars(vars, locale));
}

/** Both-language phrase, usable as a MailVar (e.g. the status sentence inside a body). */
export function phrasePair(key: string, vars: MailVars = {}): { ar: string; en: string } {
  return { ar: mailPhrase(key, "ar", vars), en: mailPhrase(key, "en", vars) };
}

/** A date (YYYY-MM-DD or Date) written in words in both languages: weekday, day and month. */
export function dateVar(date: string | Date): { ar: string; en: string } {
  const opts: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long" };
  return { ar: fmtDate(date, "ar", opts), en: fmtDate(date, "en", opts) };
}

/** Two both-language phrases joined into one (an empty side is skipped). */
export function joinPairs(a: { ar: string; en: string }, b: { ar: string; en: string }): { ar: string; en: string } {
  return { ar: [a.ar, b.ar].filter(Boolean).join(" "), en: [a.en, b.en].filter(Boolean).join(" ") };
}

/** Cancel/reject reasons stored as codes are shown as sentences; free text is shown as typed. */
export function reasonVar(reason: string | null | undefined): MailVar {
  const code = reason ?? "";
  const known = ["timeout", "payment_timeout", "customer", "switched_to_pickup", "order_rejected", "cook", "cook_suspended", "package_cancelled"];
  return known.includes(code) ? phrasePair(`mail.reason.${code}`) : code || phrasePair("mail.reason.unspecified");
}

/**
 * Builds the e-mail of one notification kind. `vars.name` is the recipient's name and `vars.path`
 * the site path the button opens; every other placeholder of the body must be present in `vars`.
 */
export function buildMail(kind: MailKind, locale: Locale, vars: MailVars): BuiltMail {
  const resolved = resolveVars(vars, locale);
  const t = (key: string) => translate(mailMessages, locale, key, resolved);
  const subject = `${t("mail.brand")} — ${t(`mail.${kind}.subject`)}`;
  const body = t(`mail.${kind}.body`);
  const greeting = vars.name ? t("mail.greeting") : "";
  const link = appUrl(vars.path ? String(vars.path) : "/");
  const dir = locale === "ar" ? "rtl" : "ltr";
  const html = `<!doctype html><html lang="${locale}" dir="${dir}"><body style="margin:0;padding:24px;background:#f4f6f3;font-family:Segoe UI,Tahoma,Arial,sans-serif;color:#1f2a24">
<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:14px;padding:28px;border:1px solid #e3e9e1">
<div style="font-weight:700;font-size:20px;color:#3f7a4c;margin-bottom:18px">${esc(t("mail.brand"))}</div>
${greeting ? `<p style="margin:0 0 12px;font-size:15px">${esc(greeting)}</p>` : ""}
<p style="margin:0 0 20px;font-size:15px;line-height:1.7">${esc(body)}</p>
<p style="margin:0 0 24px"><a href="${esc(link)}" style="display:inline-block;background:#A7D3A6;color:#1f2a24;text-decoration:none;padding:10px 18px;border-radius:10px;font-weight:600">${esc(t("mail.open"))}</a></p>
<p style="margin:0;font-size:12px;color:#6b7a70">${esc(t("mail.footer"))}</p>
</div></body></html>`;
  const text = `${greeting ? greeting + "\n\n" : ""}${body}\n\n${link}\n\n${t("mail.footer")}`;
  return { subject, html, text };
}
