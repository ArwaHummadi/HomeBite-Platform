// Read-only queries of the administrator pages that no other service offers (sidebar badges,
// setting metadata, dashboard bars, select options). This file never writes: every write of the
// administrator portal goes through accounts / orders / refunds / wallet / featured / cities /
// settings (ARCHITECTURE "Services").
import { prisma } from "@/server/db";
import { SETTING_DEFS } from "@/domain/settings";
import { displayName, NAME_SELECT } from "@/domain/names";
import { suggestPackageRefund } from "@/domain/refund-split";
import { round2, toNumber } from "@/lib/money";
import { addDays, riyadhDateString } from "@/lib/time";
import { accountCounts } from "./accounts";
import { countedOrderWhere } from "./reports";
import { OPEN_REFUND_WHERE } from "./shared";

export interface AdminBadgeCounts {
  approvals: number;
  refunds: number;
}

/** Sidebar badges (D3 17): applications and refunds waiting for the administrator. */
export async function adminBadges(): Promise<AdminBadgeCounts> {
  const [a, refunds] = await Promise.all([accountCounts(), prisma.refund.count({ where: OPEN_REFUND_WHERE })]);
  return { approvals: a.pendingApprovals, refunds };
}

export interface SettingRowMeta {
  key: string;
  value: string;
  /** null while the row still holds the seeded default and no administrator changed it */
  updatedAt: Date | null;
  updatedBy: string | null;
}

/** Current value and "last changed" of every setting key (D2 I.11), defaults for missing rows. */
export async function settingRows(): Promise<Record<string, SettingRowMeta>> {
  const rows = await prisma.platformSetting.findMany({ include: { admin: { select: NAME_SELECT } } });
  const out: Record<string, SettingRowMeta> = {};
  for (const d of SETTING_DEFS) out[d.key] = { key: d.key, value: d.default, updatedAt: null, updatedBy: null };
  for (const r of rows) out[r.key] = { key: r.key, value: r.value, updatedAt: r.adminId ? r.updatedAt : null, updatedBy: r.admin ? displayName(r.admin) : null };
  return out;
}

/** Orders placed per Riyadh day over the last `days` days, oldest first (dashboard bars, D3 17). */
export async function ordersPerDay(days = 7): Promise<{ date: string; orders: number }[]> {
  const today = riyadhDateString();
  const from = addDays(today, -(days - 1));
  const rows = await prisma.order.findMany({ where: { placedAt: { gte: new Date(`${from}T00:00:00+03:00`) }, ...countedOrderWhere }, select: { placedAt: true } });
  const map = new Map<string, number>();
  for (let d = from; d <= today; d = addDays(d, 1)) map.set(d, 0);
  for (const r of rows) {
    const k = riyadhDateString(r.placedAt);
    if (map.has(k)) map.set(k, (map.get(k) ?? 0) + 1);
  }
  return [...map.entries()].map(([date, orders]) => ({ date, orders }));
}

export interface PartyOption {
  id: number;
  name: string;
}

/** Approved kitchens for filters and forms. */
export async function cookOptions(): Promise<PartyOption[]> {
  const rows = await prisma.homeCook.findMany({ where: { approvalStatus: "approved" }, select: { id: true, kitchenName: true }, orderBy: { kitchenName: "asc" } });
  return rows.map((r) => ({ id: r.id, name: r.kitchenName }));
}

/** Approved drivers for filters and forms. */
export async function driverOptions(): Promise<PartyOption[]> {
  const rows = await prisma.driver.findMany({ where: { approvalStatus: "approved" }, select: { id: true, firstName: true, lastName: true }, orderBy: [{ firstName: "asc" }, { lastName: "asc" }] });
  return rows.map((r) => ({ id: r.id, name: displayName(r) }));
}

/** Average rating per cook for the report table (the report service has no rating column). */
export async function cookRatings(): Promise<Map<number, number>> {
  const rows = await prisma.homeCook.findMany({ select: { id: true, avgRating: true } });
  return new Map(rows.map((r) => [r.id, toNumber(r.avgRating)]));
}

/** The payment behind an order or a package purchase (refund form: the admin may type either number). */
export async function resolvePaymentId(i: { paymentId?: number; orderId?: number; purchaseId?: number }): Promise<number | null> {
  if (i.paymentId) return (await prisma.payment.findUnique({ where: { id: i.paymentId }, select: { id: true } }))?.id ?? null;
  if (i.orderId) return (await prisma.payment.findFirst({ where: { orderId: i.orderId }, select: { id: true } }))?.id ?? null;
  if (i.purchaseId) return (await prisma.payment.findFirst({ where: { purchaseId: i.purchaseId }, select: { id: true } }))?.id ?? null;
  return null;
}

// ---------------------------------------------------------------- money forms (E-02)

export interface WalletBalances {
  cooks: Record<number, number>;
  drivers: Record<number, number>;
}

