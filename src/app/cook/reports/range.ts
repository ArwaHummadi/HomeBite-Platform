// Shared helpers of the cook report filters (page and CSV route). The range itself is read by
// reports.resolveReportRange (default 30 days, capped by the setting, corrections reported).
import type * as reports from "@/server/services/reports";

export type SearchParams = Record<string, string | undefined>;

export function rangeQuery(r: reports.ReportRange): string {
  return `from=${r.from}&to=${r.to}&groupBy=${r.groupBy}`;
}
