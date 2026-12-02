"use server";
// Customer <-> cook chat, cook side (D2 I.9 "Customer-Home Cook Chat"): sends one message in the
// thread of the given customer; the service checks that the cook is approved and the customer active.
import { z } from "zod";
import { requireApprovedCook } from "@/server/auth";
import * as chat from "@/server/services/chat";
import { errorCode } from "@/server/services/errors";
import type { ChatMsg } from "@/components/cook/ChatPane";
import { refreshCook } from "../_shared/actions";

const input = z.object({ customerId: z.number().int().positive(), body: z.string().trim().min(1).max(2000) });

export async function sendMessageAction(customerId: number, body: string): Promise<{ ok: true; message: ChatMsg } | { ok: false; error: string }> {
  const cook = await requireApprovedCook();
  const p = input.safeParse({ customerId, body });
  if (!p.success) return { ok: false, error: "validation" };
  try {
    const m = await chat.sendMessage({ senderRole: "cook", senderId: cook.id, customerId: p.data.customerId, cookId: cook.id, body: p.data.body });
    refreshCook();
    return { ok: true, message: { id: m.id, senderRole: m.senderRole, body: m.body, sentAt: m.sentAt.toISOString() } };
  } catch (e) {
    return { ok: false, error: errorCode(e) };
  }
}
