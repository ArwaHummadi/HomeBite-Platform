"use server";
// Customer -> kitchen message (D2 I.9, rule 26: any time, outside any order).
import { z } from "zod";
import type { SendResult } from "@/components/customer/types";
import { idSchema } from "@/lib/validation";
import { requireCustomer } from "@/server/auth";
import { sendMessage } from "@/server/services/chat";
import { errorCode } from "@/server/services/errors";

const schema = z.object({ cookId: idSchema, body: z.string().trim().min(1).max(2000) });

export async function sendCookMessageAction(cookId: number, body: string): Promise<SendResult> {
  const me = await requireCustomer(`/chats/${cookId}`);
  const parsed = schema.safeParse({ cookId, body });
  if (!parsed.success) return { ok: false, error: "validation" };
  try {
    const m = await sendMessage({ senderRole: "customer", senderId: me.id, customerId: me.id, cookId: parsed.data.cookId, body: parsed.data.body });
    return { ok: true, message: { id: m.id, senderRole: m.senderRole, body: m.body, sentAt: m.sentAt.toISOString() } };
  } catch (e) {
    return { ok: false, error: errorCode(e) };
  }
}
