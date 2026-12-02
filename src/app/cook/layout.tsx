// Home cook portal layout: i18n provider. Pages decide themselves whether a login or an approved
// account is required (requireCook / requireApprovedCook), so the auth pages can live here too.
import type { ReactNode } from "react";
import { I18nProvider } from "@/i18n/client";
import NoticeProvider from "@/components/Notice";
import { getLocale, pickLocale } from "@/i18n/server";
import { common } from "@/i18n/messages/common";
import { cookMessages } from "@/i18n/messages/cook";

export default async function CookLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  return (
    <I18nProvider locale={locale} messages={pickLocale({ ...common, ...cookMessages }, locale)}>
      <NoticeProvider placement="desk">{children}</NoticeProvider>
    </I18nProvider>
  );
}
