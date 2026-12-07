// APP_ENV and the startup safety check.
import { describe, expect, it } from "vitest";
import { appBaseUrl, appPort, checkEnvironment, mailMode, mailTransport, resolveAppEnv, secureCookies } from "@/server/env";
import { isSeedAddress } from "@/server/providers/mail/seed-address";
import { ADMIN, COOKS, CUSTOMERS, DRIVERS, PENDING_COOK } from "../../prisma/seed/data";

const SECRET_A = "a".repeat(64);
const SECRET_B = "b".repeat(64);

const devEnv = { DATABASE_URL: "postgresql://x", SESSION_SECRET: SECRET_A, FILE_SIGNING_SECRET: SECRET_B, APP_ENV: "development" };

const prodEnv = {
  APP_ENV: "production",
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://x",
  SESSION_SECRET: SECRET_A,
  FILE_SIGNING_SECRET: SECRET_B,
  APP_URL: "https://homebite.example.com",
  MAIL_PROVIDER: "resend",
  RESEND_API_KEY: "re_123",
  MAIL_FROM: "HomeBite <no-reply@example.com>",
  STORAGE_PROVIDER: "r2",
  R2_ACCOUNT_ID: "acc",
  R2_ACCESS_KEY_ID: "key",
  R2_SECRET_ACCESS_KEY: "secret",
  R2_BUCKET: "bucket",
  PAYMENT_PROVIDER: "mock",
};

describe("resolveAppEnv", () => {
  it("reads the three values, case-insensitive", () => {
    expect(resolveAppEnv({ APP_ENV: "development" })).toBe("development");
    expect(resolveAppEnv({ APP_ENV: "Test" })).toBe("test");
    expect(resolveAppEnv({ APP_ENV: " production " })).toBe("production");
  });

  it("falls back on NODE_ENV and the old DEV_TOOLS flag", () => {
    expect(resolveAppEnv({})).toBe("development");
    expect(resolveAppEnv({ NODE_ENV: "development", DEV_TOOLS: "1" })).toBe("development");
    expect(resolveAppEnv({ NODE_ENV: "production" })).toBe("production");
    expect(resolveAppEnv({ NODE_ENV: "production", DEV_TOOLS: "1" })).toBe("test");
    expect(resolveAppEnv({ NODE_ENV: "test" })).toBe("development");
  });

  it("treats an unknown value as production (the strictest)", () => {
    expect(resolveAppEnv({ APP_ENV: "staging" })).toBe("production");
  });
});

describe("addresses and cookies", () => {
  it("builds the public address from APP_URL without the trailing slash", () => {
    expect(appBaseUrl({ APP_URL: "https://homebite.example.com/" })).toBe("https://homebite.example.com");
    expect(appBaseUrl({ APP_URL: "http://192.168.1.20:3100" })).toBe("http://192.168.1.20:3100");
  });

  it("defaults to localhost on PORT (3100) without APP_URL", () => {
    expect(appBaseUrl({})).toBe("http://localhost:3100");
    expect(appBaseUrl({ PORT: "4000" })).toBe("http://localhost:4000");
    expect(appBaseUrl({ APP_URL: "not a url", PORT: "3200" })).toBe("http://localhost:3200");
    expect(appPort({ PORT: "abc" })).toBe(3100);
  });

  it("uses Secure cookies on https, and always in production", () => {
    expect(secureCookies({ APP_URL: "https://x.example" })).toBe(true);
    expect(secureCookies({ APP_URL: "http://localhost:3100" })).toBe(false);
    expect(secureCookies({ APP_ENV: "production" })).toBe(true);
    expect(secureCookies({ APP_ENV: "development" })).toBe(false);
  });

  it("sends real mail only with resend and a key", () => {
    expect(mailTransport({})).toBe("inbox");
    expect(mailTransport({ MAIL_PROVIDER: "file" })).toBe("inbox");
    expect(mailTransport({ MAIL_PROVIDER: "resend" })).toBe("inbox");
    expect(mailTransport({ MAIL_PROVIDER: "resend", RESEND_API_KEY: "k" })).toBe("resend");
    expect(mailTransport({ MAIL_PROVIDER: "both" })).toBe("inbox");
    expect(mailTransport({ MAIL_PROVIDER: "both", RESEND_API_KEY: "k" })).toBe("resend");
  });

  it("reads MAIL_PROVIDER as inbox, resend or both", () => {
    expect(mailMode({})).toBe("inbox");
    expect(mailMode({ MAIL_PROVIDER: "file" })).toBe("inbox");
    expect(mailMode({ MAIL_PROVIDER: "Resend" })).toBe("resend");
    expect(mailMode({ MAIL_PROVIDER: " both " })).toBe("both");
  });

  it("knows the seeded demo addresses", () => {
    const seeded = [ADMIN.email, PENDING_COOK.email, ...COOKS.map((c) => c.email), ...CUSTOMERS.map((c) => c.email), ...DRIVERS.map((d) => d.email)];
    for (const address of seeded) expect(isSeedAddress(address)).toBe(true);
    expect(isSeedAddress(" Ahmed.Alqahtani@Mail.com ")).toBe(true);
    expect(isSeedAddress("someone@gmail.com")).toBe(false);
    expect(isSeedAddress("support@homebite.sa")).toBe(false);
  });
});

