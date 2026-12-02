// Featured placement ads (D2 I.4): a cook buys 1 to 4 weeks at the weekly price from
// the settings; while active the kitchen is listed first. The administrator can also create or end
// a subscription by hand (D2 I.10); an ad created by the administrator is free and records a manual
// cash payment of 0. Every subscription has its payment (ERD v2), created first. Two
// subscriptions of one cook never overlap.
import type { FeaturedStatus, PaymentMethod, PaymentStatus } from "@prisma/client";
import { audit, clientIp } from "@/server/audit";
import { getSettings } from "@/server/settings";
import { num } from "@/domain/settings";
import { dateVar, phrasePair } from "@/server/mail/templates";
import { fmtAmount, round2, toNumber } from "@/lib/money";
import { addDays, dateOnly, diffDays, riyadhDateString, toDbDate } from "@/lib/time";
import { ServiceError } from "./errors";
import { notify } from "./notifications";
import { createPayment, startCardPayment } from "./payments";
import { createPendingRefund } from "./refunds";
import { prisma } from "./shared";

export interface FeaturedRow {
  id: number;
  cookId: number;
  kitchenName: string;
  startDate: string;
  endDate: string;
  amount: number;
  status: FeaturedStatus;
  paymentId: number;
  paymentStatus: PaymentStatus;
  /** payment method and amount: a cash payment of 0 marks an ad created free by the administrator */
  paymentMethod: PaymentMethod;
  paymentAmount: number;
  /** true when the administrator created it (cash, 0) */
  freeByAdmin: boolean;
  createdAt: Date;
  /** true when active and today is inside the period */
  live: boolean;
}

function toRow(r: { id: number; cookId: number; startDate: Date; endDate: Date; amount: unknown; status: FeaturedStatus; paymentId: number; createdAt: Date; cook: { kitchenName: string }; payment: { status: PaymentStatus; method: PaymentMethod; amount: unknown } }): FeaturedRow {
  const today = riyadhDateString();
  const start = dateOnly(r.startDate);
  const end = dateOnly(r.endDate);
  return { id: r.id, cookId: r.cookId, kitchenName: r.cook.kitchenName, startDate: start, endDate: end, amount: toNumber(r.amount), status: r.status, paymentId: r.paymentId, paymentStatus: r.payment.status, paymentMethod: r.payment.method, paymentAmount: toNumber(r.payment.amount), freeByAdmin: r.payment.method === "cash" && toNumber(r.payment.amount) === 0, createdAt: r.createdAt, live: r.status === "active" && start <= today && today <= end };
}

const include = { cook: { select: { kitchenName: true } }, payment: { select: { status: true, method: true, amount: true } } } as const;

/** Price preview for the buy form. */
export async function featuredPrice(weeks: number): Promise<{ pricePerWeek: number; amount: number }> {
  const settings = await getSettings();
  const pricePerWeek = num(settings, "featured_ad_price_per_week_sar");
  return { pricePerWeek, amount: round2(pricePerWeek * weeks) };
}

/** Subscriptions of a cook that hold dates: active ones, and pending ones waiting for their payment. */
const HOLDS_DATES = { status: { in: ["active", "pending"] as FeaturedStatus[] } };

/** First day a new ad of this cook may start: today, or the day after the last ad that is running or waiting ends. */
export async function nextFeaturedStart(cookId: number): Promise<string> {
  const today = riyadhDateString();
  const last = await prisma.featuredSubscription.findFirst({ where: { cookId, ...HOLDS_DATES, endDate: { gte: toDbDate(today) } }, orderBy: { endDate: "desc" }, select: { endDate: true } });
  return last ? addDays(dateOnly(last.endDate), 1) : today;
}

/** Day after the cook's ads end, for every cook with one (the administrator's form default). */
export async function nextFeaturedStartByCook(): Promise<Record<number, string>> {
  const today = riyadhDateString();
  const rows = await prisma.featuredSubscription.groupBy({ by: ["cookId"], where: { ...HOLDS_DATES, endDate: { gte: toDbDate(today) } }, _max: { endDate: true } });
  const out: Record<number, string> = {};
  for (const r of rows) if (r._max.endDate) out[r.cookId] = addDays(dateOnly(r._max.endDate), 1);
  return out;
}

/**
 * When a new ad of this cook would start, and until when the running one lasts. Ads waiting for a
 * payment do not hold dates for their own cook (a new purchase reuses them), so only the active ads count.
 */
