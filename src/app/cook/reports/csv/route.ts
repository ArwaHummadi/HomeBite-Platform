// CSV export of the cook report: the sales series of the chosen range and grouping,
// followed by the top meals. Requires the cook session; the report is the cook's own only.
import { NextResponse, type NextRequest } from "next/server";
import { currentCook, loginUrl } from "@/server/auth";
import { hasSessionCookie } from "@/server/session";
import { localRedirect } from "@/server/url";
import { getLocale, tFor } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import * as reports from "@/server/services/reports";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const had = await hasSessionCookie("cook");
  const cook = await currentCook();
  if (!cook) return localRedirect(loginUrl("cook", "/cook/reports", had));
  if (cook.approvalStatus !== "approved") return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  const sp = Object.fromEntries(req.nextUrl.searchParams.entries());
  const range = await reports.resolveReportRange(sp);
  const r = await reports.cookReport(cook.id, range);
  const t = tFor(await getLocale(), cookMessages);
  const series = reports.toCsv(
    r.series.map((s) => ({ ...s })),
    [
      { key: "period", label: t("cook.reports.csv.period") },
      { key: "orders", label: t("cook.reports.orders") },
      { key: "delivered", label: t("cook.reports.delivered") },
      { key: "sales", label: t("cook.reports.sales") },
      { key: "commission", label: t("cook.reports.commission") },
      { key: "deliveryFees", label: t("common.deliveryFee") },
    ],
  );
  const meals = reports
    .toCsv(
      r.topMeals.map((m) => ({ ...m })),
      [
        { key: "name", label: t("cook.menu.meal") },
        { key: "quantity", label: t("common.quantity") },
        { key: "revenue", label: t("cook.reports.revenue") },
      ],
    )
    .replace(/^﻿/, "");
  const kpis = reports
    .toCsv([{ from: range.from, to: range.to, orders: r.kpis.orders, delivered: r.kpis.delivered, sales: r.kpis.sales, commission: r.kpis.commission, averageOrder: r.kpis.averageOrder, cancellationRate: r.kpis.cancellationRate, packages: r.packages.purchases, packagesAmount: r.packages.amount, ratingAverage: r.ratings.average, ratingCount: r.ratings.count }], [
      { key: "from", label: t("cook.reports.from") },
      { key: "to", label: t("cook.reports.to") },
      { key: "orders", label: t("cook.reports.orders") },
      { key: "delivered", label: t("cook.reports.delivered") },
      { key: "sales", label: t("cook.reports.sales") },
      { key: "commission", label: t("cook.reports.commission") },
      { key: "averageOrder", label: t("cook.reports.averageOrder") },
      { key: "cancellationRate", label: t("cook.reports.cancellationRate") },
      { key: "packages", label: t("cook.packages.purchases") },
      { key: "packagesAmount", label: t("cook.reports.packagesAmount") },
      { key: "ratingAverage", label: t("cook.reports.ratings") },
      { key: "ratingCount", label: t("cook.reports.ratingsCountShort") },
    ])
    .replace(/^﻿/, "");
  const body = `${kpis}\r\n${series}\r\n${meals}`;
  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="homebite-cook-report-${range.from}-${range.to}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
