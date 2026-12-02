"use server";
import type { FormState } from "@/components/auth/formState";
import { handleRegisterCook } from "@/components/auth/handlers";

export async function registerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  return handleRegisterCook(formData);
}
