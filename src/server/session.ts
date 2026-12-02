// Sessions: one encrypted, signed, HTTP-only cookie per portal, so the four
// account types can be open in the same browser at once.
// - "Remember me" ticked: a 30-day cookie. Not ticked: a browser-session cookie that ends when the
//   browser closes; the server also refuses it after one day (session-rules.ts).
// - The session keeps a short fingerprint of the password hash: after a
//   password change or reset every older session of that account stops working.
import { getIronSession, unsealData, type IronSession, type SessionOptions } from "iron-session";
import { cookies } from "next/headers";
import { prisma } from "./db";
import { secureCookies } from "./env";
import { passwordFingerprint, REMEMBER_DAYS, type StoredSession } from "./session-rules";
import { cookGrace } from "./services/suspension";

export type Portal = "customer" | "cook" | "driver" | "admin";
export const PORTALS: Portal[] = ["customer", "cook", "driver", "admin"];

export type SessionData = StoredSession;

export const COOKIE_NAME: Record<Portal, string> = {
  customer: "hb_customer",
  cook: "hb_cook",
  driver: "hb_driver",
  admin: "hb_admin",
};

const DAY = 60 * 60 * 24;

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET must be set (32+ characters). Run `npm run dev` once or `npx tsx scripts/ensure-env.ts`.");
  return s;
}

export function sessionOptions(portal: Portal, remember = false): SessionOptions {
  return {
    password: secret(),
    cookieName: COOKIE_NAME[portal],
    ttl: remember ? REMEMBER_DAYS * DAY : 0,
    cookieOptions: {
      httpOnly: true,
      sameSite: "lax",
      secure: secureCookies(),
      path: "/",
      // maxAge present but undefined = a browser-session cookie (iron-session then seals with ttl 0)
      ...(remember ? {} : { maxAge: undefined }),
    },
  };
}

/** Session of one portal in a Server Component, Server Action or Route Handler. */
export async function getSession(portal: Portal, remember = false): Promise<IronSession<SessionData>> {
  return getIronSession<SessionData>(await cookies(), sessionOptions(portal, remember));
}

export async function sessionId(portal: Portal): Promise<number | null> {
  const s = await getSession(portal);
  return s.id ?? null;
}

/** True when the browser sent this portal's cookie (used to tell "session ended" from "never logged in"). */
export async function hasSessionCookie(portal: Portal): Promise<boolean> {
  try {
    return !!(await cookies()).get(COOKIE_NAME[portal])?.value;
  } catch {
    return false;
  }
}

/** Login columns of an account, for the session checks. */
export async function sessionAccountRow(portal: Portal, id: number): Promise<{ passwordHash: string; accountStatus: "active" | "suspended"; inGrace?: boolean } | null> {
  const select = { passwordHash: true, accountStatus: true } as const;
  switch (portal) {
    case "customer":
      return prisma.customer.findUnique({ where: { id }, select });
    case "cook": {
      // a suspended cook keeps the session while active package holders are still served
      const row = await prisma.homeCook.findUnique({ where: { id }, select });
      if (!row || row.accountStatus !== "suspended") return row;
      return { ...row, inGrace: (await cookGrace(id)).inGrace };
    }
    case "driver":
      return prisma.driver.findUnique({ where: { id }, select });
    case "admin":
      return prisma.admin.findUnique({ where: { id }, select });
  }
}

/** Logs an account in: writes the cookie. Call from a Server Action or Route Handler only. */
export async function createSession(portal: Portal, id: number, remember: boolean): Promise<void> {
  const row = await sessionAccountRow(portal, id);
  const s = await getSession(portal, remember);
  s.id = id;
  s.remember = remember;
  s.loggedInAt = Date.now();
  s.pw = row ? passwordFingerprint(row.passwordHash) : undefined;
  await s.save();
}

/**
 * After the account owner changes the password, the session that made the change is saved again
 * with the new fingerprint, so only the other (older) sessions end. Server Action context only.
 */
export async function renewSessionFingerprint(portal: Portal, id: number): Promise<void> {
  const s = await getSession(portal);
  if (s.id !== id) return;
  const row = await sessionAccountRow(portal, id);
  if (!row) return;
  s.updateConfig(sessionOptions(portal, !!s.remember));
  s.pw = passwordFingerprint(row.passwordHash);
  await s.save();
}

export async function destroySession(portal: Portal): Promise<void> {
  const s = await getSession(portal);
  s.destroy();
}

/** Reads a portal session from a raw Cookie header (used by the WebSocket upgrade handler). */
export async function readSessionFromCookieHeader(portal: Portal, cookieHeader: string | undefined): Promise<SessionData | null> {
  if (!cookieHeader) return null;
  const name = COOKIE_NAME[portal];
  const part = cookieHeader
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(name + "="));
  if (!part) return null;
  const value = decodeURIComponent(part.slice(name.length + 1));
  try {
    const data = await unsealData<SessionData>(value, { password: secret(), ttl: REMEMBER_DAYS * DAY });
    return data && typeof data.id === "number" ? data : null;
  } catch {
    return null;
  }
}
