// Next opening of a closed kitchen and the nearest bookable slot.
import { describe, expect, it } from "vitest";
import { bookableSlots, nextOpening, ORDER_DAYS_AHEAD, slotForMeal, weekdayClosedIn, type SlotsInput } from "@/domain/opening";
import { addDays, weekdayOf } from "@/lib/time";

// 2026-11-29 07:00 UTC = 10:00 in Riyadh
const NOW = new Date("2026-11-29T07:00:00Z");
const TODAY = "2026-11-29";
const WD = weekdayOf(TODAY);
const day = (offset: number) => addDays(TODAY, offset);
const wd = (offset: number) => weekdayOf(day(offset));

describe("nextOpening", () => {
  it("is null without working hours", () => {
    expect(nextOpening([], { now: NOW })).toBeNull();
  });

  it("opens later today when today's hours have not started", () => {
    expect(nextOpening([{ weekday: WD, openTime: "16:00", closeTime: "22:00" }], { now: NOW })).toEqual({ date: TODAY, time: "16:00" });
  });

  it("skips today once today's opening time has passed", () => {
    const hours = [
      { weekday: WD, openTime: "08:00", closeTime: "09:00" },
      { weekday: wd(2), openTime: "12:00", closeTime: "20:00" },
    ];
    expect(nextOpening(hours, { now: NOW })).toEqual({ date: day(2), time: "12:00" });
  });

  it("skips today when the cook closed by hand for the rest of the day", () => {
    const hours = [
      { weekday: WD, openTime: "16:00", closeTime: "22:00" },
      { weekday: wd(1), openTime: "16:00", closeTime: "22:00" },
    ];
    expect(nextOpening(hours, { now: NOW, closedToday: true })).toEqual({ date: day(1), time: "16:00" });
  });

  it("skips closed days and finds the same weekday next week", () => {
    const hours = [{ weekday: WD, openTime: "08:00", closeTime: "09:00" }];
    expect(nextOpening(hours, { now: NOW })).toEqual({ date: day(7), time: "08:00" });
    expect(nextOpening(hours, { now: NOW, closedDates: new Set([day(7)]) })).toBeNull();
  });
});

describe("weekdayClosedIn", () => {
  it("is open every day without hours, closed on weekdays without hours otherwise", () => {
    expect(weekdayClosedIn([], TODAY)).toBe(false);
    expect(weekdayClosedIn([{ weekday: WD }], TODAY)).toBe(false);
    expect(weekdayClosedIn([{ weekday: wd(1) }], TODAY)).toBe(true);
  });
});

describe("bookableSlots", () => {
  const base: SlotsInput = {
    now: NOW,
    windows: [
      { start: "18:00", end: "21:00" },
      { start: "12:00", end: "15:00" },
    ],
    leadHours: 2,
    hours: [],
    dailyCapacity: 5,
    exceptions: new Map(),
    used: new Map(),
  };

  it("gives one slot per bookable day with the earliest window that respects the lead time", () => {
    const slots = bookableSlots(base);
    expect(slots).toHaveLength(ORDER_DAYS_AHEAD);
    expect(slots[0]).toEqual({ date: TODAY, windowStart: "12:00", windowEnd: "15:00" });
    expect(slots[1]).toEqual({ date: day(1), windowStart: "12:00", windowEnd: "15:00" });
  });

  it("drops today's windows that start too soon", () => {
    const slots = bookableSlots({ ...base, leadHours: 3 }); // 12:00 is 2 h away, 18:00 is 8 h away
    expect(slots[0]).toEqual({ date: TODAY, windowStart: "18:00", windowEnd: "21:00" });
  });

  it("skips closed weekdays, closed days and full days", () => {
    const slots = bookableSlots({
      ...base,
      hours: [{ weekday: WD }, { weekday: wd(1) }, { weekday: wd(2) }, { weekday: wd(3) }],
      exceptions: new Map([[day(1), { isClosed: true, capacityOverride: null }]]),
      used: new Map([[TODAY, 5]]),
    });
    expect(slots.map((s) => s.date)).toEqual([day(2), day(3)]);
  });

  it("a kitchen closed by hand today offers no slot today (live check 1, issue 1)", () => {
    const slots = bookableSlots({ ...base, closedToday: true });
    expect(slots[0].date).toBe(day(1));
    expect(slots).toHaveLength(ORDER_DAYS_AHEAD - 1);
    // the same day the card says the kitchen opens
    const card = nextOpening([WD, wd(1)].map((weekday) => ({ weekday, openTime: "17:00", closeTime: "23:00" })), { now: NOW, closedToday: true });
    expect(card?.date).toBe(slots[0].date);
  });

  it("a window must start inside the working hours of its day", () => {
    const hours = [{ weekday: WD, openTime: "16:00", closeTime: "22:00" }, { weekday: wd(1), openTime: "10:00", closeTime: "22:00" }];
    const slots = bookableSlots({ ...base, hours });
    expect(slots[0]).toEqual({ date: TODAY, windowStart: "18:00", windowEnd: "21:00" }); // 12:00 is before the kitchen opens
    expect(slots[1]).toEqual({ date: day(1), windowStart: "12:00", windowEnd: "15:00" });
  });

  it("keeps the meals whose daily quantity is used up on a day", () => {
    const slots = bookableSlots({ ...base, soldOut: new Map([[TODAY, [7]]]) });
    expect(slots[0].soldOutMealIds).toEqual([7]);
    expect(slotForMeal(slots, [], 7)?.date).toBe(day(1));
    expect(slotForMeal(slots, [], 8)?.date).toBe(TODAY);
  });

  it("uses a day's capacity override", () => {
    const slots = bookableSlots({ ...base, exceptions: new Map([[TODAY, { isClosed: false, capacityOverride: 8 }]]), used: new Map([[TODAY, 6]]) });
    expect(slots[0].date).toBe(TODAY);
  });
});

describe("slotForMeal", () => {
  const slots = [0, 1, 2].map((i) => ({ date: day(i), windowStart: "12:00", windowEnd: "15:00" }));
  it("takes the nearest slot on a day the meal is offered", () => {
    expect(slotForMeal(slots, [])?.date).toBe(TODAY);
    expect(slotForMeal(slots, [wd(2)])?.date).toBe(day(2));
    expect(slotForMeal(slots, [wd(5)])).toBeNull();
  });
});
