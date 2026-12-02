// Past deliveries of the driver with the fee of each and the rating the customer left (D2 I.9).
import type { Metadata } from "next";
import Link from "next/link";
import PhoneShell from "@/components/PhoneShell";
import { Icon } from "@/components/icons";
import { Chip, Empty, Kpi, Money, Stars } from "@/components/ui";
import { STATUS_CHIP, type OrderStatusKey } from "@/domain/statuses";
import { driverMessages } from "@/i18n/messages/driver";
import { getT } from "@/i18n/server";
import { fmtAmount } from "@/lib/money";
import { fmtDateTime } from "@/lib/time";
import { orders, ratings as ratingsService } from "@/server/services";
import { driverPage, paymentLabel } from "@/app/driver/_lib/shell";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(driverMessages);
  return { title: `${t("drv.history.title")} · ${t("drv.portal")}` };
}

export default async function DriverHistoryPage() {
  const { driver, t, locale, tabs } = await driverPage("/driver/history");
  // the totals cover every delivery, not only the rows listed below
  const [rows, rating, totals] = await Promise.all([orders.listDriverOrders(driver.id, "history", 100), ratingsService.driverRatings(driver.id, 200), orders.driverDeliveryTotals(driver.id)]);
  const byOrder = new Map(rating.rows.map((r) => [r.orderId, r]));

  return (
    <PhoneShell back="/driver/wallet" title={t("drv.history.title")} tabs={tabs} desk="mid">
      <div className="grid2" style={{ gap: 10 }}>
        <Kpi label={t("drv.history.delivered")} value={totals.deliveries} />
        <Kpi label={t("drv.history.earned")} value={fmtAmount(totals.earned)} unit={t("common.sar")} tone="g" />
      </div>
      <div className="row" style={{ margin: "10px 2px 0" }}>
        <Stars value={rating.average} />
        <span className="sm">
          <span className="n">{rating.average.toFixed(1)}</span> · {t("drv.history.ratingsCount", { n: rating.count })}
        </span>
      </div>
      <div className="sec">{t("drv.history.list")}</div>
      {rows.length === 0 ? <Empty icon="box">{t("drv.history.empty")}</Empty> : null}
      {rows.map((o) => {
        const r = byOrder.get(o.id);
        const at = o.deliveredAt ?? o.cancelledAt ?? o.placedAt;
        return (
          <Link key={o.id} href={`/driver/orders/${o.id}`} className="glass" style={{ display: "block", padding: "12px 14px", marginBottom: 8, textDecoration: "none" }} data-test="history-row">
            <div className="row">
              <b className="sm">
                <span className="n">#{o.id}</span> · {o.cook.kitchenName}
              </b>
              <span className="sp" />
              <Chip tone={STATUS_CHIP[o.status as OrderStatusKey] as "gr"}>{t(`status.${o.status}`)}</Chip>
            </div>
            <div className="xs muted" style={{ marginTop: 2 }}>
              {fmtDateTime(at, locale)} · {o.customer.firstName}
              {o.address ? ` · ${o.address.district}` : ""} · {paymentLabel(o, t)}
            </div>
            <div className="row" style={{ marginTop: 6 }}>
              {r ? (
                <span className="row" style={{ gap: 6, minWidth: 0 }}>
                  <Stars value={r.stars} />
                  {r.comment ? <span className="xs muted" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.comment}</span> : null}
                </span>
              ) : (
                <span className="xs muted">
                  <Icon name="star" /> {t("drv.history.noRating")}
                </span>
              )}
              <span className="sp" />
              {o.status === "delivered" ? <Money value={o.deliveryFee} locale={locale} className="price sm" /> : <span className="xs muted">—</span>}
            </div>
          </Link>
        );
      })}
    </PhoneShell>
  );
}
