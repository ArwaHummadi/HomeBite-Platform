"use server";
// Driver logout: logging out does not make the driver unavailable at once. The logout time is
// recorded and the status is kept; the worker turns the driver unavailable once the logout grace time setting has passed,
// unless the driver logs in again (login clears the time, src/server/auth.ts).
import { handleLogout } from "@/components/auth/handlers";
import { currentDriver } from "@/server/auth";
import { markLoggedOut } from "@/server/services/availability";

/** POST: records the logout time, ends the driver session and returns to the driver login page. */
export async function logoutAction(): Promise<void> {
  const me = await currentDriver();
  if (me) await markLoggedOut(me.id);
  await handleLogout("driver");
}
