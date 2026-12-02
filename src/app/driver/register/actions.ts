"use server";
import type { FormState } from "@/components/auth/formState";
import { handleRegisterDriver } from "@/components/auth/handlers";

export async function registerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  return handleRegisterDriver(formData);
}
