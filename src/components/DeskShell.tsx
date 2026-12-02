// Desktop shell of the cook and admin portals (D3 desktop screens): sidebar with brand, navigation
// and the logged-in account, plus the main column with the page title.
// On a phone (900 px and narrower) DeskFrame turns the sidebar into a drawer opened
// from a small top bar, and puts the four main sections in a bottom bar. On a computer it is unchanged.
import type { ReactNode } from "react";
import Link from "next/link";
import { Icon } from "./icons";
import SideNav, { type NavItem } from "./SideNav";
import { Avatar } from "./ui";
import LangSwitch from "./LangSwitch";
import DeskFrame, { DESK_SIDE_ID } from "./nav/DeskFrame";

export type { NavItem };

export default function DeskShell({
  portalLabel,
  nav,
  me,
  title,
  intro,
  actions,
  logout,
  children,
}: {
  portalLabel: string;
  /** the portal's logout confirmation page and the link's label (shown next to the language switch) */
  logout?: { href: string; label: string };
  nav: NavItem[];
  /** `href`: the account page that the picture and the name open (the cook's "My account") */
  me: { name: string; sub: string; avatar?: string | null; href?: string };
  title?: ReactNode;
  intro?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <DeskFrame
      nav={nav}
      account={me.name}
      side={
        <aside className="side" id={DESK_SIDE_ID}>
          <div className="brand">
            <img src="/img/brand/homebite-logo-charcoal.png" alt="" />
            <div>
              <b>HomeBite</b>
              <small>{portalLabel}</small>
            </div>
          </div>
          <SideNav items={nav} />
          {logout ? (
            // a link of the same look as the menu, just above the account row (verification 2026-11-28:
            // the administrator had no way to log out except typing /admin/logout)
            <nav className="nav" aria-label={logout.label} style={{ marginTop: "auto", paddingTop: 10 }}>
              <Link href={logout.href} data-testid="desk-logout">
                <Icon name="lock" />
                {logout.label}
              </Link>
            </nav>
          ) : null}
          <div className="me" style={logout ? { marginTop: 0 } : undefined}>
            {me.href ? (
              <Link href={me.href} data-testid="desk-account" style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: 1, color: "inherit", textDecoration: "none" }}>
                <Avatar name={me.name} src={me.avatar ?? undefined} />
                <div style={{ minWidth: 0 }}>
                  <b style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{me.name}</b>
                  <small>{me.sub}</small>
                </div>
              </Link>
            ) : (
              <>
                <Avatar name={me.name} src={me.avatar ?? undefined} />
                <div style={{ minWidth: 0 }}>
                  <b style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{me.name}</b>
                  <small>{me.sub}</small>
                </div>
                <span className="sp" />
              </>
            )}
            <LangSwitch />
          </div>
        </aside>
      }
    >
      <main className="main">
        {title ? (
          <div className="top">
            <div>
              <h1>{title}</h1>
              {intro ? <p>{intro}</p> : null}
            </div>
            {actions ? <div className="row">{actions}</div> : null}
          </div>
        ) : null}
        {children}
      </main>
    </DeskFrame>
  );
}
