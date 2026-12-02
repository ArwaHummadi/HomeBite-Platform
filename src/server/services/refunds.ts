// Refunds (D2 I.8): every refund is created pending (by the system or the admin) and
// the administrator approves it; approval calls the payment provider and the payment status is
// derived from the sum of its succeeded refunds. Limits of D3 3.1: the refunded total never exceeds
// the payment, and item refunds never exceed the line total.
import type { PaymentStatus, Prisma, RefundStatus } from "@prisma/client";
import { audit } from "@/server/audit";
import { displayName } from "@/domain/names";
import { paymentProvider } from "@/server/providers/payment";
import { fmtAmount, round2, toNumber } from "@/lib/money";
import { ServiceError } from "./errors";
import { notify } from "./notifications";
import { clampLimit, prisma, type Db } from "./shared";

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
  const db = tx ?? prisma;
  const amount = round2(input.amount);
  if (!(amount > 0)) throw new ServiceError("validation", { field: "amount", code: "positive" });
  const payment = await db.payment.findUnique({ where: { id: input.paymentId }, include: { refunds: true } });
  if (!payment) throw new ServiceError("not_found");
  if (payment.status === "pending" || payment.status === "failed") throw new ServiceError("payment_pending");
  const committed = payment.refunds.filter((r) => r.status !== "failed").reduce((s, r) => s + toNumber(r.amount), 0);
  if (committed + amount > toNumber(payment.amount) + 1e-9) throw new ServiceError("amount_exceeds", { max: round2(toNumber(payment.amount) - committed) });
  if (input.orderItemId) {
    const item = await db.orderItem.findUnique({ where: { id: input.orderItemId }, include: { refunds: true, order: { select: { purchaseId: true } } } });
    // The item must belong to the order of the payment, or (package payment) to an order redeemed from its purchase (E-01).
    const belongs = !!item && (payment.orderId ? item.orderId === payment.orderId : !!payment.purchaseId && item.order.purchaseId === payment.purchaseId);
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
  const r = await createPendingRefund(null, input);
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

/** Prefix of a failure reason that came from the payment provider (it can be retried); an administrator's rejection reason is free text. */
export const GATEWAY_FAILURE_PREFIX = "gateway:";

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
export async function approveRefund(adminId: number, refundId: number): Promise<RefundRow> {
  const now0 = new Date();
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
  let ok = false;
  let reference: string | null = null;
  let error: string | null = null;
  if (refund.payment.method === "cash") {
    ok = true;
    reference = "cash";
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
    }
  });
  audit({ event: ok ? "refund.approve" : "refund.failed", actor: { role: "admin", id: adminId }, target: { type: "refund", id: refundId }, before: { status: "pending" }, after: { status: ok ? "succeeded" : "failed", amount, gatewayReference: reference, failureReason: error } });
  if (ok) {
    const payer = await payerOfPayment(prisma, refund.paymentId);
    if (payer) {
      // The order or package of a refund is known from its item and its payment (ERD v2).
      const item = refund.orderItemId ? await prisma.orderItem.findUnique({ where: { id: refund.orderItemId }, select: { orderId: true } }) : null;
      const orderId = item?.orderId ?? refund.payment.orderId;
      const purchaseId = refund.payment.purchaseId;
      const target = orderId ? `#${orderId}` : purchaseId ? `package #${purchaseId}` : `payment #${refund.paymentId}`;
      const path = payer.role === "cook" ? "/cook/featured" : orderId ? `/orders/${orderId}` : purchaseId ? `/packages/${purchaseId}` : "/orders";
      await notify(payer.role, payer.id, "refund_succeeded", { amount: fmtAmount(amount), target, path });
    }
  }
  const row = await getRefund(refundId);
  if (!row) throw new ServiceError("not_found");
  return row;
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
  return row;
}

const refundInclude = {
  payment: { include: { refunds: { select: { amount: true, status: true } }, order: { select: { customer: { select: { id: true, firstName: true, lastName: true } } } }, purchase: { select: { customer: { select: { id: true, firstName: true, lastName: true } } } }, featured: { select: { cook: { select: { id: true, firstName: true, lastName: true } } } } } },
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
  };
}

export async function getRefund(id: number): Promise<RefundRow | null> {
  const r = await prisma.refund.findUnique({ where: { id }, include: refundInclude });
  return r ? toRow(r) : null;
}

export async function listRefunds(filter: { status?: RefundStatus; orderId?: number; purchaseId?: number; limit?: number } = {}): Promise<RefundRow[]> {
  const rows = await prisma.refund.findMany({
    where: {
      status: filter.status,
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
