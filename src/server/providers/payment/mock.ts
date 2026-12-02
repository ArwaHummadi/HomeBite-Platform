// Built-in payment page provider. The customer is sent to /pay/<paymentId>, a page of HomeBite that
// looks like a card gateway. Submitting the form calls the payments service directly (see
// src/app/pay). Nothing but the card type and last four digits is kept.
import { prisma } from "@/server/db";
import type { PaymentProvider } from "./index";

export const mockProvider: PaymentProvider = {
  name: "mock",
  async start(input) {
    return { redirectUrl: `/pay/${input.paymentId}?return=${encodeURIComponent(input.returnUrl)}` };
  },
  async verify(reference) {
    const p = await prisma.payment.findFirst({ where: { gatewayReference: reference } });
    if (!p) return { status: "failed", amount: 0, reference };
    return {
      status: p.status === "pending" ? "pending" : "paid",
      amount: Number(p.amount),
      cardType: p.cardType ?? undefined,
      last4: p.cardLast4 ?? undefined,
      reference,
    };
  },
  async refund(reference, amount) {
    if (!reference.startsWith("mock_")) return { ok: false, error: "unknown_reference" };
    return { ok: true, reference: `mockref_${Date.now()}_${Math.round(amount * 100)}` };
  },
};

export function mockReference(paymentId: number): string {
  return `mock_${paymentId}_${Math.random().toString(36).slice(2, 10)}`;
}
