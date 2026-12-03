// (a spreadsheet formula in a CSV cell) and (the same city name twice).
import { describe, expect, it } from "vitest";
import { cityKey } from "@/domain/city";
import { csvSafe } from "@/lib/csv";

describe("csvSafe", () => {
  it("puts a quote before a cell that would run as a formula", () => {
    for (const v of ["=HYPERLINK(\"x\")", "+1+1", "-2+3", "@SUM(A1)", "\tcmd", "\rcmd"]) expect(csvSafe(v).startsWith("'"), v).toBe(true);
  });

  it("leaves normal text, Arabic text and numbers alone", () => {
    expect(csvSafe("مطبخ نورة")).toBe("مطبخ نورة");
    expect(csvSafe("Kitchen = good")).toBe("Kitchen = good");
    expect(csvSafe(-12.5)).toBe("-12.5");
    expect(csvSafe(0)).toBe("0");
    expect(csvSafe(null)).toBe("");
    expect(csvSafe(new Date("2026-11-28T10:00:00Z"))).toBe("2026-11-28T10:00:00.000Z");
  });
});

describe("cityKey", () => {
  it("ignores case and spaces", () => {
    expect(cityKey("Al Khobar")).toBe(cityKey(" alkhobar "));
    expect(cityKey("الخُبر")).toBe(cityKey("الخُبر "));
    expect(cityKey("Riyadh")).not.toBe(cityKey("Jeddah"));
  });
});
