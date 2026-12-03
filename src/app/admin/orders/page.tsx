// All orders (D2 I.10 "View All Orders"): filters day / cook / driver / status / type as GET
// parameters, expandable rows with the full detail (D3 .ord / .odet pattern).
import type { Metadata } from "next";
import Link from "next/link";
import { OrderDetail, OrderHead, OrderHeader } from "@/components/admin/OrderDetail";
import OrderRows from "@/components/admin/OrderRows";
import { pageParam } from "@/components/admin/PageNotice";
import { Icon } from "@/components/icons";
import { Chip, Empty } from "@/components/ui";
import ShowMore from "@/components/ShowMore";
import { PAGE_SIZE, readLimit } from "@/lib/page-sizes";
import { ORDER_STATUSES } from "@/domain/statuses";
import { getT } from "@/i18n/server";
import { adminMessages } from "@/i18n/messages/admin";
import { requireAdmin } from "@/server/auth";
import { orders, refunds } from "@/server/services";
import type { AdminOrderFilter } from "@/server/services/orders";
import { adminBadges, cookOptions, driverOptions } from "@/server/services/admin-views";
import AdminShell from "../AdminShell";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(adminMessages);
  return { title: `${t("adm.nav.orders")} · ${t("adm.portal")}` };
}

const TYPES = ["instant", "scheduled", "package"] as const;

function num(v: string | undefined): number | undefined {
  const n = Number(v);
  return v && Number.isInteger(n) && n > 0 ? n : undefined;
}

export default async function AdminOrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin("/admin/orders");
  const sp = await searchParams;
  const { t, locale } = await getT(adminMessages);
  const date = pageParam(sp.date);
  const status = pageParam(sp.status);
  const type = pageParam(sp.type);
  const limit = readLimit(sp.limit, PAGE_SIZE.adminList);
  const filter: AdminOrderFilter = {
    date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined,
    cookId: num(pageParam(sp.cookId)),
    driverId: num(pageParam(sp.driverId)),
    customerId: num(pageParam(sp.customerId)),
    status: ORDER_STATUSES.includes(status as (typeof ORDER_STATUSES)[number]) ? (status as (typeof ORDER_STATUSES)[number]) : undefined,
    type: TYPES.includes(type as (typeof TYPES)[number]) ? (type as (typeof TYPES)[number]) : undefined,
    limit: limit + 1, // one more than shown, to know whether «عرض المزيد» is needed
  };
  const [loaded, cooks, drivers, badges] = await Promise.all([orders.adminListOrders(filter), cookOptions(), driverOptions(), adminBadges()]);
  const hasMore = loaded.length > limit;
  const rows = loaded.slice(0, limit);
  // only the refunds of the orders on the page (not every refund of the platform)
  const allRefunds = await refunds.listRefundsOfOrders(rows.map((o) => o.id));
  const refundsByOrder = new Map<number, typeof allRefunds>();
  for (const r of allRefunds) if (r.orderId) refundsByOrder.set(r.orderId, [...(refundsByOrder.get(r.orderId) ?? []), r]);

  // status pills keep the other filters
  const base = new URLSearchParams();
  if (filter.date) base.set("date", filter.date);
  if (filter.cookId) base.set("cookId", String(filter.cookId));
  if (filter.driverId) base.set("driverId", String(filter.driverId));
  if (filter.customerId) base.set("customerId", String(filter.customerId));
  if (filter.type) base.set("type", filter.type);
  const pillHref = (s?: string) => {
    const q = new URLSearchParams(base);
    if (s) q.set("status", s);
    const qs = q.toString();
    return `/admin/orders${qs ? `?${qs}` : ""}`;
  };

  return (
    <AdminShell admin={admin} title={t("adm.nav.orders")} intro={t("adm.ord.intro")} badges={badges}>
      <form method="get" className="filters glass" style={{ padding: "12px 16px" }}>
        <label className="row sm" style={{ gap: 6 }}>
          {t("adm.ord.filterDate")}
          <input className="in n" type="date" name="date" defaultValue={filter.date ?? ""} />
        </label>
        <select className="in" name="cookId" defaultValue={filter.cookId ?? ""}>
          <option value="">{t("adm.ord.anyCook")}</option>
          {cooks.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select className="in" name="driverId" defaultValue={filter.driverId ?? ""}>
          <option value="">{t("adm.ord.anyDriver")}</option>
          {drivers.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <select className="in" name="type" defaultValue={filter.type ?? ""}>
          <option value="">{t("adm.ord.anyType")}</option>
          <option value="instant">{t("common.instant")}</option>
          <option value="scheduled">{t("common.scheduled")}</option>
          <option value="package">{t("adm.ord.typePackage")}</option>
        </select>
        {filter.status ? <input type="hidden" name="status" value={filter.status} /> : null}
        {filter.customerId ? <input type="hidden" name="customerId" value={filter.customerId} /> : null}
        <button type="submit" className="btn sm">
          <Icon name="search" /> {t("adm.apply")}
        </button>
        <Link className="btn soft sm" href="/admin/orders">
          {t("adm.clear")}
        </Link>
      </form>
      <div className="pill-row" style={{ marginBottom: 14 }}>
        <Link className={`pill ${!filter.status ? "on" : ""}`} href={pillHref()}>
          {t("common.all")}
        </Link>
        {ORDER_STATUSES.map((s) => (
          <Link key={s} className={`pill ${filter.status === s ? "on" : ""}`} href={pillHref(s)}>
            {t(`status.${s}`)}
          </Link>
        ))}
        <span className="sp" />
        <Chip>{t("adm.ord.count", { n: rows.length })}</Chip>
      </div>
      {rows.length === 0 ? (
        <div className="glass">
          <Empty icon="receipt">{t("adm.ord.empty")}</Empty>
        </div>
      ) : (
        <OrderRows
          header={<OrderHeader t={t} />}
          rows={rows.map((o) => ({
            id: o.id,
            tone: o.status === "pending" && !o.paymentPending ? "new" : "",
            head: <OrderHead o={o} t={t} locale={locale} />,
            detail: <OrderDetail o={o} refunds={refundsByOrder.get(o.id) ?? []} t={t} locale={locale} />,
          }))}
        />
      )}
      <ShowMore shown={rows.length} hasMore={hasMore} pageSize={PAGE_SIZE.adminList} limit={limit} params={{ date: filter.date, cookId: filter.cookId ? String(filter.cookId) : undefined, driverId: filter.driverId ? String(filter.driverId) : undefined, customerId: filter.customerId ? String(filter.customerId) : undefined, status: filter.status, type: filter.type }} />
    </AdminShell>
  );
}
