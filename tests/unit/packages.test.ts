// Package calendar rules (D2 I.6).
import { describe, expect, it } from "vitest";
import { canChangeBooking, checkPackageQuantities, dayState, daysLeft, expiryDate, mealAvailableOnWeekday, remainingQuantity, windowIsBookable, windowLabel, windowSort, type CalendarDayInput } from "@/domain/packages";

const day: CalendarDayInput = {
  date: "2026-11-12",
  today: "2026-11-08",
  expiresAt: "2026-12-02",
  remainingMeals: 7,
  isClosed: false,
  isFull: false,
  hasBooking: false,
  allWindowsInsideLeadTime: false,
};

describe("dayState precedence", () => {
  it("is bookable when nothing blocks the day", () => {
    expect(dayState(day)).toBe("bookable");
  });

  it("a booking wins over everything, even a past day", () => {
    expect(dayState({ ...day, hasBooking: true, date: "2026-11-01", isClosed: true })).toBe("booked");
  });

  it("then past, then expired", () => {
    expect(dayState({ ...day, date: "2026-11-07", isClosed: true })).toBe("past");
    expect(dayState({ ...day, date: "2026-12-03", isClosed: true })).toBe("expired");
    expect(dayState({ ...day, date: "2026-12-02" })).toBe("bookable"); // the expiry day itself is still usable
  });

  it("then closed, full, lead time and no credit", () => {
    expect(dayState({ ...day, isClosed: true, isFull: true, allWindowsInsideLeadTime: true, remainingMeals: 0 })).toBe("closed");
    expect(dayState({ ...day, isFull: true, allWindowsInsideLeadTime: true, remainingMeals: 0 })).toBe("full");
    expect(dayState({ ...day, allWindowsInsideLeadTime: true, remainingMeals: 0 })).toBe("lead_time");
    expect(dayState({ ...day, remainingMeals: 0 })).toBe("no_credit");
  });
});

describe("windowIsBookable / canChangeBooking", () => {
  // 2026-11-10 12:00 Riyadh = 2026-11-10T09:00:00Z
  it("needs the lead time before the window start", () => {
    expect(windowIsBookable("2026-11-10", "12:00", 12, new Date("2026-11-09T21:00:00Z"))).toBe(true); // exactly 12 h
    expect(windowIsBookable("2026-11-10", "12:00", 12, new Date("2026-11-09T21:01:00Z"))).toBe(false);
    expect(windowIsBookable("2026-11-10", "12:00", 12, new Date("2026-11-08T12:00:00Z"))).toBe(true);
  });

  it("allows changes until the cut-off before the window", () => {
    expect(canChangeBooking("2026-11-10", "12:00", 4, new Date("2026-11-10T05:00:00Z"))).toBe(true); // exactly 4 h
    expect(canChangeBooking("2026-11-10", "12:00", 4, new Date("2026-11-10T05:00:01Z"))).toBe(false);
    expect(canChangeBooking("2026-11-10", "12:00", 6, new Date("2026-11-10T03:30:00Z"))).toBe(false);
  });
});

describe("mealAvailableOnWeekday", () => {
  it("is always available without restrictions and only on listed weekdays otherwise", () => {
    expect(mealAvailableOnWeekday([], "2026-11-10")).toBe(true);
    expect(mealAvailableOnWeekday([0, 4], "2026-11-12")).toBe(true); // Thursday
    expect(mealAvailableOnWeekday([0, 4], "2026-11-08")).toBe(true); // Sunday
    expect(mealAvailableOnWeekday([0, 4], "2026-11-10")).toBe(false); // Tuesday
  });
});

describe("remainingQuantity / expiryDate / daysLeft", () => {
  it("tracks fixed quantities and leaves free meals unlimited", () => {
    expect(remainingQuantity(null, 5)).toBeNull();
    expect(remainingQuantity(3, 1)).toBe(2);
    expect(remainingQuantity(2, 5)).toBe(0);
  });

  it("computes the expiry from the validity in days", () => {
    expect(expiryDate("2026-11-08", 30)).toBe("2026-12-08");
    expect(expiryDate("2026-11-02", 60)).toBe("2027-01-01");
  });

  it("counts the days left until expiry", () => {
    expect(daysLeft("2026-11-20", "2026-11-08")).toBe(12);
    expect(daysLeft("2026-11-08", "2026-11-08")).toBe(0);
    expect(daysLeft("2026-11-01", "2026-11-08")).toBe(-7);
  });
});

describe("windowLabel / windowSort", () => {
  it("formats and sorts windows by start time", () => {
    expect(windowLabel("12:00", "14:00")).toBe("12:00–14:00");
    const sorted = [{ start: "19:00" }, { start: "08:00" }, { start: "12:00" }].sort(windowSort);
    expect(sorted.map((w) => w.start)).toEqual(["08:00", "12:00", "19:00"]);
  });
});

describe("checkPackageQuantities", () => {
  it("is none_selected without meals", () => {
    expect(checkPackageQuantities({ total: 10, meals: [] }).status).toBe("none_selected");
  });

  it("is over when the fixed quantities pass the total", () => {
    const r = checkPackageQuantities({ total: 3, meals: [{ fixedQty: 5 }] });
    expect(r).toMatchObject({ status: "over", set: 5, total: 3, left: 0 });
    expect(checkPackageQuantities({ total: 3, meals: [{ fixedQty: 5 }, { fixedQty: null }] }).status).toBe("over"); // even with an any-quantity meal
  });

  it("is under when every meal is fixed and the sum is lower", () => {
    const r = checkPackageQuantities({ total: 20, meals: [{ fixedQty: 5 }, { fixedQty: 5 }] });
    expect(r).toMatchObject({ status: "under", set: 10, left: 10 });
  });

  it("is ok when the sum equals the total", () => {
    expect(checkPackageQuantities({ total: 20, meals: [{ fixedQty: 12 }, { fixedQty: 8 }] }).status).toBe("ok");
  });

  it("is ok with fewer fixed meals when one meal is any quantity", () => {
    expect(checkPackageQuantities({ total: 20, meals: [{ fixedQty: 5 }, { fixedQty: null }] }).status).toBe("ok");
    expect(checkPackageQuantities({ total: 20, meals: [{ fixedQty: null }] }).status).toBe("ok");
  });
});
