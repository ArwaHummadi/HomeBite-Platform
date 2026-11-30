// Server-side i18n: the locale comes from the hb_lang cookie (set by the language switcher or at
// login from the account's preferred_language), falling back to DEFAULT_LOCALE.
import { cookies } from "next/headers";
import { defaultLocale, isLocale, LOCALE_COOKIE, translate, type Locale, type Messages, type TFunction } from "./config";
import { common } from "./messages/common";

export async function getLocale(): Promise<Locale> {
  try {
    const c = (await cookies()).get(LOCALE_COOKIE)?.value;
    return isLocale(c) ? c : defaultLocale();
  } catch {
    return defaultLocale();
  }
}

/**
 * Translator for a server component or action. `extra` is the portal's own message table
 * (src/i18n/messages/<portal>.ts); common messages are always included.
 */
export async function getT(...extra: Messages[]): Promise<{ t: TFunction; locale: Locale; messages: Messages }> {
  const locale = await getLocale();
  const messages = Object.assign({}, common, ...extra) as Messages;
  return { t: (key, vars) => translate(messages, locale, key, vars), locale, messages };
}

export function tFor(locale: Locale, ...extra: Messages[]): TFunction {
  const messages = Object.assign({}, common, ...extra) as Messages;
  return (key, vars) => translate(messages, locale, key, vars);
}

/** Only the current language of a message table, for passing to client components. */
export function pickLocale(messages: Messages, locale: Locale): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(messages)) out[k] = v[locale];
  return out;
}
