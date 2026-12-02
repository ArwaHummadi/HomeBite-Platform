// Layout of the logged-in driver pages (a route group: the URLs stay /driver, /driver/orders/..,
// /driver/wallet ..). It mounts the DriverRuntime once, so the location keeps being sent and new
// offers keep being noticed on every page, not only on Home. The
// login, registration, pending and password pages are outside the group and send nothing.
// The side rail of a wide screen (tabs, availability switch, location line; see
// DriverRail) and the trail of visited pages that the back arrow reads.
import { Suspense, type ReactNode } from "react";
import DriverRuntime from "@/components/driver/DriverRuntime";
import { NavTrail } from "@/components/nav/BackButton";
import DriverRail from "@/components/nav/DriverRail";
import { displayName } from "@/domain/names";
import { int } from "@/domain/settings";
import { currentDriver } from "@/server/auth";
import { getSettings } from "@/server/settings";
import { driverBadges, driverUnread } from "@/server/services/driver-views";
import { locationTracking } from "@/server/services/locations";

export default async function DriverAppLayout({ children }: { children: ReactNode }) {
  const driver = await currentDriver();
  // not logged in or not approved: the page itself sends the visitor to login or to the pending page
  if (!driver || driver.approvalStatus !== "approved" || driver.accountStatus !== "active") return <>{children}</>;
  const [settings, tracking, badges, unread] = await Promise.all([getSettings(), locationTracking(driver.id), driverBadges(driver.id), driverUnread(driver.id)]);
  return (
    <DriverRuntime
      driverId={driver.id}
      intervalSeconds={int(settings, "location_update_interval_seconds")}
      freshnessMinutes={int(settings, "location_freshness_minutes")}
      initialTracking={tracking}
      initialLastAt={driver.lastLocationAt ? driver.lastLocationAt.toISOString() : null}
    >
      <Suspense fallback={null}>
        <NavTrail />
      </Suspense>
      <DriverRail name={displayName(driver)} available={driver.isAvailable} offers={badges.offers} chats={badges.chats} unreadNotifications={unread > 0} />
      <div className="portal-drv">{children}</div>
    </DriverRuntime>
  );
}
