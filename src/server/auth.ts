// Authentication shared by the four portals: password hashing, login with lockout
// and per-address rate limits, password reset by e-mail link, and "current
// account" helpers that enforce account status on every request (D3 4.1: suspended accounts are
// logged out on their next request) and end sessions older than the last password change.
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "./db";
import { audit, clientIp } from "./audit";
import { createSession, destroySession, getSession, hasSessionCookie, type Portal } from "./session";
import { sessionStillValid } from "./session-rules";
import { getSettings } from "./settings";
import { checkRate, ipKey, noteRate, takeRate } from "./rate-limit";
import { int } from "@/domain/settings";
import { randomToken, sha256 } from "@/lib/pin";
import { safeLocalPath } from "@/lib/url";
import { sendMail } from "./providers/mail";
import { buildMail, phrasePair } from "./mail/templates";
import { cookGrace, NO_GRACE } from "./services/suspension";

export const LOGIN_PATH: Record<Portal, string> = { customer: "/login", cook: "/cook/login", driver: "/driver/login", admin: "/admin/login" };
export const HOME_PATH: Record<Portal, string> = { customer: "/", cook: "/cook", driver: "/driver", admin: "/admin" };

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

type AccountRow = {
  id: number;
  firstName: string;
  email: string;
  passwordHash: string;
  accountStatus: "active" | "suspended";
  preferredLanguage: "ar" | "en";
  failedLoginAttempts: number;
  lockedUntil: Date | null;
};

type AccountTable = {
  findUnique: (a: { where: { email: string } }) => Promise<AccountRow | null>;
  findFirst: (a: { where: Record<string, unknown> }) => Promise<AccountRow | null>;
  update: (a: { where: { id: number }; data: Record<string, unknown> }) => Promise<unknown>;
};

function table(portal: Portal): AccountTable {
  // The four account tables share the login columns; this narrows Prisma's delegates to them.
  switch (portal) {
    case "customer":
      return prisma.customer as unknown as AccountTable;
    case "cook":
      return prisma.homeCook as unknown as AccountTable;
    case "driver":
      return prisma.driver as unknown as AccountTable;
    case "admin":
      return prisma.admin as unknown as AccountTable;
  }
}

export type LoginResult =
  | { ok: true; id: number; preferredLanguage: "ar" | "en" }
  | { ok: false; error: "bad_credentials" | "locked" | "suspended" | "rate_limited"; minutes?: number };

/** Verifies the credentials, applies the rate limit and the lockout rule and writes the session cookie. */
export async function login(portal: Portal, emailRaw: string, password: string, remember: boolean): Promise<LoginResult> {
  const email = emailRaw.trim().toLowerCase();
  const ip = await clientIp();
  const rateKey = await ipKey();
  const limited = await checkRate("login", rateKey);
  if (!limited.ok) {
    void audit({ event: "auth.rate_limited", actor: { role: portal, email }, ip, meta: { action: "login" } });
    return { ok: false, error: "rate_limited", minutes: limited.minutes };
  }
  const settings = await getSettings();
  const maxAttempts = int(settings, "login_max_failed_attempts");
  const lockMinutes = int(settings, "login_lockout_minutes");
  const t = table(portal);
  const acc = await t.findUnique({ where: { email } });
  if (!acc) {
    await noteRate("login", rateKey);
    void audit({ event: "auth.login_failed", actor: { role: portal, email }, ip, meta: { reason: "no_account" } });
    await bcrypt.compare(password, "$2a$10$CwTycUXWue0Thq9StjUM0uJ8ZbT9G7eJcG7m5Hc1dR6Bz9h0hQ8vO"); // constant time
    return { ok: false, error: "bad_credentials" };
  }
  if (acc.lockedUntil && acc.lockedUntil.getTime() > Date.now()) {
    const minutes = Math.max(1, Math.ceil((acc.lockedUntil.getTime() - Date.now()) / 60_000));
    void audit({ event: "auth.login_locked", actor: { role: portal, id: acc.id, email }, ip });
    return { ok: false, error: "locked", minutes };
  }
  const good = await bcrypt.compare(password, acc.passwordHash);
  if (!good) {
    await noteRate("login", rateKey);
    const attempts = acc.failedLoginAttempts + 1;
    const lock = attempts >= maxAttempts;
    await t.update({ where: { id: acc.id }, data: { failedLoginAttempts: lock ? 0 : attempts, lockedUntil: lock ? new Date(Date.now() + lockMinutes * 60_000) : null } });
    void audit({ event: lock ? "auth.account_locked" : "auth.login_failed", actor: { role: portal, id: acc.id, email }, ip, meta: { attempts } });
    if (lock) return { ok: false, error: "locked", minutes: lockMinutes };
    return { ok: false, error: "bad_credentials" };
  }
  // a suspended home cook may still log in while active package holders are served (computed grace)
  if (acc.accountStatus === "suspended" && !(portal === "cook" && (await cookGrace(acc.id)).inGrace)) {
    void audit({ event: "auth.login_suspended", actor: { role: portal, id: acc.id, email }, ip });
    return { ok: false, error: "suspended" };
  }
  // A driver who logs in again is no longer "logged out" (the grace rule stops)
  await t.update({ where: { id: acc.id }, data: { failedLoginAttempts: 0, lockedUntil: null, ...(portal === "driver" ? { loggedOutAt: null } : {}) } });
  await createSession(portal, acc.id, remember);
  void audit({ event: "auth.login", actor: { role: portal, id: acc.id, email }, ip });
  return { ok: true, id: acc.id, preferredLanguage: acc.preferredLanguage };
}

