"use server";
// D2 I.10 "Create / View / End Featured Subscription".
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runAdminAction } from "@/components/admin/actionRunner";
import { str } from "@/components/admin/texts";
import type { FormState } from "@/components/auth/formState";
import { dateSchema, idSchema } from "@/lib/validation";
import { featured } from "@/server/services";

// A free ad: no amount, the service records a cash payment of 0.
const createSchema = z.object({ cookId: idSchema, startDate: dateSchema, endDate: dateSchema });

function refresh(): void {
  revalidatePath("/admin/featured");
  revalidatePath("/admin/reports");
}

export async function createFeaturedAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const p = createSchema.safeParse({ cookId: str(formData, "cookId"), startDate: str(formData, "startDate"), endDate: str(formData, "endDate") });
  if (!p.success) {
    const fields: Record<string, string> = {};
    for (const issue of p.error.issues) fields[String(issue.path[0] ?? "_")] = "required";
    return { fields };
  }
  if (p.data.endDate < p.data.startDate) return { fields: { endDate: "dates" } };
  return runAdminAction(async (admin) => {
    await featured.adminCreate(admin.id, p.data.cookId, p.data.startDate, p.data.endDate);
    refresh();
    return { ok: "created" };
  });
}

export async function endFeaturedAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const p = idSchema.safeParse(str(formData, "id"));
  if (!p.success) return { error: "validation" };
  const reason = str(formData, "reason").trim().slice(0, 500);
  if (!reason) return { fields: { reason: "required" } };
  return runAdminAction(async (admin) => {
    await featured.adminEnd(admin.id, p.data, reason);
    refresh();
    return { ok: "done" };
  });
}
