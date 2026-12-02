// Server guard of the Test Lab. The UI is
// never the guard: every page under /testlab and every /api/testlab/* route asks labAccess() first.
// In production the answer is "not_found" before any cookie is read, so the lab simply does not
// exist there. In test the passcode TESTLAB_KEY is typed once and kept in the sealed, signed,
// httpOnly cookie hb_lab (SameSite=Strict, LAB_COOKIE_HOURS).
import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { sealData, unsealData } from "iron-session";
import { appEnv, secureCookies } from "@/server/env";
import { decideLabAccess, keyFingerprint, LAB_COOKIE, LAB_COOKIE_HOURS, labCookieValid, labKeyRequired, type LabAccess, type LabCookie } from "./access";

/** The configured passcode (empty when not set). */
export function labKey(): string {
  return (process.env.TESTLAB_KEY ?? "").trim();
}

/** Password of the sealed cookie: derived from SESSION_SECRET, so it differs from the portal cookies' own. */
function cookiePassword(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET must be set (32+ characters).");
  return createHash("sha256").update(`hb-testlab-cookie:${s}`).digest("hex");
}

const TTL_SECONDS = LAB_COOKIE_HOURS * 3600;

/** True when the browser holds a valid unlock for the current key. Any problem counts as locked. */
async function hasValidUnlock(key: string): Promise<boolean> {
  try {
    const raw = (await cookies()).get(LAB_COOKIE)?.value;
    if (!raw) return false;
    const data = await unsealData<LabCookie>(raw, { password: cookiePassword(), ttl: TTL_SECONDS });
    return labCookieValid(data, key, Date.now());
  } catch {
    return false;
  }
}

/** What the current request may do with the Test Lab. */
export async function labAccess(): Promise<LabAccess> {
  const env = appEnv();
  if (env === "production") return "not_found"; // decided before touching the request
  const key = labKey();
  const unlocked = labKeyRequired(env, key) && key ? await hasValidUnlock(key) : false;
  return decideLabAccess({ env, key, unlocked });
}

/** Writes the unlock cookie (Route Handler context only). */
export async function writeLabCookie(): Promise<void> {
  const value = await sealData({ v: 1, kf: keyFingerprint(labKey()), at: Date.now() } satisfies LabCookie, { password: cookiePassword(), ttl: TTL_SECONDS });
  (await cookies()).set(LAB_COOKIE, value, { httpOnly: true, sameSite: "strict", secure: secureCookies(), path: "/", maxAge: TTL_SECONDS });
}

/** Removes the unlock cookie ("Lock" button). */
export async function clearLabCookie(): Promise<void> {
  (await cookies()).set(LAB_COOKIE, "", { httpOnly: true, sameSite: "strict", secure: secureCookies(), path: "/", maxAge: 0 });
}