/** Wallet balance of every cook and driver that has transactions (the money confirmations show the new balance). */
export async function walletBalances(): Promise<WalletBalances> {
  const [c, d] = await Promise.all([
    prisma.walletTransaction.groupBy({ by: ["cookId"], where: { cookId: { not: null } }, _sum: { amount: true } }),
    prisma.walletTransaction.groupBy({ by: ["driverId"], where: { driverId: { not: null } }, _sum: { amount: true } }),
  ]);
  const cooks: Record<number, number> = {};
  const drivers: Record<number, number> = {};
  for (const r of c) if (r.cookId !== null) cooks[r.cookId] = toNumber(r._sum.amount);
  for (const r of d) if (r.driverId !== null) drivers[r.driverId] = toNumber(r._sum.amount);
  return { cooks, drivers };
}

export interface RefundTarget {
  paymentId: number;
  /** "order" | "purchase" | "payment" as the administrator searched */
  kind: "order" | "purchase" | "payment";
  number: number;
  payerName: string;
  payerRole: "customer" | "cook";
  amount: number;
  method: "card" | "cash";
  status: string;
  /** refunds that are pending or succeeded */
  refunded: number;
  remaining: number;
  /** lines the refund may be limited to (order payments and package orders) */
  items: { id: number; label: string; orderId: number; lineTotal: number; remaining: number }[];
  /** package payment: the suggested refund and what it is made of */
  packageHint: { mealsAmount: number; consumedValue: number; unusedDelivery: number; suggested: number } | null;
  /** the order is still running: it is cancelled from its page, not refunded here */
  running: boolean;
}

/**
 * Looks up the payment behind an order, a package purchase or a payment number and returns its
 * summary, so the refund form shows what is being refunded before saving (E-02).
 */
export async function refundTarget(kind: "order" | "purchase" | "payment", number: number): Promise<RefundTarget | null> {
  const where = kind === "order" ? { orderId: number } : kind === "purchase" ? { purchaseId: number } : { id: number };
  const p = await prisma.payment.findFirst({
    where,
    include: {
      refunds: { select: { amount: true, status: true, orderItemId: true } },
      order: { select: { status: true, orderType: true, customer: { select: NAME_SELECT }, items: { include: { meal: { select: { name: true } } } } } },
      purchase: { select: { mealsAmount: true, deliveryFeePerDelivery: true, deliveryAmountPrepaid: true, customer: { select: NAME_SELECT }, orders: { where: { status: { notIn: ["cancelled", "rejected"] } }, select: { subtotal: true, status: true, fulfillmentType: true } } } },
      featured: { select: { cook: { select: NAME_SELECT } } },
    },
  });
  if (!p) return null;
  const counted = p.refunds.filter((r) => r.status !== "failed");
  const refunded = counted.reduce((s, r) => s + toNumber(r.amount), 0);
  const payer = p.order?.customer ?? p.purchase?.customer ?? p.featured?.cook;
  let items: RefundTarget["items"] = [];
  // a package and a package day's fee are refunded by amount only: their items carry no price paid
  const itemRows = p.order && p.order.orderType !== "package" ? p.order.items.map((i) => ({ id: i.id, orderId: p.orderId ?? 0, name: i.meal.name, quantity: i.quantity, lineTotal: toNumber(i.lineTotal) })) : [];
  const remaining = Math.max(0, toNumber(p.amount) - refunded);
  let packageHint: RefundTarget["packageHint"] = null;
  if (p.purchase) {
    // consumed = the menu value of the days delivered or already being prepared
    const used = p.purchase.orders.filter((o) => o.status !== "pending");
    const consumedValue = round2(used.reduce((s, o) => s + toNumber(o.subtotal), 0));
    const fee = toNumber(p.purchase.deliveryFeePerDelivery);
    const prepaidDeliveries = fee > 0 ? Math.round(toNumber(p.purchase.deliveryAmountPrepaid) / fee) : 0;
    const usedDeliveries = used.filter((o) => o.fulfillmentType === "delivery").length;
    const suggested = suggestPackageRefund({ mealsAmount: toNumber(p.purchase.mealsAmount), consumedValue, deliveryFeePerDelivery: fee, prepaidDeliveries, usedDeliveries, remaining });
    packageHint = { mealsAmount: toNumber(p.purchase.mealsAmount), consumedValue, unusedDelivery: round2(Math.max(0, prepaidDeliveries - usedDeliveries) * fee), suggested };
  }
  if (itemRows.length) {
    const used = await prisma.refund.findMany({ where: { orderItemId: { in: itemRows.map((i) => i.id) }, status: { not: "failed" } }, select: { orderItemId: true, amount: true } });
    items = itemRows.map((i) => ({
      id: i.id,
      orderId: i.orderId,
      label: `${i.name} × ${i.quantity}`,
      lineTotal: i.lineTotal,
      remaining: Math.max(0, i.lineTotal - used.filter((u) => u.orderItemId === i.id).reduce((s, u) => s + toNumber(u.amount), 0)),
    }));
  }
  return {
    paymentId: p.id,
    kind,
    number,
    payerName: payer ? displayName(payer) : "",
    payerRole: p.featured ? "cook" : "customer",
    amount: toNumber(p.amount),
    method: p.method,
    status: p.status,
    refunded,
    remaining,
    items,
    packageHint,
    running: !!p.order && p.order.orderType !== "package" && ["pending", "preparing", "ready", "on_the_way"].includes(p.order.status),
  };
}
