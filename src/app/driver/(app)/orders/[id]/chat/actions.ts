"use server";
// Customer-driver chat inside an order (D2 I.9, rule 26). The order is loaded for the
// driver of the session first, so a message can only go to the customer of the driver's own order.
import { z } from "zod";
import type { ChatMessagePlain } from "@/components/driver/ChatThread";
import { idSchema } from "@/lib/validation";
import { requireApprovedDriver } from "@/server/auth";
import { chat, orders } from "@/server/services";
import { errorCode } from "@/server/services/errors";

const schema = z.object({ orderId: idSchema, body: z.string().trim().min(1).max(2000) });

export type SendResult = { ok: true; message: ChatMessagePlain } | { ok: false; error: string };

export async function sendMessageAction(input: unknown): Promise<SendResult> {
  const driver = await requireApprovedDriver();
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "validation" };
  try {
    const order = await orders.getOrderForDriver(driver.id, parsed.data.orderId);
    const m = await chat.sendMessage({ senderRole: "driver", senderId: driver.id, customerId: order.customerId, orderId: order.id, body: parsed.data.body });
    return { ok: true, message: { id: m.id, senderRole: m.senderRole, body: m.body, sentAt: m.sentAt.toISOString() } };
  } catch (e) {
    return { ok: false, error: errorCode(e) };
  }
}
