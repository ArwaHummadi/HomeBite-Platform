// Refunds (D2 I.8): every refund is created pending (by the system or the admin) and
// the administrator approves it; approval calls the payment provider and the payment status is
// derived from the sum of its succeeded refunds. Limits of D3 3.1: the refunded total never exceeds
// the payment, and item refunds never exceed the line total.
import type { PaymentStatus, Prisma, PurchaseStatus, RefundStatus } from "@prisma/client";
import { audit } from "@/server/audit";
import { displayName } from "@/domain/names";
import { paymentProvider } from "@/server/providers/payment";
import { splitLimits, splitProblem, suggestSplit, type SplitInput } from "@/domain/refund-split";
import { dateVar, phrasePair, type MailVar } from "@/server/mail/templates";
import { fmtAmount, round2, toNumber } from "@/lib/money";
import { ServiceError } from "./errors";
import { notify, notifyAdmins } from "./notifications";
import { clampLimit, GATEWAY_FAILURE_PREFIX, OPEN_REFUND_WHERE, prisma, type Db } from "./shared";

export { GATEWAY_FAILURE_PREFIX };

/** Reasons written by the system; shown as a sentence in the reader's language, never as a code. */
export const AUTO_REFUND_REASONS = ["customer", "order_rejected", "switched_to_pickup", "payment_timeout", "timeout", "cook", "admin_cancelled", "package_cancelled", "day_fee_unused", "ad_ended", "cook_suspended"];

export function refundReasonVar(reason: string): MailVar {
  return AUTO_REFUND_REASONS.includes(reason) ? phrasePair(`mail.refund_reason.${reason}`) : reason;
}

export interface RefundInput {
  paymentId: number;
  amount: number;
  reason: string;
  orderItemId?: number | null;
}

export interface RefundRow {
  id: number;
  paymentId: number;
  /** derived (ERD v2): the order of the item, else the order of the payment */
  orderId: number | null;
  /** derived (ERD v2): the package purchase of the payment */
  purchaseId: number | null;
  orderItemId: number | null;
  amount: number;
  reason: string;
  status: RefundStatus;
  gatewayReference: string | null;
  requestedAt: Date;
  processedAt: Date | null;
  adminId: number | null;
  failureReason: string | null;
  payment: { amount: number; method: "card" | "cash"; status: PaymentStatus; cardType: string | null; cardLast4: string | null };
  /** who gets the money back */
  payer: { role: "customer" | "cook"; id: number; name: string };
  /** sum of this payment's refunds that are pending or succeeded */
  refundedSoFar: number;
  /** what was taken back from the cook and the driver for this refund; the platform bore the rest */
  chargedToCook: number;
  chargedToDriver: number;
  /** the payment is a package day's delivery fee */
  dayFee: boolean;
  /** the payment is a featured ad */
  ad: boolean;
}

/** Status of a payment from its refunds: none → paid, some → partially_refunded, all → refunded. */
export function derivePaymentStatus(paymentAmount: number, succeededRefundsTotal: number): PaymentStatus {
  if (succeededRefundsTotal <= 0) return "paid";
  if (succeededRefundsTotal < paymentAmount - 1e-9) return "partially_refunded";
  return "refunded";
}

/**
 * Creates a pending refund after validating the limits. Pass the running transaction when the
 * refund belongs to a larger write (rejecting an order, switching to pickup), or null otherwise.
 */
