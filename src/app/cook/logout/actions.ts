"use server";
import { handleLogout } from "@/components/auth/handlers";

/** POST: ends the cook session and returns to the cook login page. */
export async function logoutAction(): Promise<void> {
  await handleLogout("cook");
}
