// Password rule of the: 8+ characters with a letter and a digit.
import { describe, expect, it } from "vitest";
import { PASSWORD_MAX, PASSWORD_MIN, passwordChecks, passwordOk } from "@/lib/password";
import { passwordSchema } from "@/lib/validation";

describe("passwordChecks", () => {
  it("reports each part of the rule", () => {
    expect(passwordChecks("")).toEqual({ length: false, letter: false, digit: false });
    expect(passwordChecks("abcdefgh")).toEqual({ length: true, letter: true, digit: false });
    expect(passwordChecks("12345678")).toEqual({ length: true, letter: false, digit: true });
    expect(passwordChecks("abc1")).toEqual({ length: false, letter: true, digit: true });
  });

  it("accepts Arabic letters and Arabic-Indic digits", () => {
    expect(passwordOk("كلمةسر١٢")).toBe(true);
    expect(passwordOk("مرور2024")).toBe(true);
  });

  it("counts characters, not UTF-16 units", () => {
    // 7 characters (12 UTF-16 units), then 8 characters
    expect(passwordChecks("a1😀😀😀😀😀").length).toBe(false);
    expect(passwordChecks("a1😀😀😀😀😀😀").length).toBe(PASSWORD_MIN === 8);
  });
});

describe("passwordOk", () => {
  it("needs the length, a letter and a digit", () => {
    expect(passwordOk("HomeBite123")).toBe(true);
    expect(passwordOk("homebite")).toBe(false);
    expect(passwordOk("12345678")).toBe(false);
    expect(passwordOk("Ab1")).toBe(false);
  });

  it("refuses passwords longer than the maximum", () => {
    expect(passwordOk("a1" + "x".repeat(PASSWORD_MAX - 2))).toBe(true);
    expect(passwordOk("a1" + "x".repeat(PASSWORD_MAX - 1))).toBe(false);
  });
});

describe("passwordSchema", () => {
  it("gives the field code 'password' when the rule is not met", () => {
    const r = passwordSchema.safeParse("abcdefgh");
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].message).toBe("password");
    expect(passwordSchema.safeParse("abcdefg1").success).toBe(true);
  });
});
