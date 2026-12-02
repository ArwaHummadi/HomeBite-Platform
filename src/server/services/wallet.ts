// Wallets (D2 I.8): a balance is always the sum of a party's WALLET_TRANSACTION rows (D3 3.4
// "rebuildable balances"). The rules that decide which rows an event produces live in
// src/domain/wallet.ts; this file stores them and serves the wallet and settlement pages.
import type { Prisma, WalletTxType } from "@prisma/client";
import { displayName, NAME_SELECT } from "@/domain/names";
import { audit } from "@/server/audit";
import { getSettings } from "@/server/settings";
import { num } from "@/domain/settings";
import { balance as sumBalance, transactionsForDelivery } from "@/domain/wallet";
import { fmtAmount, round2, toNumber } from "@/lib/money";
import { riyadhDateTime, addDays } from "@/lib/time";
import { ServiceError } from "./errors";
import { notify } from "./notifications";
import { prisma, type Db } from "./shared";

export type WalletParty = "cook" | "driver";

export interface WalletTxRow {
  id: number;
  type: WalletTxType;
  amount: number;
  orderId: number | null;
  purchaseId: number | null;
  refundId: number | null;
  transferReference: string | null;
  description: string;
  createdAt: Date;
  createdByAdmin: boolean;
}

function partyWhere(party: WalletParty, id: number): Prisma.WalletTransactionWhereInput {
  return party === "cook" ? { cookId: id } : { driverId: id };
}

export async function balance(party: WalletParty, id: number, db: Db = prisma): Promise<number> {
  const agg = await db.walletTransaction.aggregate({ where: partyWhere(party, id), _sum: { amount: true } });
  return round2(toNumber(agg._sum.amount));
}

export async function history(party: WalletParty, id: number, limit = 100): Promise<WalletTxRow[]> {
  const rows = await prisma.walletTransaction.findMany({ where: partyWhere(party, id), orderBy: { createdAt: "desc" }, take: limit });
  return rows.map(toRow);
}

function toRow(r: { id: number; type: WalletTxType; amount: unknown; orderId: number | null; purchaseId: number | null; refundId: number | null; transferReference: string | null; description: string; createdAt: Date; adminId: number | null }): WalletTxRow {
  return { id: r.id, type: r.type, amount: toNumber(r.amount), orderId: r.orderId, purchaseId: r.purchaseId, refundId: r.refundId, transferReference: r.transferReference, description: r.description, createdAt: r.createdAt, createdByAdmin: r.adminId !== null };
}

/**
 * Rows created when an order is delivered (D2 I.5 step 12, I.8): order credit to the cook (not for
 * package orders, credited at the package level), delivery credit to the driver, and the cash share
 * owed by whoever collected the cash. Runs inside the delivering transaction.
 */
export async function recordDeliveryTransactions(tx: Db, orderId: number): Promise<void> {
  const o = await tx.order.findUnique({ where: { id: orderId }, include: { payment: true } });
  if (!o) throw new ServiceError("not_found");
  const already = await tx.walletTransaction.count({ where: { orderId, type: { in: ["order_credit", "delivery_credit", "cash_share"] } } });
  if (already > 0) return; // idempotent
  const settings = await getSettings();
  const paymentMethod = o.payment?.method ?? "card"; // package orders carry no payment: prepaid by card (rule 21)
  const drafts = transactionsForDelivery({
    orderType: o.orderType,
    fulfillmentType: o.fulfillmentType,
    paymentMethod,
    subtotal: toNumber(o.subtotal),
    commissionAmount: toNumber(o.commissionAmount),
    deliveryFee: toNumber(o.deliveryFee),
    cashCollected: toNumber(o.cashCollected),
    driverShareRate: num(settings, "driver_platform_share_rate"),
    hasDriver: o.driverId !== null,
  });
  if (!drafts.length) return;
  await tx.walletTransaction.createMany({
    data: drafts.map((d) => ({
      cookId: d.party === "cook" ? o.cookId : null,
      driverId: d.party === "driver" ? o.driverId : null,
      type: d.type,
      amount: d.amount,
      orderId: o.id,
      description: `order #${o.id}`,
    })),
  });
}

async function assertParty(party: WalletParty, id: number): Promise<{ firstName: string; lastName: string }> {
  const row = party === "cook" ? await prisma.homeCook.findUnique({ where: { id }, select: NAME_SELECT }) : await prisma.driver.findUnique({ where: { id }, select: NAME_SELECT });
  if (!row) throw new ServiceError("not_found");
  return row;
}

