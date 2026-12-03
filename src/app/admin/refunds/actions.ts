"use server";
// D2 I.10 "Process Refund" and "Record Wallet Adjustment": approve or reject a
// pending refund, create a refund by hand, and record a manual wallet adjustment. Who bears a refund
// is chosen when it is approved (2026-12 review), so there is no separate compensation form. Every write goes through refunds.ts / wallet.ts, which audit.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runAdminAction, runRedirectAction } from "@/components/admin/actionRunner";
import { str } from "@/components/admin/texts";
import type { FormState } from "@/components/auth/formState";
import { refunds, ServiceError, wallet } from "@/server/services";
import { resolvePaymentId } from "@/server/services/admin-views";

const id = z.coerce.number().int().positive();
const optionalId = z.preprocess((v) => (v === "" || v === undefined ? undefined : v), id.optional());
const amount = z.coerce.number().positive().max(999999);

function refresh(): void {
  revalidatePath("/admin/refunds");
  revalidatePath("/admin");
  revalidatePath("/admin/orders");
  revalidatePath("/admin/settlement");
}

export async function approveRefundAction(formData: FormData): Promise<void> {
  const p = id.safeParse(str(formData, "refundId"));
  const back = str(formData, "back") || "/admin/refunds?tab=all";
  await runRedirectAction(back.startsWith("/admin") ? back : "/admin/refunds?tab=all", async (admin) => {
    if (!p.success) throw new ServiceError("validation");
    // who bears the refund: the amounts taken back from the cook and the driver; the platform bears the rest
    const share = (name: string) => {
      const n = Number(str(formData, name) || 0);
      if (!Number.isFinite(n) || n < 0) throw new ServiceError("validation", { field: name });
      return n;
    };
    const cashBy = str(formData, "cashBy");
    const row = await refunds.approveRefund(admin.id, p.data, { cook: share("cook"), driver: share("driver"), cancelPackage: str(formData, "cancelPackage") === "1", cashBy: cashBy === "cook" || cashBy === "driver" ? cashBy : "platform" });
    refresh();
    return row.status === "succeeded" ? `refund_succeeded:${row.id}` : `refund_failed:${row.id}:${row.failureReason ?? ""}`;
  });
}

const rejectSchema = z.object({ refundId: id, reason: z.string().trim().min(1).max(500) });

export async function rejectRefundAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const p = rejectSchema.safeParse({ refundId: str(formData, "refundId"), reason: str(formData, "reason") });
  if (!p.success) return { fields: { reason: "required" } };
  return runAdminAction(async (admin) => {
    await refunds.rejectRefund(admin.id, p.data.refundId, p.data.reason);
    refresh();
    return { ok: "done" };
  });
}

const createSchema = z.object({
  paymentId: id,
  orderItemId: optionalId,
  amount,
  reason: z.string().trim().min(1).max(500),
});

export async function createRefundAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const p = createSchema.safeParse({
    paymentId: str(formData, "paymentId"),
    orderItemId: str(formData, "orderItemId"),
    amount: str(formData, "amount"),
    reason: str(formData, "reason"),
  });
  if (!p.success) {
    const fields: Record<string, string> = {};
    for (const issue of p.error.issues) {
      const field = String(issue.path[0] ?? "_");
      fields[field] = field === "amount" ? (issue.code === "too_big" ? "max_value:999999" : "positive") : issue.code === "too_small" || issue.code === "invalid_type" ? "required" : "invalid";
    }
    return { fields };
  }
  const d = p.data;
  return runAdminAction(async (admin) => {
    await refunds.adminCreateRefund(admin.id, { paymentId: d.paymentId, amount: d.amount, reason: d.reason, orderItemId: d.orderItemId ?? null });
    refresh();
    return { ok: "created" };
  });
}

/** "cook:12" / "driver:3" from the grouped party select. */
const partySchema = z.string().regex(/^(cook|driver):\d+$/).transform((s) => {
  const [party, pid] = s.split(":");
  return { party: party as "cook" | "driver", id: Number(pid) };
});

const adjSchema = z.object({ target: partySchema, amount: z.coerce.number().refine((n) => Number.isFinite(n) && n !== 0, { message: "nonzero" }), description: z.string().trim().min(1).max(300) });

export async function adjustmentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const p = adjSchema.safeParse({ target: str(formData, "target"), amount: str(formData, "amount"), description: str(formData, "description") });
  if (!p.success) {
    const fields: Record<string, string> = {};
    for (const issue of p.error.issues) fields[String(issue.path[0] ?? "_")] = issue.message === "nonzero" ? "nonzero" : "required";
    return { fields };
  }
  return runAdminAction(async (admin) => {
    await wallet.recordAdjustment(admin.id, p.data.target.party, p.data.target.id, p.data.amount, p.data.description);
    refresh();
    return { ok: "adj_done" };
  });
}