export async function featuredStartFor(cookId: number): Promise<{ start: string; runningUntil: string | null }> {
  const today = riyadhDateString();
  const last = await prisma.featuredSubscription.findFirst({ where: { cookId, status: "active", endDate: { gte: toDbDate(today) } }, orderBy: { endDate: "desc" }, select: { endDate: true } });
  const runningUntil = last ? dateOnly(last.endDate) : null;
  return { start: runningUntil ? addDays(runningUntil, 1) : today, runningUntil };
}

export async function buyFeatured(cookId: number, weeks: number): Promise<{ featuredId: number; paymentId: number; redirectUrl: string }> {
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > 4) throw new ServiceError("validation", { field: "weeks", code: "range" });
  const cook = await prisma.homeCook.findUnique({ where: { id: cookId } });
  if (!cook || cook.approvalStatus !== "approved") throw new ServiceError("forbidden");
  if (cook.accountStatus !== "active") throw new ServiceError("account_suspended"); // no new ad while suspended, grace or not
  const { amount } = await featuredPrice(weeks);
  // a new ad starts after the one that is running (never overlapping)
  const { start } = await featuredStartFor(cookId);
  const startDate = toDbDate(start);
  const endDate = toDbDate(addDays(start, 7 * weeks - 1));
  const { featuredId, paymentId } = await prisma.$transaction(async (tx) => {
    // An unpaid ad of this cook is reused instead of adding another row; older unpaid ones are closed
    const unpaid = await tx.featuredSubscription.findMany({ where: { cookId, status: "pending", payment: { is: { status: "pending" } } }, orderBy: { id: "desc" }, select: { id: true, paymentId: true } });
    const [keep, ...older] = unpaid;
    if (older.length) {
      await tx.featuredSubscription.updateMany({ where: { id: { in: older.map((o) => o.id) } }, data: { status: "cancelled" } });
      await tx.payment.updateMany({ where: { id: { in: older.map((o) => o.paymentId) }, status: "pending" }, data: { status: "failed" } });
    }
    if (keep) {
      await tx.featuredSubscription.update({ where: { id: keep.id }, data: { startDate, endDate, amount } });
      await tx.payment.update({ where: { id: keep.paymentId }, data: { amount, gatewayReference: null } });
      return { featuredId: keep.id, paymentId: keep.paymentId };
    }
    const p = await createPayment(tx, { featured: true, amount, method: "card" });
    const f = await tx.featuredSubscription.create({ data: { cookId, startDate, endDate, amount, status: "pending", paymentId: p.id } });
    return { featuredId: f.id, paymentId: p.id };
  });
  const redirectUrl = await startCardPayment(paymentId, "/cook/featured");
  return { featuredId, paymentId, redirectUrl };
}

/** Called by payments.markPaymentPaid. */
export async function activateFeatured(featuredId: number): Promise<void> {
  const updated = await prisma.featuredSubscription.updateMany({ where: { id: featuredId, status: "pending" }, data: { status: "active" } });
  if (updated.count === 0) return;
  const f = await prisma.featuredSubscription.findUnique({ where: { id: featuredId } });
  if (f) await notify("cook", f.cookId, "featured_activated", { from: dateVar(f.startDate), to: dateVar(f.endDate), path: "/cook/featured" });
}

/** Cooks listed first right now (D2 I.5 step 1). */
export async function activeFeaturedCookIds(): Promise<number[]> {
  const today = toDbDate(riyadhDateString());
  const rows = await prisma.featuredSubscription.findMany({ where: { status: "active", startDate: { lte: today }, endDate: { gte: today } }, select: { cookId: true }, distinct: ["cookId"] });
  return rows.map((r) => r.cookId);
}

export async function cookFeatured(cookId: number): Promise<FeaturedRow[]> {
  const rows = await prisma.featuredSubscription.findMany({ where: { cookId }, include, orderBy: { createdAt: "desc" } });
  return rows.map(toRow);
}

export async function adminList(limit = 200): Promise<FeaturedRow[]> {
  const rows = await prisma.featuredSubscription.findMany({ include, orderBy: [{ status: "asc" }, { startDate: "desc" }], take: limit });
  return rows.map(toRow);
}

/**
 * Admin creates a free ad: one transaction records a manual cash payment of 0 (paid) and the
 * active subscription. Dates of one cook never overlap another ad that is active or waiting.
 */
