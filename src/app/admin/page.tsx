// Administrator dashboard (D3 17; D2 I.10 "View Dashboard"): the platform's numbers, today's
// orders, the applications and refunds waiting for the administrator and the last seven days.
import type { Metadata } from "next";
import Link from "next/link";
import { OrderDetail, OrderHead, OrderHeader } from "@/components/admin/OrderDetail";
import OrderRows from "@/components/admin/OrderRows";
import PageNotice, { pageParam } from "@/components/admin/PageNotice";
import { adminTexts } from "@/components/admin/texts";
import { SubmitBtn } from "@/components/FormBits";
import { Icon } from "@/components/icons";
import LiveClient from "@/components/LiveClient";
import { Avatar, Chip, Empty, Kpi, Money } from "@/components/ui";
import { getT } from "@/i18n/server";
import { adminMessages } from "@/i18n/messages/admin";
import { fmtAmount } from "@/lib/money";
import { fmtDate, fmtDateTime, WEEKDAYS_SHORT, weekdayOf } from "@/lib/time";
import { requireAdmin } from "@/server/auth";
import { accounts, orders, refunds, reports } from "@/server/services";
import { adminBadges, ordersPerDay } from "@/server/services/admin-views";
import { vehicleLabel } from "@/domain/vehicle";
import AdminShell from "./AdminShell";
import { approveAction } from "./approvals/actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(adminMessages);
  return { title: `${t("adm.nav.dashboard")} · ${t("adm.portal")}` };
}

