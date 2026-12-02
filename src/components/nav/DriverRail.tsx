"use client";
// Driver side rail on a wide screen.
// The cook and admin sidebar (.side) arranged for the driver: brand, the availability switch and the
// location line (always in view), the five tabs with their counters, then the account with the
// notifications and the language. Rendered in the browser only on a wide screen; on a phone the
// driver keeps the tab bar and the switch on Home, unchanged.
import Link from "next/link";
import { usePathname } from "next/navigation";
import AvailabilityToggle from "@/components/driver/AvailabilityToggle";
import { LocationStatusLine } from "@/components/driver/LocationStatus";
import { Icon } from "@/components/icons";
import LangSwitchButton from "@/components/LangSwitchButton";
import LinkPending from "@/components/LinkPending";
import { isTabOn } from "@/components/TabBar";
import { Avatar } from "@/components/ui";
import { driverTabs } from "@/components/nav/driverTabs";
import { useLocale, useT } from "@/i18n/client";
import { useNavBadges } from "./NavBadges";
import { useIsDesk } from "./useDesk";

export interface DriverRailProps {
  name: string;
  available: boolean;
  offers: number;
  chats: number;
  unreadNotifications: boolean;
}

export default function DriverRail(props: DriverRailProps) {
  const desk = useIsDesk();
  if (!desk) return null;
  return <Rail {...props} />;
}

function Rail({ name, available, offers, chats, unreadNotifications }: DriverRailProps) {
  const t = useT();
  const locale = useLocale();
  const path = usePathname();
  const live = useNavBadges();
  const items = driverTabs(t, { offers: live?.["/driver"] ?? offers, chats: live?.["/driver/chats"] ?? chats });
  const other = locale === "ar" ? "en" : "ar";
  return (
    <aside className="side drail" aria-label={t("drv.portal")}>
      <div className="brand">
        <img src="/img/brand/homebite-logo-charcoal.png" alt="" />
        <div>
          <b>HomeBite</b>
          <small>{t("drv.portal")}</small>
        </div>
      </div>
      <div className="drail-status">
        <AvailabilityToggle initial={available} pendingOffers={live?.["/driver"] ?? offers} />
        <LocationStatusLine />
      </div>
      <nav className="nav" aria-label={t("common.menu")}>
        {items.map((it) => {
          // the notifications have their own link in the rail, so they do not light up "account" here
          const on = isTabOn(path, it.href === "/driver/account" ? { ...it, match: [] } : it);
          return (
            <Link key={it.href} href={it.href} className={on ? "on" : ""} aria-current={on ? "page" : undefined}>
              <Icon name={it.icon} />
              {it.label}
              {it.badge ? <em className="bd dk">{it.badge}</em> : null}
              <LinkPending variant="nav" />
            </Link>
          );
        })}
        <Link href="/driver/notifications" className={path === "/driver/notifications" ? "on" : ""} aria-current={path === "/driver/notifications" ? "page" : undefined}>
          <Icon name="bell" />
          {t("common.notifications")}
          {unreadNotifications ? <i className="dot8" style={{ background: "#E0574A", marginInlineStart: "auto" }} aria-hidden="true" /> : null}
          <LinkPending variant="nav" />
        </Link>
      </nav>
      <div className="me">
        <Avatar name={name} />
        <div style={{ minWidth: 0 }}>
          <b style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</b>
        </div>
        <span className="sp" />
        <LangSwitchButton className="lang" to={other} label={other === "en" ? "English" : "العربية"} fallbackHref={`/api/locale?locale=${other}&next=${encodeURIComponent(path)}`} />
      </div>
    </aside>
  );
}
