"use client";
// Frame of the cook and admin desk shell.
//
// On a computer nothing changes: the sidebar and the main column. On a phone or a small tablet
// (900 px and narrower) the sidebar becomes a drawer: a small top bar with ☰ and the current section
// opens it, and the four main sections sit in a bottom bar (the same docked bar as the customer and
// driver portals) with «المزيد» opening the drawer for the rest. So the page starts at the top of
// the screen instead of below eleven links. The CSS of both arrangements is in globals.css.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/icons";
import LinkPending from "@/components/LinkPending";
import type { NavItem } from "@/components/SideNav";
import { useT } from "@/i18n/client";
import { useIsDeskPortalPhone } from "./useDesk";

export const DESK_SIDE_ID = "desk-side";

function isOn(path: string, it: NavItem): boolean {
  return it.exact ? path === it.href : path === it.href || path.startsWith(it.href + "/");
}

export default function DeskFrame({ nav, account, side, children }: { nav: NavItem[]; account: string; side: ReactNode; children: ReactNode }) {
  const t = useT();
  const path = usePathname();
  const phone = useIsDeskPortalPhone();
  const [open, setOpen] = useState(false);
  const menuBtn = useRef<HTMLButtonElement>(null);

  // a new page, or a wider window, closes the drawer
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!phone) setOpen(false);
  }, [phone]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        menuBtn.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // the first link of the drawer gets the focus, so the keyboard starts inside it
    document.querySelector<HTMLElement>(`#${DESK_SIDE_ID} .nav a`)?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = before;
    };
  }, [open]);

  const current = nav.find((it) => isOn(path, it));
  const main = nav.filter((it) => it.main);
  const moreOn = !!current && !current.main;

  return (
    <div className={`app-desk ${open ? "drawer-open" : ""}`.trim()}>
      <div className="dm-bar">
        <button ref={menuBtn} type="button" className="iconbtn" aria-label={t("common.menu")} aria-expanded={open} aria-controls={DESK_SIDE_ID} onClick={() => setOpen(true)}>
          <Icon name="menu" />
        </button>
        <b className="dm-title">{current?.label ?? ""}</b>
        <span className="xs muted dm-acc">{account}</span>
      </div>
      {/* The sidebar and the page come from the server shell. Keyed wrappers stop React's dev-only
          "unique key" warning for server elements placed among the frame's own children. */}
      <Fragment key="side">{side}</Fragment>
      {open ? <div className="dm-dim" onClick={() => setOpen(false)} aria-hidden="true" /> : null}
      <Fragment key="page">{children}</Fragment>
      <nav className="tabbar dm-tabs" aria-label={t("common.menu")}>
        {main.map((it) => {
          const on = isOn(path, it);
          return (
            <Link key={it.href} href={it.href} className={`t ${on ? "on" : ""}`.trim()} aria-current={on ? "page" : undefined}>
              <span className="ic" style={{ position: "relative" }}>
                <LinkPending />
                <Icon name={it.icon} />
                {it.badge ? (
                  <span className="badge" style={{ position: "absolute", top: -4, insetInlineEnd: 2 }}>
                    {it.badge}
                  </span>
                ) : null}
              </span>
              <span className="lbl">{it.short ?? it.label}</span>
            </Link>
          );
        })}
        <button type="button" className={`t ${moreOn ? "on" : ""}`.trim()} aria-expanded={open} aria-controls={DESK_SIDE_ID} onClick={() => setOpen(true)}>
          <span className="ic">
            <Icon name="menu" />
          </span>
          <span className="lbl">{t("common.more")}</span>
        </button>
      </nav>
    </div>
  );
}
