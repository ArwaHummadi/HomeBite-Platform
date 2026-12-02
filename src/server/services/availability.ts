// Driver availability (D2 I.7 "Toggle Availability"). Logging out does not make the driver
// unavailable at once. Logging out records DRIVER.logged_out_at and keeps is_available; logging in
// clears it. The worker turns the driver unavailable once the "logout grace time" setting has passed
// since logout. Switching to unavailable withdraws the pending offers at once.
import { audit } from "@/server/audit";
import { getSettings } from "@/server/settings";
import { int } from "@/domain/settings";
import { logoutGraceCutoff } from "@/domain/dispatch-rules";
import { withdrawDriverOffers } from "./dispatch";
import { prisma } from "./shared";

/**
 * The availability switch of the driver's home. Turning it on also clears a logout time left by
 * another device: the driver is evidently logged in, so the grace rule must not switch it off again.
 */
export async function setAvailability(driverId: number, available: boolean, now: Date = new Date()): Promise<void> {
  await prisma.driver.update({ where: { id: driverId }, data: available ? { isAvailable: true, loggedOutAt: null } : { isAvailable: false } });
  if (!available) await withdrawDriverOffers(driverId, now);
}

/** Logout of the driver portal: the time is recorded, the status stays as it is. */
export async function markLoggedOut(driverId: number, now: Date = new Date()): Promise<void> {
  await prisma.driver.update({ where: { id: driverId }, data: { loggedOutAt: now } });
}

/** Login of the driver portal (also the Test Lab "log in as"): the logout time is cleared. */
export async function clearLoggedOut(driverId: number): Promise<void> {
  await prisma.driver.updateMany({ where: { id: driverId, loggedOutAt: { not: null } }, data: { loggedOutAt: null } });
}

/** Setting logout_grace_minutes. */
export async function logoutGraceMinutes(): Promise<number> {
  return int(await getSettings(), "logout_grace_minutes");
}

/**
 * Worker job: every available driver who logged out longer ago than the grace time becomes
 * unavailable, and the offers still waiting for that driver go to the next drivers. Conditional
 * updates make a parallel run harmless. Returns the number of drivers switched off.
 */
export async function applyLogoutGrace(now: Date = new Date()): Promise<number> {
  const grace = await logoutGraceMinutes();
  const cutoff = logoutGraceCutoff(now, grace);
  const due = await prisma.driver.findMany({ where: { isAvailable: true, loggedOutAt: { lte: cutoff } }, select: { id: true, loggedOutAt: true } });
  let switched = 0;
  for (const d of due) {
    const upd = await prisma.driver.updateMany({ where: { id: d.id, isAvailable: true, loggedOutAt: { lte: cutoff } }, data: { isAvailable: false } });
    if (upd.count === 0) continue;
    switched++;
    await withdrawDriverOffers(d.id, now);
    void audit({ event: "driver.unavailable_after_logout", actor: { role: "system" }, target: { type: "driver", id: d.id }, meta: { loggedOutAt: d.loggedOutAt?.toISOString(), graceMinutes: grace } });
  }
  return switched;
}
