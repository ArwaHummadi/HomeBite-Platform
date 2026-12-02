"use server";
// Customer -> driver message inside an order (D2 I.9).
import type { SendResult } from "@/components/customer/types";
import { requireCustomer } from "@/server/auth";
import { sendMessage } from "@/server/services/chat";
import { errorCode } from "@/server/services/errors";

export async function sendDriverMessageAction(orderId: number, body: string): Promise<SendResult> {
  const me = await requireCustomer(`/orders/${orderId}/chat`);
  if (!Number.isInteger(orderId) || orderId <= 0) return { ok: false, error: "not_found" };
  if (typeof body !== "string" || !body.trim() || body.length > 2000) return { ok: false, error: "validation" };
  try {
    const m = await sendMessage({ senderRole: "customer", customerId: me.id, orderId, body, senderId: me.id });
    return { ok: true, message: { id: m.id, senderRole: m.senderRole, body: m.body, sentAt: m.sentAt.toISOString() } };
  } catch (e) {
    return { ok: false, error: errorCode(e) };
  }
}
