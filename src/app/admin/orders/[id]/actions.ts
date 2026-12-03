"use server";
// The administrator cancels an order that is still running (2026-12 review): the reason is required,
// the service withdraws the delivery offers and creates the pending refund.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runAdminAction } from "@/components/admin/actionRunner";
import { str } from "@/components/admin/texts";
import type { FormState } from "@/components/auth/formState";
import { orders } from "@/server/services";

const schema = z.object({ orderId: z.coerce.number().int().positive(), reason: z.string().trim().min(1).max(500) });

export async function cancelOrderAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const p = schema.safeParse({ orderId: str(formData, "orderId"), reason: str(formData, "reason") });
  if (!p.success) return { fields: { reason: "required" } };
  return runAdminAction(async (admin) => {
    await orders.adminCancelOrder(admin.id, p.data.orderId, p.data.reason);
    revalidatePath("/admin/orders");
    revalidatePath(`/admin/orders/${p.data.orderId}`);
    revalidatePath("/admin/refunds");
    revalidatePath("/admin");
    return { ok: "done" };
  });
}
