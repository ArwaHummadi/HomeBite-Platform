"use client";
// Client-side i18n. A portal layout renders <I18nProvider locale messages> with the current
// language's strings (server: pickLocale(messages, locale)); client components call useT().
import { createContext, useContext, type ReactNode } from "react";
import type { Locale, TFunction } from "./config";

interface Ctx {
  locale: Locale;
  dir: "rtl" | "ltr";
  messages: Record<string, string>;
}

const I18nContext = createContext<Ctx>({ locale: "ar", dir: "rtl", messages: {} });

export function I18nProvider({ locale, messages, children }: { locale: Locale; messages: Record<string, string>; children: ReactNode }) {
  return <I18nContext.Provider value={{ locale, dir: locale === "ar" ? "rtl" : "ltr", messages }}>{children}</I18nContext.Provider>;
}

export function useLocale(): Locale {
  return useContext(I18nContext).locale;
}

export function useT(): TFunction {
  const { messages } = useContext(I18nContext);
  return (key, vars) => {
    let s = messages[key] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
    return s;
  };
}
