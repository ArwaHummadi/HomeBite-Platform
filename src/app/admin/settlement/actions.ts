"use server";
// D2 I.10 "Record Payout" (D3 18 "تسجيل تحويل"): a bank transfer recorded as a payout row with
// its reference; wallet.recordPayout audits and notifies the party.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runAdminAction } from "@/components/admin/actionRunner";
import { str } from "@/components/admin/texts";
import type { FormState } from "@/components/auth/formState";
import { wallet } from "@/server/services";

const schema = z.object({
  party: z.enum(["cook", "driver"]),
  id: z.coerce.number().int().positive(),
  amount: z.coerce.number().positive().max(9999999),
  transferReference: z.string().trim().min(1).max(100),
});

export async function recordPayoutAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const p = schema.safeParse({ party: str(formData, "party"), id: str(formData, "id"), amount: str(formData, "amount"), transferReference: str(formData, "transferReference") });
  if (!p.success) {
    const fields: Record<string, string> = {};
    for (const issue of p.error.issues) fields[String(issue.path[0] ?? "_")] = issue.path[0] === "amount" ? "positive" : "required";
    return { fields };
  }
  return runAdminAction(async (admin) => {
    await wallet.recordPayout(admin.id, p.data.party, p.data.id, p.data.amount, p.data.transferReference);
    revalidatePath("/admin/settlement");
    revalidatePath("/admin/reports");
    return { ok: "payout_done" };
  });
}
