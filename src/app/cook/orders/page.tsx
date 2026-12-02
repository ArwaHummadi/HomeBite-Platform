// Cook orders (D3 10): scope segment (all / today / upcoming / previous), status pills, type and date
// filters, expandable rows with the detail and the actions of each status. Live updates on the cook room.
import type { Metadata } from "next";
import type { OrderStatus } from "@prisma/client";
import Link from "next/link";
import LiveClient from "@/components/LiveClient";
import { Empty } from "@/components/ui";
import ShowMore from "@/components/ShowMore";
import { PAGE_SIZE, readLimit } from "@/lib/page-sizes";
import { ORDER_STATUSES, FINAL_ORDER_STATUSES, ACTIVE_ORDER_STATUSES } from "@/domain/statuses";
import { int } from "@/domain/settings";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { riyadhDateString } from "@/lib/time";
import { requireApprovedCook } from "@/server/auth";
import { getSettings } from "@/server/settings";
import * as orders from "@/server/services/orders";
import { cookBadges } from "@/server/services/cook-views";
import CookShell from "../CookShell";
import { cookFormTexts } from "../_shared/texts";
import OrderRow from "./OrderRow";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(cookMessages);
  return { title: `${t("cook.nav.orders")} · ${t("cook.portal")}` };
}

type Scope = "all" | "today" | "upcoming" | "previous";
const SCOPES: Scope[] = ["all", "today", "upcoming", "previous"];

export default async function CookOrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const cook = await requireApprovedCook("/cook/orders");
  const sp = await searchParams;
  const { t, locale } = await getT(cookMessages);
  const settings = await getSettings();
  const today = riyadhDateString();

  const scope: Scope = SCOPES.includes(sp.scope as Scope) ? (sp.scope as Scope) : "all";
  const status = ORDER_STATUSES.includes(sp.status as OrderStatus) ? (sp.status as OrderStatus) : undefined;
  const type = sp.type === "instant" || sp.type === "scheduled" ? sp.type : undefined;
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : undefined;

  const limit = readLimit(sp.limit, PAGE_SIZE.cookList);
  const filter: orders.CookOrderFilter = { limit: limit + 1 }; // one more than shown, to know whether «عرض المزيد» is needed
  if (status) filter.status = [status];
  else if (scope === "previous") filter.status = [...FINAL_ORDER_STATUSES];
  else if (scope === "upcoming") filter.status = [...ACTIVE_ORDER_STATUSES];
  if (date) filter.date = date;
  else if (scope === "today") filter.date = today;

  let rows = await orders.listCookOrders(cook.id, filter);
  const hasMore = rows.length > limit;
  rows = rows.slice(0, limit);
  if (scope === "upcoming") rows = rows.filter((o) => o.scheduledDate !== null && o.scheduledDate > today);
  if (type) rows = rows.filter((o) => o.displayType === type);

  const badges = await cookBadges(cook.id);
  const ctx = { t, locale, texts: cookFormTexts(t), pinLength: int(settings, "pin_length") };
  const qs = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const all = { scope, status, type, date, ...over };
    for (const [k, v] of Object.entries(all)) if (v) p.set(k, v);
    const s = p.toString();
    return `/cook/orders${s ? `?${s}` : ""}`;
  };

  return (
    <CookShell cook={cook} title={t("cook.nav.orders")} intro={t("cook.orders.intro")} badges={badges}>
      <LiveClient rooms={[`cook:${cook.id}`]} types={["order", "notification"]} pollSeconds={15} />
      <div className="filters">
        <div className="seg" style={{ minWidth: 360 }}>
          {SCOPES.map((s) => (
            <Link key={s} href={qs({ scope: s, status: undefined, date: undefined })} className={scope === s && !status && !date ? "on" : ""}>
              {t(`cook.orders.scope.${s}`)}
            </Link>
          ))}
        </div>
        <span className="sp" />
        <Link href={qs({ type: undefined })} className={`pill ${!type ? "on" : ""}`}>
          {t("common.all")}
        </Link>
        <Link href={qs({ type: "instant" })} className={`pill ${type === "instant" ? "on" : ""}`}>
          {t("common.instant")}
        </Link>
        <Link href={qs({ type: "scheduled" })} className={`pill ${type === "scheduled" ? "on" : ""}`}>
          {t("common.scheduled")}
        </Link>
        <form method="get" className="row" style={{ gap: 6 }}>
          {scope !== "all" ? <input type="hidden" name="scope" value={scope} /> : null}
          {type ? <input type="hidden" name="type" value={type} /> : null}
          <input className="in ltr" type="date" name="date" defaultValue={date ?? ""} aria-label={t("common.date")} style={{ minHeight: 40, width: 170 }} />
          <button type="submit" className="btn l sm">
            {t("common.filter")}
          </button>
          {date ? (
            <Link href={qs({ date: undefined })} className="linkbtn sm">
              {t("cook.orders.clearDate")}
            </Link>
          ) : null}
        </form>
      </div>
      <div className="pill-row mb">
        <Link href={qs({ status: undefined })} className={`pill ${!status ? "on" : ""}`}>
          {t("cook.orders.allStatuses")}
        </Link>
        {ORDER_STATUSES.map((s) => (
          <Link key={s} href={qs({ status: s, scope: undefined })} className={`pill ${status === s ? "on" : ""}`}>
            {t(`status.${s}`)}
          </Link>
        ))}
      </div>
      <div className="glass" style={{ padding: "12px 16px 16px" }}>
        <div className="ord h">
          <span className="chev" style={{ visibility: "hidden" }} />
          <div className="c1">{t("common.order")}</div>
          <div className="c2">{t("common.customer")}</div>
          <div className="c3">{t("cook.orders.type")}</div>
          <div className="c4">{t("common.subtotal")}</div>
          <div className="c5">{t("common.amount")}</div>
          <div className="c6">{t("common.status")}</div>
        </div>
        {rows.length === 0 ? <Empty icon="receipt">{t("cook.orders.empty")}</Empty> : rows.map((o) => <OrderRow key={o.id} o={o} ctx={ctx} />)}
        <ShowMore shown={rows.length} hasMore={hasMore} pageSize={PAGE_SIZE.cookList} limit={limit} params={{ scope: scope !== "all" ? scope : undefined, status, type, date }} />
      </div>
    </CookShell>
  );
}
