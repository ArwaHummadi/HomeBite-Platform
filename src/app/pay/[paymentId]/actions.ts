"use server";
// Built-in payment page submit (provider "mock"). Re-checks the payer's session, validates the card
// fields and hands them to the payments service, which keeps only the card type and last four digits.
import { z } from "zod";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/auth/formState";
import { currentCook, currentCustomer } from "@/server/auth";
import { completeMockPayment, getPaymentForPayPage } from "@/server/services/payments";
import { errorCode } from "@/server/services/errors";
import { flashNotice } from "@/server/notice";

// Shape checks; each failing field gets its own code and message.
const cardSchema = z.object({
  number: z
    .string()
    .transform((s) => s.replace(/\s/g, ""))
    .refine((s) => /^\d{12,19}$/.test(s), { message: "card_number" }),
  name: z.string().trim().min(2, { message: "card_name" }).max(60),
  expiry: z
    .string()
    .transform((s) => s.replace(/\s/g, ""))
    .refine((s) => /^(0[1-9]|1[0-2])\/\d{2}$/.test(s), { message: "card_expiry" }),
  cvc: z.string().trim().regex(/^\d{3,4}$/, { message: "card_cvc" }),
});

const CARD_CODES = ["card_number", "card_name", "card_expiry", "card_cvc"];

/** Field codes of the card form: our own card codes, or "required" for an empty field. */
function cardFields(err: z.ZodError, values: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of err.issues) {
    const field = String(issue.path[0] ?? "_");
    if (out[field]) continue;
    out[field] = !values[field]?.trim() ? "required" : CARD_CODES.includes(issue.message) ? issue.message : "invalid";
  }
  return out;
}

export async function payAction(paymentId: number, _prev: FormState, formData: FormData): Promise<FormState> {
  const p = await getPaymentForPayPage(paymentId);
  if (!p) return { error: "not_found" };
  const me = p.payer.role === "customer" ? await currentCustomer() : await currentCook();
  if (!me || me.id !== p.payer.id) return { error: "forbidden" };
  const values = {
    number: String(formData.get("number") ?? ""),
    name: String(formData.get("name") ?? ""),
    expiry: String(formData.get("expiry") ?? ""),
    cvc: String(formData.get("cvc") ?? ""),
  };
  const parsed = cardSchema.safeParse(values);
  if (!parsed.success) return { fields: cardFields(parsed.error, values) };
  let result: Awaited<ReturnType<typeof completeMockPayment>>;
  try {
    result = await completeMockPayment(paymentId, parsed.data);
  } catch (e) {
    return { error: errorCode(e) };
  }
  if (!result.ok) return result.fields ? { fields: result.fields } : { error: result.error };
  redirect(await landing(result.redirectUrl));
}

/**
 * Where the payer lands after a card payment, with the same confirmation a cash payer gets:
 * the "order received" screen of the order, or a toast that the package is now active.
 */
async function landing(url: string): Promise<string> {
  if (/^\/orders\/\d+$/.test(url)) return `${url}?placed=1`;
  // The delivery fee of one package day; back to the calendar with a toast
  const day = /^(\/packages\/\d+)\?day=(\d+)$/.exec(url);
  if (day) {
    await flashNotice("cust.day.paidToast", { vars: { id: Number(day[2]) } });
    return day[1];
  }
  if (/^\/packages\/\d+$/.test(url)) await flashNotice("cust.pkg.activatedToast");
  return url;
}
