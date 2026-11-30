// Money helpers. Amounts are SAR with two decimals, stored as DECIMAL(10,2) and handled as
// JavaScript numbers after rounding (all amounts in HomeBite are small enough).

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** Rounds up to the next 0.50 SAR (delivery fee rule). */
export function roundToHalf(n: number): number {
  return Math.ceil(n * 2 - 1e-9) / 2 + 0; // + 0 turns -0 into 0
}

export function pct(amount: number, rate: number): number {
  return round2((amount * rate) / 100);
}

export function toNumber(v: unknown): number {
  if (v === null || v === undefined) return 0;
  if (typeof v === "number") return v;
  if (typeof v === "string") return Number(v) || 0;
  if (typeof v === "object" && v !== null && "toNumber" in v && typeof (v as { toNumber: unknown }).toNumber === "function") {
    return (v as { toNumber: () => number }).toNumber();
  }
  return Number(v) || 0;
}

/** "88.00" style text (always Western digits, two decimals). */
export function fmtAmount(v: unknown): string {
  return toNumber(v).toFixed(2);
}

/** Amount with currency label in the interface language. */
export function fmtMoney(v: unknown, locale: "ar" | "en" = "ar"): string {
  const s = fmtAmount(v);
  return locale === "ar" ? `${s} ر.س` : `SAR ${s}`;
}