describe("checkEnvironment", () => {
  it("accepts a complete production setup, including the built-in payment page", () => {
    const r = checkEnvironment(prodEnv);
    expect(r.appEnv).toBe("production");
    expect(r.errors).toEqual([]);
  });

  it("refuses unsafe production settings", () => {
    const bad = (extra: Record<string, string | undefined>) => checkEnvironment({ ...prodEnv, ...extra }).errors;
    expect(bad({ SESSION_SECRET: undefined })).toHaveLength(1);
    expect(bad({ FILE_SIGNING_SECRET: "short" })).toHaveLength(1);
    expect(bad({ FILE_SIGNING_SECRET: SECRET_A })).toHaveLength(1); // same as the session secret
    expect(bad({ APP_URL: undefined })).toHaveLength(1);
    expect(bad({ APP_URL: "http://homebite.example.com" })).toHaveLength(1);
    expect(bad({ DEV_TOOLS: "1" })).toHaveLength(1);
    expect(bad({ TESTLAB_KEY: "abc" })).toHaveLength(1);
    expect(bad({ NODE_ENV: "development" })).toHaveLength(1);
    expect(bad({ MAIL_PROVIDER: "inbox" })).toHaveLength(1);
    expect(bad({ MAIL_PROVIDER: "both" })).toHaveLength(1);
    expect(bad({ RESEND_API_KEY: undefined })).toHaveLength(1);
    expect(bad({ STORAGE_PROVIDER: "local" })).toHaveLength(1);
    expect(bad({ R2_BUCKET: undefined })).toHaveLength(1);
    expect(bad({ PAYMENT_PROVIDER: "moyasar" })).toHaveLength(1);
  });

  it("only warns in test, and names what is simulated", () => {
    const r = checkEnvironment({ ...devEnv, APP_ENV: "test", NODE_ENV: "production", APP_URL: "http://localhost:3100" });
    expect(r.errors).toEqual([]);
    expect(r.warnings.some((w) => w.includes("https"))).toBe(true);
    expect(r.warnings.some((w) => w.includes("payment page"))).toBe(true);
    expect(r.warnings.some((w) => w.includes("inbox"))).toBe(true);
    expect(r.warnings.some((w) => w.includes("disk"))).toBe(true);
  });

  it("accepts both outside production and says what it does", () => {
    const r = checkEnvironment({ ...devEnv, APP_ENV: "test", NODE_ENV: "production", APP_URL: "https://demo.example.com", MAIL_PROVIDER: "both", RESEND_API_KEY: "re_123", MAIL_FROM: "HomeBite <no-reply@example.com>" });
    expect(r.errors).toEqual([]);
    expect(r.warnings.some((w) => w.includes("except to the seeded demo accounts"))).toBe(true);
    expect(r.warnings.some((w) => w.includes("not sent"))).toBe(false);
  });

  it("stops every environment without the database or the secrets", () => {
    expect(checkEnvironment({ APP_ENV: "development" }).errors).toHaveLength(3);
    expect(checkEnvironment({ ...devEnv, APP_ENV: "test", NODE_ENV: "production", SESSION_SECRET: "x" }).errors).toHaveLength(1);
  });

  it("keeps development quiet with the defaults", () => {
    expect(checkEnvironment({ ...devEnv, APP_URL: "http://localhost:3100" })).toEqual({ appEnv: "development", errors: [], warnings: [] });
  });

  it("reports an invalid APP_ENV, MAIL_PROVIDER, APP_URL or TRUST_PROXY_HOPS", () => {
    expect(checkEnvironment({ ...devEnv, APP_ENV: "staging" }).errors.some((e) => e.includes("APP_ENV"))).toBe(true);
    expect(checkEnvironment({ ...devEnv, MAIL_PROVIDER: "smtp" }).errors).toHaveLength(1);
    expect(checkEnvironment({ ...devEnv, APP_URL: "https://bad host" }).errors).toHaveLength(1);
    // an address without the scheme is accepted (the old Railway variable): https:// is added
    expect(checkEnvironment({ ...devEnv, APP_ENV: "test", NODE_ENV: "production", APP_URL: "demo.up.railway.app" }).errors).toEqual([]);
    expect(appBaseUrl({ APP_URL: "demo.up.railway.app" })).toBe("https://demo.up.railway.app");
    expect(appBaseUrl({ APP_URL: "localhost:3100" })).toBe("http://localhost:3100");
    expect(checkEnvironment({ ...devEnv, TRUST_PROXY_HOPS: "x" }).errors).toHaveLength(1);
  });

  it("reads the old Railway variables as test, with a warning to rename them", () => {
    const r = checkEnvironment({ ...devEnv, APP_ENV: undefined, NODE_ENV: "production", DEV_TOOLS: "1", APP_URL: "https://demo.example.com" });
    expect(r.appEnv).toBe("test");
    expect(r.errors).toEqual([]);
    expect(r.warnings.some((w) => w.includes("APP_ENV=test"))).toBe(true);
  });
});
