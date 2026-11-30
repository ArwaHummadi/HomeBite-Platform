"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons";
import LinkPending from "./LinkPending";

export interface NavItem {
  href: string;
  icon: IconName | string;
  label: string;
  badge?: number | string;
  badgeTone?: "" | "dk";
  /** exact match only (used for the portal root) */
  exact?: boolean;
  /** one of the main sections shown in the bottom bar on a phone */
  main?: boolean;
  /** shorter label for that bottom bar */
  short?: string;
}

export default function SideNav({ items }: { items: NavItem[] }) {
  const path = usePathname();
  return (
    <nav className="nav">
      {items.map((it) => {
        const on = it.exact ? path === it.href : path === it.href || path.startsWith(it.href + "/");
        return (
          <Link key={it.href} href={it.href} className={on ? "on" : ""} aria-current={on ? "page" : undefined}>
            <Icon name={it.icon} />
            {it.label}
            {it.badge ? <em className={`bd ${it.badgeTone ?? ""}`.trim()}>{it.badge}</em> : null}
            <LinkPending variant="nav" />
          </Link>
        );
      })}
    </nav>
  );
}
