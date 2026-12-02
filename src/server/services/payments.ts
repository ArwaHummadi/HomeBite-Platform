// Payments (D2 I.5 step 5, I.8, rule 21, D3 4.2): one PAYMENT per order, package purchase or
// featured subscription. Card payments go through the provider (built-in page or Moyasar) and are
// marked paid exactly once (`markPaymentPaid` is idempotent); what happens on payment depends on
// the target: order confirmation, purchase activation or featured activation. Unpaid card payments
// expire after `unpaid_order_timeout_minutes` and release the capacity they held.
import type { PaymentMethod, PaymentStatus, Prisma } from "@prisma/client";
import { getSettings } from "@/server/settings";
import { cardBrand, luhnOk, paymentProvider } from "@/server/providers/payment";
import { mockReference } from "@/server/providers/payment/mock";
import { moyasarFormConfig } from "@/server/providers/payment/moyasar";
import { int } from "@/domain/settings";
import { translate } from "@/i18n/config";
import { customerMessages } from "@/i18n/messages/customer";
import { expiryValid, testCardOutcome, type TestCardOutcome } from "@/domain/test-cards";
import { testingToolsEnabled } from "@/server/env";
import { round2, toNumber } from "@/lib/money";
import { dateOnly, diffDays, fmtDate } from "@/lib/time";
import { reasonVar } from "@/server/mail/templates";
import { appUrl } from "@/server/url";
import { ServiceError } from "./errors";
import { activateFeatured } from "./featured";
import { notify } from "./notifications";
import { confirmOrder } from "./orders";
import { activatePurchase, dayFeePaid, revertUnpaidDayFee } from "./packages";
import { createPendingRefund } from "./refunds";
import { prisma, type Db } from "./shared";

export type PaymentTargetKind = "order" | "purchase" | "featured";

export interface CreatePaymentInput {
  orderId?: number;
  purchaseId?: number;
  /** true for the payment of a featured subscription: it has no order and no purchase, and the subscription is created after it (ERD v2) */
  featured?: boolean;
  /** status of the new payment; the default is pending (a free ad by the administrator is created as paid) */
  status?: PaymentStatus;
  amount: number;
  method: PaymentMethod;
}

/** Creates the PAYMENT row inside the placing transaction (rule 21: exactly one target). */
export async function createPayment(tx: Db, input: CreatePaymentInput): Promise<{ id: number }> {
  const targets = [input.orderId, input.purchaseId, input.featured ? true : undefined].filter((x) => x !== undefined).length;
  if (targets !== 1) throw new ServiceError("validation", { field: "target" });
  const status = input.status ?? "pending";
  const p = await tx.payment.create({ data: { orderId: input.orderId ?? null, purchaseId: input.purchaseId ?? null, amount: round2(input.amount), method: input.method, status, paidAt: status === "paid" ? new Date() : null } });
  return { id: p.id };
}

const paymentInclude = {
  order: { select: { id: true, status: true, customerId: true, orderType: true, purchaseId: true, scheduledDate: true, cook: { select: { kitchenName: true } }, customer: { select: { preferredLanguage: true } } } },
  purchase: { select: { id: true, status: true, customerId: true, package: { select: { name: true, cook: { select: { kitchenName: true } } } }, customer: { select: { preferredLanguage: true } } } },
  featured: { select: { id: true, status: true, cookId: true, startDate: true, endDate: true, cook: { select: { preferredLanguage: true } } } },
} satisfies Prisma.PaymentInclude;

type PaymentRecord = Prisma.PaymentGetPayload<{ include: typeof paymentInclude }>;

function targetOf(p: PaymentRecord): { kind: PaymentTargetKind; id: number } {
  if (p.order) return { kind: "order", id: p.order.id };
  if (p.purchase) return { kind: "purchase", id: p.purchase.id };
  if (p.featured) return { kind: "featured", id: p.featured.id };
  throw new ServiceError("not_found", { field: "target" });
}

function describe(p: PaymentRecord): { ar: string; en: string } {
  if (p.order && p.order.orderType === "package") {
    // The delivery fee of one package day switched from pickup to delivery (rule 20 exception)
    const day = dateOnly(p.order.scheduledDate);
    const vars = (locale: "ar" | "en") => ({ date: day ? fmtDate(day, locale, { weekday: "long", day: "numeric", month: "long" }) : "", id: p.order!.id, cook: p.order!.cook.kitchenName });
    return { ar: translate(customerMessages, "ar", "cust.day.payDescription", vars("ar")), en: translate(customerMessages, "en", "cust.day.payDescription", vars("en")) };
  }
  if (p.order) return { ar: `طلب #${p.order.id} من ${p.order.cook.kitchenName}`, en: `Order #${p.order.id} from ${p.order.cook.kitchenName}` };
  if (p.purchase) return { ar: `باقة ${p.purchase.package.name} من ${p.purchase.package.cook.kitchenName}`, en: `Package ${p.purchase.package.name} from ${p.purchase.package.cook.kitchenName}` };
  const f = p.featured;
  const weeks = f ? Math.max(1, Math.round((diffDays(dateOnly(f.startDate), dateOnly(f.endDate)) + 1) / 7)) : 1;
  return { ar: `إعلان مميز لمدة ${weeks} ${weeks === 1 ? "أسبوع" : "أسابيع"}`, en: `Featured placement for ${weeks} week${weeks === 1 ? "" : "s"}` };
}

