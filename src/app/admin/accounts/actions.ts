"use server";
// D2 I.10 "Suspend or Reactivate Account".
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runAdminAction } from "@/components/admin/actionRunner";
import { str } from "@/components/admin/texts";
import type { FormState } from "@/components/auth/formState";
import { accounts } from "@/server/services";
import { SUSPENSION_REASON_MAX } from "@/server/services/accounts";

const schema = z.object({ kind: z.enum(["customer", "cook", "driver"]), id: z.coerce.number().int().positive(), status: z.enum(["active", "suspended"]), reason: z.string().trim().optional() });

export async function setStatusAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const p = schema.safeParse({ kind: str(formData, "kind"), id: str(formData, "id"), status: str(formData, "status"), reason: str(formData, "reason") || undefined });
  if (!p.success) return { error: "validation" };
  if (p.data.status === "suspended" && !p.data.reason) return { fields: { reason: "required" } };
  if (p.data.reason && p.data.reason.length > SUSPENSION_REASON_MAX) return { fields: { reason: `max_chars:${SUSPENSION_REASON_MAX}` } };
  return runAdminAction(async (admin) => {
    await accounts.setAccountStatus(p.data.kind, p.data.id, p.data.status, admin.id, p.data.reason);
    revalidatePath("/admin/accounts");
    revalidatePath("/admin");
    return { ok: "done" };
  });
}
