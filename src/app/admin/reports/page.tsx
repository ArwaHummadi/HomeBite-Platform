// Platform reports (D3 19; D2 I.10 dashboard reports;: period filters, grouping and CSV).
import type { Metadata } from "next";
import Link from "next/link";
import { pageParam } from "@/components/admin/PageNotice";
import { Icon } from "@/components/icons";
import { Alert, Chip, Empty, Kpi, Money, Stars } from "@/components/ui";
import { ORDER_STATUSES, STATUS_CHIP } from "@/domain/statuses";
import { getT } from "@/i18n/server";
import { adminMessages } from "@/i18n/messages/admin";
import { fmtAmount } from "@/lib/money";
import { addDays, fmtDate, riyadhDateString } from "@/lib/time";
import { requireAdmin } from "@/server/auth";
import { reports } from "@/server/services";
import type { GroupBy } from "@/server/services/reports";
import { adminBadges, cookRatings } from "@/server/services/admin-views";
import AdminShell from "../AdminShell";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(adminMessages);
  return { title: `${t("adm.nav.reports")} · ${t("adm.portal")}` };
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin("/admin/reports");
  const sp = await searchParams;
  const { t, locale } = await getT(adminMessages);
  const range = await reports.resolveReportRange({ from: pageParam(sp.from), to: pageParam(sp.to), groupBy: pageParam(sp.groupBy) });
  const [r, ratings, badges] = await Promise.all([reports.adminReport(range), cookRatings(), adminBadges()]);
  const today = riyadhDateString();
  const q = new URLSearchParams({ from: range.from, to: range.to, groupBy: range.groupBy }).toString();
  const csv = (table: string) => `/admin/reports/csv?table=${table}&${q}`;
  const maxSales = Math.max(1, ...r.series.map((s) => s.sales));
  const periodLabel = (p: string) => (range.groupBy === "day" ? fmtDate(p, locale, { day: "numeric", month: "short" }) : range.groupBy === "week" ? t("adm.rep.weekOf", { date: fmtDate(p, locale, { day: "numeric", month: "short" }) }) : fmtDate(`${p}-01`, locale, { month: "short", year: "numeric" }));
  const barLabel = (p: string) => (range.groupBy === "day" ? p.slice(8) : range.groupBy === "week" ? p.slice(5) : p.slice(5, 7));
  const ful = r.fulfillment.delivery + r.fulfillment.pickup;
  const pm = r.paymentMethods.card + r.paymentMethods.cash;
  const pct = (a: number, total: number) => (total ? Math.round((a / total) * 100) : 0);
  const maxMeal = Math.max(1, ...r.topMeals.map((m) => m.quantity));
  const preset = (from: string, to: string, groupBy: GroupBy = range.groupBy) => `/admin/reports?from=${from}&to=${to}&groupBy=${groupBy}`;
  // three fixed periods: the last 7 days and the last 30 days by day, the last 12 months by month
  const weekFrom = addDays(today, -6);
  const monthFrom = addDays(today, -29);
  const [ty, tm] = today.split("-").map(Number);
  const yearFrom = `${new Date(Date.UTC(ty, tm - 12, 1)).toISOString().slice(0, 7)}-01`;

  return (
    <AdminShell admin={admin} title={t("adm.nav.reports")} intro={t("adm.rep.intro")} badges={badges}>
      <form method="get" className="filters glass" style={{ padding: "12px 16px" }}>
        <div className="seg" style={{ width: 320 }}>
          <Link className={range.from === weekFrom && range.to === today ? "on" : ""} href={preset(weekFrom, today, "day")}>
            {t("adm.rep.presetWeek")}
          </Link>
          <Link className={range.from === monthFrom && range.to === today ? "on" : ""} href={preset(monthFrom, today, "day")}>
            {t("adm.rep.presetMonth")}
          </Link>
          <Link className={range.from === yearFrom && range.to === today ? "on" : ""} href={preset(yearFrom, today, "month")}>
            {t("adm.rep.presetYear")}
          </Link>
        </div>
        <Icon name="cal" />
        <label className="sm">{t("adm.from")}</label>
        <input className="in n" type="date" name="from" defaultValue={range.from} />
        <label className="sm">{t("adm.to")}</label>
        <input className="in n" type="date" name="to" defaultValue={range.to} />
        <label className="sm">{t("adm.rep.groupBy")}</label>
        <select className="in" name="groupBy" defaultValue={range.groupBy}>
          <option value="day">{t("adm.rep.day")}</option>
          <option value="week">{t("adm.rep.week")}</option>
          <option value="month">{t("adm.rep.month")}</option>
        </select>
        <button type="submit" className="btn sm">
          {t("adm.rep.generate")}
        </button>
        <span className="sp" />
        <span className="sm muted">{t("adm.rep.csv")}:</span>
        {(["series", "cooks", "drivers", "meals"] as const).map((tbl) => (
          <a key={tbl} className="btn l sm" href={csv(tbl)} download data-csv={tbl}>
            <Icon name="download" /> {t(`adm.rep.csv${tbl[0].toUpperCase()}${tbl.slice(1)}`)}
          </a>
        ))}
      </form>
      {range.notes.map((n) => (
        <Alert key={n.code} tone="am" icon="info">
          {t(`adm.rep.note.${n.code}`, n.vars)}
        </Alert>
      ))}

      <div className="kpi-row">
        <Kpi tone="g" label={t("adm.rep.delivered")} value={r.kpis.delivered} unit={t("adm.dash.ofActive", { n: r.kpis.orders })} />
        <Kpi label={t("adm.rep.sales")} value={fmtAmount(r.kpis.sales)} unit={t("common.sar")} />
        <Kpi tone="y" label={t("adm.rep.commission")} value={fmtAmount(r.kpis.commission)} unit={t("common.sar")} />
        <Kpi label={t("adm.rep.deliveryFees")} value={fmtAmount(r.kpis.deliveryFees)} unit={t("common.sar")} />
        <Kpi tone="y" label={t("adm.rep.deliveryShare")} value={fmtAmount(r.kpis.deliveryShare)} unit={t("common.sar")} />
        <Kpi tone="g" label={t("adm.rep.profit")} value={fmtAmount(r.kpis.profit)} unit={t("common.sar")} />
        <Kpi label={t("adm.rep.avgOrder")} value={fmtAmount(r.kpis.averageOrder)} unit={t("common.sar")} />
        <Kpi label={t("adm.rep.refunds")} value={fmtAmount(r.refunds.total)} unit={t("common.sar")} />
        <Kpi label={t("adm.rep.cancellation")} value={fmtAmount(r.kpis.cancellationRate)} unit="%" />
        <Kpi label={t("adm.rep.featured")} value={fmtAmount(r.featuredRevenue)} unit={t("common.sar")} />
        <Kpi label={t("adm.rep.packages")} value={fmtAmount(r.packages.amount)} unit={`${t("common.sar")} · ${t("adm.rep.packagesLine", { n: r.packages.purchases })}`} />
        <Kpi label={t("adm.rep.newAccounts")} value={r.newAccounts.customers + r.newAccounts.cooks + r.newAccounts.drivers} unit={t("adm.rep.newAccountsLine", { c: r.newAccounts.customers, k: r.newAccounts.cooks, d: r.newAccounts.drivers })} />
        <Kpi label={t("adm.rep.ratings")} value={fmtAmount(r.ratings.average)} unit={t("adm.rep.ratingsLine", { n: r.ratings.count })} />
      </div>

      <div className="row" style={{ gap: 16, alignItems: "stretch", marginTop: 16, flexWrap: "wrap" }}>
        <div className="glass" style={{ flex: "1.7 1 460px", padding: "16px 18px", minWidth: 0 }}>
          <div className="card-h">
            <b>{t("adm.rep.salesByPeriod")}</b>
            <span className="sp" />
            <span className="xs muted sm">{t("adm.rep.inSar")}</span>
          </div>
          {r.series.length === 0 ? (
            <Empty icon="chart">{t("adm.rep.noData")}</Empty>
          ) : (
            <div className="bars-scroll">
              <div className="bars" style={{ height: 220, gap: r.series.length > 20 ? 4 : 10, minWidth: r.series.length * (r.series.length > 20 ? 22 : 34) }}>
                {r.series.map((s, i) => (
                  <div key={s.period} className={i === r.series.length - 1 ? "on" : ""} title={`${periodLabel(s.period)} · ${fmtAmount(s.sales)} · ${s.orders}`}>
                    {r.series.length <= 16 ? <span className="n">{fmtAmount(s.sales).replace(/\.00$/, "")}</span> : null}
                    <i style={{ height: `${Math.max(3, Math.round((s.sales / maxSales) * 85))}%` }} />
                    <span className="n">{barLabel(s.period)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="glass" style={{ flex: "1 1 300px", padding: "16px 18px" }}>
          <div className="card-h">
            <b>{t("adm.rep.fulfillment")}</b>
          </div>
          <div className="row" style={{ gap: 22, marginTop: 6 }}>
            <div className="donut" style={{ background: `conic-gradient(#7FBF83 0 ${pct(r.fulfillment.delivery, ful)}%, #E9DB6B ${pct(r.fulfillment.delivery, ful)}% 100%)` }}>
              <span>
                <b className="n">{ful}</b>
                {t("adm.rep.ordersUnit")}
              </span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 14.5 }}>
              <div>
                <Chip tone="gr">{t("common.delivery")}</Chip> <b className="n">{pct(r.fulfillment.delivery, ful)}%</b> <span className="muted sm n">· {r.fulfillment.delivery}</span>
              </div>
              <div>
                <Chip tone="ye">{t("common.pickup")}</Chip> <b className="n">{pct(r.fulfillment.pickup, ful)}%</b> <span className="muted sm n">· {r.fulfillment.pickup}</span>
              </div>
              <div className="sm muted" style={{ marginTop: 6 }}>
                {t("adm.rep.paymentMethods")}: <b className="n">{pct(r.paymentMethods.card, pm)}%</b> {t("common.card")} · <b className="n">{pct(r.paymentMethods.cash, pm)}%</b> {t("common.cash")}
              </div>
            </div>
          </div>
          <div className="card-h" style={{ marginTop: 16 }}>
            <b>{t("adm.rep.byStatus")}</b>
          </div>
          <div className="list" style={{ padding: 0 }}>
            {ORDER_STATUSES.map((s) => (
              <div key={s} className="li" style={{ padding: "6px 0" }}>
                <Chip tone={STATUS_CHIP[s] as "gr" | "am" | "ye" | "rd" | "bl"}>{t(`status.${s}`)}</Chip>
                <div className="sp">
                  <div className="hbar" style={{ width: `${pct(r.kpis.byStatus[s], Math.max(1, r.kpis.orders))}%`, minWidth: r.kpis.byStatus[s] ? 6 : 0 }} />
                </div>
                <b className="n">{r.kpis.byStatus[s]}</b>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="row" style={{ gap: 16, alignItems: "stretch", marginTop: 16, flexWrap: "wrap" }}>
        <div className="glass" style={{ flex: "1.2 1 420px", padding: "16px 18px" }}>
          <div className="card-h">
            <b>{t("adm.rep.perCook")}</b>
            <span className="sp" />
            <a className="link sm" href={csv("cooks")} download>
              CSV
            </a>
          </div>
          {r.perCook.length === 0 ? (
            <Empty icon="cooks">{t("adm.rep.noData")}</Empty>
          ) : (
            <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t("common.cook")}</th>
                  <th>{t("adm.rep.orders")}</th>
                  <th>{t("adm.rep.delivered")}</th>
                  <th>{t("adm.rep.sales")}</th>
                  <th>{t("adm.rep.commission")}</th>
                  <th>{t("common.rating")}</th>
                </tr>
              </thead>
              <tbody>
                {r.perCook.map((c) => (
                  <tr key={c.cookId}>
                    <td>
                      <b>{c.kitchenName}</b>
                    </td>
                    <td className="n">{c.orders}</td>
                    <td className="n">{c.delivered}</td>
                    <td>
                      <Money value={c.sales} locale={locale} className="" />
                    </td>
                    <td>
                      <Money value={c.commission} locale={locale} className="" />
                    </td>
                    <td>
                      <span className="row" style={{ gap: 4 }}>
                        <Stars value={ratings.get(c.cookId) ?? 0} /> <span className="n">{fmtAmount(ratings.get(c.cookId) ?? 0).replace(/0$/, "")}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </div>
        <div className="glass" style={{ flex: "1 1 300px", padding: "16px 18px" }}>
          <div className="card-h">
            <b>{t("adm.rep.topMeals")}</b>
            <span className="sp" />
            <a className="link sm" href={csv("meals")} download>
              CSV
            </a>
          </div>
          {r.topMeals.length === 0 ? (
            <Empty icon="box">{t("adm.rep.noData")}</Empty>
          ) : (
            <div className="list" style={{ padding: 0 }}>
              {r.topMeals.map((m) => (
                <div key={m.mealId} className="li">
                  <b style={{ width: 120, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.name}</b>
                  <div className="sp">
                    <div className="hbar" style={{ width: `${Math.max(4, Math.round((m.quantity / maxMeal) * 100))}%` }} />
                  </div>
                  <b className="n">{m.quantity}</b>
                  <span className="muted sm">
                    <Money value={m.revenue} locale={locale} className="" />
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="row" style={{ gap: 16, alignItems: "stretch", marginTop: 16, flexWrap: "wrap" }}>
        <div className="glass" style={{ flex: "1.4 1 420px", padding: "16px 18px" }}>
          <div className="card-h">
            <b>{t("adm.rep.perDriver")}</b>
            <span className="sp" />
            <a className="link sm" href={csv("drivers")} download>
              CSV
            </a>
          </div>
          {r.perDriver.length === 0 ? (
            <Empty icon="car">{t("adm.rep.noData")}</Empty>
          ) : (
            <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t("common.driver")}</th>
                  <th>{t("adm.rep.deliveries")}</th>
                  <th>{t("adm.rep.fees")}</th>
                  <th>{t("adm.rep.driverEarned")}</th>
                  <th>{t("adm.rep.deliveryShare")}</th>
                </tr>
              </thead>
              <tbody>
                {r.perDriver.map((d) => (
                  <tr key={d.driverId}>
                    <td>
                      <b>{d.fullName}</b>
                    </td>
                    <td className="n">{d.deliveries}</td>
                    <td>
                      <Money value={d.fees} locale={locale} className="" />
                    </td>
                    <td>
                      <Money value={d.earned} locale={locale} className="" />
                    </td>
                    <td>
                      <Money value={d.platformShare} locale={locale} className="" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </div>
        <div className="glass" style={{ flex: "1 1 320px", padding: "16px 18px" }}>
          <div className="card-h">
            <b>{t("adm.rep.perCity")}</b>
          </div>
          {r.perCity.length === 0 ? (
            <Empty icon="map">{t("adm.rep.noData")}</Empty>
          ) : (
            <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t("common.city")}</th>
                  <th>{t("adm.rep.kitchens")}</th>
                  <th>{t("adm.rep.orders")}</th>
                  <th>{t("adm.rep.sales")}</th>
                </tr>
              </thead>
              <tbody>
                {r.perCity.map((c) => (
                  <tr key={c.cityId}>
                    <td>
                      <b>{locale === "ar" ? c.nameAr : c.nameEn}</b>
                    </td>
                    <td className="n">{c.kitchens}</td>
                    <td className="n">{c.orders}</td>
                    <td>
                      <Money value={c.sales} locale={locale} className="" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </div>
        <div className="glass" style={{ flex: "1 1 300px", padding: "16px 18px" }} data-report="refunds">
          <div className="card-h">
            <b>{t("adm.rep.refundsByKind")}</b>
          </div>
          <div className="tbl-wrap">
            <table className="tbl">
              <tbody>
                {(["orders", "packages", "dayFees", "ads"] as const).map((k) => (
                  <tr key={k}>
                    <td>{t(`adm.rep.refundKind.${k}`)}</td>
                    <td className="r">
                      <Money value={r.refunds[k]} locale={locale} className="" />
                    </td>
                  </tr>
                ))}
                <tr>
                  <td>
                    <b>{t("common.total")}</b>
                  </td>
                  <td className="r">
                    <Money value={r.refunds.total} locale={locale} />
                  </td>
                </tr>
                <tr>
                  <td>{t("adm.rep.refundCharged")}</td>
                  <td className="r">
                    <Money value={r.refunds.chargedToParties} locale={locale} className="" />
                  </td>
                </tr>
                <tr>
                  <td>
                    <b>{t("adm.rep.refundBorne")}</b>
                  </td>
                  <td className="r">
                    <Money value={r.refunds.borneByPlatform} locale={locale} />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="row" style={{ gap: 16, alignItems: "stretch", marginTop: 16, flexWrap: "wrap" }}>
        <div className="glass" style={{ flex: "1 1 100%", padding: "16px 18px", minWidth: 0 }} data-report="period">
          <div className="card-h">
            <b>{t("adm.rep.periodCol")}</b>
            <span className="sp" />
            <a className="link sm" href={csv("series")} download>
              CSV
            </a>
          </div>
          <div className="tbl-wrap" style={{ maxHeight: 360, overflowY: "auto" }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t("adm.rep.periodCol")}</th>
                  <th>{t("adm.rep.orders")}</th>
                  <th>{t("adm.rep.delivered")}</th>
                  <th>{t("adm.rep.sales")}</th>
                  <th>{t("adm.rep.commission")}</th>
                  <th>{t("adm.rep.fees")}</th>
                  <th>{t("adm.rep.deliveryShare")}</th>
                  <th>{t("adm.rep.profit")}</th>
                </tr>
              </thead>
              <tbody>
                {r.series.map((s) => (
                  <tr key={s.period}>
                    <td className="sm">{periodLabel(s.period)}</td>
                    <td className="n">{s.orders}</td>
                    <td className="n">{s.delivered}</td>
                    <td className="n">{fmtAmount(s.sales)}</td>
                    <td className="n">{fmtAmount(s.commission)}</td>
                    <td className="n">{fmtAmount(s.deliveryFees)}</td>
                    <td className="n">{fmtAmount(s.deliveryShare)}</td>
                    <td className="n">
                      <b>{fmtAmount(s.profit)}</b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