/** Admin records a bank transfer: a negative payout row with the transfer reference (D2 I.8). */
export async function recordPayout(adminId: number, party: WalletParty, id: number, amount: number, transferReference: string): Promise<WalletTxRow> {
  if (!(amount > 0)) throw new ServiceError("validation", { field: "amount", code: "positive" });
  const ref = transferReference.trim();
  if (!ref) throw new ServiceError("validation", { field: "transferReference", code: "required" });
  await assertParty(party, id);
  const before = await balance(party, id);
  // A payout can never be larger than what the wallet holds
  if (round2(amount) > before + 1e-9) throw new ServiceError("exceeds_balance", { max: fmtAmount(Math.max(0, before)) });
  const row = await prisma.walletTransaction.create({
    data: { cookId: party === "cook" ? id : null, driverId: party === "driver" ? id : null, type: "payout", amount: -round2(amount), transferReference: ref, description: `payout ${ref}`, adminId },
  });
  const after = await balance(party, id);
  audit({ event: "wallet.payout", actor: { role: "admin", id: adminId }, target: { type: party, id }, before: { balance: before }, after: { balance: after, amount: round2(amount), transferReference: ref } });
  await notify(party, id, "payout_recorded", { amount: fmtAmount(amount), ref, balance: fmtAmount(after), path: party === "cook" ? "/cook/wallet" : "/driver/wallet" });
  return toRow(row);
}

/** Admin manual adjustment, positive or negative, with a description (D2 I.8). */
export async function recordAdjustment(adminId: number, party: WalletParty, id: number, signedAmount: number, description: string): Promise<WalletTxRow> {
  if (!Number.isFinite(signedAmount) || signedAmount === 0) throw new ServiceError("validation", { field: "amount", code: "nonzero" });
  const desc = description.trim();
  if (!desc) throw new ServiceError("validation", { field: "description", code: "required" });
  await assertParty(party, id);
  const before = await balance(party, id);
  const row = await prisma.walletTransaction.create({
    data: { cookId: party === "cook" ? id : null, driverId: party === "driver" ? id : null, type: "adjustment", amount: round2(signedAmount), description: desc, adminId },
  });
  const after = await balance(party, id);
  audit({ event: "wallet.adjustment", actor: { role: "admin", id: adminId }, target: { type: party, id }, before: { balance: before }, after: { balance: after, amount: round2(signedAmount), description: desc } });
  await notify(party, id, "wallet_adjustment", { amount: fmtAmount(signedAmount), description: desc, balance: fmtAmount(after), path: party === "cook" ? "/cook/wallet" : "/driver/wallet" });
  return toRow(row);
}

/** Compensation charged to the party responsible for a refunded failure (negative row linked to the refund). */
export async function recordCompensation(adminId: number, refundId: number, party: WalletParty, id: number, amount: number): Promise<WalletTxRow> {
  if (!(amount > 0)) throw new ServiceError("validation", { field: "amount", code: "positive" });
  const refund = await prisma.refund.findUnique({ where: { id: refundId }, include: { payment: { select: { orderId: true, purchaseId: true } }, orderItem: { select: { orderId: true } } } });
  if (!refund) throw new ServiceError("not_found");
  await assertParty(party, id);
  const before = await balance(party, id);
  const row = await prisma.walletTransaction.create({
    data: { cookId: party === "cook" ? id : null, driverId: party === "driver" ? id : null, type: "compensation", amount: -round2(amount), refundId, orderId: refund.orderItem?.orderId ?? refund.payment.orderId, purchaseId: refund.payment.purchaseId, description: `compensation for refund #${refundId}`, adminId },
  });
  const after = await balance(party, id);
  audit({ event: "wallet.compensation", actor: { role: "admin", id: adminId }, target: { type: party, id }, before: { balance: before }, after: { balance: after, amount: round2(amount), refundId } });
  await notify(party, id, "wallet_adjustment", { amount: fmtAmount(-amount), description: `compensation for refund #${refundId}`, balance: fmtAmount(after), path: party === "cook" ? "/cook/wallet" : "/driver/wallet" });
  return toRow(row);
}

// ---------------------------------------------------------------- settlement (admin)

export interface SettlementRow {
  party: WalletParty;
  id: number;
  name: string;
  /** delivered orders in the period */
  orders: number;
  /** cooks: meal value of delivered orders + package meals; drivers: delivery fees */
  gross: number;
  /** platform deductions in the period (commission / driver share) */
  deductions: number;
  /** cash collected on behalf of the platform (negative rows) */
  cash: number;
  compensation: number;
  adjustments: number;
  payouts: number;
  /** sum of the period's wallet rows */
  periodNet: number;
  /** all-time balance */
  balance: number;
}

export interface SettlementRange {
  from: string; // YYYY-MM-DD inclusive
  to: string; // YYYY-MM-DD inclusive
}

