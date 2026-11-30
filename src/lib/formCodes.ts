// Field error codes shared by the server (zodFields in formState.ts) and the browser (<ActionForm>).
// A code is a key of the form's texts map, optionally followed by one value after a colon:
//   "required", "email", "min_chars:2", "max_value:99999", "file_big:8"
// The value fills the {n} placeholder of the text, so every limit message shows the real limit.

/** Builds "key:n" (or just "key" when there is no value). */
export function withValue(key: string, n?: string | number | bigint | null): string {
  return n === undefined || n === null || n === "" ? key : `${key}:${String(n)}`;
}

/** Splits "min_chars:2" into { key: "min_chars", n: "2" }. */
export function splitCode(code: string): { key: string; n?: string } {
  const i = code.indexOf(":");
  return i < 0 ? { key: code } : { key: code.slice(0, i), n: code.slice(i + 1) };
}

/** Replaces {name} placeholders. */
export function fillText(s: string, vars?: Record<string, string | number>): string {
  if (!vars) return s;
  let out = s;
  for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, String(v));
  return out;
}

/** Text of a field code in the form's texts map; unknown codes fall back to the generic "invalid". */
export function fieldText(code: string, texts: Record<string, string>): string {
  const { key, n } = splitCode(code);
  const s = texts[key] ?? texts.invalid ?? key;
  return n === undefined ? s : fillText(s, { n });
}

/** Saudi mobile number as the server accepts it: 05xxxxxxxx, +9665xxxxxxxx or 9665xxxxxxxx. */
export function isSaudiMobile(raw: string): boolean {
  return /^(05\d{8}|\+9665\d{8}|9665\d{8})$/.test(raw.trim().replace(/[\s-]/g, ""));
}

/** The parts of the browser's ValidityState the mapping reads (plain object, testable on the server). */
export interface ValidityLike {
  valid: boolean;
  valueMissing?: boolean;
  typeMismatch?: boolean;
  tooShort?: boolean;
  tooLong?: boolean;
  rangeUnderflow?: boolean;
  rangeOverflow?: boolean;
  stepMismatch?: boolean;
  patternMismatch?: boolean;
  badInput?: boolean;
  customError?: boolean;
}

export interface ControlAttrs {
  type: string;
  minLength?: number;
  maxLength?: number;
  min?: string;
  max?: string;
  step?: string;
  /** the message given to setCustomValidity, which our controls set to an error code */
  customMessage?: string;
  /** optional code for a pattern mismatch (data-pattern-code) */
  patternCode?: string;
}

/**
 * Browser constraint check -> our error code, so the message is ours (page language) and never the
 * browser's own bubble. Null when the control is valid.
 */
export function codeFromValidity(v: ValidityLike, a: ControlAttrs): string | null {
  if (v.valid) return null;
  if (v.customError && a.customMessage) return a.customMessage;
  if (v.valueMissing) return "required";
  if (v.badInput) return "number";
  if (v.typeMismatch) return a.type === "email" ? "email" : "invalid";
  if (v.tooShort) return withValue("min_chars", a.minLength);
  if (v.tooLong) return withValue("max_chars", a.maxLength);
  if (v.rangeUnderflow) return withValue("min_value", a.min);
  if (v.rangeOverflow) return withValue("max_value", a.max);
  if (v.stepMismatch) return !a.step || a.step === "1" ? "whole" : withValue("step", a.step);
  if (v.patternMismatch) return a.patternCode || "invalid";
  return "invalid";
}
