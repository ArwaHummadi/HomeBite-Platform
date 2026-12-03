import { describe, expect, it } from "vitest";
import { digitsOnly, toWesternDigits } from "@/lib/digits";

describe("digits", () => {
  it("maps Arabic-Indic and Persian digits to 0-9", () => {
    expect(toWesternDigits("٠١٢٣٤٥٦٧٨٩")).toBe("0123456789");
    expect(toWesternDigits("۰۱۲۳۴۵۶۷۸۹")).toBe("0123456789");
  });
  it("keeps only digits", () => {
    expect(digitsOnly("٤٨ 21")).toBe("4821");
    expect(digitsOnly("ab-12")).toBe("12");
    expect(digitsOnly("")).toBe("");
  });
});
