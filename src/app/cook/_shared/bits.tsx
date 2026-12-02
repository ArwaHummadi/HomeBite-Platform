// Small server-safe display pieces shared by the cook pages (status and type chips, windows, dates).
import type { OrderView } from "@/server/services/orders";
import { Chip } from "@/components/ui";
import { STATUS_CHIP, type OrderStatusKey } from "@/domain/statuses";
import { labelOf, CATEGORIES } from "@/domain/lists";
import type { Locale, TFunction } from "@/i18n/config";
import { fmtDate, fmtHhmm, fmtTime, WEEKDAYS_SHORT } from "@/lib/time";

export function fmtWindow(start: string | null, end: string | null, locale: Locale): string {
  if (!start || !end) return "";
  return `${fmtHhmm(start, locale)}–${fmtHhmm(end, locale)}`;
}

export function StatusChip({ status, t }: { status: string; t: TFunction }) {
  const tone = (STATUS_CHIP[status as OrderStatusKey] ?? "") as "" | "gr" | "am" | "ye" | "rd" | "bl";
  return <Chip tone={tone}>{t(`status.${status}`)}</Chip>;
}

export function TypeChip({ order, t }: { order: Pick<OrderView, "displayType">; t: TFunction }) {
  return <Chip tone={order.displayType === "instant" ? "bl" : ""}>{t(order.displayType === "instant" ? "common.instant" : "common.scheduled")}</Chip>;
}

/** "الثلاثاء 13 أكتوبر · 12:00–2:00 م" for scheduled orders, the placing time for instant ones. */
export function orderWhen(o: Pick<OrderView, "scheduledDate" | "windowStart" | "windowEnd" | "placedAt">, locale: Locale, t: TFunction): string {
  if (o.scheduledDate) return `${fmtDate(o.scheduledDate, locale)} · ${fmtWindow(o.windowStart, o.windowEnd, locale)}`;
  return `${t("common.instant")} · ${fmtTime(o.placedAt, locale)}`;
}

export function itemsSummary(o: Pick<OrderView, "items">): string {
  return o.items.map((it) => `${it.name} × ${it.quantity}`).join("، ");
}

export function weekdaysLabel(weekdays: number[], locale: Locale, t: TFunction): string {
  if (!weekdays.length) return t("cook.menu.everyDay");
  return weekdays.map((w) => WEEKDAYS_SHORT[locale][w]).join(" · ");
}

export function categoryLabel(key: string, locale: Locale): string {
  return labelOf(CATEGORIES, key, locale);
}

/** Google Maps link of an order address. */
export function mapsHref(a: { mapsLink: string; latitude: number; longitude: number }): string {
  return a.mapsLink || `https://www.google.com/maps?q=${a.latitude},${a.longitude}`;
}
