"use server";
import { handleLogout } from "@/components/auth/handlers";

/** POST: ends the customer session and returns to the home page. Other pages may use it directly. */
export async function logoutAction(): Promise<void> {
  await handleLogout("customer");
}
