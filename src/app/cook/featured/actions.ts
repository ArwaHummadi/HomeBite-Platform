"use server";
// Buy a featured placement ad (D2 "Buy Featured Placement Ad"): 1-4 weeks, then the
// payment page; the page returns to /cook/featured.
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/components/auth/formState";
import { requireApprovedCook } from "@/server/auth";
import * as featured from "@/server/services/featured";
import { serviceFormState, str } from "../_shared/actions";

const form = z.object({ weeks: z.coerce.number().int().min(1).max(4) });

export async function buyFeaturedAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const cook = await requireApprovedCook();
  const p = form.safeParse({ weeks: str(fd, "weeks") });
  if (!p.success) return { fields: { weeks: "range" } };
  let redirectUrl: string;
  try {
    ({ redirectUrl } = await featured.buyFeatured(cook.id, p.data.weeks));
  } catch (e) {
    return serviceFormState(e);
  }
  redirect(redirectUrl);
}