export async function adminCreate(adminId: number, cookId: number, startDate: string, endDate: string): Promise<FeaturedRow> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate) || endDate < startDate) throw new ServiceError("validation", { field: "endDate", code: "dates" });
  const owner = await prisma.homeCook.findUnique({ where: { id: cookId }, select: { accountStatus: true } });
  if (!owner) throw new ServiceError("not_found");
  if (owner.accountStatus !== "active") throw new ServiceError("account_suspended"); // no free ad for a suspended kitchen
  const f = await prisma.$transaction(async (tx) => {
    const clash = await tx.featuredSubscription.findFirst({ where: { cookId, ...HOLDS_DATES, startDate: { lte: toDbDate(endDate) }, endDate: { gte: toDbDate(startDate) } }, orderBy: { endDate: "desc" }, select: { endDate: true } });
    if (clash) throw new ServiceError("featured_overlap", { until: dateOnly(clash.endDate) });
    const p = await createPayment(tx, { featured: true, amount: 0, method: "cash", status: "paid" });
    return tx.featuredSubscription.create({ data: { cookId, startDate: toDbDate(startDate), endDate: toDbDate(endDate), amount: 0, status: "active", paymentId: p.id }, include });
  });
  audit({ event: "featured.create", actor: { role: "admin", id: adminId }, ip: await clientIp(), target: { type: "featured", id: f.id }, after: { cookId, startDate, endDate, amount: 0, free: true, paymentId: f.paymentId } });
  await notify("cook", cookId, "featured_activated", { from: dateVar(startDate), to: dateVar(endDate), path: "/cook/featured" });
  return toRow(f);
}

/** Days of a paid ad not shown yet: from tomorrow (or its first day) to its last day. */
export function remainingAdRefund(amount: number, startDate: string, endDate: string, today: string): number {
  const total = diffDays(startDate, endDate) + 1;
  const firstUnused = startDate > today ? startDate : addDays(today, 1);
  const unused = Math.max(0, diffDays(firstUnused, endDate) + 1);
  if (total <= 0 || unused <= 0) return 0;
  return round2((amount * Math.min(unused, total)) / total);
}

/**
 * Admin ends a subscription early: status cancelled, end date today. The reason goes to the cook's
 * e-mail and the audit log (it is not stored on the ad). A paid ad gets a pending refund for the
 * days it will not be shown; a payment still unpaid is closed so it can no longer be paid.
 */
export async function adminEnd(adminId: number, id: number, reason = ""): Promise<FeaturedRow> {
  const before = await prisma.featuredSubscription.findUnique({ where: { id }, include: { payment: { include: { refunds: { select: { amount: true, status: true } } } } } });
  if (!before) throw new ServiceError("not_found");
  if (before.status !== "active" && before.status !== "pending") throw new ServiceError("invalid_state");
  const today = riyadhDateString();
  const f = await prisma.featuredSubscription.update({ where: { id }, data: { status: "cancelled", endDate: dateOnly(before.endDate) < today ? before.endDate : toDbDate(today) }, include });
  let refund = 0;
  const pay = before.payment;
  if (pay?.status === "pending") await prisma.payment.updateMany({ where: { id: pay.id, status: "pending" }, data: { status: "failed" } });
  else if (pay && pay.method === "card" && (pay.status === "paid" || pay.status === "partially_refunded")) {
    const left = round2(toNumber(pay.amount) - pay.refunds.filter((r) => r.status !== "failed").reduce((s, r) => s + toNumber(r.amount), 0));
    refund = Math.min(left, remainingAdRefund(toNumber(pay.amount), dateOnly(before.startDate), dateOnly(before.endDate), today));
    if (refund > 0) await createPendingRefund(null, { paymentId: pay.id, amount: refund, reason: "ad_ended" });
  }
  audit({ event: "featured.end", actor: { role: "admin", id: adminId }, ip: await clientIp(), target: { type: "featured", id }, before: { status: before.status, endDate: dateOnly(before.endDate) }, after: { status: "cancelled", endDate: dateOnly(f.endDate), reason: reason.trim(), refund } });
  await notify("cook", before.cookId, "featured_ended", { date: dateVar(today), reason: reason.trim() || phrasePair("mail.reason.unspecified"), refund: refund > 0 ? { ar: `أُنشئ طلب استرداد بمبلغ ${fmtAmount(refund)} ر.س عن الأيام المتبقية.`, en: `A refund of SAR ${fmtAmount(refund)} was created for the remaining days.` } : "", path: "/cook/featured" });
  return toRow(f);
}

/** Worker: active subscriptions whose end date has passed become expired. */
export async function expireFeatured(): Promise<number> {
  const r = await prisma.featuredSubscription.updateMany({ where: { status: "active", endDate: { lt: toDbDate(riyadhDateString()) } }, data: { status: "expired" } });
  return r.count;
}
