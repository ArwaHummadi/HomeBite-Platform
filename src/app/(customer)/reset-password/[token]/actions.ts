"use server";
// Password reset of the customer portal: saves the new password, then goes to the login page with a
// notice.
import type { FormState } from "@/components/auth/formState";
import { resetAndGoToLogin } from "@/components/auth/resetFlow";

export async function resetAction(token: string, _prev: FormState, formData: FormData): Promise<FormState> {
  return resetAndGoToLogin("customer", token, formData);
}
