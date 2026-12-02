// Driver portal layout: i18n provider only (see cook/layout.tsx).
import type { ReactNode } from "react";
import { I18nProvider } from "@/i18n/client";
import NoticeProvider from "@/components/Notice";
import { getLocale, pickLocale } from "@/i18n/server";
import { common } from "@/i18n/messages/common";
import { driverMessages } from "@/i18n/messages/driver";

export default async function DriverLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  return (
    <I18nProvider locale={locale} messages={pickLocale({ ...common, ...driverMessages }, locale)}>
      <NoticeProvider placement="phone">{children}</NoticeProvider>
    </I18nProvider>
  );
}
