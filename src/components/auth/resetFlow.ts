// Last step of a password reset, shared by the four portals' reset actions:
// after the new password is saved, the browser goes to that portal's login with a one-time notice
// «تم تغيير كلمة المرور…», instead of staying on an emptied form. Server code only.
import { redirect } from "next/navigation";
import type { FormState } from "@/components/auth/formState";
import { handleReset } from "@/components/auth/handlers";
import { LOGIN_PATH } from "@/server/auth";
import { flashNotice } from "@/server/notice";
import type { Portal } from "@/server/session";

export async function resetAndGoToLogin(portal: Portal, token: string, formData: FormData): Promise<FormState> {
  const res = await handleReset(portal, token, formData);
  if (!res?.ok) return res;
  await flashNotice("common.resetDoneLogin");
  redirect(LOGIN_PATH[portal]);
}
