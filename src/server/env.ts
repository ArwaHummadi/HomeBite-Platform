// Environment of the running platform. APP_ENV says what the platform is allowed to do:
//   development  a developer's machine (npm run dev): testing tools on, simulated providers allowed
//   test         the demo site (Railway): production build, testing tools on, warnings at start
//   production   a real launch: no testing tools, real providers required, unsafe settings refused
// NODE_ENV only says how Next.js runs (development server or production build); no platform rule
// reads it. This module only reads environment variables, so it is safe in Next.js server code,
// in the worker and in the unit tests. The startup check runs from src/server/boot.ts.

export type AppEnv = "development" | "test" | "production";
export const APP_ENVS: readonly AppEnv[] = ["development", "test", "production"];

type Env = Record<string, string | undefined>;

export function isAppEnv(v: unknown): v is AppEnv {
  return v === "development" || v === "test" || v === "production";
}

/**
 * Resolves APP_ENV. When it is not set:
 * - a production build (NODE_ENV=production) is "production", or "test" when the old DEV_TOOLS=1
 *   flag is still set (deprecated alias kept so the current Railway variables keep working);
 * - anything else is "development".
 * An unknown value is treated as "production" (the strictest rules) and the startup check stops.
 */
export function resolveAppEnv(env: Env = process.env): AppEnv {
  const raw = (env.APP_ENV ?? "").trim().toLowerCase();
  if (isAppEnv(raw)) return raw;
  if (raw) return "production";
  if (env.NODE_ENV === "production") return env.DEV_TOOLS === "1" ? "test" : "production";
  return "development";
}

export function appEnv(): AppEnv {
  return resolveAppEnv(process.env);
}

export function isProduction(): boolean {
  return appEnv() === "production";
}

export function isDevelopment(): boolean {
  return appEnv() === "development";
}

export function isTestEnv(): boolean {
  return appEnv() === "test";
}

/** Testing aids (mail viewer, test card hints, the Test Lab) exist only outside production. */
export function testingToolsEnabled(): boolean {
  return appEnv() !== "production";
}

/** Port of the web process. Railway sets PORT; locally .env sets 3100. */
export function appPort(env: Env = process.env): number {
  const n = Number(env.PORT);
  return Number.isInteger(n) && n > 0 && n < 65536 ? n : 3100;
}

/**
 * Public address of the site without a trailing slash, from APP_URL (checked at start). Without
 * APP_URL (development only) it is http://localhost:<PORT>.
 */
/**
 * APP_URL as set, with the scheme added when it is left out ("homebite.example.com"
 * becomes https://…; a local address such as localhost or 192.168.x gets http://).
 */
export function appUrlSetting(env: Env = process.env): string {
  const raw = (env.APP_URL ?? "").trim();
  if (!raw || /^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) return raw;
  const local = /^(localhost|127\.|10\.|192\.168\.|\[::1\])/i.test(raw);
  return `${local ? "http" : "https"}://${raw}`;
}

export function appBaseUrl(env: Env = process.env): string {
  const raw = appUrlSetting(env);
  if (raw) {
    try {
      const u = new URL(raw);
      return `${u.origin}${u.pathname}`.replace(/\/+$/, "");
    } catch {
      /* invalid: the startup check reports it */
    }
  }
  return `http://localhost:${appPort(env)}`;
}

/** Session cookies carry the Secure flag when the site is served over https (always in production). */
export function secureCookies(env: Env = process.env): boolean {
  const raw = appUrlSetting(env);
  if (raw) return raw.toLowerCase().startsWith("https://");
  return resolveAppEnv(env) === "production";
}

/**
 * The MAIL_PROVIDER setting: "inbox" keeps e-mail in the app, "resend" really sends it, "both" keeps
 * it and sends it, except to the seeded demo accounts. Anything else (and the old "file") is "inbox".
 */
export function mailMode(env: Env = process.env): "inbox" | "resend" | "both" {
  const want = (env.MAIL_PROVIDER ?? "inbox").trim().toLowerCase();
  return want === "resend" || want === "both" ? want : "inbox";
}

