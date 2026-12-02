// Scheduled deliveries (D3 15 "التوصيلات المجدولة", D2 I.6 "Package delivery"):
// what the driver already claimed, then the unclaimed orders of the coming days grouped by cook,
// day and delivery window. Orders are claimed one at a time (ERD v2: no trips).
import type { Metadata } from "next";
import Link from "next/link";
import LiveClient from "@/components/LiveClient";
import PhoneShell from "@/components/PhoneShell";
import ClaimForm from "@/components/driver/ClaimForm";
import { Icon } from "@/components/icons";
import { Chip, Empty, Money } from "@/components/ui";
import { driverMessages } from "@/i18n/messages/driver";
import { getT } from "@/i18n/server";
import { fmtAmount } from "@/lib/money";
import { addDays, fmtDate, fmtHhmm } from "@/lib/time";
import { dispatch, orders } from "@/server/services";
import { driverPage, driverTexts } from "@/app/driver/_lib/shell";
import { claimOrderAction } from "./actions";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(driverMessages);
  return { title: `${t("drv.scheduled.title")} · ${t("drv.portal")}` };
}

export default async function DriverScheduledPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const sp = await searchParams;
  const { driver, t, locale, tabs } = await driverPage("/driver/scheduled");
  const [page, mine] = await Promise.all([dispatch.listScheduledForDriver(driver.id), orders.listDriverOrders(driver.id, "active")]);
  const texts = driverTexts(t, { claimed: t("drv.scheduled.claimedOk") });

  const days = Array.from(new Set(page.groups.map((g) => g.date))).sort();
  const day = sp.day && days.includes(sp.day) ? sp.day : null;
  const groups = day ? page.groups.filter((g) => g.date === day) : page.groups;
  const byDate = new Map<string, typeof groups>();
  for (const g of groups) (byDate.get(g.date) ?? byDate.set(g.date, []).get(g.date)!).push(g);
  const tomorrow = addDays(page.today, 1);
  const dayLabel = (d: string) => (d === page.today ? t("common.today") : d === tomorrow ? t("common.tomorrow") : fmtDate(d, locale));
  const shortDay = (d: string) => fmtDate(d, locale, { weekday: "long", day: "numeric" });

  // my claimed deliveries: scheduled and package orders, one by one
  const singles = mine.filter((o) => o.scheduledDate && o.orderType !== "instant" && o.status !== "on_the_way");

  return (
    <PhoneShell tabs={tabs}>
      <LiveClient rooms={[`driver:${driver.id}`]} types={["order", "offer"]} pollSeconds={30} />
      <div className="row" style={{ marginBottom: 10 }}>
        <div>
          <h1 style={{ fontSize: 27, fontWeight: 700, lineHeight: 1.2, margin: 0 }}>{t("drv.scheduled.title")}</h1>
          <div className="xs muted">{t("drv.scheduled.subtitle")}</div>
        </div>
        <span className="sp" />
        <Link className="iconbtn ph-only" href="/driver/notifications" aria-label={t("common.notifications")}>
          <Icon name="bell" />
        </Link>
      </div>

      {days.length > 1 ? (
        <div className="row" style={{ gap: 6, marginBottom: 12, overflowX: "auto", paddingBottom: 2 }}>
          <Link href="/driver/scheduled" className={`chip ${day ? "wh" : "dk"}`} style={{ padding: "6px 12px", fontSize: 13.5, border: day ? "1px solid var(--line)" : undefined, textDecoration: "none" }}>
            {t("common.all")}
          </Link>
          {days.map((d) => (
            <Link key={d} href={`/driver/scheduled?day=${d}`} className={`chip ${day === d ? "dk" : "wh"}`} style={{ padding: "6px 12px", fontSize: 13.5, border: day === d ? undefined : "1px solid var(--line)", textDecoration: "none" }}>
              {shortDay(d)}
            </Link>
          ))}
        </div>
      ) : null}

      {/* wide screen: my deliveries in view on one side, the open orders by day on the other */}
      <div className="dk2 side-first">
      <div className="dk-side sticky">
      <div className="sec">{t("drv.scheduled.mine")}</div>
      {singles.length === 0 ? <Empty icon="cal">{t("drv.scheduled.noMine")}</Empty> : null}
      {singles.map((o) => (
        <Link key={o.id} href={`/driver/orders/${o.id}`} className="glass row" style={{ padding: "12px 14px", marginBottom: 8, textDecoration: "none" }} data-test="my-order">
          <span className="nic">
            <Icon name="cal" />
          </span>
          <div className="sp" style={{ minWidth: 0 }}>
            <b className="sm">
              <span className="n">#{o.id}</span> · {o.cook.kitchenName}
            </b>
            <div className="xs muted">
              {dayLabel(o.scheduledDate!)} · {o.windowStart && o.windowEnd ? t("drv.scheduled.deliveryWindow", { from: fmtHhmm(o.windowStart, locale), to: fmtHhmm(o.windowEnd, locale) }) : ""} · {o.customer.firstName}
              {o.address ? ` · ${o.address.district}` : ""}
            </div>
          </div>
          <Money value={o.deliveryFee} locale={locale} className="price sm" />
        </Link>
      ))}

      </div>

      <div className="dk-main">
      <div className="sec" style={{ marginTop: 16 }}>
        {t("drv.scheduled.open")}
      </div>
      {groups.length === 0 ? <Empty icon="cal">{t("drv.scheduled.noOpen")}</Empty> : null}
      {[...byDate.entries()].map(([date, list]) => (
        <div key={date}>
          <div className="slot" style={{ margin: "12px 0 4px" }}>
            <span className="slot-t">
              <Icon name="cal" /> {dayLabel(date)}
            </span>
            <span className="slot-l" />
          </div>
          <div className="dk-grid">
          {list.map((g) => {
            return (
              <div key={g.key} className="glass" style={{ padding: "14px 14px 8px", marginBottom: 10 }} data-test="group">
                <div className="row">
                  <span className="nic">
                    <Icon name="cooks" />
                  </span>
                  <div className="sp" style={{ minWidth: 0 }}>
                    <b>
                      {g.kitchenName} · {g.cookDistrict}
                    </b>
                    <div className="xs muted">
                      {t("drv.scheduled.deliveryWindow", { from: fmtHhmm(g.windowStart, locale), to: fmtHhmm(g.windowEnd, locale) })}
                      {g.distanceToCookKm !== null ? ` · ${t("drv.offers.away", { km: g.distanceToCookKm })}` : ""}
                    </div>
                  </div>
                </div>
                {g.atLimit ? (
                  <div className="alert ye" style={{ marginTop: 10 }} data-test="claim-limit">
                    <Icon name="info" />
                    <span>{t("drv.scheduled.atLimit", { n: page.maxActiveDeliveries })}</span>
                  </div>
                ) : null}
                <div className="xs muted" style={{ margin: "10px 2px 0" }}>
                  {t("drv.scheduled.singles")}
                </div>
                <div className="list" style={{ padding: "0 2px" }}>
                  {g.orders.map((o) => (
                    <div key={o.orderId} className="li" style={{ display: "block" }}>
                      <ClaimForm action={claimOrderAction} texts={texts} fields={{ orderId: o.orderId }} label={t("drv.scheduled.claim")} pendingLabel={t("common.loading")} testId="claim-order" disabled={g.atLimit}>
                        <b className="n sm">#{o.orderId}</b>
                        <span className="sp sm" style={{ minWidth: 0 }}>
                          {o.customerFirstName} · {o.district}
                          {o.distanceFromCookKm !== null ? ` · ${t("drv.offers.distance", { km: o.distanceFromCookKm })}` : ""}
                          {o.orderType === "package" ? ` · ${t("drv.scheduled.package")}` : ""}
                        </span>
                        <b className="sm">
                          <span className="n">{fmtAmount(o.deliveryFee)}</span> {t("common.sar")}
                        </b>
                      </ClaimForm>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
          </div>
        </div>
      ))}

      <div className="alert gr" style={{ marginTop: 14 }}>
        <Icon name="info" />
        <span>{t("drv.scheduled.decision17")}</span>
      </div>
      </div>
      </div>
    </PhoneShell>
  );
}
