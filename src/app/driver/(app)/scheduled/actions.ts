"use server";
// Claims of the scheduled page (D2 use case "Claim Scheduled Delivery").
import { revalidatePath } from "next/cache";
import type { FormState } from "@/components/auth/formState";
import { idSchema } from "@/lib/validation";
import { requireApprovedDriver } from "@/server/auth";
import { dispatch } from "@/server/services";
import { errorCode } from "@/server/services/errors";

function refresh(): void {
  revalidatePath("/driver/scheduled");
  revalidatePath("/driver");
}

export async function claimOrderAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const driver = await requireApprovedDriver();
  const parsed = idSchema.safeParse(formData.get("orderId"));
  if (!parsed.success) return { error: "validation" };
  try {
    await dispatch.claimOrder(driver.id, parsed.data);
  } catch (e) {
    return { error: errorCode(e) };
  }
  refresh();
  return { ok: "claimed" };
}