/** Mail transport: "resend" sends real e-mail (resend or both, with a key); "inbox" only keeps it in the app. */
export function mailTransport(env: Env = process.env): "resend" | "inbox" {
  return mailMode(env) !== "inbox" && env.RESEND_API_KEY ? "resend" : "inbox";
}

// ---------------------------------------------------------------- startup check

export interface EnvReport {
  appEnv: AppEnv;
  /** problems that stop the process */
  errors: string[];
  /** things to know (what is simulated, deprecated variables) */
  warnings: string[];
}

const MIN_SECRET = 32;

/**
 * The startup safety check. Pure: takes the variables, returns the problems.
 * - Every environment: the database URL and the two secrets must exist (the app cannot work without).
 * - production: refuses weak or shared secrets, a missing or non-https APP_URL, DEV_TOOLS or
 *   TESTLAB_KEY, mail that is not really sent, uploads on the container disk and a development build.
 *   The built-in payment page stays allowed (it is the only payment page).
 * - test: the same points are printed as warnings, with what is simulated.
 */
export function checkEnvironment(env: Env): EnvReport {
  const resolved = resolveAppEnv(env);
  const prod = resolved === "production";
  const test = resolved === "test";
  const errors: string[] = [];
  const warnings: string[] = [];
  const strict = (msg: string) => (prod ? errors : warnings).push(msg);

  const rawEnv = (env.APP_ENV ?? "").trim();
  if (rawEnv && !isAppEnv(rawEnv.toLowerCase())) errors.push(`APP_ENV="${rawEnv}" is not valid. Use development, test or production.`);
  if (!rawEnv) {
    if (env.NODE_ENV === "production" && env.DEV_TOOLS === "1") warnings.push("APP_ENV is not set, so DEV_TOOLS=1 is read as APP_ENV=test. Set APP_ENV=test and remove DEV_TOOLS.");
    else if (env.NODE_ENV === "production") warnings.push("APP_ENV is not set and this is a production build, so the production rules apply. Set APP_ENV=test for the demo site.");
  }
  if (env.DEV_TOOLS && !prod && !(env.DEV_TOOLS === "1" && !rawEnv && env.NODE_ENV === "production")) warnings.push("DEV_TOOLS is no longer used: APP_ENV decides which testing tools exist. The line can be removed.");

  if (!env.DATABASE_URL) errors.push("DATABASE_URL is missing.");

  // secrets: no default value anywhere in the code
  for (const key of ["SESSION_SECRET", "FILE_SIGNING_SECRET"] as const) {
    const v = env[key] ?? "";
    if (!v) errors.push(`${key} is missing. Run \`npm run dev\` once (it creates .env) or set ${MIN_SECRET}+ random characters.`);
    else if (v.length < MIN_SECRET) errors.push(`${key} is too short (${v.length} characters); use ${MIN_SECRET} or more random characters.`);
  }
  if (env.SESSION_SECRET && env.SESSION_SECRET === env.FILE_SIGNING_SECRET) strict("SESSION_SECRET and FILE_SIGNING_SECRET are the same; give each its own random value.");

  // public address
  const url = appUrlSetting(env);
  if (!url) {
    if (prod || test) strict(`APP_URL is missing; e-mail links would point to http://localhost:${appPort(env)}.`);
  } else {
    let parsed: URL | null = null;
    try {
      parsed = new URL(url);
    } catch {
      errors.push(`APP_URL="${url}" is not a valid address (example: https://homebite.example.com).`);
    }
    if (parsed) {
      if (parsed.protocol !== "https:" && (prod || test)) strict(`APP_URL must use https (now ${parsed.protocol}//${parsed.host}).`);
      const railway = (env.RAILWAY_PUBLIC_DOMAIN ?? "").trim().toLowerCase();
      if (railway && parsed.host.toLowerCase() !== railway) warnings.push(`APP_URL (${parsed.host}) differs from the Railway domain (${railway}); e-mail links and the WebSocket check use APP_URL.`);
    }
  }

  const hopsRaw = (env.TRUST_PROXY_HOPS ?? "").trim();
  if (hopsRaw && !/^\d$/.test(hopsRaw)) errors.push(`TRUST_PROXY_HOPS="${hopsRaw}" must be a whole number from 0 to 9.`);
  if (!hopsRaw && (env.RAILWAY_ENVIRONMENT || env.RAILWAY_PUBLIC_DOMAIN)) warnings.push("TRUST_PROXY_HOPS is not set; Railway's one proxy is assumed (1). Set 2 when Cloudflare is also in front.");

  // providers
  const mail = (env.MAIL_PROVIDER ?? "inbox").trim().toLowerCase();
  if (mail === "file") warnings.push("MAIL_PROVIDER=file is now called inbox (same behaviour: the e-mail is kept in the app, not sent).");
  if (mail !== "resend" && mail !== "inbox" && mail !== "both" && mail !== "file") errors.push(`MAIL_PROVIDER="${mail}" is not valid. Use inbox, resend or both.`);
  const sends = mail === "resend" || mail === "both";
  const storage = (env.STORAGE_PROVIDER ?? "local").trim().toLowerCase();
  const r2Ready = !!(env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY && env.R2_BUCKET);
  const payment = (env.PAYMENT_PROVIDER ?? "mock").trim().toLowerCase();

  if (prod) {
    if (env.DEV_TOOLS) errors.push("DEV_TOOLS must not be set in production.");
    if (env.TESTLAB_KEY) errors.push("TESTLAB_KEY must not be set in production: the Test Lab does not exist there.");
    if (env.NODE_ENV !== "production") errors.push("Production needs a production build: run `npm run build`, then `npm start`.");
    if (mail === "both") errors.push("MAIL_PROVIDER must be resend in production; both is for development and test, where the inbox exists.");
    else if (mail !== "resend") errors.push("MAIL_PROVIDER must be resend in production; the inbox only keeps e-mail inside the app.");
    else if (!env.RESEND_API_KEY) errors.push("RESEND_API_KEY is missing.");
    if (mail === "resend" && !(env.MAIL_FROM ?? "").trim()) errors.push("MAIL_FROM is missing; use a sender on a domain verified in Resend.");
    if (storage !== "r2") errors.push("STORAGE_PROVIDER must be r2 in production; files on the container disk are lost on every deploy.");
    else if (!r2Ready) errors.push("R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET are required for r2 storage.");
    if (payment === "moyasar" && !(env.MOYASAR_SECRET_KEY && env.MOYASAR_PUBLISHABLE_KEY)) errors.push("MOYASAR_PUBLISHABLE_KEY and MOYASAR_SECRET_KEY are required for PAYMENT_PROVIDER=moyasar.");
  } else {
    if (sends && !env.RESEND_API_KEY) warnings.push(`MAIL_PROVIDER=${mail} has no RESEND_API_KEY, so e-mail is only kept in the inbox.`);
    if (sends && env.RESEND_API_KEY && !(env.MAIL_FROM ?? "").trim()) warnings.push("MAIL_FROM is not set; Resend only sends from a domain verified there.");
    if (storage === "r2" && !r2Ready) warnings.push("STORAGE_PROVIDER=r2 is missing R2 keys, so uploads stay on the local disk.");
  }

  if (test) {
    if (env.NODE_ENV !== "production") warnings.push("APP_ENV=test should run a production build (`npm run build`, then `npm start`).");
    if (payment !== "moyasar") warnings.push("Payments use the built-in payment page with test cards; no money moves.");
    if (!sends || !env.RESEND_API_KEY) warnings.push("E-mails are not sent; they are kept in the testing tools' inbox.");
    else if (mail === "both") warnings.push("E-mails are kept in the testing tools' inbox and sent by Resend, except to the seeded demo accounts.");
    if (storage !== "r2" || !r2Ready) warnings.push("Uploads are saved on this machine's disk; on Railway they disappear on every redeploy (use STORAGE_PROVIDER=r2).");
  }

  return { appEnv: resolved, errors, warnings };
}