export async function createPendingRefund(tx: Db | null, input: RefundInput): Promise<{ id: number; amount: number }> {
  // the limit is checked with the payment row locked, so two refunds created together cannot pass it
  if (!tx) return prisma.$transaction((t) => createPendingRefund(t, input));
  const db = tx;
  const amount = round2(input.amount);
  if (!(amount > 0)) throw new ServiceError("validation", { field: "amount", code: "positive" });
  await db.$queryRaw`SELECT payment_id FROM payment WHERE payment_id = ${input.paymentId} FOR UPDATE`;
  const payment = await db.payment.findUnique({ where: { id: input.paymentId }, include: { refunds: true } });
  if (!payment) throw new ServiceError("not_found");
  // a package is refunded by amount only: its orders carry a consumption value, not a price paid
  if (payment.purchaseId && input.orderItemId) throw new ServiceError("validation", { field: "orderItemId", code: "invalid" });
  if (payment.status === "pending" || payment.status === "failed") throw new ServiceError("payment_pending");
  const committed = payment.refunds.filter((r) => r.status !== "failed").reduce((s, r) => s + toNumber(r.amount), 0);
  if (committed + amount > toNumber(payment.amount) + 1e-9) throw new ServiceError("amount_exceeds", { max: round2(toNumber(payment.amount) - committed) });
  if (input.orderItemId) {
    const item = await db.orderItem.findUnique({ where: { id: input.orderItemId }, include: { refunds: true, order: { select: { orderType: true } } } });
    // The item must belong to the order of the payment; a package day's own payment is a delivery fee, it has no items.
    const belongs = !!item && item.orderId === payment.orderId && item.order.orderType !== "package";
    if (!item || !belongs) throw new ServiceError("not_found", { field: "orderItem" });
    const itemCommitted = item.refunds.filter((r) => r.status !== "failed").reduce((s, r) => s + toNumber(r.amount), 0);
    if (itemCommitted + amount > toNumber(item.lineTotal) + 1e-9) throw new ServiceError("amount_exceeds", { max: round2(toNumber(item.lineTotal) - itemCommitted) });
  }
  const refund = await db.refund.create({
    data: {
      paymentId: payment.id,
      orderItemId: input.orderItemId ?? null,
      amount,
      reason: input.reason.trim() || "refund",
      status: "pending",
    },
  });
  return { id: refund.id, amount };
}

/** Admin creates a refund by hand (partial or full), still pending until approved. */
export async function adminCreateRefund(adminId: number, input: RefundInput): Promise<{ id: number; amount: number }> {
  // An order that is still running is cancelled first (orders.adminCancelOrder), which creates its
  // refund; refunding it while it goes on would leave a paid-back order on its way to the customer.
  const running = await prisma.payment.findUnique({ where: { id: input.paymentId }, select: { order: { select: { status: true, orderType: true } } } });
  if (running?.order && running.order.orderType !== "package" && ["pending", "preparing", "ready", "on_the_way"].includes(running.order.status) && !input.orderItemId) throw new ServiceError("order_running");
  const r = await createPendingRefund(null, input);
  const payer = await payerOfPayment(prisma, input.paymentId);
  if (payer) await notify(payer.role, payer.id, "refund_created", { amount: fmtAmount(r.amount), target: await targetVar(input.paymentId, input.orderItemId ?? null), path: payer.role === "cook" ? "/cook/featured" : "/orders" });
  audit({ event: "refund.create", actor: { role: "admin", id: adminId }, target: { type: "refund", id: r.id }, after: { paymentId: input.paymentId, amount: r.amount, reason: input.reason, orderItemId: input.orderItemId ?? null } });
  return r;
}

async function payerOfPayment(db: Db, paymentId: number): Promise<{ role: "customer" | "cook"; id: number; name: string } | null> {
  const p = await db.payment.findUnique({ where: { id: paymentId }, include: { order: { select: { customer: { select: { id: true, firstName: true, lastName: true } } } }, purchase: { select: { customer: { select: { id: true, firstName: true, lastName: true } } } }, featured: { select: { cook: { select: { id: true, firstName: true, lastName: true } } } } } });
  if (!p) return null;
  const c = p.order?.customer ?? p.purchase?.customer;
  if (c) return { role: "customer", id: c.id, name: displayName(c) };
  const k = p.featured?.cook;
  if (k) return { role: "cook", id: k.id, name: displayName(k) };
  return null;
}

/** A claim older than this is treated as abandoned (the server stopped while the provider was called). */
const REFUND_CLAIM_STALE_SECONDS = 120;

/** What a refund is about, as words for an e-mail: the order, the package, the ad. */
async function targetVar(paymentId: number, orderItemId: number | null): Promise<MailVar> {
  const p = await prisma.payment.findUnique({ where: { id: paymentId }, select: { orderId: true, purchaseId: true, order: { select: { orderType: true, purchaseId: true } }, purchase: { select: { package: { select: { name: true } } } }, featured: { select: { id: true } } } });
  if (!p) return "";
  if (p.featured) return phrasePair("mail.refund_target.ad");
  if (p.purchaseId) return { ar: `الباقة «${p.purchase?.package.name ?? ""}» رقم ${p.purchaseId}`, en: `package "${p.purchase?.package.name ?? ""}" no. ${p.purchaseId}` };
  if (p.order?.orderType === "package") return { ar: `رسوم توصيل يوم من الباقة، الطلب رقم ${p.orderId}`, en: `delivery fee of a package day, order no. ${p.orderId}` };
  void orderItemId;
  return { ar: `الطلب رقم ${p.orderId}`, en: `order no. ${p.orderId}` };
}

