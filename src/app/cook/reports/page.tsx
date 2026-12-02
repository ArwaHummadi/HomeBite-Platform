// Cook reports (layout adapted from D3 19): period filters and grouping, KPIs, sales
// bars per period, orders by status, top meals, delivery vs pickup, card vs cash, package sales,
// ratings, and the CSV export.
import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { Alert, Chip, Kpi, Money, Select, Stars } from "@/components/ui";
import { ORDER_STATUSES, STATUS_CHIP } from "@/domain/statuses";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { fmtAmount } from "@/lib/money";
import { addDays, fmtDate, riyadhDateString } from "@/lib/time";
import { requireApprovedCook } from "@/server/auth";
import * as reports from "@/server/services/reports";
import { cookBadges } from "@/server/services/cook-views";
import CookShell from "../CookShell";
import { rangeQuery } from "./range";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(cookMessages);
  return { title: `${t("cook.nav.reports")} · ${t("cook.portal")}` };
}

function periodLabel(period: string, groupBy: reports.GroupBy, locale: "ar" | "en"): string {
  if (groupBy === "month") return fmtDate(`${period}-01`, locale, { month: "short", year: "2-digit" });
  if (groupBy === "week") return fmtDate(period, locale, { day: "numeric", month: "numeric" });
  return String(Number(period.slice(8, 10)));
}

