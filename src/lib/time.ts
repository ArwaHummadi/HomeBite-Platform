// Time helpers. HomeBite runs on Asia/Riyadh (UTC+3, no daylight saving), Gregorian calendar,
// week starting on Sunday (weekday 0 = Sunday ... 6 = Saturday), Western digits.

export const TZ = "Asia/Riyadh";
const OFFSET_MS = 3 * 60 * 60 * 1000;

/** Date-only string YYYY-MM-DD of an instant in Riyadh time. */
export function riyadhDateString(d: Date = new Date()): string {
  return new Date(d.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

/** "HH:MM" of an instant in Riyadh time. */
export function riyadhTimeString(d: Date = new Date()): string {
  return new Date(d.getTime() + OFFSET_MS).toISOString().slice(11, 16);
}

/** Weekday in Riyadh, 0 = Sunday. */
export function riyadhWeekday(d: Date = new Date()): number {
  return new Date(d.getTime() + OFFSET_MS).getUTCDay();
}

/** Weekday of a YYYY-MM-DD date string, 0 = Sunday. */
export function weekdayOf(dateStr: string): number {
  return new Date(dateStr + "T00:00:00Z").getUTCDay();
}

/** Instant of a Riyadh local date + HH:MM. */
export function riyadhDateTime(dateStr: string, hhmm: string = "00:00"): Date {
  return new Date(`${dateStr}T${hhmm}:00+03:00`);
}

/** Prisma @db.Date values come back as UTC midnight Dates; this gives YYYY-MM-DD. */
export function dateOnly(d: Date | string | null | undefined): string {
  if (!d) return "";
  if (typeof d === "string") return d.slice(0, 10);
  return d.toISOString().slice(0, 10);
}

/** Builds the UTC-midnight Date that Prisma expects for a @db.Date column. */
export function toDbDate(dateStr: string): Date {
  return new Date(dateStr + "T00:00:00Z");
}

export function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function diffDays(a: string, b: string): number {
  return Math.round((new Date(b + "T00:00:00Z").getTime() - new Date(a + "T00:00:00Z").getTime()) / 86_400_000);
}

export function minutesBetween(a: Date, b: Date): number {
  return (b.getTime() - a.getTime()) / 60_000;
}

export function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export function minutesToHhmm(min: number): string {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** Formats a date-only string for the interface ("الأحد 16 نوفمبر" / "Sun 16 Nov"). */
export function fmtDate(dateStr: string | Date, locale: "ar" | "en", opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "long" }): string {
  const s = typeof dateStr === "string" ? dateStr : dateOnly(dateStr);
  if (!s) return "";
  const d = new Date(s + "T12:00:00Z");
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", { timeZone: "UTC", ...opts }).format(d);
}

/** Formats an instant in Riyadh time ("16 نوفمبر، 7:45 م"). */
export function fmtDateTime(d: Date | string | null | undefined, locale: "ar" | "en", opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }): string {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d) : d;
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", { timeZone: TZ, ...opts }).format(date);
}

export function fmtTime(d: Date | string | null | undefined, locale: "ar" | "en"): string {
  return fmtDateTime(d, locale, { hour: "numeric", minute: "2-digit" });
}

/** "08:00" -> "8:00 ص" / "8:00 am" */
export function fmtHhmm(hhmm: string, locale: "ar" | "en"): string {
  const [h, m] = hhmm.split(":").map(Number);
  const suffix = locale === "ar" ? (h < 12 ? "ص" : "م") : h < 12 ? "am" : "pm";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

/** Relative "منذ 5 د" style text for lists. */
export function fmtAgo(d: Date | string, locale: "ar" | "en", now: Date = new Date()): string {
  const t = typeof d === "string" ? new Date(d).getTime() : d.getTime();
  const min = Math.max(0, Math.round((now.getTime() - t) / 60_000));
  if (min < 1) return locale === "ar" ? "الآن" : "now";
  if (min < 60) return locale === "ar" ? `منذ ${min} د` : `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return locale === "ar" ? `منذ ${h} س` : `${h} h ago`;
  const days = Math.round(h / 24);
  return locale === "ar" ? `منذ ${days} ي` : `${days} d ago`;
}

export const WEEKDAYS = {
  ar: ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"],
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
};
export const WEEKDAYS_SHORT = {
  ar: ["أحد", "إثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"],
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
};
