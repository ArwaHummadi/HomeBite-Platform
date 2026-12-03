// One range rule for the administrator and cook reports and their CSV files.
import { describe, expect, it } from "vitest";
import { resolveRange } from "@/domain/report-range";

const TODAY = "2026-11-28";

describe("resolveRange", () => {
  it("uses the last 30 days without a note when nothing is given", () => {
    const r = resolveRange({}, TODAY, 366);
    expect(r).toEqual({ from: "2026-10-30", to: TODAY, groupBy: "day", notes: [] });
  });

  it("keeps a good range untouched", () => {
    const r = resolveRange({ from: "2026-11-01", to: "2026-11-10", groupBy: "week" }, TODAY, 366);
    expect(r).toMatchObject({ from: "2026-11-01", to: "2026-11-10", groupBy: "week", notes: [] });
  });

  it("swaps a reversed range and says so", () => {
    const r = resolveRange({ from: "2026-12-01", to: "2026-11-01" }, TODAY, 366);
    expect(r.from).toBe("2026-11-01");
    expect(r.to).toBe("2026-12-01");
    expect(r.notes.map((n) => n.code)).toEqual(["swapped"]);
  });

  it("reports a date that cannot be read", () => {
    const r = resolveRange({ from: "2026-02-31", to: "2026-11-10" }, TODAY, 366);
    expect(r.notes.map((n) => n.code)).toContain("bad_date");
    expect(r.to).toBe("2026-11-10");
    expect(r.from).toBe("2026-10-12");
  });

  it("shortens a range longer than the setting from its start and says so", () => {
    const r = resolveRange({ from: "2021-01-01", to: "2026-11-01" }, TODAY, 366);
    expect(r.to).toBe("2026-11-01");
    expect(r.from).toBe("2025-11-01");
    expect(r.notes).toEqual([{ code: "capped", vars: { days: 366, from: "2025-11-01", to: "2026-11-01" } }]);
  });

  it("accepts exactly the longest range", () => {
    const r = resolveRange({ from: "2026-10-01", to: "2026-10-30" }, TODAY, 30);
    expect(r.notes).toEqual([]);
  });
});