/**
 * Logs out of one portal. The whole client-side page cache is also cleared, so pressing Back
 * after logout asks the server again and lands on the login page.
 */
export async function logout(portal: Portal): Promise<void> {
  const s = await getSession(portal);
  if (s.id) void audit({ event: "auth.logout", actor: { role: portal, id: s.id }, ip: await clientIp() });
  await destroySession(portal);
  try {
    revalidatePath("/", "layout");
  } catch {
    /* outside a Server Action (nothing cached to clear) */
  }
}

export type ResetRequestResult = { ok: true } | { ok: false; minutes: number };

/**
 * Password reset step 1. Answers the same way whether or not the account exists and
 * mails a link valid for the "password_reset_link_minutes" setting. Limited per address and per
 * e-mail; a blocked request returns the minutes to wait, for every e-mail alike.
 */
export async function requestPasswordReset(portal: Portal, emailRaw: string, locale: "ar" | "en"): Promise<ResetRequestResult> {
  const email = emailRaw.trim().toLowerCase();
  const ip = await clientIp();
  const byIp = await takeRate("forgot", await ipKey());
  const byEmail = byIp.ok ? await takeRate("forgot", `email:${portal}:${email}`) : byIp;
  if (!byEmail.ok) {
    void audit({ event: "auth.rate_limited", actor: { role: portal, email }, ip, meta: { action: "forgot" } });
    return { ok: false, minutes: byEmail.minutes };
  }
  const t = table(portal);
  const acc = await t.findUnique({ where: { email } });
  if (!acc) return { ok: true };
  const minutes = int(await getSettings(), "password_reset_link_minutes");
  const token = randomToken(32);
  await t.update({ where: { id: acc.id }, data: { resetTokenHash: sha256(token), resetTokenExpiresAt: new Date(Date.now() + minutes * 60_000) } });
  const prefix = portal === "customer" ? "" : `/${portal}`;
  const mail = buildMail("password_reset", locale, { path: `${prefix}/reset-password/${token}`, portal: phrasePair(`mail.portal.${portal}`), minutes });
  await sendMail({ to: email, subject: mail.subject, html: mail.html, text: mail.text, tag: "auth.reset" });
  void audit({ event: "auth.reset_requested", actor: { role: portal, id: acc.id, email }, ip });
  return { ok: true };
}

/** True while a reset link is still usable (lets the reset page check the link when it opens). */
export async function resetTokenValid(portal: Portal, token: string): Promise<boolean> {
  if (!token || token.length > 200) return false;
  const acc = await table(portal).findFirst({ where: { resetTokenHash: sha256(token), resetTokenExpiresAt: { gt: new Date() } } });
  return !!acc;
}

/** Password reset step 2. The new password hash ends every session opened before. */
export async function resetPassword(portal: Portal, token: string, newPassword: string): Promise<boolean> {
  const hash = sha256(token);
  const t = table(portal);
  const acc = await t.findFirst({ where: { resetTokenHash: hash, resetTokenExpiresAt: { gt: new Date() } } });
  if (!acc) return false;
  await t.update({ where: { id: acc.id }, data: { passwordHash: await hashPassword(newPassword), resetTokenHash: null, resetTokenExpiresAt: null, failedLoginAttempts: 0, lockedUntil: null } });
  void audit({ event: "auth.password_reset", actor: { role: portal, id: acc.id, email: acc.email }, ip: await clientIp() });
  // security notice to the account owner; a failed e-mail never breaks the reset
  try {
    const mail = buildMail("password_changed", acc.preferredLanguage, { name: acc.firstName, portal: phrasePair(`mail.portal.${portal}`), path: LOGIN_PATH[portal] });
    await sendMail({ to: acc.email, subject: mail.subject, html: mail.html, text: mail.text, tag: "auth.password_changed" });
  } catch {
    // the password is already changed
  }
  return true;
}

