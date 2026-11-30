"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons";
import LinkPending from "./LinkPending";

export interface TabItem {
  href: string;
  icon: IconName | string;
  label: string;
  badge?: number;
  /** extra path prefixes that count as this tab */
  match?: string[];
}

/** Whether `path` belongs to the tab (its address or one of its extra prefixes). Shared with the desktop bars. */
export function isTabOn(path: string, it: TabItem): boolean {
  const roots = [it.href, ...(it.match ?? [])];
  return roots.some((r) => (r === "/" || r === "/driver" ? path === r : path === r || path.startsWith(r + "/")));
}

export default function TabBar({ items }: { items: TabItem[] }) {
  const path = usePathname();
  return (
    // docked to the bottom edge with the safe area; labels never wrap or clip the tabs.
    // Hidden on a wide screen, where the top bar (customer) or the side rail (driver) takes its place.
    <nav className="tabbar">
      {items.map((it) => {
        const on = isTabOn(path, it);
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
            <span className="lbl">{it.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
