// CSV export of the administrator report tables. Admin session required; the file
// carries a UTF-8 BOM (reports.toCsv) so Excel opens the Arabic text correctly.
import { getLocale, tFor } from "@/i18n/server";
import { adminMessages } from "@/i18n/messages/admin";
import { currentAdmin, loginUrl } from "@/server/auth";
import { hasSessionCookie } from "@/server/session";
import { localRedirect } from "@/server/url";
import { reports } from "@/server/services";

const TABLES = ["series", "cooks", "drivers", "meals"] as const;
type Table = (typeof TABLES)[number];

export async function GET(req: Request): Promise<Response> {
  const had = await hasSessionCookie("admin");
  const admin = await currentAdmin();
  if (!admin) return localRedirect(loginUrl("admin", "/admin/reports", had));
  const url = new URL(req.url);
  const tableParam = url.searchParams.get("table") ?? "series";
  const table: Table = TABLES.includes(tableParam as Table) ? (tableParam as Table) : "series";
  const { from, to, groupBy } = await reports.resolveReportRange({ from: url.searchParams.get("from"), to: url.searchParams.get("to"), groupBy: url.searchParams.get("groupBy") });
  const locale = await getLocale();
  const t = tFor(locale, adminMessages);
  const r = await reports.adminReport({ from, to, groupBy });

  let rows: Record<string, unknown>[];
  let columns: { key: string; label: string }[];
  switch (table) {
    case "cooks":
      rows = r.perCook;
      columns = [
        { key: "cookId", label: t("adm.number") },
        { key: "kitchenName", label: t("common.cook") },
        { key: "orders", label: t("adm.rep.orders") },
        { key: "delivered", label: t("adm.rep.delivered") },
        { key: "sales", label: t("adm.rep.sales") },
        { key: "commission", label: t("adm.rep.commission") },
      ];
      break;
    case "drivers":
      rows = r.perDriver;
      columns = [
        { key: "driverId", label: t("adm.number") },
        { key: "fullName", label: t("common.driver") },
        { key: "deliveries", label: t("adm.rep.deliveries") },
        { key: "fees", label: t("adm.rep.fees") },
        { key: "earned", label: t("adm.rep.driverEarned") },
        { key: "platformShare", label: t("adm.rep.deliveryShare") },
      ];
      break;
    case "meals":
      rows = r.topMeals.map((m) => ({ ...m }));
      columns = [
        { key: "mealId", label: t("adm.number") },
        { key: "name", label: t("adm.rep.meal") },
        { key: "quantity", label: t("common.quantity") },
        { key: "revenue", label: t("adm.rep.revenue") },
      ];
      break;
    default:
      rows = r.series.map((s) => ({ ...s }));
      columns = [
        { key: "period", label: t("adm.rep.periodCol") },
        { key: "orders", label: t("adm.rep.orders") },
        { key: "delivered", label: t("adm.rep.delivered") },
        { key: "sales", label: t("adm.rep.sales") },
        { key: "commission", label: t("adm.rep.commission") },
        { key: "deliveryFees", label: t("adm.rep.fees") },
        { key: "deliveryShare", label: t("adm.rep.deliveryShare") },
        { key: "profit", label: t("adm.rep.profit") },
      ];
  }
  const csv = reports.toCsv(rows, columns);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="homebite-${table}-${from}-${to}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
