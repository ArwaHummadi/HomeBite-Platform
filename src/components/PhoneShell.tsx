// Phone shell of the customer and driver portals (D3 phone screens): optional top bar, body (.pb)
// and the tab bar. Server component; the tab bar highlights via usePathname.
//
// The window itself scrolls, not an inner box. So the mouse wheel works anywhere,
// Back returns to the same scroll position (browser restoration) and a new page or tab opens at the
// top (Next.js scrolls a new page into view). The top bar is sticky, the tab bar is docked to the
// bottom edge with the iPhone safe area, and the body keeps room for it so the last card always ends
// above the bars. The props are unchanged, so the driver pages need no change.
//
// The same shell on a wide screen (1024 px and wider). The portal layout adds
// the desktop navigation (customer top bar, driver side rail) and the CSS hides the tab bar; `desk`
// sets the width of the page there ("wide" lists and grids, "mid" forms and threads, "narrow" the
// sign-in pages). Below 1024 px nothing changes. The back arrow steps back in the history when the
// previous page is worth returning to, otherwise it opens `back` (or the cart's kitchen, `backToCartCook`).
import type { ReactNode } from "react";
import BackButton from "./nav/BackButton";
import { NavBadgeSync, type BadgeMap } from "./nav/NavBadges";
import TabBar, { type TabItem } from "./TabBar";

export type { TabItem };

export default function PhoneShell({
  title,
  back,
  backToCartCook = false,
  right,
  tabs,
  children,
  bodyClass = "",
  hasBar = false,
  desk,
}: {
  title?: ReactNode;
  back?: string;
  /** the back arrow's parent is the kitchen of the cart when there is one (the cart page) */
  backToCartCook?: boolean;
  right?: ReactNode;
  tabs?: TabItem[];
  children: ReactNode;
  bodyClass?: string;
  /** the page shows a floating bar at the bottom (the cart bar): keep room for it */
  hasBar?: boolean;
  /** width on a wide screen; default "wide" for pages with a top bar or tabs, "narrow" otherwise */
  desk?: "wide" | "mid" | "narrow";
}) {
  const size = desk ?? (tabs || back || title ? "wide" : "narrow");
  const badges: BadgeMap | null = tabs ? Object.fromEntries(tabs.map((t) => [t.href, t.badge ?? 0])) : null;
  return (
    <div className={`app-phone dk-${size} ${tabs ? "with-tabs" : ""}`.trim()}>
      {badges ? <NavBadgeSync badges={badges} /> : null}
      {title || back || right ? (
        <div className="topbar">
          {back ? <BackButton fallback={back} cartCook={backToCartCook} /> : null}
          {title ? <h1>{title}</h1> : <span className="sp" />}
          {right}
        </div>
      ) : null}
      <div className={`pb ${tabs ? "has-tabs" : ""} ${hasBar ? "has-bar" : ""} ${bodyClass}`.trim()}>{children}</div>
      {tabs ? <TabBar items={tabs} /> : null}
    </div>
  );
}
