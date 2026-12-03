// Administrator portal layout: i18n provider only (pages call requireAdmin themselves).
import type { ReactNode } from "react";
import { I18nProvider } from "@/i18n/client";
import NoticeProvider from "@/components/Notice";
import { getLocale, pickLocale } from "@/i18n/server";
import { common } from "@/i18n/messages/common";
import { adminMessages } from "@/i18n/messages/admin";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  return (
    <I18nProvider locale={locale} messages={pickLocale({ ...common, ...adminMessages }, locale)}>
      <NoticeProvider placement="desk">{children}</NoticeProvider>
    </I18nProvider>
  );
}