// ---------------------------------------------------------------- current account helpers

/**
 * Loads the account of a portal session and checks that the session still counts: account not
 * suspended, password unchanged since login, and not older than its lifetime (session-rules.ts).
 * Otherwise the cookie is removed (when the context allows it) and null is returned.
 */
async function sessionAccount<T extends { passwordHash: string; accountStatus: string }>(portal: Portal, load: (id: number) => Promise<T | null>): Promise<T | null> {
  const s = await getSession(portal);
  if (!s.id) return null;
  const acc = await load(s.id);
  if (!acc || !sessionStillValid(s, acc)) {
    await safeDestroy(portal);
    return null;
  }
  return acc;
}

export async function currentCustomer() {
  return sessionAccount("customer", (id) => prisma.customer.findUnique({ where: { id } }));
}

export async function currentCook() {
  return sessionAccount("cook", async (id) => {
    const c = await prisma.homeCook.findUnique({ where: { id }, include: { city: true } });
    if (!c) return null;
    // suspended cooks stay logged in only during their grace; `graceUntil` is the last day of service
    const grace = c.accountStatus === "suspended" ? await cookGrace(id) : NO_GRACE;
    return { ...c, inGrace: grace.inGrace, graceUntil: grace.until };
  });
}

export async function currentDriver() {
  return sessionAccount("driver", (id) => prisma.driver.findUnique({ where: { id } }));
}

export async function currentAdmin() {
  return sessionAccount("admin", (id) => prisma.admin.findUnique({ where: { id } }));
}

async function safeDestroy(portal: Portal) {
  try {
    await destroySession(portal);
  } catch {
    /* read-only context (server component): the cookie stays but the account is treated as logged out */
  }
}

/**
 * Sends the visitor to the portal's login page. The return path is `next` or,
 * when none is given, the page the request came from (x-pathname from the middleware, which a
 * Server Action posts to as well). When the browser still had this portal's cookie the session
 * has ended (time, password change, suspension), so the login page explains it (?expired=1).
 */
async function toLogin(portal: Portal, next: string | undefined, hadCookie: boolean): Promise<never> {
  let back = next ?? "";
  if (!back) {
    try {
      back = (await headers()).get("x-pathname") ?? "";
    } catch {
      back = "";
    }
  }
  const params = new URLSearchParams();
  const safe = safeLocalPath(back, "");
  if (safe && !safe.startsWith(LOGIN_PATH[portal])) params.set("next", safe);
  if (hadCookie) params.set("expired", "1");
  const q = params.toString();
  redirect(`${LOGIN_PATH[portal]}${q ? `?${q}` : ""}`);
}

/** Redirects to the portal's login page when nobody is logged in. `next` is where to come back to. */
export async function requireCustomer(next?: string) {
  const had = await hasSessionCookie("customer");
  const c = await currentCustomer();
  if (!c) return toLogin("customer", next, had);
  return c;
}
export async function requireCook(next?: string) {
  const had = await hasSessionCookie("cook");
  const c = await currentCook();
  if (!c) return toLogin("cook", next, had);
  return c;
}
/** Cook that is approved (pending or rejected cooks are sent to /cook/pending). */
export async function requireApprovedCook(next?: string) {
  const c = await requireCook(next);
  if (c.approvalStatus !== "approved") redirect("/cook/pending");
  return c;
}
export async function requireDriver(next?: string) {
  const had = await hasSessionCookie("driver");
  const d = await currentDriver();
  if (!d) return toLogin("driver", next, had);
  return d;
}
export async function requireApprovedDriver(next?: string) {
  const d = await requireDriver(next);
  if (d.approvalStatus !== "approved") redirect("/driver/pending");
  return d;
}
export async function requireAdmin(next?: string) {
  const had = await hasSessionCookie("admin");
  const a = await currentAdmin();
  if (!a) return toLogin("admin", next, had);
  return a;
}

/** Login page address for a portal with a return path and the "session ended" notice (CSV routes). */
export function loginUrl(portal: Portal, next: string, expired: boolean): string {
  const params = new URLSearchParams();
  const safe = safeLocalPath(next, "");
  if (safe) params.set("next", safe);
  if (expired) params.set("expired", "1");
  const q = params.toString();
  return `${LOGIN_PATH[portal]}${q ? `?${q}` : ""}`;
}

/** Same rule as safeLocalPath (src/lib/url.ts); kept for the pages that import this name. */
export function safeNextPath(v: string | null | undefined, fallback: string): string {
  return safeLocalPath(v, fallback);
}
