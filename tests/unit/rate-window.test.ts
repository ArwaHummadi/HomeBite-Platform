// Fixed-window counters of the rate limits.
import { describe, expect, it } from "vitest";
import { RateWindow, retryMinutes } from "@/lib/rate-window";

const MIN = 60_000;

describe("RateWindow", () => {
  it("allows up to the limit in one window, then blocks until it ends", () => {
    const w = new RateWindow();
    for (let i = 0; i < 3; i++) expect(w.take("k", 3, 15 * MIN, 1000).ok).toBe(true);
    const blocked = w.take("k", 3, 15 * MIN, 1000 + 5 * MIN);
    expect(blocked).toEqual({ ok: false, retryMs: 10 * MIN });
    expect(w.take("k", 3, 15 * MIN, 1000 + 15 * MIN).ok).toBe(true); // a new window
  });

  it("keeps keys apart", () => {
    const w = new RateWindow();
    expect(w.take("a", 1, MIN, 0).ok).toBe(true);
    expect(w.take("a", 1, MIN, 1).ok).toBe(false);
    expect(w.take("b", 1, MIN, 1).ok).toBe(true);
  });

  it("counts failures with hit and checks them with check (login)", () => {
    const w = new RateWindow();
    expect(w.check("ip", 2, MIN, 0).ok).toBe(true);
    w.hit("ip", MIN, 0);
    w.hit("ip", MIN, 10);
    expect(w.check("ip", 2, MIN, 20)).toEqual({ ok: false, retryMs: MIN - 20 });
    expect(w.check("ip", 2, MIN, MIN + 1).ok).toBe(true);
  });

  it("does not count a blocked request", () => {
    const w = new RateWindow();
    w.take("k", 1, MIN, 0);
    for (let i = 0; i < 5; i++) w.take("k", 1, MIN, 1);
    expect(w.take("k", 1, MIN, MIN).ok).toBe(true);
  });

  it("forgets old keys when it grows", () => {
    const w = new RateWindow(2);
    w.take("a", 1, MIN, 0);
    w.take("b", 1, MIN, 0);
    w.take("c", 1, MIN, 2 * MIN); // prunes a and b, which ended
    expect(w.take("a", 1, MIN, 2 * MIN).ok).toBe(true);
  });

  it("rounds the wait up to whole minutes, at least one", () => {
    expect(retryMinutes(1)).toBe(1);
    expect(retryMinutes(MIN)).toBe(1);
    expect(retryMinutes(MIN + 1)).toBe(2);
    expect(retryMinutes(14.2 * MIN)).toBe(15);
  });
});