export default async function AdminDashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin("/admin");
  const sp = await searchParams;
  const { t, locale } = await getT(adminMessages);
  const dash = await reports.adminDashboard();
  const [todayOrders, pending, pendingRefunds, bars, badges] = await Promise.all([orders.adminListOrders({ date: dash.today, limit: 100 }), accounts.listPendingApprovals(), refunds.listRefunds({ status: "pending", limit: 20 }), ordersPerDay(7), adminBadges()]);
  const texts = adminTexts(t, { approved: t("adm.appr.approved") });
  const refundsByOrder = new Map<number, typeof pendingRefunds>();
  for (const r of pendingRefunds) if (r.orderId) refundsByOrder.set(r.orderId, [...(refundsByOrder.get(r.orderId) ?? []), r]);
  const maxBar = Math.max(1, ...bars.map((b) => b.orders));
  const firstName = admin.firstName;

  return (
    <AdminShell admin={admin} title={t("adm.dash.greeting", { name: firstName })} intro={t("adm.dash.intro", { date: fmtDate(dash.today, locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) })} badges={badges}>
      <LiveClient rooms={["admin"]} types={["order", "notification"]} pollSeconds={30} />
      <PageNotice done={pageParam(sp.done)} error={pageParam(sp.error)} texts={texts} />
      <div className="kpi-row">
        <Kpi tone="g" label={t("adm.dash.ordersToday")} value={dash.ordersToday} />
        <Kpi label={t("adm.dash.ordersMonth")} value={dash.ordersMonth} />
        <Kpi label={t("adm.dash.salesMonth")} value={fmtAmount(dash.salesMonth)} unit={t("common.sar")} />
        <Kpi tone="y" label={t("adm.dash.platformShare")} value={fmtAmount(dash.commissionMonth)} unit={t("common.sar")} />
        <Kpi label={t("adm.dash.activeCooks")} value={dash.activeCooks} />
        <Kpi label={t("adm.dash.availableDrivers")} value={dash.availableDrivers} unit={t("adm.dash.ofActive", { n: dash.activeDrivers })} />
        <Kpi label={t("adm.dash.activePackages")} value={dash.activePackages} />
        <Kpi label={t("adm.dash.pendingApprovals")} value={dash.pendingApprovals} />
        <Kpi label={t("adm.dash.pendingRefunds")} value={dash.pendingRefunds} />
        <Kpi label={t("adm.dash.awaitingDriver")} value={dash.awaitingDriver} />
      </div>

      <div className="row" style={{ gap: 16, alignItems: "stretch", marginTop: 16, flexWrap: "wrap" }}>
        <div className="glass" style={{ flex: "1.35 1 420px", padding: "16px 18px" }}>
          <div className="card-h">
            <b>{t("adm.dash.pendingApprovals")}</b>
            <span className="sp" />
            <Link className="link sm" href="/admin/approvals">
              {t("adm.viewAll")}
            </Link>
          </div>
          {pending.length === 0 ? (
            <Empty icon="shield">{t("adm.dash.noApprovals")}</Empty>
          ) : (
            <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t("adm.appr.applicant")}</th>
                  <th>{t("adm.type")}</th>
                  <th>{t("adm.appr.documents")}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {pending.slice(0, 6).map((p) => (
                  <tr key={`${p.kind}-${p.id}`}>
                    <td>
                      <div className="row" style={{ gap: 10 }}>
                        <Avatar name={p.kind === "cook" ? p.summary.kitchenName : p.fullName} size={40} />
                        <div>
                          <b>{p.kind === "cook" ? p.summary.kitchenName : p.fullName}</b>
                          <div className="sm muted">{p.kind === "cook" ? `${locale === "ar" ? p.summary.cityAr : p.summary.cityEn} · ${fmtDate(p.createdAt, locale, { day: "numeric", month: "long" })}` : `${vehicleLabel(p.summary.vehicleType, locale)} · ${fmtDate(p.createdAt, locale, { day: "numeric", month: "long" })}`}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <Chip tone={p.kind === "cook" ? "ye" : "bl"}>{t(`adm.kind.${p.kind}`)}</Chip>
                    </td>
                    <td>
                      {p.documents.map((d, i) => (
                        <span key={d.label}>
                          {i > 0 ? " · " : ""}
                          <a className="link" href={d.url} target="_blank" rel="noopener noreferrer">
                            {t(`adm.appr.doc.${d.label}`)}
                          </a>
                        </span>
                      ))}
                    </td>
                    <td className="r">
                      <div className="row" style={{ gap: 6, justifyContent: "flex-end" }}>
                        <Link className="btn soft sm" href="/admin/approvals">
                          {t("adm.appr.reject")}
                        </Link>
                        <form action={approveAction}>
                          <input type="hidden" name="kind" value={p.kind} />
                          <input type="hidden" name="id" value={p.id} />
                          <input type="hidden" name="back" value="/admin" />
                          <SubmitBtn className="btn sm" pendingText={t("common.loading")}>
                            {t("adm.appr.approve")}
                          </SubmitBtn>
                        </form>
                      </div>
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
            <b>{t("adm.dash.last7")}</b>
          </div>
          <div className="bars" style={{ height: 200 }}>
            {bars.map((b, i) => (
              <div key={b.date} className={i === bars.length - 1 ? "on" : ""}>
                <span className="n">{b.orders}</span>
                <i style={{ height: `${Math.max(4, Math.round((b.orders / maxBar) * 85))}%` }} />
                {i === bars.length - 1 ? t("common.today") : WEEKDAYS_SHORT[locale][weekdayOf(b.date)]}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="glass" style={{ padding: "16px 18px", marginTop: 16 }}>
        <div className="card-h">
          <b>{t("adm.dash.todayOrders")}</b>
          <span className="sp" />
          <Chip>{t("adm.ord.count", { n: todayOrders.length })}</Chip>
          <Link className="link sm" href={`/admin/orders?date=${dash.today}`}>
            {t("adm.viewAll")}
          </Link>
        </div>
        {todayOrders.length === 0 ? (
          <Empty icon="receipt">{t("adm.dash.noOrdersToday")}</Empty>
        ) : (
          <OrderRows
            header={<OrderHeader t={t} />}
            rows={todayOrders.map((o) => ({
              id: o.id,
              tone: o.status === "pending" && !o.paymentPending ? "new" : "",
              head: <OrderHead o={o} t={t} locale={locale} />,
              detail: <OrderDetail o={o} refunds={refundsByOrder.get(o.id) ?? []} t={t} locale={locale} />,
            }))}
          />
        )}
      </div>

      <div className="glass" style={{ padding: "16px 18px", marginTop: 16 }}>
        <div className="card-h">
          <b>{t("adm.dash.refundsTable")}</b>
          <span className="sp" />
          <span className="xs muted sm">{t("adm.dash.refundsHint")}</span>
          <Link className="link sm" href="/admin/refunds">
            {t("adm.viewAll")}
          </Link>
        </div>
        {pendingRefunds.length === 0 ? (
          <Empty icon="refund">{t("adm.dash.noRefunds")}</Empty>
        ) : (
          <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>{t("adm.ref.refund")}</th>
                <th>{t("adm.ref.target")}</th>
                <th>{t("adm.ref.payer")}</th>
                <th>{t("common.reason")}</th>
                <th>{t("common.amount")}</th>
                <th>{t("adm.ref.requested")}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {pendingRefunds.map((r) => (
                <tr key={r.id}>
                  <td>
                    <b className="n">#{r.id}</b>
                  </td>
                  <td>{r.orderId ? <Link className="link n" href={`/admin/orders/${r.orderId}`}>{t("common.orderNo", { id: r.orderId })}</Link> : r.purchaseId ? t("adm.ref.purchase", { id: r.purchaseId }) : t("adm.ref.paymentNo", { id: r.paymentId })}</td>
                  <td>{r.payer.name}</td>
                  <td>{r.reason}</td>
                  <td>
                    <Money value={r.amount} locale={locale} />
                  </td>
                  <td className="sm muted">{fmtDateTime(r.requestedAt, locale)}</td>
                  <td className="r">
                    <Link className="btn g sm" href="/admin/refunds">
                      <Icon name="refund" /> {t("adm.ref.approve")}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
