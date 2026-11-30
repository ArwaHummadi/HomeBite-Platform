// Contract between Server Actions and <ActionForm>. Actions return codes, never texts; the page
// builds the code -> text map with t() (formTexts) and the client form shows it.
// Field codes may carry one limit after a colon ("min_chars:2"), see src/lib/formCodes.ts.
import type { ZodError, ZodIssue } from "zod";
import type { TFunction } from "@/i18n/config";
import { withValue } from "@/lib/formCodes";
import { PASSWORD_MIN } from "@/lib/password";

export type FormState = {
  /** form-level error code, looked up in the texts map (e.g. bad_credentials, locked) */
  error?: string;
  /** placeholders of the error or success text, e.g. { minutes: 15 } or { id: 12 } */
  vars?: Record<string, string | number>;
  /** field name -> error code (required, invalid, email, phone, password, match, taken, file, location, min_chars:2 …) */
  fields?: Record<string, string>;
  /** success code shown as a green message and a toast (e.g. sent, saved) */
  ok?: string;
} | null;

/** Messages that are already field codes (set with `{ message: "<code>" }` in the schemas). */
const MESSAGE_CODES = ["phone", "match", "file", "image", "taken", "location", "required", "password"];

/** Converts Zod issues into field -> code, one code per field (the first issue wins). */
export function zodFields(err: ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of err.issues) {
    const field = String(issue.path[0] ?? "_");
    if (out[field]) continue;
    out[field] = codeOf(field, issue);
  }
  return out;
}

function codeOf(field: string, issue: ZodIssue): string {
  if (MESSAGE_CODES.includes(issue.message)) return issue.message;
  if (field === "latitude" || field === "longitude") return "location";
  switch (issue.code) {
    case "too_small": {
      const min = Number(issue.minimum);
      if (issue.type === "string") return min <= 1 ? "required" : withValue("min_chars", min);
      if (issue.type === "number") return issue.inclusive ? withValue("min_value", min) : withValue("gt_value", min);
      if (issue.type === "array" || issue.type === "set") return min <= 1 ? "required" : withValue("min_items", min);
      return "required";
    }
    case "too_big": {
      const max = Number(issue.maximum);
      if (issue.type === "string") return withValue("max_chars", max);
      if (issue.type === "number") return issue.inclusive ? withValue("max_value", max) : withValue("lt_value", max);
      if (issue.type === "array" || issue.type === "set") return withValue("max_items", max);
      return "invalid";
    }
    case "invalid_type":
      if (issue.received === "undefined" || issue.received === "null") return "required";
      return issue.expected === "number" || issue.expected === "integer" ? "number" : "invalid";
    case "invalid_string":
      return issue.validation === "email" ? "email" : "invalid";
    case "invalid_enum_value":
      return issue.received === "" ? "required" : "invalid";
    default:
      return "invalid";
  }
}

/** Code -> text map for <ActionForm>, built on the server with the page's translator. */
export function formTexts(t: TFunction): Record<string, string> {
  return {
    generic: t("common.error.generic"),
    required: t("common.error.required"),
    invalid: t("common.error.invalid"),
    validation: t("common.error.invalid"),
    email: t("common.error.email"),
    phone: t("common.error.phone"),
    password: t("common.error.password", { n: PASSWORD_MIN }),
    match: t("common.error.passwordMatch"),
    taken: t("common.error.emailTaken"),
    bad_credentials: t("common.error.badCredentials"),
    locked: t("common.error.locked"),
    suspended: t("common.error.suspended"),
    forbidden: t("common.error.forbidden"),
    not_found: t("common.error.notFound"),
    file: t("common.error.file"),
    image: t("common.error.image"),
    location: t("loc.required"),
    reset_invalid: t("common.resetInvalid"),
    sent: t("common.resetSent"),
    done: t("common.resetDone"),
    saved: t("common.saved"),
    // Limits ({n} is filled from the code), number checks, uploads and transport failures
    min_chars: t("common.error.minChars"),
    max_chars: t("common.error.maxChars"),
    min_value: t("common.error.minValue"),
    max_value: t("common.error.maxValue"),
    gt_value: t("common.error.gtValue"),
    lt_value: t("common.error.ltValue"),
    min_items: t("common.error.minItems"),
    max_items: t("common.error.maxItems"),
    whole: t("common.error.whole"),
    step: t("common.error.step"),
    number: t("common.error.number"),
    file_big: t("common.error.fileBig"),
    file_type: t("common.error.fileType"),
    image_type: t("common.error.imageType"),
    file_busy: t("common.error.fileBusy"),
    files_total: t("common.error.filesTotal"),
    network: t("common.error.network"),
    server: t("common.error.server"),
    stale: t("common.error.stale"),
    // Rate limits on login, forgot password and registration ({minutes} from the action)
    rate_limited: t("common.error.rateLimited"),
  };
}
