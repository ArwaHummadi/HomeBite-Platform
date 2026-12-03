// Live updates and the one-time notice cookie.
import { describe, expect, it } from "vitest";
import { createRefreshScheduler, eventMatches, REFRESH_BURST_MS, REFRESH_MIN_GAP_MS, refreshTypesFor, wantsRefresh } from "@/lib/live";
import { cookieValue, decodeNotice, encodeNotice } from "@/lib/notice";

describe("eventMatches", () => {
  it("filters by type and by room", () => {
    const e = { type: "order", rooms: ["order:5", "customer:2"] };
    expect(eventMatches(e, [], [])).toBe(true);
    expect(eventMatches(e, ["order"], ["order:5"])).toBe(true);
    expect(eventMatches(e, ["chat"], ["order:5"])).toBe(false);
    expect(eventMatches(e, ["order"], ["order:6"])).toBe(false);
    expect(eventMatches(e, ["order"], ["customer:2"])).toBe(true);
  });
});

describe("refresh types", () => {
  it("never refreshes the page for a driver position by default", () => {
    const r = refreshTypesFor(["order", "location", "chat"]);
    expect(r).toEqual(["order", "chat"]);
    expect(wantsRefresh("location", r)).toBe(false);
    expect(wantsRefresh("order", r)).toBe(true);
    expect(wantsRefresh("location", refreshTypesFor([]))).toBe(false);
    expect(wantsRefresh("notification", refreshTypesFor([]))).toBe(true);
    expect(refreshTypesFor(["order"], [])).toEqual([]);
  });
});

/** Fake clock and timers for the scheduler. */
function fakeEnv() {
  let now = 0;
  let hidden = false;
  let timers: { at: number; fn: () => void; id: number }[] = [];
  let nextId = 1;
  return {
    deps: {
      now: () => now,
      setTimer: (fn: () => void, ms: number) => {
        const id = nextId++;
        timers.push({ at: now + ms, fn, id });
        return id;
      },
      clearTimer: (h: unknown) => {
        timers = timers.filter((t) => t.id !== h);
      },
      isHidden: () => hidden,
    },
    advance(ms: number) {
      const end = now + ms;
      for (;;) {
        const due = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        timers = timers.filter((t) => t !== due);
        now = due.at;
        due.fn();
      }
      now = end;
    },
    setHidden(h: boolean) {
      hidden = h;
    },
    pending: () => timers.length,
  };
}

describe("createRefreshScheduler", () => {
  it("turns a burst of events into one refresh", () => {
    const env = fakeEnv();
    const s = createRefreshScheduler(env.deps);
    let calls = 0;
    for (let i = 0; i < 5; i++) s.request(() => calls++);
    env.advance(REFRESH_BURST_MS - 1);
    expect(calls).toBe(0);
    env.advance(1);
    expect(calls).toBe(1);
    expect(env.pending()).toBe(0);
  });

  it("keeps refreshes at least the minimum gap apart", () => {
    const env = fakeEnv();
    const s = createRefreshScheduler(env.deps);
    let calls = 0;
    s.request(() => calls++);
    env.advance(REFRESH_BURST_MS);
    s.request(() => calls++);
    env.advance(REFRESH_BURST_MS);
    expect(calls).toBe(1);
    env.advance(REFRESH_MIN_GAP_MS);
    expect(calls).toBe(2);
  });

  it("holds the refresh while the tab is hidden and runs it once when shown", () => {
    const env = fakeEnv();
    const s = createRefreshScheduler(env.deps);
    let calls = 0;
    env.setHidden(true);
    s.request(() => calls++);
    s.request(() => calls++);
    env.advance(10_000);
    expect(calls).toBe(0);
    env.setHidden(false);
    s.visible();
    env.advance(REFRESH_BURST_MS);
    expect(calls).toBe(1);
  });

  it("leaves no timer behind after cancel", () => {
    const env = fakeEnv();
    const s = createRefreshScheduler(env.deps);
    let calls = 0;
    s.request(() => calls++);
    s.cancel();
    expect(env.pending()).toBe(0);
    env.advance(10_000);
    expect(calls).toBe(0);
  });
});

describe("notice cookie", () => {
  it("round-trips through the URI encoding Next.js applies", () => {
    const raw = encodeURIComponent(encodeNotice({ key: "cust.addr.saved", vars: { id: 12, name: "بيت" } }));
    expect(decodeNotice(raw)).toEqual({ key: "cust.addr.saved", vars: { id: 12, name: "بيت" }, tone: "ok" });
    expect(decodeNotice(encodeURIComponent(encodeNotice({ key: "x.y", tone: "error" })))).toEqual({ key: "x.y", vars: undefined, tone: "error" });
  });

  it("refuses malformed values and odd keys", () => {
    expect(decodeNotice("not-json")).toBeNull();
    expect(decodeNotice(encodeURIComponent(JSON.stringify({ k: "<script>" })))).toBeNull();
    expect(decodeNotice(null)).toBeNull();
  });

  it("reads one cookie out of document.cookie", () => {
    expect(cookieValue("a=1; hb_notice=%7B%7D; b=2", "hb_notice")).toBe("%7B%7D");
    expect(cookieValue("a=1", "hb_notice")).toBeNull();
  });
});
