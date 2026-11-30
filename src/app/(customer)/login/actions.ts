"use server";
import type { FormState } from "@/components/auth/formState";
import { handleLogin } from "@/components/auth/handlers";

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  return handleLogin("customer", formData);
}
