"use server";
// Working hours, capacity and acceptance settings (D2 I.4: "Set Working Hours", "Set Capacity and
// Acceptance Settings"). The open-now override lives in ../actions.ts.
import { z } from "zod";
import { zodFields, type FormState } from "@/components/auth/formState";
import { COOK_OPS_LIMITS } from "@/domain/limits";
import { hhmmSchema } from "@/lib/validation";
import { riyadhDateString } from "@/lib/time";
import { requireApprovedCook } from "@/server/auth";
import { usedCapacity } from "@/server/services/quotes";
import { prisma } from "@/server/services/shared";
import * as accounts from "@/server/services/accounts";
import { refreshCook, serviceFormState, str } from "../_shared/actions";

export async function saveHoursAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const cook = await requireApprovedCook();
  const rows: { weekday: number; openTime: string; closeTime: string }[] = [];
  const fields: Record<string, string> = {};
  for (let w = 0; w < 7; w++) {
    if (fd.get(`open_${w}`) !== "on") continue;
    const open = hhmmSchema.safeParse(str(fd, `from_${w}`));
    const close = hhmmSchema.safeParse(str(fd, `to_${w}`));
    if (!open.success || !close.success) {
      fields[`day_${w}`] = "hours_invalid";
      continue;
    }
    if (open.data === close.data) {
      fields[`day_${w}`] = "hours_same";
      continue;
    }
    rows.push({ weekday: w, openTime: open.data, closeTime: close.data });
  }
  if (Object.keys(fields).length) return { fields };
  try {
    await accounts.setWorkingHours(cook.id, rows);
  } catch (e) {
    return serviceFormState(e);
  }
  refreshCook();
  return { ok: "saved" };
}

const opsForm = z.object({
  dailyCapacity: z.coerce.number().int().min(COOK_OPS_LIMITS.capacityMin).max(COOK_OPS_LIMITS.capacityMax),
  autoAccept: z.boolean(),
  packageChangeHours: z.preprocess((v) => (v === "" ? null : v), z.coerce.number().int().min(COOK_OPS_LIMITS.cutoffMin).max(COOK_OPS_LIMITS.cutoffMax).nullable()),
});

export async function saveOperationsAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const cook = await requireApprovedCook();
  const p = opsForm.safeParse({ dailyCapacity: str(fd, "dailyCapacity"), autoAccept: fd.get("autoAccept") === "on", packageChangeHours: str(fd, "packageChangeHours") });
  if (!p.success) return { fields: zodFields(p.error) }; // min_value / max_value with the real limit
  // a capacity below the orders booked today is saved only after the cook confirmed it
  const booked = await usedCapacity(prisma, cook.id, riyadhDateString());
  if (p.data.dailyCapacity < booked && str(fd, "confirmLow") !== "1") return { fields: { dailyCapacity: `capacity_below:${booked}` } };
  try {
    await accounts.updateCookOperations(cook.id, p.data);
  } catch (e) {
    return serviceFormState(e);
  }
  refreshCook();
  return { ok: "saved" };
}