// ---------------------------------------------------------------- who bears a refund

export interface RefundPartyShare {
  id: number;
  name: string;
  /** credited for this order or package */
  credited: number;
  /** already taken back for earlier refunds of it */
  charged: number;
  /** the most this refund may take back */
  max: number;
  /** the suggested amount */
  suggested: number;
}

export interface RefundSplitInfo {
  refundId: number;
  amount: number;
  cook: RefundPartyShare | null;
  driver: RefundPartyShare | null;
  /** remainder of the suggestion */
  platformSuggested: number;
  /** package payment: the purchase, and whether "cancel the package" is offered */
  purchase: { id: number; status: PurchaseStatus; canCancel: boolean } | null;
  cash: boolean;
  input: SplitInput;
}

/** The parties a refund can be charged to, their limits and the suggested split. */
export async function refundSplitInfo(refundId: number, db: Db = prisma): Promise<RefundSplitInfo | null> {
  const r = await db.refund.findUnique({
    where: { id: refundId },
    include: {
      payment: {
        include: {
          order: { select: { id: true, cookId: true, driverId: true, subtotal: true, deliveryFee: true, orderType: true, cook: { select: { kitchenName: true } }, driver: { select: { firstName: true, lastName: true } } } },
          purchase: { select: { id: true, status: true, mealsAmount: true, deliveryAmountPrepaid: true, package: { select: { cookId: true, cook: { select: { kitchenName: true } } } } } },
        },
      },
    },
  });
  if (!r) return null;
  const amount = toNumber(r.amount);
  const o = r.payment.order;
  const p = r.payment.purchase;
  const sum = async (where: Prisma.WalletTransactionWhereInput) => toNumber((await db.walletTransaction.aggregate({ where, _sum: { amount: true } }))._sum.amount);
  let cookId: number | null = null;
  let cookName = "";
  let driverId: number | null = null;
  let driverName = "";
  const input: SplitInput = { amount, mealsValue: 0, deliveryValue: 0, itemOnly: !!r.orderItemId, cookCredited: 0, cookCharged: 0, driverCredited: 0, driverCharged: 0 };
  if (o) {
    // a package day's own payment is only its delivery fee
    input.mealsValue = o.orderType === "package" ? 0 : toNumber(o.subtotal);
    input.deliveryValue = o.orderType === "package" ? toNumber(r.payment.amount) : toNumber(o.deliveryFee);
    if (o.orderType !== "package") {
      cookId = o.cookId;
      cookName = o.cook.kitchenName;
      input.cookCredited = await sum({ cookId, orderId: o.id, type: "order_credit" });
      input.cookCharged = -(await sum({ cookId, orderId: o.id, type: "compensation" }));
    }
    if (o.driverId && o.driver) {
      driverId = o.driverId;
      driverName = displayName(o.driver);
      input.driverCredited = await sum({ driverId, orderId: o.id, type: "delivery_credit" });
      input.driverCharged = -(await sum({ driverId, orderId: o.id, type: "compensation" }));
    }
  } else if (p) {
    input.mealsValue = toNumber(p.mealsAmount);
    input.deliveryValue = toNumber(p.deliveryAmountPrepaid);
    cookId = p.package.cookId;
    cookName = p.package.cook.kitchenName;
    input.cookCredited = await sum({ cookId, purchaseId: p.id, type: "package_credit" });
    input.cookCharged = -(await sum({ cookId, purchaseId: p.id, orderId: null, type: "compensation" }));
  }
  const limits = splitLimits(input);
  const suggested = suggestSplit(input);
  return {
    refundId,
    amount,
    cook: cookId ? { id: cookId, name: cookName, credited: round2(input.cookCredited), charged: round2(input.cookCharged), max: limits.cookMax, suggested: suggested.cook } : null,
    driver: driverId ? { id: driverId, name: driverName, credited: round2(input.driverCredited), charged: round2(input.driverCharged), max: limits.driverMax, suggested: suggested.driver } : null,
    platformSuggested: suggested.platform,
    purchase: p ? { id: p.id, status: p.status, canCancel: p.status === "active" } : null,
    cash: r.payment.method === "cash",
    input,
  };
}

export interface ApproveOptions {
  /** taken back from the home cook's wallet */
  cook?: number;
  /** taken back from the driver's wallet */
  driver?: number;
  /** package payment: also stop the package (no more bookings, future days cancelled) */
  cancelPackage?: boolean;
  /** cash payment: who hands the cash back to the customer */
  cashBy?: "platform" | "cook" | "driver";
}

