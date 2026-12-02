// Test Lab accounts: the accounts of each portal with a "Log in as" button. It creates a
// real session with the app's own helper (one cookie per portal), so three portals can be open in
// three browser tabs. The status checks of the real login are kept: a suspended or locked account is
// refused here too, with the reason shown; an account that is not approved yet can log in (the real
// login allows it, the portal pages decide what it may see) and its status is shown.
import { prisma } from "@/server/db";
import { createSession, destroySession, getSession, PORTALS, type Portal } from "@/server/session";
import { HOME_PATH } from "@/server/auth";
import { clearLoggedOut } from "@/server/services/availability";
import { displayName } from "@/domain/names";
import { LabError } from "./errors";
import { labAudit } from "./audit";

export interface AccountRow {
  id: number;
  name: string;
  email: string;
  accountStatus: "active" | "suspended";
  /** cooks and drivers: pending, approved, rejected */
  approval: string | null;
  lockedUntil: string | null;
  note: string;
}

export type AccountsByPortal = Record<Portal, AccountRow[]>;

const LIMIT = 100;

export async function listAccounts(): Promise<{ accounts: AccountsByPortal; signedIn: Record<Portal, number | null> }> {
  const [customers, cooks, drivers, admins] = await Promise.all([
    prisma.customer.findMany({ orderBy: { id: "asc" }, take: LIMIT, select: { id: true, firstName: true, lastName: true, email: true, accountStatus: true, lockedUntil: true } }),
    prisma.homeCook.findMany({ orderBy: { id: "asc" }, take: LIMIT, select: { id: true, firstName: true, lastName: true, email: true, accountStatus: true, lockedUntil: true, approvalStatus: true, kitchenName: true } }),
    prisma.driver.findMany({ orderBy: { id: "asc" }, take: LIMIT, select: { id: true, firstName: true, lastName: true, email: true, accountStatus: true, lockedUntil: true, approvalStatus: true, isAvailable: true, loggedOutAt: true } }),
    prisma.admin.findMany({ orderBy: { id: "asc" }, take: LIMIT, select: { id: true, firstName: true, lastName: true, email: true, accountStatus: true, lockedUntil: true } }),
  ]);
  const now = Date.now();
  const lock = (d: Date | null) => (d && d.getTime() > now ? d.toISOString() : null);
  const base = (a: { id: number; firstName: string; lastName: string; email: string; accountStatus: "active" | "suspended"; lockedUntil: Date | null }) => ({ id: a.id, name: displayName(a), email: a.email, accountStatus: a.accountStatus, lockedUntil: lock(a.lockedUntil) });
  const accounts: AccountsByPortal = {
    customer: customers.map((a) => ({ ...base(a), approval: null, note: "" })),
    cook: cooks.map((a) => ({ ...base(a), approval: a.approvalStatus, note: a.kitchenName })),
    driver: drivers.map((a) => ({ ...base(a), approval: a.approvalStatus, note: `${a.isAvailable ? "available" : "unavailable"}${a.loggedOutAt ? ", logged out" : ""}` })),
    admin: admins.map((a) => ({ ...base(a), approval: null, note: "" })),
  };
  const signedIn = {} as Record<Portal, number | null>;
  for (const p of PORTALS) signedIn[p] = (await getSession(p)).id ?? null;
  return { accounts, signedIn };
}

async function accountRow(portal: Portal, id: number) {
  const select = { id: true, email: true, accountStatus: true, lockedUntil: true } as const;
  switch (portal) {
    case "customer":
      return prisma.customer.findUnique({ where: { id }, select });
    case "cook":
      return prisma.homeCook.findUnique({ where: { id }, select });
    case "driver":
      return prisma.driver.findUnique({ where: { id }, select });
    case "admin":
      return prisma.admin.findUnique({ where: { id }, select });
  }
}

/** Starts a real session for the account, after the same status checks as the login form. */
export async function loginAs(portal: Portal, id: number): Promise<{ portal: Portal; id: number; email: string; home: string }> {
  const acc = await accountRow(portal, id);
  if (!acc) throw new LabError("not_found", 404);
  if (acc.accountStatus === "suspended") throw new LabError("suspended", 409, { hint: "the real login refuses a suspended account; reactivate it as the administrator first" });
  if (acc.lockedUntil && acc.lockedUntil.getTime() > Date.now()) throw new LabError("locked", 409, { until: acc.lockedUntil.toISOString(), hint: "the account is locked after wrong passwords; it opens by itself at that time" });
  await createSession(portal, id, false);
  // as the real login does: a driver who logs in is no longer "logged out"
  if (portal === "driver") await clearLoggedOut(id);
  await labAudit("accounts.login_as", { type: portal, id }, { email: acc.email });
  return { portal, id, email: acc.email, home: HOME_PATH[portal] };
}

/** Ends the session of every portal in this browser. */
export async function logoutAll(): Promise<Portal[]> {
  const was: Portal[] = [];
  for (const p of PORTALS) {
    if ((await getSession(p)).id) was.push(p);
    await destroySession(p);
  }
  await labAudit("accounts.logout_all", undefined, { portals: was });
  return was;
}
