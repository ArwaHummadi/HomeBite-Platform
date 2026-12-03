// Field codes of the forms: browser constraint -> our code, server Zod -> the same
// codes with their limits, and the texts with the limit filled in.
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { zodFields } from "@/components/auth/formState";
import { codeFromValidity, fieldText, isSaudiMobile, splitCode, withValue } from "@/lib/formCodes";
import { nameSchema, passwordSchema, phoneSchema, priceSchema } from "@/lib/validation";

const valid = { valid: true };

describe("codeFromValidity", () => {
  it("maps each browser constraint to our code", () => {
    expect(codeFromValidity(valid, { type: "text" })).toBeNull();
    expect(codeFromValidity({ valid: false, valueMissing: true }, { type: "text" })).toBe("required");
    expect(codeFromValidity({ valid: false, typeMismatch: true }, { type: "email" })).toBe("email");
    expect(codeFromValidity({ valid: false, tooShort: true }, { type: "text", minLength: 2 })).toBe("min_chars:2");
    expect(codeFromValidity({ valid: false, tooLong: true }, { type: "text", maxLength: 100 })).toBe("max_chars:100");
    expect(codeFromValidity({ valid: false, rangeUnderflow: true }, { type: "number", min: "0.5" })).toBe("min_value:0.5");
    expect(codeFromValidity({ valid: false, rangeOverflow: true }, { type: "number", max: "365" })).toBe("max_value:365");
    expect(codeFromValidity({ valid: false, badInput: true }, { type: "number" })).toBe("number");
  });

  it("tells whole numbers from other steps", () => {
    expect(codeFromValidity({ valid: false, stepMismatch: true }, { type: "number", step: "1" })).toBe("whole");
    expect(codeFromValidity({ valid: false, stepMismatch: true }, { type: "number", step: "" })).toBe("whole");
    expect(codeFromValidity({ valid: false, stepMismatch: true }, { type: "number", step: "0.5" })).toBe("step:0.5");
  });

  it("uses the code a control set with setCustomValidity", () => {
    expect(codeFromValidity({ valid: false, customError: true }, { type: "file", customMessage: "file_big:8" })).toBe("file_big:8");
  });
});

describe("codes and texts", () => {
  const texts = { required: "Required", min_chars: "Use at least {n} characters.", invalid: "Invalid" };

  it("splits and fills the limit", () => {
    expect(withValue("min_chars", 2)).toBe("min_chars:2");
    expect(withValue("email")).toBe("email");
    expect(splitCode("max_value:99999")).toEqual({ key: "max_value", n: "99999" });
    expect(fieldText("min_chars:2", texts)).toBe("Use at least 2 characters.");
    expect(fieldText("required", texts)).toBe("Required");
    expect(fieldText("unknown_code", texts)).toBe("Invalid");
  });
});

describe("isSaudiMobile", () => {
  it("accepts the three Saudi formats only", () => {
    expect(isSaudiMobile("0551234567")).toBe(true);
    expect(isSaudiMobile("055 123 4567")).toBe(true);
    expect(isSaudiMobile("+966551234567")).toBe(true);
    expect(isSaudiMobile("966551234567")).toBe(true);
    expect(isSaudiMobile("0451234567")).toBe(false);
    expect(isSaudiMobile("12345")).toBe(false);
  });
});

describe("zodFields", () => {
  const schema = z.object({
    firstName: nameSchema,
    phone: phoneSchema,
    password: passwordSchema,
    price: priceSchema,
    note: z.string().max(10),
    label: z.string().trim().min(1),
    qty: z.coerce.number().int().min(1).max(50),
    kind: z.enum(["a", "b"]),
  });

  it("returns the same codes as the browser, with the limits", () => {
    const r = schema.safeParse({ firstName: "A", phone: "123", password: "abcdefgh", price: "0", note: "x".repeat(11), label: " ", qty: "60", kind: "" });
    expect(r.success).toBe(false);
    if (r.success) return;
    expect(zodFields(r.error)).toEqual({
      firstName: "min_chars:2",
      phone: "phone",
      password: "password",
      price: "gt_value:0",
      note: "max_chars:10",
      label: "required",
      qty: "max_value:50",
      kind: "required",
    });
  });

  it("says 'number' for text in a number field", () => {
    const r = z.object({ qty: z.coerce.number() }).safeParse({ qty: "abc" });
    expect(r.success).toBe(false);
    if (!r.success) expect(zodFields(r.error)).toEqual({ qty: "number" });
  });
});
