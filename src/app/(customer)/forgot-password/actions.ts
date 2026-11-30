"use server";
import type { FormState } from "@/components/auth/formState";
import { handleForgot } from "@/components/auth/handlers";

export async function forgotAction(_prev: FormState, formData: FormData): Promise<FormState> {
  return handleForgot("customer", formData);
}
