"use server";
// Day exceptions of the production calendar (D2 "Add/Edit/Delete Day Exception"): close or reopen a
// day and set a capacity override for one day. A closed day accepts nothing (domain/capacity.ts).
import { z } from "zod";
import type { FormState } from "@/components/auth/formState";
import { DAY_CAPACITY_LIMITS } from "@/domain/limits";
import { riyadhDateString } from "@/lib/time";
import { dateSchema } from "@/lib/validation";
import { requireApprovedCook } from "@/server/auth";
import * as accounts from "@/server/services/accounts";
import { usedCapacity } from "@/server/services/quotes";
import { prisma } from "@/server/services/shared";
import { refreshCook, serviceFormState, str } from "../_shared/actions";

async function currentException(cookId: number, date: string) {
  const ops = await accounts.getCookOperations(cookId);
  return ops.dayExceptions.find((d) => d.date === date) ?? null;
}

const closeForm = z.object({ date: dateSchema, closed: z.enum(["1", "0"]) });

export async function setDayClosedAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const cook = await requireApprovedCook();
  const p = closeForm.safeParse({ date: str(fd, "date"), closed: str(fd, "closed") });
  if (!p.success) return { error: "validation" };
  try {
    const ex = await currentException(cook.id, p.data.date);
    const override = ex?.capacityOverride ?? null;
    if (p.data.closed === "1") await accounts.setDayException(cook.id, p.data.date, { isClosed: true, capacityOverride: override });
    else if (override !== null) await accounts.setDayException(cook.id, p.data.date, { isClosed: false, capacityOverride: override });
    else await accounts.deleteDayException(cook.id, p.data.date);
  } catch (e) {
    return serviceFormState(e);
  }
  refreshCook();
  return null;
}

const capacityForm = z.object({ date: dateSchema, capacity: z.string().trim() });

export async function setDayCapacityAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const cook = await requireApprovedCook();
  const p = capacityForm.safeParse({ date: str(fd, "date"), capacity: str(fd, "capacity") });
  if (!p.success) return { error: "validation" };
  const raw = p.data.capacity;
  const capacity = raw === "" ? null : Number(raw);
  if (capacity !== null && !Number.isFinite(capacity)) return { fields: { capacity: "number" } };
  if (capacity !== null && !Number.isInteger(capacity)) return { fields: { capacity: "whole" } };
  if (capacity !== null && capacity < DAY_CAPACITY_LIMITS.min) return { fields: { capacity: `min_value:${DAY_CAPACITY_LIMITS.min}` } };
  if (capacity !== null && capacity > DAY_CAPACITY_LIMITS.max) return { fields: { capacity: `max_value:${DAY_CAPACITY_LIMITS.max}` } };
  // a day that is over cannot get a new limit; a limit below the orders already booked needs a confirmation
  if (p.data.date < riyadhDateString()) return { fields: { capacity: "past_day" } };
  const booked = capacity === null ? 0 : await usedCapacity(prisma, cook.id, p.data.date);
  if (capacity !== null && capacity < booked && str(fd, "confirmLow") !== "1") return { fields: { capacity: `capacity_below:${booked}` } };
  try {
    const ex = await currentException(cook.id, p.data.date);
    const closed = ex?.isClosed ?? false;
    if (capacity === null && !closed) await accounts.deleteDayException(cook.id, p.data.date);
    else await accounts.setDayException(cook.id, p.data.date, { isClosed: closed, capacityOverride: capacity });
  } catch (e) {
    return serviceFormState(e);
  }
  refreshCook();
  return { ok: "saved" };
}
