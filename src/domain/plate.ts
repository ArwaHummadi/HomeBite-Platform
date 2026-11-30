// Saudi private plate numbers: 1 to 4 digits and 1 to
// 3 letters from the 17 letters used on Saudi plates. The driver may type Arabic or Latin letters,
// Arabic-Indic or Latin digits, with or without spaces; one canonical form is stored in
// DRIVER.plate_number, e.g. «ا ب ح 4521» (letters in Arabic reading order, then the digits).

export interface PlateLetter {
  ar: string;
  en: string;
}

/** The plate letters, Arabic with the Latin letter printed under it on the plate. */
export const PLATE_LETTERS: PlateLetter[] = [
  { ar: "ا", en: "A" },
  { ar: "ب", en: "B" },
  { ar: "ح", en: "J" },
  { ar: "د", en: "D" },
  { ar: "ر", en: "R" },
  { ar: "س", en: "S" },
  { ar: "ص", en: "X" },
  { ar: "ط", en: "T" },
  { ar: "ع", en: "E" },
  { ar: "ق", en: "G" },
  { ar: "ك", en: "K" },
  { ar: "ل", en: "L" },
  { ar: "م", en: "Z" },
  { ar: "ن", en: "N" },
  { ar: "هـ", en: "H" },
  { ar: "و", en: "U" },
  { ar: "ى", en: "V" },
];

export const PLATE_DIGITS_MIN = 1;
export const PLATE_DIGITS_MAX = 4;
export const PLATE_LETTERS_MIN = 1;
export const PLATE_LETTERS_MAX = 3;

/** Field error codes of the plate (texts in common.ts, block). */
export type PlateCode = "required" | "plate_digits" | "plate_letters" | "plate_letter";

export interface Plate {
  /** ASCII digits, e.g. "4521" */
  digits: string;
  /** canonical Arabic letters in reading order, e.g. ["ا","ب","ح"] */
  letters: string[];
}

/** Arabic-Indic (٠-٩) and Eastern Arabic-Indic (۰-۹) digits become 0-9. */
export function toAsciiDigits(s: string): string {
  return s.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0));
}

/** 0-9 become Arabic-Indic digits (the top row of the plate). */
export function toArabicDigits(s: string): string {
  return s.replace(/[0-9]/g, (c) => String.fromCharCode(0x0660 + Number(c)));
}

const BY_LATIN = new Map(PLATE_LETTERS.map((l) => [l.en, l.ar]));
const ALLOWED_AR = new Set(PLATE_LETTERS.map((l) => l.ar));
const LATIN_OF = new Map(PLATE_LETTERS.map((l) => [l.ar, l.en]));

/** One typed character -> canonical plate letter, or null when it is not a plate letter. */
function canonicalLetter(ch: string): string | null {
  const up = ch.toUpperCase();
  if (BY_LATIN.has(up)) return BY_LATIN.get(up)!;
  let c = ch;
  if (c === "أ" || c === "إ" || c === "آ" || c === "ٱ") c = "ا";
  if (c === "ي" || c === "ئ") c = "ى";
  if (c === "ه") c = "هـ"; // the tatweel was removed before; the canonical letter keeps it
  return ALLOWED_AR.has(c) ? c : null;
}

/** The letters typed so far as plate letters (for the live preview); unknown characters are skipped. */
export function previewPlateLetters(raw: string): PlateLetter[] {
  const out: PlateLetter[] = [];
  for (const ch of Array.from(raw.replace(/[\s\-_.ـ]/g, ""))) {
    const l = canonicalLetter(ch);
    if (l) out.push({ ar: l, en: LATIN_OF.get(l) ?? "" });
  }
  return out.slice(0, PLATE_LETTERS_MAX);
}

/** The digits part: empty, wrong count or not digits -> a code; else the ASCII digits. */
export function parsePlateDigits(raw: string): { ok: true; digits: string } | { ok: false; code: PlateCode } {
  const s = toAsciiDigits(raw).replace(/[\s\-_.]/g, "");
  if (!s) return { ok: false, code: "required" };
  if (!/^\d+$/.test(s) || s.length < PLATE_DIGITS_MIN || s.length > PLATE_DIGITS_MAX || /^0+$/.test(s)) return { ok: false, code: "plate_digits" };
  return { ok: true, digits: s };
}

/** The letters part: empty, a letter not used on plates, or a wrong count -> a code; else the letters. */
export function parsePlateLetters(raw: string): { ok: true; letters: string[] } | { ok: false; code: PlateCode; bad?: string } {
  const chars = Array.from(raw.replace(/[\s\-_.ـ]/g, "")); // spaces, dashes and the tatweel of «هـ»
  if (!chars.length) return { ok: false, code: "required" };
  const letters: string[] = [];
  for (const ch of chars) {
    const l = canonicalLetter(ch);
    if (!l) return { ok: false, code: "plate_letter", bad: ch };
    letters.push(l);
  }
  if (letters.length < PLATE_LETTERS_MIN || letters.length > PLATE_LETTERS_MAX) return { ok: false, code: "plate_letters" };
  return { ok: true, letters };
}

/** Both parts at once; the code names the part that is wrong. */
export function parsePlate(digitsRaw: string, lettersRaw: string): { ok: true; plate: Plate } | { ok: false; field: "plateDigits" | "plateLetters"; code: PlateCode } {
  const d = parsePlateDigits(digitsRaw);
  if (!d.ok) return { ok: false, field: "plateDigits", code: d.code };
  const l = parsePlateLetters(lettersRaw);
  if (!l.ok) return { ok: false, field: "plateLetters", code: l.code };
  return { ok: true, plate: { digits: d.digits, letters: l.letters } };
}

/** The stored form: «ا ب ح 4521». */
export function formatPlate(p: Plate): string {
  return `${p.letters.join(" ")} ${p.digits}`;
}

/** Latin letters of the plate in plate order, e.g. "A B J". */
export function plateLatinLetters(p: Plate): string {
  return p.letters.map((l) => LATIN_OF.get(l) ?? "").join(" ");
}

/**
 * Reads a stored plate back into its parts (for the edit form). Old free-text plates that do not
 * follow the rule return null, so the form starts empty and the admin types the plate again.
 */
export function parseStoredPlate(stored: string | null | undefined): Plate | null {
  const s = (stored ?? "").trim();
  const m = s.match(/^(.*?)\s*([0-9٠-٩۰-۹]{1,4})$/);
  if (!m) return null;
  const r = parsePlate(m[2], m[1]);
  return r.ok ? r.plate : null;
}
