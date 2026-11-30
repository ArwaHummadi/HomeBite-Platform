// Rate limits. Every limit is an administrator setting
// (src/domain/settings.ts, group "security"); the counters are kept in the web process memory
// (src/lib/rate-window.ts). Keys combine the action with the client address and, where useful,
// the target (the e-mail of a reset request) or the account (chat, driver location).
//   login     failed logins per address in the window (successful logins are not counted)
//   forgot    reset requests per address and per e-mail in the window
//   register  registrations per address in the window (counted once the form is valid)
//   chat      messages per account per minute
//   location  driver location points per driver per minute
import { int } from "@/domain/settings";
import { RateWindow, retryMinutes, type RateDecision } from "@/lib/rate-window";
import { audit, clientIp } from "./audit";
import { getSettings } from "./settings";

export type RateAction = "login" | "forgot" | "register" | "chat" | "location";

const MINUTE = 60_000;

const g = globalThis as unknown as { hbRateWindow?: RateWindow };
/** One counter store per process, kept across hot reloads in development. */
export const rateWindow: RateWindow = (g.hbRateWindow ??= new RateWindow());

async function rule(action: RateAction): Promise<{ limit: number; windowMs: number }> {
  const s = await getSettings();
  const windowMs = Math.max(1, int(s, "rate_limit_window_minutes")) * MINUTE;
  switch (action) {
    case "login":
      return { limit: int(s, "rate_limit_login_failures"), windowMs };
    case "forgot":
      return { limit: int(s, "rate_limit_forgot_requests"), windowMs };
    case "register":
      return { limit: int(s, "rate_limit_register_accounts"), windowMs };
    case "chat":
      return { limit: int(s, "rate_limit_chat_messages_per_minute"), windowMs: MINUTE };
    case "location":
      return { limit: int(s, "rate_limit_location_posts_per_minute"), windowMs: MINUTE };
  }
}

export type RateResult = { ok: true } | { ok: false; minutes: number };

function result(d: RateDecision): RateResult {
  return d.ok ? { ok: true } : { ok: false, minutes: retryMinutes(d.retryMs) };
}

/** Counts one request of `action` for `key` and tells whether it may go on. */
export async function takeRate(action: RateAction, key: string): Promise<RateResult> {
  const { limit, windowMs } = await rule(action);
  return result(rateWindow.take(`${action}:${key}`, limit, windowMs, Date.now()));
}

/** Only checks; pair with noteRate() to count failures (used by login). */
export async function checkRate(action: RateAction, key: string): Promise<RateResult> {
  const { limit, windowMs } = await rule(action);
  return result(rateWindow.check(`${action}:${key}`, limit, windowMs, Date.now()));
}

export async function noteRate(action: RateAction, key: string): Promise<void> {
  const { windowMs } = await rule(action);
  rateWindow.hit(`${action}:${key}`, windowMs, Date.now());
}

/** Key part for the client address ("unknown" when the address cannot be read). */
export async function ipKey(): Promise<string> {
  return `ip:${(await clientIp()) ?? "unknown"}`;
}

/** The form answer of a blocked request; the form shows common.error.rateLimited. */
export type RateLimitedState = { error: "rate_limited"; vars: { minutes: number } };

/**
 * Registration guard for the three register handlers: call it once the form is valid, right
 * before the account is created. Returns the form answer when the limit is reached, else null.
 */
export async function registerLimit(portal: "customer" | "cook" | "driver"): Promise<RateLimitedState | null> {
  const r = await takeRate("register", await ipKey());
  if (r.ok) return null;
  void audit({ event: "auth.rate_limited", actor: { role: portal }, ip: await clientIp(), meta: { action: "register" } });
  return { error: "rate_limited", vars: { minutes: r.minutes } };
}

/** Chat guard: false when the sender reached the per-minute limit. */
export async function chatAllowed(role: "customer" | "cook" | "driver", id: number): Promise<boolean> {
  return (await takeRate("chat", `${role}:${id}`)).ok;
}

/** Driver location guard: false when the driver's browser sends points faster than allowed. */
export async function locationAllowed(driverId: number): Promise<boolean> {
  return (await takeRate("location", `driver:${driverId}`)).ok;
}