/** Provider failure -> a short code, never raw technical text. */
function gatewayFailureCode(error: string | null | undefined): string {
  if (error === "no_gateway_reference" || error === "unknown_reference") return error;
  const http = error?.match(/^moyasar_(\d{3})$/);
  return http ? `http_${http[1]}` : "error";
}

/**
 * Admin approval: claims the refund atomically, calls the provider, then records the outcome.
 * A cash payment is "refunded" by hand outside the system, so it succeeds without a gateway call.
 *
 * It can always be tried again: a refund that failed at the provider is claimed again, and a
 * claim that was never finished (older than REFUND_CLAIM_STALE_SECONDS) is released. While a claim is
 * fresh a second press answers "refund_busy". The claim time is kept in processed_at while pending.
 */
export async function approveRefund(adminId: number, refundId: number, opts: ApproveOptions = {}): Promise<RefundRow> {
  const now0 = new Date();
  const cookShare = round2(opts.cook ?? 0);
  const driverShare = round2(opts.driver ?? 0);
  const stale = new Date(now0.getTime() - REFUND_CLAIM_STALE_SECONDS * 1000);
  const claimed = await prisma.refund.updateMany({
    where: { id: refundId, OR: [{ status: "pending", OR: [{ processedAt: null }, { processedAt: { lt: stale } }] }, { status: "failed", failureReason: { startsWith: GATEWAY_FAILURE_PREFIX } }] },
    data: { status: "pending", processedAt: now0, failureReason: null, adminId },
  });
  if (claimed.count === 0) {
    const current = await prisma.refund.findUnique({ where: { id: refundId }, select: { status: true } });
    if (!current) throw new ServiceError("not_found");
    throw new ServiceError(current.status === "pending" ? "refund_busy" : "invalid_state");
  }
  const refund = await prisma.refund.findUnique({ where: { id: refundId }, include: { payment: true } });
  if (!refund) throw new ServiceError("not_found");
  const amount = toNumber(refund.amount);
  // Checked again at every try (a retry included): the split against the parties' limits, and the
  // refund against what is left on the payment. A refusal releases the claim.
  const release = () => prisma.refund.updateMany({ where: { id: refundId, status: "pending" }, data: { processedAt: null } });
  const info = await refundSplitInfo(refundId);
  if (!info) throw new ServiceError("not_found");
  const problem = splitProblem(info.input, cookShare, driverShare);
  if (problem || (cookShare > 0 && !info.cook) || (driverShare > 0 && !info.driver)) {
    await release();
    throw new ServiceError("validation", { field: problem === "driver_exceeds" || (driverShare > 0 && !info.driver) ? "driver" : "cook", code: problem ?? "invalid", max: problem === "driver_exceeds" ? splitLimits(info.input).driverMax : splitLimits(info.input).cookMax });
  }
  const others = await prisma.refund.aggregate({ where: { paymentId: refund.paymentId, id: { not: refundId }, status: { not: "failed" } }, _sum: { amount: true } });
  if (toNumber(others._sum.amount) + amount > toNumber(refund.payment.amount) + 1e-9) {
    await prisma.refund.updateMany({ where: { id: refundId, status: "pending" }, data: { status: "failed", processedAt: new Date(), failureReason: "amount_exceeds", adminId } });
    throw new ServiceError("amount_exceeds", { max: round2(Math.max(0, toNumber(refund.payment.amount) - toNumber(others._sum.amount))) });
  }
  let ok = false;
  let reference: string | null = null;
  let error: string | null = null;
  if (refund.payment.method === "cash") {
    // cash is handed back outside the system; who hands it back is recorded with the refund
    ok = true;
    reference = `cash:${opts.cashBy ?? "platform"}`;
  } else if (!refund.payment.gatewayReference) {
    error = GATEWAY_FAILURE_PREFIX + gatewayFailureCode("no_gateway_reference");
  } else {
    try {
      const r = await paymentProvider().refund(refund.payment.gatewayReference, amount, refund.reason);
      ok = r.ok;
      reference = r.reference ?? null;
      if (!ok) error = GATEWAY_FAILURE_PREFIX + gatewayFailureCode(r.error);
    } catch (err) {
      console.error("[refund] provider call failed", refundId, err);
      error = GATEWAY_FAILURE_PREFIX + gatewayFailureCode(null);
    }
  }
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.refund.update({ where: { id: refundId }, data: ok ? { status: "succeeded", processedAt: now, gatewayReference: reference } : { status: "failed", processedAt: now, failureReason: error ?? `${GATEWAY_FAILURE_PREFIX}error`, adminId } });
    if (ok) {
      const succeeded = await tx.refund.aggregate({ where: { paymentId: refund.paymentId, status: "succeeded" }, _sum: { amount: true } });
      await tx.payment.update({ where: { id: refund.paymentId }, data: { status: derivePaymentStatus(toNumber(refund.payment.amount), toNumber(succeeded._sum.amount)) } });
      // the source of the refund: wallet rows linked to it, written only now that it succeeded
      const orderId = refund.payment.orderId;
      const purchaseId = refund.payment.purchaseId;
      const base = { type: "compensation" as const, refundId, orderId, purchaseId, description: `refund #${refundId}`, adminId };
      if (cookShare > 0 && info.cook) await tx.walletTransaction.create({ data: { ...base, cookId: info.cook.id, amount: -cookShare } });
      if (driverShare > 0 && info.driver) await tx.walletTransaction.create({ data: { ...base, driverId: info.driver.id, amount: -driverShare } });
    }
  });
  let packageCancelled = false;
  if (ok && opts.cancelPackage && info.purchase?.canCancel) {
    const { adminCancelPurchase } = await import("./packages");
    packageCancelled = await adminCancelPurchase(adminId, info.purchase.id);
  }
  audit({ event: ok ? "refund.approve" : "refund.failed", actor: { role: "admin", id: adminId }, target: { type: "refund", id: refundId }, before: { status: "pending" }, after: { status: ok ? "succeeded" : "failed", amount, gatewayReference: reference, failureReason: error, chargedToCook: ok ? cookShare : 0, chargedToDriver: ok ? driverShare : 0, borneByPlatform: ok ? round2(amount - cookShare - driverShare) : 0, packageCancelled } });
  if (ok) {
    const orderId = refund.payment.orderId;
    const purchaseId = refund.payment.purchaseId;
    const target = await targetVar(refund.paymentId, refund.orderItemId);
    const payer = await payerOfPayment(prisma, refund.paymentId);
    if (payer) {
      const path = payer.role === "cook" ? "/cook/featured" : orderId ? `/orders/${orderId}` : purchaseId ? `/packages/${purchaseId}` : "/orders";
      await notify(payer.role, payer.id, refund.payment.method === "cash" ? "refund_succeeded_cash" : "refund_succeeded", { amount: fmtAmount(amount), target, path });
    }
    // each charged party is told what was taken, for what, when and why
    const reason = refundReasonVar(refund.reason);
    const date = dateVar(now);
    if (cookShare > 0 && info.cook) await notify("cook", info.cook.id, "refund_charged", { amount: fmtAmount(cookShare), target, reason, date, path: "/cook/wallet" });
    if (driverShare > 0 && info.driver) await notify("driver", info.driver.id, "refund_charged", { amount: fmtAmount(driverShare), target, reason, date, path: "/driver/wallet" });
  }
  if (!ok) await notifyAdmins("admin_refund_failed", { amount: fmtAmount(amount), target: await targetVar(refund.paymentId, refund.orderItemId), path: "/admin/refunds" });
  const row = await getRefund(refundId);
  if (!row) throw new ServiceError("not_found");
  return row;
}

