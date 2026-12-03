"use server";
import { handleLogout } from "@/components/auth/handlers";

/** POST: ends the administrator session and returns to the admin login page. */
export async function logoutAction(): Promise<void> {
  await handleLogout("admin");
}
