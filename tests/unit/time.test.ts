// Riyadh time helpers (UTC+3, Sunday = 0, Western digits).
import { describe, expect, it } from "vitest";
import { addDays, dateOnly, diffDays, fmtAgo, fmtHhmm, hhmmToMinutes, minutesBetween, minutesToHhmm, riyadhDateString, riyadhDateTime, riyadhTimeString, riyadhWeekday, toDbDate, weekdayOf } from "@/lib/time";

describe("Riyadh offset", () => {
  it("moves the business day forward after 21:00 UTC", () => {
    expect(riyadhDateString(new Date("2026-11-08T20:59:00Z"))).toBe("2026-11-08");
    expect(riyadhDateString(new Date("2026-11-08T21:00:00Z"))).toBe("2026-11-09");
    expect(riyadhTimeString(new Date("2026-11-08T21:30:00Z"))).toBe("00:30");
    expect(riyadhTimeString(new Date("2026-11-08T09:05:00Z"))).toBe("12:05");
  });

  it("builds an instant from a Riyadh date and time", () => {
    expect(riyadhDateTime("2026-11-08", "12:00").toISOString()).toBe("2026-11-08T09:00:00.000Z");
    expect(riyadhDateTime("2026-11-08").toISOString()).toBe("2026-11-07T21:00:00.000Z");
  });
});

describe("weekdays", () => {
  it("uses Sunday = 0", () => {
    expect(weekdayOf("2026-11-08")).toBe(0); // Sunday
    expect(weekdayOf("2026-11-12")).toBe(4); // Thursday
    expect(weekdayOf("2026-11-13")).toBe(5); // Friday
    expect(weekdayOf("2026-11-14")).toBe(6); // Saturday
  });

  it("computes the weekday of an instant in Riyadh", () => {
    expect(riyadhWeekday(new Date("2026-11-07T21:30:00Z"))).toBe(0); // already Sunday in Riyadh
    expect(riyadhWeekday(new Date("2026-11-07T20:30:00Z"))).toBe(6);
  });
});

describe("addDays / diffDays", () => {
  it("adds and subtracts across month and year ends", () => {
    expect(addDays("2026-11-08", 30)).toBe("2026-12-08");
    expect(addDays("2026-01-31", 1)).toBe("2026-02-01");
    expect(addDays("2026-11-08", -8)).toBe("2026-10-31");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-11-08", 0)).toBe("2026-11-08");
  });

  it("measures whole days with a sign", () => {
    expect(diffDays("2026-11-08", "2026-12-08")).toBe(30);
    expect(diffDays("2026-12-08", "2026-11-08")).toBe(-30);
    expect(diffDays("2026-11-08", "2026-11-08")).toBe(0);
  });
});

describe("HH:MM helpers", () => {
  it("converts to and from minutes and wraps around midnight", () => {
    expect(hhmmToMinutes("12:30")).toBe(750);
    expect(minutesToHhmm(750)).toBe("12:30");
    expect(minutesToHhmm(-30)).toBe("23:30");
    expect(minutesToHhmm(1440)).toBe("00:00");
    expect(minutesToHhmm(5)).toBe("00:05");
  });

  it("formats 12-hour times in both languages", () => {
    expect(fmtHhmm("08:00", "ar")).toBe("8:00 ص");
    expect(fmtHhmm("19:30", "ar")).toBe("7:30 م");
    expect(fmtHhmm("12:00", "en")).toBe("12:00 pm");
    expect(fmtHhmm("00:05", "en")).toBe("12:05 am");
  });
});

describe("date-only columns", () => {
  it("builds UTC midnight and reads it back", () => {
    const d = toDbDate("2026-11-08");
    expect(d.toISOString()).toBe("2026-11-08T00:00:00.000Z");
    expect(dateOnly(d)).toBe("2026-11-08");
    expect(dateOnly("2026-11-08T00:00:00.000Z")).toBe("2026-11-08");
    expect(dateOnly(null)).toBe("");
  });
});

describe("relative text", () => {
  const now = new Date("2026-11-08T12:00:00Z");
  it("formats minutes, hours and days ago", () => {
    expect(fmtAgo(new Date("2026-11-08T11:59:40Z"), "ar", now)).toBe("الآن");
    expect(fmtAgo(new Date("2026-11-08T11:55:00Z"), "ar", now)).toBe("منذ 5 د");
    expect(fmtAgo(new Date("2026-11-08T11:55:00Z"), "en", now)).toBe("5 min ago");
    expect(fmtAgo(new Date("2026-11-08T09:00:00Z"), "en", now)).toBe("3 h ago");
    expect(fmtAgo(new Date("2026-11-06T12:00:00Z"), "ar", now)).toBe("منذ 2 ي");
  });

  it("measures minutes between instants", () => {
    expect(minutesBetween(new Date("2026-11-08T12:00:00Z"), new Date("2026-11-08T12:45:00Z"))).toBe(45);
  });
});