export async function settlementRows(range: SettlementRange): Promise<{ cooks: SettlementRow[]; drivers: SettlementRow[] }> {
  const start = riyadhDateTime(range.from, "00:00");
  const end = riyadhDateTime(addDays(range.to, 1), "00:00");
  const [cooks, drivers, txAll, txPeriod, delivered, packages] = await Promise.all([
    prisma.homeCook.findMany({ where: { approvalStatus: "approved" }, select: { id: true, kitchenName: true } }),
    prisma.driver.findMany({ where: { approvalStatus: "approved" }, select: { id: true, firstName: true, lastName: true } }),
    prisma.walletTransaction.findMany({ select: { cookId: true, driverId: true, amount: true } }),
    prisma.walletTransaction.findMany({ where: { createdAt: { gte: start, lt: end } }, select: { cookId: true, driverId: true, type: true, amount: true } }),
    prisma.order.findMany({ where: { status: "delivered", deliveredAt: { gte: start, lt: end } }, select: { cookId: true, driverId: true, subtotal: true, commissionAmount: true, deliveryFee: true, orderType: true } }),
    // a package counts once, on the day its cook was credited (the sales rule of the reports)
    prisma.packagePurchase.findMany({ where: { cookCreditedAt: { gte: start, lt: end } }, select: { mealsAmount: true, commissionAmount: true, package: { select: { cookId: true } } } }),
  ]);
  const build = (party: WalletParty, id: number, name: string): SettlementRow => {
    const mine = (r: { cookId: number | null; driverId: number | null }) => (party === "cook" ? r.cookId === id : r.driverId === id);
    const period = txPeriod.filter(mine);
    const sum = (types: WalletTxType[]) => round2(period.filter((r) => types.includes(r.type)).reduce((s, r) => s + toNumber(r.amount), 0));
    const orders = delivered.filter(mine);
    const packs = party === "cook" ? packages.filter((p) => p.package.cookId === id) : [];
    const gross =
      party === "cook"
        ? round2(orders.filter((o) => o.orderType !== "package").reduce((s, o) => s + toNumber(o.subtotal), 0) + packs.reduce((s, p) => s + toNumber(p.mealsAmount), 0))
        : round2(orders.reduce((s, o) => s + toNumber(o.deliveryFee), 0));
    const credits = party === "cook" ? sum(["order_credit", "package_credit"]) : sum(["delivery_credit"]);
    const deductions =
      party === "cook"
        ? round2(orders.filter((o) => o.orderType !== "package").reduce((s, o) => s + toNumber(o.commissionAmount), 0) + packs.reduce((s, p) => s + toNumber(p.commissionAmount), 0))
        : round2(gross - credits);
    return {
      party,
      id,
      name,
      orders: orders.length,
      gross,
      deductions,
      cash: sum(["cash_share"]),
      compensation: sum(["compensation"]),
      adjustments: sum(["adjustment"]),
      payouts: sum(["payout"]),
      periodNet: round2(period.reduce((s, r) => s + toNumber(r.amount), 0)),
      balance: sumBalance(txAll.filter(mine)),
    };
  };
  return {
    cooks: cooks.map((c) => build("cook", c.id, c.kitchenName)),
    drivers: drivers.map((d) => build("driver", d.id, displayName(d))),
  };
}

export interface PlatformBalance {
  /** card money received and still paid (all time) */
  collected: number;
  /** card money returned to customers */
  refunded: number;
  /** transferred to cooks and drivers */
  paidOut: number;
  /** collected - refunded - paidOut: what the platform holds now */
  held: number;
  /** positive wallet balances: still to be transferred */
  owedToParties: number;
  /** negative wallet balances: cash the parties keep and owe the platform */
  owedByParties: number;
  /** held - owedToParties + owedByParties: the platform's own money */
  own: number;
}

/** The platform's balance is a computed figure: there is no platform wallet table. */
export async function platformBalance(): Promise<PlatformBalance> {
  const [paid, refunds, payouts, byCook, byDriver] = await Promise.all([
    prisma.payment.aggregate({ where: { method: "card", status: { in: ["paid", "partially_refunded", "refunded"] } }, _sum: { amount: true } }),
    prisma.refund.aggregate({ where: { status: "succeeded", payment: { method: "card" } }, _sum: { amount: true } }),
    prisma.walletTransaction.aggregate({ where: { type: "payout" }, _sum: { amount: true } }),
    prisma.walletTransaction.groupBy({ by: ["cookId"], where: { cookId: { not: null } }, _sum: { amount: true } }),
    prisma.walletTransaction.groupBy({ by: ["driverId"], where: { driverId: { not: null } }, _sum: { amount: true } }),
  ]);
  const balances = [...byCook, ...byDriver].map((r) => toNumber(r._sum.amount));
  const collected = round2(toNumber(paid._sum.amount));
  const refunded = round2(toNumber(refunds._sum.amount));
  const paidOut = round2(-toNumber(payouts._sum.amount));
  const held = round2(collected - refunded - paidOut);
  const owedToParties = round2(balances.filter((b) => b > 0).reduce((s, b) => s + b, 0));
  const owedByParties = round2(-balances.filter((b) => b < 0).reduce((s, b) => s + b, 0));
  return { collected, refunded, paidOut, held, owedToParties, owedByParties, own: round2(held - owedToParties + owedByParties) };
}

/** Payout history for the admin settlement page. */
export async function payoutHistory(limit = 100): Promise<Array<WalletTxRow & { party: WalletParty; partyId: number; name: string }>> {
  const rows = await prisma.walletTransaction.findMany({ where: { type: "payout" }, orderBy: { createdAt: "desc" }, take: limit, include: { cook: { select: { kitchenName: true } }, driver: { select: NAME_SELECT } } });
  return rows.map((r) => ({ ...toRow(r), party: r.cookId ? "cook" : "driver", partyId: r.cookId ?? r.driverId ?? 0, name: r.cook?.kitchenName ?? (r.driver ? displayName(r.driver) : "") }));
}
