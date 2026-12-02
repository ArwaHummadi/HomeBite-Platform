// Small helpers shared by the services: the database handle type (client or transaction), date
// and name helpers and the Prisma filters used by several services.
import type { OrderStatus, Prisma } from "@prisma/client";
import { prisma, type Tx } from "@/server/db";
import { CAPACITY_CONSUMING_STATUSES } from "@/domain/capacity";
import { ACTIVE_ORDER_STATUSES, FINAL_ORDER_STATUSES } from "@/domain/statuses";
import { addDays, riyadhDateTime, toDbDate } from "@/lib/time";

/** A Prisma client or the client of a running transaction; `prisma` itself is assignable. */
export type Db = Tx;

export { prisma };

/** Callbacks to run after a transaction commits (notifications, live events). */
export type AfterCommit = Array<() => Promise<void>>;

export async function runAfter(after: AfterCommit): Promise<void> {
  for (const fn of after) {
    try {
      await fn();
    } catch (err) {
      console.error("[services.after]", err);
    }
  }
}

export const CAPACITY_STATUSES = [...CAPACITY_CONSUMING_STATUSES] as OrderStatus[];
export const ACTIVE_STATUSES = [...ACTIVE_ORDER_STATUSES] as OrderStatus[];
export const FINAL_STATUSES = [...FINAL_ORDER_STATUSES] as OrderStatus[];

/**
 * Orders that belong to one Riyadh business day: scheduled and package orders by their scheduled
 * date, instant orders by the day they were placed (D2 I.4: all three types share the capacity).
 */
export function orderDayWhere(date: string): Prisma.OrderWhereInput {
  return {
    OR: [{ scheduledDate: toDbDate(date) }, { scheduledDate: null, placedAt: { gte: riyadhDateTime(date, "00:00"), lt: riyadhDateTime(addDays(date, 1), "00:00") } }],
  };
}

/**
 * Orders the cook may see (ARCHITECTURE "Order life cycle" 2): cash orders at once, card orders
 * once paid, package orders always (they carry no payment of their own, rule 21).
 */
export function cookVisibleOrderWhere(): Prisma.OrderWhereInput {
  return { OR: [{ orderType: "package" }, { payment: { is: { method: "cash" } } }, { payment: { is: { status: { notIn: ["pending", "failed"] } } } }] };
}

/**
 * Spec I.6: delivery orders whose fee is settled. A package day switched from pickup
 * to delivery has one payment of its own (rule 20 exception) and is offered to drivers only once it
 * is paid; other orders are not concerned. Same rule as deliveryReleasable in src/domain/package-day.ts.
 */
export function deliveryReleasedWhere(): Prisma.OrderWhereInput {
  return { OR: [{ orderType: { not: "package" } }, { payment: { is: null } }, { payment: { is: { status: "paid" } } }] };
}

export function clampLimit(limit: number | undefined, def = 50, max = 500): number {
  if (!limit || !Number.isFinite(limit)) return def;
  return Math.max(1, Math.min(max, Math.floor(limit)));
}

/** Prefix of a refund failure that came from the payment provider (it can be tried again). */
export const GATEWAY_FAILURE_PREFIX = "gateway:";

/**
 * Refunds that still wait for the administrator: pending ones, and ones that failed at the payment
 * provider (they can be tried again or rejected, so they must not drop out of sight).
 */
export const OPEN_REFUND_WHERE: Prisma.RefundWhereInput = { OR: [{ status: "pending" }, { status: "failed", failureReason: { startsWith: GATEWAY_FAILURE_PREFIX } }] };
