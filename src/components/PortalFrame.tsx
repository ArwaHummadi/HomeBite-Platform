"use client";
// Frame of the error and "not found" screens of each portal. The loading screens
// of were removed: with a loading.tsx above a page, Next.js 15.5 left same-page
// updates (a form save, new search params) suspended forever in production builds. The real
// shells (PhoneShell / DeskShell) are rendered by the pages themselves, so these screens draw the same
// frame from the same CSS classes: the phone column with its tab bar (customer, driver) or the desk
// sidebar (cook, admin). Texts come from the portal layout's i18n provider.
import Link from "next/link";
import { startTransition, useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import SideNav from "@/components/SideNav";
import TabBar from "@/components/TabBar";
import { adminNav } from "@/components/nav/adminNav";
import { cookNav } from "@/components/nav/cookNav";
import { customerTabs } from "@/components/nav/customerTabs";
import { driverTabs } from "@/components/nav/driverTabs";
import { isPhonePortal as isPhone, PORTAL_HOME, type PortalName } from "@/components/nav/portals";
import DeskFrame, { DESK_SIDE_ID } from "@/components/nav/DeskFrame";
import { useT } from "@/i18n/client";

export type { PortalName };

export default function PortalFrame({ portal, top, tabs = true, children }: { portal: PortalName; top?: ReactNode; tabs?: boolean; children: ReactNode }) {
  const t = useT();
  if (isPhone(portal)) {
    return (
      <div className="app-phone">
        {top ? <div className="topbar">{top}</div> : null}
        <div className={`pb ${tabs ? "has-tabs" : ""}`.trim()}>{children}</div>
        {tabs ? <TabBar items={portal === "customer" ? customerTabs(t) : driverTabs(t)} /> : null}
      </div>
    );
  }
  // the same frame as DeskShell, so a phone keeps its top bar and bottom bar while a page loads
  const nav = portal === "cook" ? cookNav(t) : adminNav(t);
  return (
    <DeskFrame
      nav={nav}
      account=""
      side={
      <aside className="side" id={DESK_SIDE_ID}>
        <div className="brand">
          <img src="/img/brand/homebite-logo-charcoal.png" alt="" />
          <div>
            <b>HomeBite</b>
            <small>{t(portal === "cook" ? "cook.portal" : "adm.portal")}</small>
          </div>
        </div>
        <SideNav items={nav} />
      </aside>
      }
    >
      <main className="main">
        {top ? <div className="top">{top}</div> : null}
        {children}
      </main>
    </DeskFrame>
  );
}

function homeLink(portal: PortalName, t: ReturnType<typeof useT>) {
  return (
    <Link className="btn l w" href={PORTAL_HOME[portal]}>
      {t(isPhone(portal) ? "common.errorPage.home" : "common.errorPage.dashboard")}
    </Link>
  );
}

/** Error screen of a portal (error.tsx): "Try again" re-renders the page, the link goes to that portal's home. */
export function PortalError({ portal, error, reset }: { portal: PortalName; error: Error & { digest?: string }; reset: () => void }) {
  const t = useT();
  const router = useRouter();
  useEffect(() => {
    console.error(error);
  }, [error]);
  const retry = () =>
    startTransition(() => {
      router.refresh();
      reset();
    });
  return (
    <PortalFrame portal={portal}>
      <div className="card center" role="alert" style={{ maxWidth: 460, margin: "24px auto", padding: "30px 24px" }}>
        <div className="erricon">
          <Icon name="alert" />
        </div>
        <b className="errt">{t("common.errorPage.title")}</b>
        <p className="errm">{t("common.errorPage.text")}</p>
        {error.digest ? (
          <p className="xs muted n" style={{ margin: "0 0 12px" }}>
            {error.digest}
          </p>
        ) : null}
        <div className="stack">
          <button type="button" className="btn g w" onClick={retry}>
            {t("common.errorPage.retry")}
          </button>
          {homeLink(portal, t)}
        </div>
      </div>
    </PortalFrame>
  );
}

/** "Not found" screen of a portal (not-found.tsx, e.g. an order id that does not exist). */
export function PortalNotFound({ portal }: { portal: PortalName }) {
  const t = useT();
  return (
    <PortalFrame portal={portal}>
      <div className="card center" style={{ maxWidth: 460, margin: "24px auto", padding: "30px 24px" }}>
        <div className="n" style={{ fontSize: 44, fontWeight: 700, lineHeight: 1.1 }}>
          404
        </div>
        <b className="errt" style={{ marginTop: 6 }}>
          {t("common.notFound.title")}
        </b>
        <p className="errm">{t("common.notFound.text")}</p>
        {homeLink(portal, t)}
      </div>
    </PortalFrame>
  );
}