function returnUrlOf(p: PaymentRecord): string {
  if (p.order && p.order.orderType === "package" && p.order.purchaseId) return `/packages/${p.order.purchaseId}?day=${p.order.id}`; // back to the calendar
  if (p.order) return `/orders/${p.order.id}`;
  if (p.purchase) return `/packages/${p.purchase.id}`;
  return "/cook/featured";
}

function payerOf(p: PaymentRecord): { role: "customer" | "cook"; id: number; locale: "ar" | "en" } {
  if (p.order) return { role: "customer", id: p.order.customerId, locale: p.order.customer.preferredLanguage };
  if (p.purchase) return { role: "customer", id: p.purchase.customerId, locale: p.purchase.customer.preferredLanguage };
  const f = p.featured;
  return { role: "cook", id: f?.cookId ?? 0, locale: f?.cook.preferredLanguage ?? "ar" };
}

async function isExpired(p: { status: PaymentStatus; method: PaymentMethod; createdAt: Date }): Promise<boolean> {
  if (p.method !== "card") return false;
  if (p.status === "failed") return true; // the payment time limit already ran out
  if (p.status !== "pending") return false;
  const settings = await getSettings();
  return Date.now() - p.createdAt.getTime() > int(settings, "unpaid_order_timeout_minutes") * 60_000;
}

/** Asks the provider where to send the customer; the mock and Moyasar both use /pay/<id>. */
export async function startCardPayment(paymentId: number, returnUrl: string): Promise<string> {
  const p = await prisma.payment.findUnique({ where: { id: paymentId }, include: paymentInclude });
  if (!p) throw new ServiceError("not_found");
  if (p.method !== "card") throw new ServiceError("invalid_state");
  const payer = payerOf(p);
  const { redirectUrl } = await paymentProvider().start({ paymentId, amount: toNumber(p.amount), description: describe(p).en, returnUrl, locale: payer.locale });
  return redirectUrl;
}

export interface PayPageData {
  id: number;
  amount: number;
  status: PaymentStatus;
  method: PaymentMethod;
  description: { ar: string; en: string };
  target: { kind: PaymentTargetKind; id: number };
  payer: { role: "customer" | "cook"; id: number };
  returnUrl: string;
  provider: "mock" | "moyasar";
  moyasar?: ReturnType<typeof moyasarFormConfig>;
  expired: boolean;
}

export async function getPaymentForPayPage(paymentId: number): Promise<PayPageData | null> {
  const p = await prisma.payment.findUnique({ where: { id: paymentId }, include: paymentInclude });
  if (!p) return null;
  const provider = paymentProvider();
  const payer = payerOf(p);
  const description = describe(p);
  const out: PayPageData = {
    id: p.id,
    amount: toNumber(p.amount),
    status: p.status,
    method: p.method,
    description,
    target: targetOf(p),
    payer: { role: payer.role, id: payer.id },
    returnUrl: returnUrlOf(p),
    provider: provider.name,
    expired: await isExpired(p),
  };
  if (provider.name === "moyasar") out.moyasar = moyasarFormConfig(out.amount, description.en, appUrl(`/api/payments/moyasar/callback?paymentId=${p.id}`), { paymentId: String(p.id) });
  return out;
}

/** Field problems of the card form (code = the form's field code); the browser shows them under each field. */
export type CardFieldCodes = Partial<Record<"number" | "name" | "expiry" | "cvc", "card_number" | "card_expiry" | "card_cvc" | "card_name">>;

export type MockPaymentResult =
  | { ok: true; redirectUrl: string }
  | { ok: false; error: "already_paid" | "expired" | "not_found" | Exclude<TestCardOutcome, "success">; fields?: undefined }
  | { ok: false; error: "invalid_card"; fields: CardFieldCodes };

/**
 * Built-in payment page: checks the card fields one by one and keeps nothing but brand and last four
 * digits.: a wrong field gets its own message (number, expiry, security code);
 * while testing tools are on (development, test), the test cards of src/domain/test-cards.ts give a
 * declined card, insufficient funds, an expired card or a wrong security code. A refused card keeps
 * the payment pending, so the payer can try again until the payment time limit.
 */
