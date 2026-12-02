"use server";
// Dashboard quick actions (D2 "Toggle Open/Closed Now"): the manual override and its reset.
import type { FormState } from "@/components/auth/formState";
import { requireApprovedCook } from "@/server/auth";
import * as accounts from "@/server/services/accounts";
import { errorCode } from "@/server/services/errors";
import { refreshCook } from "./_shared/actions";

export async function setOpenNowAction(next: boolean): Promise<{ error?: string } | void> {
  const cook = await requireApprovedCook();
  if (typeof next !== "boolean") return { error: "validation" };
  try {
    await accounts.setOpenNow(cook.id, next);
  } catch (e) {
    return { error: errorCode(e) };
  }
  refreshCook();
}

/** Clears today's override so the working hours decide again (form result shown as a toast). */
export async function clearOpenOverrideAction(_prev: FormState, _fd: FormData): Promise<FormState> {
  const cook = await requireApprovedCook();
  try {
    await accounts.setOpenNow(cook.id, null);
  } catch (e) {
    return { error: errorCode(e) };
  }
  refreshCook();
  return { ok: "followHours" };
}
