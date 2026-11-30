// Language switch.
// POST {locale} (JSON, from the LangSwitch button): sets the hb_lang cookie and, for every portal
//   logged in in this browser, the account's preferred language; answers JSON. The page then
//   refreshes in place, so typed input stays and no history entry is added.
// POST locale=..&next=.. (plain form, no JavaScript): the same, then a 303 to `next`.
// GET ?locale=..&next=.. (old links, no JavaScript): only the cookie, never the database,
//   then a 303 to `next`. Every redirect has a relative Location.
import { NextResponse, type NextRequest } from "next/server";
import { isLocale, LOCALE_COOKIE, type Locale } from "@/i18n/config";
import { prisma } from "@/server/db";
import { currentAdmin, currentCook, currentCustomer, currentDriver } from "@/server/auth";
import { localRedirect, safeLocalPath } from "@/server/url";

const YEAR = 60 * 60 * 24 * 365;

async function saveForAccounts(locale: Locale): Promise<void> {
  const updates: Promise<unknown>[] = [];
  // only sessions that are still valid (a session ended by a password change does not count)
  const [c, k, d, a] = await Promise.all([currentCustomer(), currentCook(), currentDriver(), currentAdmin()]);
  if (c) updates.push(prisma.customer.update({ where: { id: c.id }, data: { preferredLanguage: locale } }).catch(() => null));
  if (k) updates.push(prisma.homeCook.update({ where: { id: k.id }, data: { preferredLanguage: locale } }).catch(() => null));
  if (d) updates.push(prisma.driver.update({ where: { id: d.id }, data: { preferredLanguage: locale } }).catch(() => null));
  if (a) updates.push(prisma.admin.update({ where: { id: a.id }, data: { preferredLanguage: locale } }).catch(() => null));
  await Promise.all(updates);
}

function withCookie(res: NextResponse, locale: Locale): NextResponse {
  res.cookies.set(LOCALE_COOKIE, locale, { path: "/", maxAge: YEAR, sameSite: "lax" });
  return res;
}

export async function GET(req: NextRequest) {
  const locale = req.nextUrl.searchParams.get("locale");
  const next = safeLocalPath(req.nextUrl.searchParams.get("next"), "/");
  if (!isLocale(locale)) return localRedirect(next);
  return withCookie(localRedirect(next), locale);
}

export async function POST(req: NextRequest) {
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const body = (await req.json().catch(() => ({}))) as { locale?: string };
    if (!isLocale(body.locale)) return NextResponse.json({ ok: false }, { status: 400 });
    await saveForAccounts(body.locale);
    return withCookie(NextResponse.json({ ok: true }), body.locale);
  }
  const form = await req.formData().catch(() => null);
  const locale = form?.get("locale");
  const nextRaw = form?.get("next");
  const next = safeLocalPath(typeof nextRaw === "string" ? nextRaw : null, "/");
  if (!isLocale(locale)) return localRedirect(next);
  await saveForAccounts(locale);
  return withCookie(localRedirect(next), locale);
}
