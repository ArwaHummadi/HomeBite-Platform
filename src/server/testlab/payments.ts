// Test Lab payments: the payments by status, and the three outcomes of a pending card
// payment. Each outcome calls the same service functions as the payment page and the worker:
//   paid     completeMockPayment with the test card that succeeds (then markPaymentPaid runs the target's step)
//   declined completeMockPayment with the test card that is declined (the payment stays pending, as on the real page)
//   expire   moves the payment's created time back and runs expireUnpaid (clock.ts, the same as the CLOCK tab)
import type { PaymentStatus } from "@prisma/client";
import { prisma } from "@/server/db";
import { getSettings } from "@/server/settings";
import { int } from "@/domain/settings";
import { toNumber } from "@/lib/money";
import { completeMockPayment } from "@/server/services/payments";
import { LabError } from "./errors";
import { labAudit } from "./audit";
import { makeDue } from "./clock";

export interface PaymentRow {
  id: number;
  amount: number;
  method: "card" | "cash";
  status: PaymentStatus;
  createdAt: string;
  paidAt: string | null;
  card: string | null;
  target: string;
  /** when a pending card payment runs out (created + the payment time limit) */
  expiresAt: string | null;
  /** buttons make sense only for a pending card payment */
  actionable: boolean;
}

export const PAYMENT_FILTERS = ["pending", "paid", "failed", "refunded", "all"] as const;
export type PaymentFilter = (typeof PAYMENT_FILTERS)[number];

/** The statuses a filter stands for ("refunded" includes partly refunded). */
export function statusesOf(filter: PaymentFilter): PaymentStatus[] | null {
  switch (filter) {
    case "pending":
    case "paid":
    case "failed":
      return [filter];
    case "refunded":
      return ["refunded", "partially_refunded"];
    default:
      return null;
  }
}

// Test cards of src/domain/test-cards.ts; the other fields only need to pass the page's checks.
const CARD = { name: "Lab Test", expiry: "12/99", cvc: "123" };
const PAY_CARD = { ...CARD, number: "4111111111111111" };
const DECLINE_CARD = { ...CARD, number: "4000000000000002" };

export async function listPayments(filter: PaymentFilter): Promise<{ rows: PaymentRow[]; counts: Record<string, number> }> {
  const statuses = statusesOf(filter);
  const [rows, grouped, settings] = await Promise.all([
    prisma.payment.findMany({ where: statuses ? { status: { in: statuses } } : {}, orderBy: { id: "desc" }, take: 100, include: { featured: { select: { id: true } } } }),
    prisma.payment.groupBy({ by: ["status"], _count: { _all: true } }),
    getSettings(),
  ]);
  const limitMs = int(settings, "unpaid_order_timeout_minutes") * 60_000;
  const counts: Record<string, number> = { all: 0 };
  for (const g of grouped) {
    counts[g.status] = g._count._all;
    counts.all += g._count._all;
  }
  return {
    counts,
    rows: rows.map((p) => {
      const pendingCard = p.status === "pending" && p.method === "card";
      return {
        id: p.id,
        amount: toNumber(p.amount),
        method: p.method,
        status: p.status,
        createdAt: p.createdAt.toISOString(),
        paidAt: p.paidAt?.toISOString() ?? null,
        card: p.cardLast4 ? `${p.cardType ?? "card"} ····${p.cardLast4}` : null,
        target: p.orderId ? `order #${p.orderId}` : p.purchaseId ? `package purchase #${p.purchaseId}` : p.featured ? `featured #${p.featured.id}` : "-",
        expiresAt: pendingCard ? new Date(p.createdAt.getTime() + limitMs).toISOString() : null,
        actionable: pendingCard,
      };
    }),
  };
}

async function pendingCard(id: number): Promise<void> {
  const p = await prisma.payment.findUnique({ where: { id }, select: { status: true, method: true } });
  if (!p) throw new LabError("not_found", 404);
  if (p.method !== "card" || p.status !== "pending") throw new LabError("not_pending_card", 409, { status: p.status, method: p.method });
}

export type PaymentAction = "pay" | "decline" | "expire";

export async function actOnPayment(id: number, action: PaymentAction): Promise<{ result: string }> {
  await pendingCard(id);
  let result: string;
  if (action === "expire") {
    const r = await makeDue("payment_limit", id); // writes its own audit row
    return { result: `${r.changed}; ${r.job}: ${r.result ?? "done"}` };
  }
  const out = await completeMockPayment(id, action === "pay" ? PAY_CARD : DECLINE_CARD);
  if (action === "pay") {
    if (!out.ok) throw new LabError(`payment_${out.error}`, 409, { hint: out.error === "expired" ? "the payment time limit already ran out" : undefined });
    result = "paid with the test card that succeeds; the target's confirmation step ran";
  } else if (!out.ok && out.error === "declined") {
    result = "declined by the test card; the payment stays pending, as on the real payment page (the payer can try again until the time limit)";
  } else {
    throw new LabError(out.ok ? "unexpected_paid" : `payment_${out.error}`, 409);
  }
  await labAudit(`payments.${action}`, { type: "payment", id }, { result });
  return { result };
}
