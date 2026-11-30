// Customer portal layout: the i18n provider and the notices. No login is required here, visitors
// browse and are asked to log in at checkout.
// The desktop top bar (shown only on a wide screen, see CustomerTopNav) and the
// trail of visited pages that the back arrow reads. The layout stays mounted while the pages change,
// so the bar does not flicker; the pages refresh its counters through PhoneShell.
import { Suspense, type ReactNode } from "react";
import { I18nProvider } from "@/i18n/client";
import NoticeProvider from "@/components/Notice";
import { getLocale, pickLocale } from "@/i18n/server";
import { common } from "@/i18n/messages/common";
import { customerMessages } from "@/i18n/messages/customer";
import CartSync from "@/components/customer/CartSync";
import { hasUnreadNotifications, unreadChatsFor } from "@/components/customer/shell";
import { NavTrail } from "@/components/nav/BackButton";
import CustomerTopNav from "@/components/nav/CustomerTopNav";
import { displayName } from "@/domain/names";
import { currentCustomer } from "@/server/auth";

export default async function CustomerLayout({ children }: { children: ReactNode }) {
  const [locale, me] = await Promise.all([getLocale(), currentCustomer()]);
  const [unreadNotifications, unreadChats] = me ? await Promise.all([hasUnreadNotifications(me.id), unreadChatsFor(me.id)]) : [false, 0];
  return (
    <I18nProvider locale={locale} messages={pickLocale({ ...common, ...customerMessages }, locale)}>
      <NoticeProvider placement="phone">
        <CartSync owner={me ? String(me.id) : "guest"} />
        <Suspense fallback={null}>
          <NavTrail />
          <CustomerTopNav loggedIn={!!me} name={me ? displayName(me) : ""} unreadNotifications={unreadNotifications} unreadChats={unreadChats} />
        </Suspense>
        <div className="portal-cust">{children}</div>
      </NoticeProvider>
    </I18nProvider>
  );
}
