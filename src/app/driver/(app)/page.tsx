// Driver home (D3 14 "العروض والتوصيل الحالي", D2 I.7): availability switch, live location status
// (the sender itself is the DriverRuntime of the layout), location problems and the
// stale-location note, instant offers with a countdown, and the deliveries assigned.
// On a wide screen the switch, the location line and the bell are in the side rail;
// the offers form two columns and the current deliveries stay in view beside them.
import type { Metadata } from "next";
import { displayName } from "@/domain/names";
import Link from "next/link";
import LiveClient from "@/components/LiveClient";
import PhoneShell from "@/components/PhoneShell";
import AvailabilityToggle from "@/components/driver/AvailabilityToggle";
import { LocationAlert, LocationStatusLine } from "@/components/driver/LocationStatus";
import OfferCard, { type OfferPlain } from "@/components/driver/OfferCard";
import { Icon } from "@/components/icons";
import { Avatar, Chip, Empty, Money } from "@/components/ui";
import { STATUS_CHIP, type OrderStatusKey } from "@/domain/statuses";
import type { TFunction } from "@/i18n/config";
import { driverMessages } from "@/i18n/messages/driver";
import { getT } from "@/i18n/server";
import { fmtDate, fmtHhmm } from "@/lib/time";
import { dispatch, orders } from "@/server/services";
import { driverUnread } from "@/server/services/driver-views";
import type { OfferView } from "@/server/services/dispatch";
import type { OrderView } from "@/server/services/orders";
import { driverPage, paymentLabel } from "@/app/driver/_lib/shell";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(driverMessages);
  return { title: `${t("drv.tab.offers")} · ${t("drv.portal")}` };
}

function plainOffer(o: OfferView): OfferPlain {
  return {
    offerId: o.offerId,
    orderId: o.orderId,
    offeredAt: o.offeredAt.toISOString(),
    expiresAt: o.expiresAt.toISOString(),
    orderType: o.orderType,
    scheduledDate: o.scheduledDate,
    windowStart: o.windowStart,
    windowEnd: o.windowEnd,
    deliveryFee: o.deliveryFee,
    itemsCount: o.itemsCount,
    paymentMethod: o.paymentMethod,
    cookName: o.cook.kitchenName,
    cookDistrict: o.cook.district,
    customerDistrict: o.customerDistrict,
    distanceKm: o.distanceKm,
    distanceToCookKm: o.distanceToCookKm,
  };
}

function CurrentCard({ o, t, locale }: { o: OrderView; t: TFunction; locale: "ar" | "en" }) {
  const status = o.status as OrderStatusKey;
  const hint = o.status === "on_the_way" ? t("drv.home.onTheWayHint") : o.status === "ready" ? t("drv.home.readyHint") : t("drv.home.preparingHint");
  return (
    <Link href={`/driver/orders/${o.id}`} className="glass" style={{ display: "block", padding: "14px 16px", marginBottom: 10, textDecoration: "none" }} data-test="current-order" data-status={o.status} data-order-id={o.id}>
      <div className="row">
        <b style={{ fontSize: 17 }}>
          {o.status === "on_the_way" ? t("drv.home.delivering") : t("drv.home.assigned")} · <span className="n">#{o.id}</span>
        </b>
        <span className="sp" />
        <Chip tone={STATUS_CHIP[status] as "gr"}>{t(`status.${o.status}`)}</Chip>
      </div>
      <div className="xs muted" style={{ marginTop: 2 }}>
        {t("drv.home.route", { cook: o.cook.kitchenName, customer: o.customer.firstName })}
        {o.address ? ` · ${o.address.district}` : ""} · {paymentLabel(o, t)}
      </div>
      {o.scheduledDate && o.windowStart && o.windowEnd ? (
        <div className="xs muted">
          <Icon name="cal" /> {fmtDate(o.scheduledDate, locale)} · {fmtHhmm(o.windowStart, locale)}–{fmtHhmm(o.windowEnd, locale)}
        </div>
      ) : null}
      <div className="row" style={{ marginTop: 8 }}>
        <span className="xs muted sp">{hint}</span>
        <Money value={o.deliveryFee} locale={locale} className="price sm" />
      </div>
    </Link>
  );
}

export default async function DriverHomePage() {
  const { driver, t, locale, tabs } = await driverPage("/driver");
  const [offers, active, unread] = await Promise.all([dispatch.listOffersForDriver(driver.id), orders.listDriverOrders(driver.id, "active"), driverUnread(driver.id)]);
  const today = active.filter((o) => !o.scheduledDate || o.status === "on_the_way" || o.status === "ready");
  const later = active.filter((o) => !today.includes(o));

  return (
    <PhoneShell tabs={tabs}>
      <LiveClient rooms={[`driver:${driver.id}`]} types={["offer", "order", "notification"]} pollSeconds={10} />
      <div className="row" style={{ marginBottom: 10 }}>
        <Avatar name={displayName(driver)} size={46} />
        <div className="sp" style={{ minWidth: 0 }}>
          <h1 style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.4, margin: 0, display: "block" }}>{displayName(driver)}</h1>
          <span className="ph-only">
            <LocationStatusLine />
          </span>
        </div>
        {/* on a wide screen these two are in the side rail (DriverRail) */}
        <div className="ph-only">
          <AvailabilityToggle initial={driver.isAvailable} pendingOffers={offers.length} />
        </div>
        <Link className="iconbtn ph-only" href="/driver/notifications" aria-label={t("common.notifications")}>
          <Icon name="bell" />
          {unread ? <span className="dot" /> : null}
        </Link>
      </div>

      <div className="dk2">
      <div className="dk-main">
      <LocationAlert available={driver.isAvailable} />

      {!driver.isAvailable ? (
        <div className="alert ye" style={{ marginBottom: 6 }}>
          <Icon name="info" />
          <span>{t("drv.home.offlineNote")}</span>
        </div>
      ) : null}

      <div className="sec" style={{ margin: "6px 2px 8px" }}>{offers.length ? t("drv.home.newOffer") : t("drv.home.offers")}</div>
      {offers.length ? (
        <div className="dk-grid">
          {offers.map((o) => (
            <OfferCard key={o.offerId} offer={plainOffer(o)} />
          ))}
        </div>
      ) : (
        <Empty icon="car">{driver.isAvailable ? t("drv.home.noOffers") : t("drv.home.noOffersOffline")}</Empty>
      )}
      </div>

      <div className="dk-side sticky">
      <div className="sec" style={{ margin: "22px 2px 8px" }}>{t("drv.home.current")}</div>
      {today.length ? today.map((o) => <CurrentCard key={o.id} o={o} t={t} locale={locale} />) : <Empty icon="box">{t("drv.home.noCurrent")}</Empty>}

      {later.length ? (
        <>
          <div className="sec" style={{ margin: "18px 2px 8px" }}>{t("drv.home.upcoming")}</div>
          {later.map((o) => (
            <CurrentCard key={o.id} o={o} t={t} locale={locale} />
          ))}
        </>
      ) : null}

      <div className="xs muted" style={{ margin: "14px 2px 0" }}>
        {t("drv.home.scheduledHint")}{" "}
        <Link className="link" href="/driver/scheduled">
          {t("drv.tab.scheduled")}
        </Link>
      </div>
      </div>
      </div>
    </PhoneShell>
  );
}