export default async function CookReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const cook = await requireApprovedCook("/cook/reports");
  const sp = await searchParams;
  const { t, locale } = await getT(cookMessages);
  const range = await reports.resolveReportRange(sp);
  const [r, badges] = await Promise.all([reports.cookReport(cook.id, range), cookBadges(cook.id)]);
  const today = riyadhDateString();
  const [ty, tm] = today.split("-").map(Number);
  const yearFrom = `${new Date(Date.UTC(ty, tm - 12, 1)).toISOString().slice(0, 7)}-01`;
  const quick: { key: string; r: reports.ReportRange }[] = [
    { key: "week", r: { from: addDays(today, -6), to: today, groupBy: "day" } },
    { key: "month", r: { from: addDays(today, -29), to: today, groupBy: "day" } },
    { key: "year", r: { from: yearFrom, to: today, groupBy: "month" } },
  ];
  const maxSales = Math.max(0, ...r.series.map((s) => s.sales));
  const maxIdx = r.series.reduce((best, s, i) => (s.sales > (r.series[best]?.sales ?? -1) ? i : best), 0);
  const net = Math.max(0, r.kpis.sales - r.kpis.commission);
  const topMax = Math.max(0, ...r.topMeals.map((m) => m.quantity));
  const q = rangeQuery(range);
  const total = r.kpis.orders || 1;

  return (
    <CookShell
      cook={cook}
      title={t("cook.nav.reports")}
      intro={t("cook.reports.intro", { from: fmtDate(range.from, locale), to: fmtDate(range.to, locale) })}
      badges={badges}
      actions={
        <a className="btn" href={`/cook/reports/csv?${q}`} download>
          <Icon name="download" /> {t("cook.reports.csv")}
        </a>
      }
    >
      <div className="filters">
        {quick.map((x) => {
          const on = x.r.from === range.from && x.r.to === range.to && x.r.groupBy === range.groupBy;
          return (
            <Link key={x.key} href={`/cook/reports?${rangeQuery(x.r)}`} className={`pill ${on ? "on" : ""}`}>
              {t(`cook.reports.quick.${x.key}`)}
            </Link>
          );
        })}
        <span className="sp" />
        <form method="get" className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          <input className="in ltr" type="date" name="from" defaultValue={range.from} aria-label={t("cook.reports.from")} style={{ minHeight: 40, width: 160 }} />
          <input className="in ltr" type="date" name="to" defaultValue={range.to} aria-label={t("cook.reports.to")} style={{ minHeight: 40, width: 160 }} />
          <Select name="groupBy" defaultValue={range.groupBy} aria-label={t("cook.reports.groupBy")} style={{ minHeight: 40, width: 150 }}>
            <option value="day">{t("cook.reports.byDay")}</option>
            <option value="week">{t("cook.reports.byWeek")}</option>
            <option value="month">{t("cook.reports.byMonth")}</option>
          </Select>
          <button type="submit" className="btn sm">
            {t("cook.reports.generate")}
          </button>
        </form>
      </div>
      {range.notes.map((n) => (
        <div key={n.code} className="mb">
          <Alert tone="am" icon="info">
            {t(`cook.reports.note.${n.code}`, n.vars)}
          </Alert>
        </div>
      ))}

      <div className="kpi-row mb">
        <Kpi tone="g" label={t("cook.reports.delivered")} value={r.kpis.delivered} />
        <Kpi label={t("cook.reports.sales")} value={fmtAmount(r.kpis.sales)} unit={t("common.sar")} />
        <Kpi tone="y" label={t("cook.reports.commission")} value={fmtAmount(r.kpis.commission)} unit={t("common.sar")} />
        <Kpi label={t("cook.reports.net")} value={fmtAmount(net)} unit={t("common.sar")} />
        <Kpi label={t("cook.reports.averageOrder")} value={fmtAmount(r.kpis.averageOrder)} unit={t("common.sar")} />
        <Kpi label={t("cook.reports.orders")} value={r.kpis.orders} />
        <Kpi label={t("cook.reports.cancellationRate")} value={fmtAmount(r.kpis.cancellationRate).replace(/\.00$/, "")} unit="%" />
      </div>

      <div className="row" style={{ gap: 16, alignItems: "stretch", flexWrap: "wrap" }}>
        <div className="glass" style={{ flex: "1.7 1 520px", padding: "16px 18px", minWidth: 0 }}>
          <div className="card-h">
            <b>{t(`cook.reports.salesBy.${range.groupBy}`)}</b>
            <span className="sp" />
            <span className="xs muted">{t("cook.reports.inSar")}</span>
          </div>
          {r.series.length === 0 || maxSales === 0 ? (
            <div className="empty">{t("cook.reports.noSales")}</div>
          ) : (
            <div className="bars-scroll">
              <div className="bars" style={{ height: 220, gap: r.series.length > 20 ? 4 : 10, minWidth: r.series.length * (r.series.length > 20 ? 22 : 34) }}>
                {r.series.map((s, i) => (
                  <div key={s.period} className={i === maxIdx ? "on" : ""} title={`${s.period}: ${fmtAmount(s.sales)}`}>
                    {r.series.length <= 16 ? <span className="n">{Math.round(s.sales)}</span> : null}
                    <i style={{ height: `${Math.max(2, Math.round((s.sales / maxSales) * 85))}%` }} />
                    <span className="n">{periodLabel(s.period, range.groupBy, locale)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="glass" style={{ flex: "1 1 300px", padding: "16px 18px" }}>
          <div className="card-h">
            <b>{t("cook.reports.byStatus")}</b>
          </div>
          <div className="tbl-wrap">
          <table className="tbl">
            <tbody>
              {ORDER_STATUSES.map((s) => (
                <tr key={s}>
                  <td>
                    <Chip tone={STATUS_CHIP[s] as "gr"}>{t(`status.${s}`)}</Chip>
                  </td>
                  <td className="r n">{r.kpis.byStatus[s]}</td>
                  <td style={{ width: "40%" }}>
                    <div className="hbar" style={{ width: `${Math.round((r.kpis.byStatus[s] / total) * 100)}%`, minWidth: r.kpis.byStatus[s] ? 6 : 0 }} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      </div>

      <div className="row" style={{ gap: 16, alignItems: "stretch", flexWrap: "wrap", marginTop: 16 }}>
        <div className="glass" style={{ flex: "1.3 1 420px", padding: "16px 18px" }}>
          <div className="card-h">
            <b>{t("cook.reports.topMeals")}</b>
            <span className="sp" />
            <span className="xs muted">{t("cook.reports.topMealsHint")}</span>
          </div>
          {r.topMeals.length === 0 ? (
            <div className="empty">{t("cook.reports.noSales")}</div>
          ) : (
            <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t("cook.menu.meal")}</th>
                  <th>{t("common.quantity")}</th>
                  <th />
                  <th className="r">{t("cook.reports.revenue")}</th>
                </tr>
              </thead>
              <tbody>
                {r.topMeals.map((m) => (
                  <tr key={m.mealId}>
                    <td>
                      <b>{m.name}</b>
                    </td>
                    <td className="n">{m.quantity}</td>
                    <td style={{ width: "35%" }}>
                      <div className="hbar" style={{ width: `${Math.max(4, Math.round((m.quantity / (topMax || 1)) * 100))}%` }} />
                    </td>
                    <td className="r">
                      <Money value={m.revenue} locale={locale} className="" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </div>
        <div className="stack" style={{ flex: "1 1 300px" }}>
          <div className="glass" style={{ padding: "16px 18px" }}>
            <div className="card-h">
              <b>{t("cook.reports.mix")}</b>
            </div>
            <MixRow label={t("common.delivery")} value={r.fulfillment.delivery} total={r.kpis.orders} />
            <MixRow label={t("common.pickup")} value={r.fulfillment.pickup} total={r.kpis.orders} />
            <div className="sec">{t("cook.reports.paymentMix")}</div>
            <MixRow label={t("common.card")} value={r.paymentMethods.card} total={r.kpis.orders} />
            <MixRow label={t("common.cash")} value={r.paymentMethods.cash} total={r.kpis.orders} />
          </div>
          <div className="glass" style={{ padding: "16px 18px" }}>
            <div className="card-h">
              <b>{t("cook.reports.packages")}</b>
            </div>
            <div className="row" style={{ gap: 18 }}>
              <div>
                <small className="muted sm">{t("cook.packages.purchases")}</small>
                <div style={{ fontSize: 26, fontWeight: 700 }} className="n">
                  {r.packages.purchases}
                </div>
              </div>
              <div>
                <small className="muted sm">{t("cook.reports.packagesAmount")}</small>
                <div>
                  <Money value={r.packages.amount} locale={locale} />
                </div>
              </div>
            </div>
            <div className="sec">{t("cook.reports.ratings")}</div>
            <div className="row" style={{ gap: 10 }}>
              <b style={{ fontSize: 26 }} className="n">
                {r.ratings.count ? r.ratings.average.toFixed(1) : "—"}
              </b>
              {r.ratings.count ? <Stars value={r.ratings.average} /> : null}
              <span className="muted sm">{t("cook.reports.ratingsCount", { n: r.ratings.count })}</span>
            </div>
          </div>
        </div>
      </div>
    </CookShell>
  );
}

function MixRow({ label, value, total }: { label: string; value: number; total: number }) {
  const pct = total ? Math.round((value / total) * 100) : 0;
  return (
    <div className="row mb" style={{ gap: 10 }}>
      <span style={{ width: 110 }}>{label}</span>
      <div className="sp">
        <div className="hbar" style={{ width: `${pct}%`, minWidth: value ? 6 : 0 }} />
      </div>
      <b className="n" style={{ width: 70, textAlign: "end" }}>
        {value} · {pct}%
      </b>
    </div>
  );
}
