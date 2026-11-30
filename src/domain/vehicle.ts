// The driver's vehicle. No ERD change: the vehicle kind,
// make and model, year and colour are saved together in DRIVER.vehicle_type, separated by " · ",
// e.g. "car · Toyota Camry · 2020 · white" (kind and colour are list keys, shown in the page
// language). Older rows hold the kind only ("car"); they still read and display. The plate is
// checked by plate.ts. checkVehicleFields() is the one check used by the driver's registration and
// the administrator's vehicle form, on the server; the browser runs the same limits on the inputs.
import { labelOf, VEHICLE_TYPES, type ListItem } from "./lists";
import { formatPlate, parsePlate } from "./plate";

export const VEHICLE_COLORS: ListItem[] = [
  { key: "white", ar: "أبيض", en: "White" },
  { key: "black", ar: "أسود", en: "Black" },
  { key: "silver", ar: "فضي", en: "Silver" },
  { key: "grey", ar: "رمادي", en: "Grey" },
  { key: "red", ar: "أحمر", en: "Red" },
  { key: "blue", ar: "أزرق", en: "Blue" },
  { key: "green", ar: "أخضر", en: "Green" },
  { key: "beige", ar: "بيج", en: "Beige" },
  { key: "brown", ar: "بني", en: "Brown" },
  { key: "gold", ar: "ذهبي", en: "Gold" },
  { key: "other", ar: "لون آخر", en: "Other colour" },
];

/** Oldest model year accepted. */
export const VEHICLE_YEAR_MIN = 1980;
/** Model years may be this many years after the current year (next year's models are sold early). */
export const VEHICLE_YEAR_AHEAD = 1;
export const VEHICLE_MODEL_MIN = 2;
export const VEHICLE_MODEL_MAX = 40;
export const VEHICLE_SEPARATOR = " · ";

export interface Vehicle {
  /** VEHICLE_TYPES key: car | motorcycle | van */
  kind: string;
  /** make and model as typed, e.g. "Toyota Camry"; empty on older rows */
  model: string;
  year: number | null;
  /** VEHICLE_COLORS key; empty on older rows */
  color: string;
}

export function vehicleYearMax(now: Date = new Date()): number {
  return now.getUTCFullYear() + VEHICLE_YEAR_AHEAD;
}

/** The make and model with spaces tidied and the separator character removed. */
export function cleanModel(raw: string): string {
  return raw.replace(/[·|]/g, " ").replace(/\s+/g, " ").trim();
}

export function composeVehicle(v: Vehicle): string {
  const parts = [v.kind, cleanModel(v.model), v.year ? String(v.year) : "", v.color];
  if (!parts[1] && !parts[2] && !parts[3]) return v.kind;
  return parts.join(VEHICLE_SEPARATOR);
}

export function parseVehicle(stored: string | null | undefined): Vehicle {
  const parts = (stored ?? "").split(VEHICLE_SEPARATOR).map((p) => p.trim());
  const year = Number(parts[2]);
  return { kind: parts[0] ?? "", model: parts[1] ?? "", year: Number.isInteger(year) && year > 0 ? year : null, color: parts[3] ?? "" };
}

/** "سيارة · Toyota Camry · 2020 · أبيض" (or only the kind for older rows). */
export function vehicleLabel(stored: string | null | undefined, locale: "ar" | "en"): string {
  const v = parseVehicle(stored);
  const parts = [v.kind ? labelOf(VEHICLE_TYPES, v.kind, locale) : "", v.model, v.year ? String(v.year) : "", v.color ? labelOf(VEHICLE_COLORS, v.color, locale) : ""];
  return parts.filter(Boolean).join(VEHICLE_SEPARATOR);
}

/** The form field names of the vehicle and plate inputs. */
export const VEHICLE_FIELDS = ["vehicleType", "vehicleModel", "vehicleYear", "vehicleColor", "plateDigits", "plateLetters"] as const;
export type VehicleField = (typeof VEHICLE_FIELDS)[number];

export type VehicleCheck = { ok: true; vehicleType: string; plateNumber: string } | { ok: false; fields: Partial<Record<VehicleField, string>> };

/**
 * Checks the six inputs and returns the two stored values, or field -> error code (codes of the
 * shared form texts: required, min_chars:n, max_chars:n, min_value:n, max_value:n, whole, invalid,
 * and the plate codes of plate.ts).
 */
export function checkVehicleFields(get: (name: VehicleField) => string, now: Date = new Date()): VehicleCheck {
  const fields: Partial<Record<VehicleField, string>> = {};
  const kind = get("vehicleType").trim();
  if (!kind) fields.vehicleType = "required";
  else if (!VEHICLE_TYPES.some((v) => v.key === kind)) fields.vehicleType = "invalid";

  const model = cleanModel(get("vehicleModel"));
  if (!model) fields.vehicleModel = "required";
  else if (model.length < VEHICLE_MODEL_MIN) fields.vehicleModel = `min_chars:${VEHICLE_MODEL_MIN}`;
  else if (model.length > VEHICLE_MODEL_MAX) fields.vehicleModel = `max_chars:${VEHICLE_MODEL_MAX}`;

  const yearRaw = get("vehicleYear").trim();
  const year = Number(yearRaw);
  const yearMax = vehicleYearMax(now);
  if (!yearRaw) fields.vehicleYear = "required";
  else if (!Number.isFinite(year)) fields.vehicleYear = "number";
  else if (!Number.isInteger(year)) fields.vehicleYear = "whole";
  else if (year < VEHICLE_YEAR_MIN) fields.vehicleYear = `min_value:${VEHICLE_YEAR_MIN}`;
  else if (year > yearMax) fields.vehicleYear = `max_value:${yearMax}`;

  const color = get("vehicleColor").trim();
  if (!color) fields.vehicleColor = "required";
  else if (!VEHICLE_COLORS.some((c) => c.key === color)) fields.vehicleColor = "invalid";

  const plate = parsePlate(get("plateDigits"), get("plateLetters"));
  if (!plate.ok) fields[plate.field] = plate.code;

  if (Object.keys(fields).length || !plate.ok) return { ok: false, fields };
  return { ok: true, vehicleType: composeVehicle({ kind, model, year, color }), plateNumber: formatPlate(plate.plate) };
}
