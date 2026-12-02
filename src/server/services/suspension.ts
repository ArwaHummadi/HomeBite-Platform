// Suspension with a computed grace period (decided 2026-12-02, no database change). A suspended
// home cook keeps serving the customers who already hold an active package: the cook is "in grace"
// while at least one purchase of the cook's packages is active and not past its expiry date, and
// the grace ends by itself when the last one expires, completes or is cancelled. Nothing is stored;
// a suspended cook without such a purchase is locked out at once. Customers and drivers have no grace.
import { prisma } from "../db";
import { riyadhDateString, toDbDate } from "../../lib/time";

export interface CookGrace {
  inGrace: boolean;
  /** last day of service: the latest expiry date among the active purchases (a date-only value) */
  until: Date | null;
}

export const NO_GRACE: CookGrace = { inGrace: false, until: null };

/** Purchases that keep a suspended cook serving: active and not past their expiry date. */
export function servedPurchaseWhere(cookId: number, now: Date = new Date()) {
  return { status: "active" as const, expiresAt: { gte: toDbDate(riyadhDateString(now)) }, package: { cookId } };
}

/** The grace of a cook, whatever the account status is (callers ask only for suspended cooks). */
export async function cookGrace(cookId: number, now: Date = new Date()): Promise<CookGrace> {
  const last = await prisma.packagePurchase.findFirst({ where: servedPurchaseWhere(cookId, now), orderBy: { expiresAt: "desc" }, select: { expiresAt: true } });
  return last ? { inGrace: true, until: last.expiresAt } : NO_GRACE;
}

/** Latest active expiry per cook, for lists (the administrator's accounts page). */
export async function graceUntilByCook(cookIds: number[], now: Date = new Date()): Promise<Map<number, Date>> {
  const out = new Map<number, Date>();
  if (!cookIds.length) return out;
  const rows = await prisma.packagePurchase.findMany({ where: { status: "active", expiresAt: { gte: toDbDate(riyadhDateString(now)) }, package: { cookId: { in: cookIds } } }, select: { expiresAt: true, package: { select: { cookId: true } } } });
  for (const r of rows) {
    const cur = out.get(r.package.cookId);
    if (!cur || r.expiresAt > cur) out.set(r.package.cookId, r.expiresAt);
  }
  return out;
}

/**
 * What a cook may do for customers: "open" (active account), "grace" (suspended, existing package
 * holders only) or "closed" (not approved, or suspended with no grace).
 */
export type CookServing = "open" | "grace" | "closed";

/** Pure rule behind cookServing (covered by unit tests). */
export function servingOf(cook: { approvalStatus: string; accountStatus: string }, inGrace: boolean): CookServing {
  if (cook.approvalStatus !== "approved") return "closed";
  if (cook.accountStatus === "active") return "open";
  return inGrace ? "grace" : "closed";
}

export async function cookServing(cook: { id: number; approvalStatus: string; accountStatus: string }, now: Date = new Date()): Promise<CookServing> {
  if (cook.approvalStatus !== "approved") return "closed";
  if (cook.accountStatus === "active") return "open";
  return servingOf(cook, (await cookGrace(cook.id, now)).inGrace);
}
