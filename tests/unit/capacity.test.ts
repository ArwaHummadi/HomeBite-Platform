// Daily capacity (D2 I.4).
import { describe, expect, it } from "vitest";
import { CAPACITY_CONSUMING_STATUSES, countsTowardCapacity, dayCapacity } from "@/domain/capacity";

describe("dayCapacity", () => {
  it("uses the cook's daily capacity when the day has no override", () => {
    expect(dayCapacity({ dailyCapacity: 10, capacityOverride: null, isClosed: false, used: 3 })).toEqual({ limit: 10, used: 3, remaining: 7, isClosed: false, isFull: false });
    expect(dayCapacity({ dailyCapacity: 10, capacityOverride: undefined, isClosed: false, used: 0 }).limit).toBe(10);
  });

  it("prefers the day's override", () => {
    const c = dayCapacity({ dailyCapacity: 10, capacityOverride: 5, isClosed: false, used: 5 });
    expect(c.limit).toBe(5);
    expect(c.remaining).toBe(0);
    expect(c.isFull).toBe(true);
  });

  it("is full when closed, whatever the numbers", () => {
    const c = dayCapacity({ dailyCapacity: 10, capacityOverride: null, isClosed: true, used: 0 });
    expect(c.isClosed).toBe(true);
    expect(c.isFull).toBe(true);
    expect(c.remaining).toBe(10);
  });

  it("never reports a negative remaining", () => {
    expect(dayCapacity({ dailyCapacity: 10, capacityOverride: null, isClosed: false, used: 12 }).remaining).toBe(0);
  });
});

describe("countsTowardCapacity", () => {
  it("counts every live and delivered order", () => {
    for (const s of ["pending", "preparing", "ready", "on_the_way", "delivered"]) expect(countsTowardCapacity(s)).toBe(true);
    expect(CAPACITY_CONSUMING_STATUSES).toHaveLength(5);
  });

  it("frees the slot of rejected and cancelled orders", () => {
    expect(countsTowardCapacity("rejected")).toBe(false);
    expect(countsTowardCapacity("cancelled")).toBe(false);
    expect(countsTowardCapacity("unknown")).toBe(false);
  });
});
