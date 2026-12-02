// Durations in words for sentences such as «تبقى الحالة «متاح» لمدة ساعة بعد تسجيل الخروج» and
// «لم يتم تحديث الموقع منذ 45 دقيقة». Arabic uses the dual and the 3-10 plural forms.

type Unit = "second" | "minute" | "hour" | "day";

const AR: Record<Unit, { one: string; two: string; few: string; many: string }> = {
  second: { one: "ثانية", two: "ثانيتين", few: "ثوانٍ", many: "ثانية" },
  minute: { one: "دقيقة", two: "دقيقتين", few: "دقائق", many: "دقيقة" },
  hour: { one: "ساعة", two: "ساعتين", few: "ساعات", many: "ساعة" },
  day: { one: "يوم", two: "يومين", few: "أيام", many: "يوماً" },
};

const EN: Record<Unit, [string, string]> = {
  second: ["second", "seconds"],
  minute: ["minute", "minutes"],
  hour: ["hour", "hours"],
  day: ["day", "days"],
};

function words(n: number, unit: Unit, locale: "ar" | "en"): string {
  if (locale === "en") return `${n} ${n === 1 ? EN[unit][0] : EN[unit][1]}`;
  const f = AR[unit];
  if (n === 1) return f.one;
  if (n === 2) return f.two;
  if (n >= 3 && n <= 10) return `${n} ${f.few}`;
  return `${n} ${f.many}`;
}

/** An exact span: whole hours as hours ("ساعة", "ساعتين", "3 ساعات"), anything else in minutes. */
export function fmtSpanMinutes(minutes: number, locale: "ar" | "en"): string {
  const m = Math.max(0, Math.round(minutes));
  if (m >= 60 && m % 60 === 0) return words(m / 60, "hour", locale);
  return words(m, "minute", locale);
}

/** A rounded elapsed time: minutes under an hour, hours under a day, then days. */
export function fmtElapsedMinutes(minutes: number, locale: "ar" | "en"): string {
  const m = Math.max(0, Math.floor(minutes));
  if (m < 60) return words(m, "minute", locale);
  if (m < 24 * 60) return words(Math.floor(m / 60), "hour", locale);
  return words(Math.floor(m / (24 * 60)), "day", locale);
}

/** A rounded elapsed time from seconds: seconds under a minute, then as fmtElapsedMinutes. */
export function fmtElapsedSeconds(seconds: number, locale: "ar" | "en"): string {
  const s = Math.max(0, Math.floor(seconds));
  if (s < 60) return words(s, "second", locale);
  return fmtElapsedMinutes(s / 60, locale);
}
