// Safe "return to" paths.
import { describe, expect, it } from "vitest";
import { safeLocalPath } from "@/lib/url";

describe("safeLocalPath", () => {
  it("keeps paths inside the site, with their query and hash", () => {
    expect(safeLocalPath("/", "/x")).toBe("/");
    expect(safeLocalPath("/orders/12", "/")).toBe("/orders/12");
    expect(safeLocalPath("/checkout?step=2#pay", "/")).toBe("/checkout?step=2#pay");
    expect(safeLocalPath("/cook/menu?q=%D9%83%D8%A8%D8%B3%D8%A9", "/")).toBe("/cook/menu?q=%D9%83%D8%A8%D8%B3%D8%A9");
  });

  it("normalises dot segments", () => {
    expect(safeLocalPath("/a/../b", "/")).toBe("/b");
  });

  it("refuses other hosts in every spelling browsers accept", () => {
    for (const bad of ["//evil.example", "/\\evil.example", "/%5Cevil.example".replace("%5C", "\\"), "\\\\evil.example", "/\t/evil.example", "/\n/evil.example", "https://evil.example", "http:/evil.example", "evil.example", "javascript:alert(1)", " /x"]) {
      expect(safeLocalPath(bad, "/home")).toBe("/home");
    }
  });

  it("refuses empty, missing and overlong values", () => {
    expect(safeLocalPath("", "/f")).toBe("/f");
    expect(safeLocalPath(null, "/f")).toBe("/f");
    expect(safeLocalPath(undefined, "/f")).toBe("/f");
    expect(safeLocalPath(`/${"a".repeat(2100)}`, "/f")).toBe("/f");
  });
});
