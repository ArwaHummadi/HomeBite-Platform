// A text cell that starts with = + - @ , a tab or a carriage return would be run as a formula by a
// spreadsheet: a leading ' keeps it a plain text. Real numbers stay as they are.
export function csvSafe(v: unknown): string {
  const s = v === null || v === undefined ? "" : v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v);
  if (typeof v === "number") return s;
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}
