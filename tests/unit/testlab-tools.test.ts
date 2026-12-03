// Pure helpers of the Test Lab tools T6, T7, T10, T11 and T8.
import { describe, expect, it } from "vitest";
import { Ring } from "@/server/testlab/ring";
import { classifyRequest, isNoise, summarise } from "@/server/testlab/timings";
import { linksOf, hasNewMail } from "@/server/testlab/mail-links";
import { describeEvent } from "@/server/testlab/events-feed";
import { statusesOf } from "@/server/testlab/payments";
import { confirmedWord } from "@/server/testlab/reset";

describe("Ring", () => {
  it("keeps only the newest entries, newest first", () => {
    const r = new Ring<number>(3);
    [1, 2, 3, 4, 5].forEach((n) => r.push(n));
    expect(r.list().map((e) => e.item)).toEqual([5, 4, 3]);
    expect(r.last).toBe(5);
  });
  it("since returns only newer entries and limit cuts the list", () => {
    const r = new Ring<string>(10);
    ["a", "b", "c", "d"].forEach((n) => r.push(n));
    expect(r.list({ since: 2 }).map((e) => e.item)).toEqual(["d", "c"]);
    expect(r.list({ limit: 1 }).map((e) => e.item)).toEqual(["d"]);
  });
  it("clear empties it but sequence numbers keep growing", () => {
    const r = new Ring<number>(2);
    r.push(1);
    r.clear();
    expect(r.list()).toEqual([]);
    expect(r.push(2)).toBe(2);
  });
  it("rejects a bad capacity", () => {
    expect(() => new Ring(0)).toThrow();
  });
});

describe("timings helpers", () => {
  it("classifies requests", () => {
    expect(classifyRequest("POST", "/cart", { "next-action": "abc" })).toBe("action");
    expect(classifyRequest("GET", "/orders/3", { rsc: "1" })).toBe("rsc");
    expect(classifyRequest("GET", "/api/health", {})).toBe("api");
    expect(classifyRequest("GET", "/", { accept: "text/html,application/xhtml+xml" })).toBe("page");
    expect(classifyRequest("GET", "/x", {})).toBe("other");
  });
  it("leaves out assets, the lab's own calls and the socket", () => {
    expect(isNoise("/_next/static/a.js")).toBe(true);
    expect(isNoise("/api/testlab/map")).toBe(true);
    expect(isNoise("/ws")).toBe(true);
    expect(isNoise("/logos/a.jpg")).toBe(true);
    expect(isNoise("/orders/4")).toBe(false);
  });
  it("summarises durations", () => {
    expect(summarise([])).toEqual({ count: 0, avg: 0, p95: 0, max: 0 });
    const s = summarise([10, 20, 30, 40, 100]);
    expect(s).toMatchObject({ count: 5, avg: 40, max: 100, p95: 100 });
  });
});

describe("mail helpers", () => {
  it("finds links in html and text once", () => {
    const html = '<a href="https://x.test/reset?a=1&amp;b=2">go</a><a href="/relative">no</a>';
    expect(linksOf(html, "see https://x.test/reset?a=1&b=2 and https://y.test/z")).toEqual(["https://x.test/reset?a=1&b=2", "https://y.test/z"]);
  });
  it("detects new mail only after a first look", () => {
    expect(hasNewMail(null, 5)).toBe(false);
    expect(hasNewMail(5, 5)).toBe(false);
    expect(hasNewMail(5, 6)).toBe(true);
  });
});

describe("events and payments helpers", () => {
  it("describes an event by its ids", () => {
    const e = describeEvent({ type: "order", rooms: ["order:3"], data: { orderId: 3, status: "ready", event: "ready", note: "x" }, at: "2026-01-01T00:00:00Z" });
    expect(e).toEqual({ type: "order", rooms: ["order:3"], ids: { orderId: 3, status: "ready" }, event: "ready", at: "2026-01-01T00:00:00Z" });
  });
  it("maps filters to statuses", () => {
    expect(statusesOf("pending")).toEqual(["pending"]);
    expect(statusesOf("refunded")).toEqual(["refunded", "partially_refunded"]);
    expect(statusesOf("all")).toBeNull();
  });
});

describe("reset confirmation", () => {
  it("needs exactly RESET", () => {
    expect(confirmedWord("RESET")).toBe(true);
    for (const w of ["reset", "RESET ", "", undefined, 1]) expect(confirmedWord(w)).toBe(false);
  });
});