/** Tells the administrators that a refund created by the system waits for them (called after the write committed). */
export async function announcePendingRefund(paymentId: number, amount: number): Promise<void> {
  await notifyAdmins("admin_pending_refund", { amount: fmtAmount(amount), target: await targetVar(paymentId, null), path: "/admin/refunds" });
}

/** Admin declines a pending refund; it is recorded as failed with the reason. */
export async function rejectRefund(adminId: number, refundId: number, reason: string): Promise<RefundRow> {
  const r = reason.trim();
  if (!r) throw new ServiceError("validation", { field: "reason", code: "required" });
  const updated = await prisma.refund.updateMany({ where: { id: refundId, status: "pending" }, data: { status: "failed", failureReason: r, processedAt: new Date(), adminId } });
  if (updated.count === 0) throw new ServiceError("invalid_state");
  audit({ event: "refund.reject", actor: { role: "admin", id: adminId }, target: { type: "refund", id: refundId }, before: { status: "pending" }, after: { status: "failed", failureReason: r } });
  const row = await getRefund(refundId);
  if (!row) throw new ServiceError("not_found");
  if (row.payer.id) await notify(row.payer.role, row.payer.id, "refund_rejected", { amount: fmtAmount(row.amount), target: await targetVar(row.paymentId, row.orderItemId), reason: r, path: row.payer.role === "cook" ? "/cook/featured" : row.orderId ? `/orders/${row.orderId}` : row.purchaseId ? `/packages/${row.purchaseId}` : "/orders" });
  return row;
}

