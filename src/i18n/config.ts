// Interface languages (D2 NFR 4): Arabic by default with a full English version.
export type Locale = "ar" | "en";
export const LOCALES: Locale[] = ["ar", "en"];
export const LOCALE_COOKIE = "hb_lang";

export function isLocale(v: unknown): v is Locale {
  return v === "ar" || v === "en";
}

export function defaultLocale(): Locale {
  const d = process.env.DEFAULT_LOCALE;
  return isLocale(d) ? d : "ar";
}

export function dirOf(locale: Locale): "rtl" | "ltr" {
  return locale === "ar" ? "rtl" : "ltr";
}

/** A message: both languages always together, so no key can miss a translation. */
export type Msg = { ar: string; en: string };
export type Messages = Record<string, Msg>;

export function defineMessages<T extends Messages>(m: T): T {
  return m;
}

/** Looks a key up and replaces {var} placeholders. Missing key: the key itself (visible in dev). */
export function translate(messages: Messages, locale: Locale, key: string, vars?: Record<string, string | number>): string {
  const m = messages[key];
  let s = m ? m[locale] : key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

export type TFunction = (key: string, vars?: Record<string, string | number>) => string;
