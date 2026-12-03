"use server";
// D2 I.10 "Approve or Reject Account Application". Approval is one click (redirect with the
// outcome); rejection needs a reason (FormState through <ConfirmAction>).
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runAdminAction, runRedirectAction } from "@/components/admin/actionRunner";
import { str } from "@/components/admin/texts";
import type { FormState } from "@/components/auth/formState";
import { accounts, ServiceError } from "@/server/services";

const targetSchema = z.object({ kind: z.enum(["cook", "driver"]), id: z.coerce.number().int().positive() });

function refresh(): void {
  revalidatePath("/admin/approvals");
  revalidatePath("/admin");
  revalidatePath("/admin/accounts");
}

export async function approveAction(formData: FormData): Promise<void> {
  const back = str(formData, "back") || "/admin/approvals";
  const p = targetSchema.safeParse({ kind: str(formData, "kind"), id: str(formData, "id") });
  await runRedirectAction(back.startsWith("/admin") ? back : "/admin/approvals", async (admin) => {
    if (!p.success) throw new ServiceError("validation");
    await accounts.approveAccount(p.data.kind, p.data.id, admin.id);
    refresh();
    return "approved";
  });
}

const rejectSchema = targetSchema.extend({ reason: z.string().trim().min(1).max(500) });

export async function rejectAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const p = rejectSchema.safeParse({ kind: str(formData, "kind"), id: str(formData, "id"), reason: str(formData, "reason") });
  if (!p.success) return { fields: { reason: "required" } };
  return runAdminAction(async (admin) => {
    await accounts.rejectAccount(p.data.kind, p.data.id, admin.id, p.data.reason);
    refresh();
    return { ok: "done" };
  });
}