const refundInclude = {
  walletTransactions: { where: { type: "compensation" }, select: { cookId: true, driverId: true, amount: true } },
  payment: { include: { refunds: { select: { amount: true, status: true } }, order: { select: { orderType: true, customer: { select: { id: true, firstName: true, lastName: true } } } }, purchase: { select: { customer: { select: { id: true, firstName: true, lastName: true } } } }, featured: { select: { cook: { select: { id: true, firstName: true, lastName: true } } } } } },
  orderItem: { select: { orderId: true } },
} satisfies Prisma.RefundInclude;

type RefundWithPayment = Prisma.RefundGetPayload<{ include: typeof refundInclude }>;

function toRow(r: RefundWithPayment): RefundRow {
  const c = r.payment.order?.customer ?? r.payment.purchase?.customer;
  const k = r.payment.featured?.cook;
  return {
    id: r.id,
    paymentId: r.paymentId,
    orderId: r.orderItem?.orderId ?? r.payment.orderId,
    purchaseId: r.payment.purchaseId,
    orderItemId: r.orderItemId,
    amount: toNumber(r.amount),
    reason: r.reason,
    status: r.status,
    gatewayReference: r.gatewayReference,
    requestedAt: r.requestedAt,
    processedAt: r.processedAt,
    adminId: r.adminId,
    failureReason: r.failureReason,
    payment: { amount: toNumber(r.payment.amount), method: r.payment.method, status: r.payment.status, cardType: r.payment.cardType, cardLast4: r.payment.cardLast4 },
    payer: c ? { role: "customer", id: c.id, name: displayName(c) } : k ? { role: "cook", id: k.id, name: displayName(k) } : { role: "customer", id: 0, name: "" },
    refundedSoFar: round2(r.payment.refunds.filter((x) => x.status !== "failed").reduce((s, x) => s + toNumber(x.amount), 0)),
    chargedToCook: round2(-r.walletTransactions.filter((w) => w.cookId).reduce((s, w) => s + toNumber(w.amount), 0)),
    chargedToDriver: round2(-r.walletTransactions.filter((w) => w.driverId).reduce((s, w) => s + toNumber(w.amount), 0)),
    dayFee: r.payment.order?.orderType === "package",
    ad: !!r.payment.featured,
  };
}

export async function getRefund(id: number): Promise<RefundRow | null> {
  const r = await prisma.refund.findUnique({ where: { id }, include: refundInclude });
  return r ? toRow(r) : null;
}

export async function listRefunds(filter: { status?: RefundStatus; open?: boolean; orderId?: number; purchaseId?: number; limit?: number } = {}): Promise<RefundRow[]> {
  const rows = await prisma.refund.findMany({
    where: {
      status: filter.status,
      // open = waiting for the administrator: pending, or failed at the provider (it can be tried again)
      ...(filter.open ? { AND: [OPEN_REFUND_WHERE] } : {}),
      // the order or package of a refund comes from its item and its payment (ERD v2)
      ...(filter.orderId ? { OR: [{ payment: { orderId: filter.orderId } }, { orderItem: { orderId: filter.orderId } }] } : {}),
      ...(filter.purchaseId ? { payment: { purchaseId: filter.purchaseId } } : {}),
    },
    include: refundInclude,
    orderBy: [{ status: "asc" }, { requestedAt: "desc" }],
    take: clampLimit(filter.limit, 100, 500),
  });
  return rows.map(toRow);
}

/** Refunds of the given orders only (the admin orders page loads the refunds of the orders it shows). */
export async function listRefundsOfOrders(orderIds: number[]): Promise<RefundRow[]> {
  if (!orderIds.length) return [];
  const rows = await prisma.refund.findMany({
    where: { OR: [{ payment: { orderId: { in: orderIds } } }, { orderItem: { orderId: { in: orderIds } } }] },
    include: refundInclude,
    orderBy: [{ status: "asc" }, { requestedAt: "desc" }],
  });
  return rows.map(toRow);
}

/** Refunds of one payment (order or purchase detail pages). */
export async function refundsOfPayment(paymentId: number): Promise<RefundRow[]> {
  const rows = await prisma.refund.findMany({ where: { paymentId }, include: refundInclude, orderBy: { requestedAt: "asc" } });
  return rows.map(toRow);
}
