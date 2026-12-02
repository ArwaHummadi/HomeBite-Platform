"use client";
// Customer top bar on a wide screen.
// One row: logo · the delivery position (the home page puts its picker into the slot, see NavSlot) · search ·
// the four main sections · the cart with its count · notifications · account · language.
// It is the phone tab bar arranged for a computer: the same links, labels, icons and green "on" pill.
// Rendered in the browser only on a wide screen (see useDesk.tsx); the phone layout is unchanged.
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Icon } from "@/components/icons";
import LinkPending from "@/components/LinkPending";
import LangSwitchButton from "@/components/LangSwitchButton";
import { isTabOn } from "@/components/TabBar";
import { Avatar } from "@/components/ui";
import { cartCount, readLoc, useCart } from "@/components/customer/cart";
import { customerTabs } from "@/components/nav/customerTabs";
import { useLocale, useT } from "@/i18n/client";
import { useNavBadges } from "./NavBadges";
import { setNavSlot } from "./NavSlot";
import { useIsDesk } from "./useDesk";

export interface CustomerNavProps {
  loggedIn: boolean;
  name: string;
  unreadNotifications: boolean;
  unreadChats: number;
}

export default function CustomerTopNav(props: CustomerNavProps) {
  const desk = useIsDesk();
  if (!desk) return null;
  return <TopNav {...props} />;
}

function TopNav({ loggedIn, name, unreadNotifications, unreadChats }: CustomerNavProps) {
  const t = useT();
  const locale = useLocale();
  const path = usePathname();
  const cart = useCart();
  const live = useNavBadges();
  const count = cartCount(cart);
  // the four sections of the tab bar; the account is the avatar at the end of the row
  const items = customerTabs(t, { chats: live?.["/chats"] ?? unreadChats }).filter((it) => it.href !== "/account");
  const other = locale === "ar" ? "en" : "ar";

  return (
    <header className="cnav">
      <div className="cnav-in">
        <Link href="/" className="cnav-brand" aria-label={t("cust.tab.home")}>
          <img src="/img/brand/homebite-logo-charcoal.png" alt="" />
          <b>{t("app.name")}</b>
        </Link>
        <div ref={setNavSlot} className="cnav-slot" />
        <NavSearch />
        <nav className="cnav-links" aria-label={t("common.menu")}>
          {items.map((it) => {
            // the cart has its own icon in this bar, so only the kitchens count as "home" here
            const on = isTabOn(path, it.href === "/" ? { ...it, match: ["/cooks"] } : it);
            return (
              <Link key={it.href} href={it.href} className={on ? "on" : ""} aria-current={on ? "page" : undefined}>
                <Icon name={it.icon} />
                <span>{it.label}</span>
                {it.badge ? <span className="badge">{it.badge}</span> : null}
                <LinkPending variant="nav" />
              </Link>
            );
          })}
        </nav>
        <span className="sp" />
        <Link href="/cart" className={`iconbtn ${isTabOn(path, { href: "/cart", icon: "bag", label: "" }) ? "g" : ""}`.trim()} aria-label={count ? `${t("cust.cart.title")} (${count})` : t("cust.cart.title")} data-testid="nav-cart">
          <Icon name="bag" />
          {count ? <span className="badge cnav-count n">{count}</span> : null}
        </Link>
        {loggedIn ? (
          <>
            <Link href="/notifications" className={`iconbtn ${isTabOn(path, { href: "/notifications", icon: "bell", label: "" }) ? "g" : ""}`.trim()} aria-label={t("common.notifications")} aria-current={isTabOn(path, { href: "/notifications", icon: "bell", label: "" }) ? "page" : undefined}>
              <Icon name="bell" />
              {unreadNotifications ? <i className="dot" /> : null}
            </Link>
            <Link href="/account" className="cnav-me" aria-label={t("common.account")} aria-current={isTabOn(path, { href: "/account", icon: "user", label: "" }) ? "page" : undefined}>
              <Avatar name={name} size={40} />
            </Link>
          </>
        ) : (
          <Link href="/login" className="btn l sm">
            {t("cust.auth.enter")}
          </Link>
        )}
        <LangSwitchButton className="lang" to={other} label={other === "en" ? "English" : "العربية"} fallbackHref={`/api/locale?locale=${other}&next=${encodeURIComponent(path)}`} />
      </div>
    </header>
  );
}

/**
 * The search field of the top bar. On the home page it keeps the browsing position, category and
 * sort of the address; elsewhere it searches around the position saved by the home page.
 */
function NavSearch() {
  const t = useT();
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const onHome = path === "/";
  const initial = onHome ? (sp.get("q") ?? "") : "";
  const [q, setQ] = useState(initial);
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    // the address changed (another search, or another page): show its text
    setSeen(initial);
    setQ(initial);
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const p = new URLSearchParams();
    if (onHome) {
      for (const k of ["lat", "lng", "addr", "cat", "sort"]) {
        const v = sp.get(k);
        if (v) p.set(k, v);
      }
    } else {
      const loc = readLoc();
      if (loc) {
        p.set("lat", String(loc.lat));
        p.set("lng", String(loc.lng));
        if (loc.addr) p.set("addr", loc.addr);
      }
    }
    const text = q.trim();
    if (text) p.set("q", text);
    const s = p.toString();
    router.push(s ? `/?${s}` : "/");
  };

  return (
    <form className="cnav-search" role="search" onSubmit={submit}>
      <Icon name="search" />
      <input name="q" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("cust.home.searchPlaceholder")} aria-label={t("common.search")} enterKeyHint="search" />
      {q ? (
        <button type="button" className="cnav-clear" aria-label={t("common.close")} onClick={() => setQ("")}>
          <Icon name="x" />
        </button>
      ) : null}
    </form>
  );
}