export async function completeMockPayment(paymentId: number, card: { number: string; name: string; expiry: string; cvc: string }, now: Date = new Date()): Promise<MockPaymentResult> {
  const p = await prisma.payment.findUnique({ where: { id: paymentId }, include: paymentInclude });
  if (!p || p.method !== "card") return { ok: false, error: "not_found" };
  if (p.status === "failed" || (p.status === "pending" && (await isExpired(p)))) return { ok: false, error: "expired" };
  if (p.status !== "pending") return { ok: false, error: "already_paid" };
  const digits = card.number.replace(/\D/g, "");
  const fields: CardFieldCodes = {};
  if (!luhnOk(digits)) fields.number = "card_number";
  if (card.name.trim().length < 2) fields.name = "card_name";
  if (!expiryValid(card.expiry, now)) fields.expiry = "card_expiry";
  if (!/^\d{3,4}$/.test(card.cvc.trim())) fields.cvc = "card_cvc";
  if (Object.keys(fields).length) return { ok: false, error: "invalid_card", fields };
  const outcome = testingToolsEnabled() ? testCardOutcome(digits) : null;
  if (outcome && outcome !== "success") return { ok: false, error: outcome };
  await markPaymentPaid(paymentId, { cardType: cardBrand(digits), last4: digits.slice(-4), reference: mockReference(paymentId) });
  return { ok: true, redirectUrl: returnUrlOf(p) };
}

/**
 * Marks a pending payment paid exactly once (D3 4.2: a reference is confirmed only once) and runs
 * the target's "on paid" step. Calling it again, or for an already paid payment, does nothing.
 */
export async function markPaymentPaid(paymentId: number, info: { cardType?: string; last4?: string; reference: string }): Promise<void> {
  const updated = await prisma.payment.updateMany({ where: { id: paymentId, status: { in: ["pending", "failed"] } }, data: { status: "paid", paidAt: new Date(), cardType: info.cardType ?? null, cardLast4: info.last4 ?? null, gatewayReference: info.reference } });
  if (updated.count === 0) return;
  const p = await prisma.payment.findUnique({ where: { id: paymentId }, include: paymentInclude });
  if (!p) return;
  if (p.order && p.order.orderType === "package") {
    // A package day's delivery fee; the day is released to drivers, or refunded when unusable
    await dayFeePaid(p.order.id, paymentId);
  } else if (p.order) {
    if (p.order.status === "pending") await confirmOrder(p.order.id);
    // paid after the unpaid timeout cancelled the order: give the money back (pending refund)
    else if (p.order.status === "cancelled") await createPendingRefund(null, { paymentId, amount: toNumber(p.amount), reason: "payment_timeout" });
  } else if (p.purchase) {
    if (p.purchase.status === "pending") await activatePurchase(p.purchase.id);
    else if (p.purchase.status === "cancelled") await createPendingRefund(null, { paymentId, amount: toNumber(p.amount), reason: "payment_timeout" });
  } else if (p.featured) {
    // paid after the ad was cancelled (time limit, or ended by the administrator): the money goes back
    if (p.featured.status === "cancelled") await createPendingRefund(null, { paymentId, amount: toNumber(p.amount), reason: "payment_timeout" });
    else await activateFeatured(p.featured.id);
  }
}

/** Worker: pending card payments older than the timeout cancel their target and free its capacity. */
export async function expireUnpaid(now: Date = new Date()): Promise<number> {
  const settings = await getSettings();
  const cutoff = new Date(now.getTime() - int(settings, "unpaid_order_timeout_minutes") * 60_000);
  const stale = await prisma.payment.findMany({ where: { status: "pending", method: "card", createdAt: { lt: cutoff } }, include: paymentInclude });
  let n = 0;
  for (const p of stale) {
    // The time limit ran out: the payment becomes "failed" (a declined card keeps it pending).
    // A late success from the gateway is still accepted by markPaymentPaid and refunded.
    const marked = await prisma.payment.updateMany({ where: { id: p.id, status: "pending" }, data: { status: "failed" } });
    if (marked.count === 0) continue;
    if (p.order && p.order.orderType === "package") {
      // An unpaid day fee does not cancel the booking; the day goes back to pickup
      if (await revertUnpaidDayFee(p.order.id, now)) n++;
    } else if (p.order && p.order.status === "pending") {
      await prisma.order.update({ where: { id: p.order.id }, data: { status: "cancelled", cancelledAt: now, cancelReason: "payment_timeout" } });
      await notify("customer", p.order.customerId, "order_cancelled", { id: p.order.id, reason: reasonVar("payment_timeout"), path: `/orders/${p.order.id}` });
      n++;
    } else if (p.purchase && p.purchase.status === "pending") {
      await prisma.packagePurchase.update({ where: { id: p.purchase.id }, data: { status: "cancelled" } });
      n++;
    } else if (p.featured && p.featured.status === "pending") {
      await prisma.featuredSubscription.update({ where: { id: p.featured.id }, data: { status: "cancelled" } });
      n++;
    }
  }
  return n;
}

export interface PaymentView {
  id: number;
  amount: number;
  method: PaymentMethod;
  status: PaymentStatus;
  cardType: string | null;
  cardLast4: string | null;
  paidAt: Date | null;
  createdAt: Date;
}

export function toPaymentView(p: { id: number; amount: unknown; method: PaymentMethod; status: PaymentStatus; cardType: string | null; cardLast4: string | null; paidAt: Date | null; createdAt: Date } | null): PaymentView | null {
  if (!p) return null;
  return { id: p.id, amount: toNumber(p.amount), method: p.method, status: p.status, cardType: p.cardType, cardLast4: p.cardLast4, paidAt: p.paidAt, createdAt: p.createdAt };
}
