// Back arrow of the phone shell: the trail of visited pages and where the arrow goes.
import { describe, expect, it } from "vitest";
import { backTarget, isTransientPath, nextTrail, pathOnly, TRAIL_MAX } from "@/lib/back-nav";

describe("pathOnly", () => {
  it("drops the query and the hash", () => {
    expect(pathOnly("/orders/5?tab=x#y")).toBe("/orders/5");
    expect(pathOnly("/cooks/a#menu")).toBe("/cooks/a");
    expect(pathOnly("/")).toBe("/");
  });
});

describe("isTransientPath", () => {
  it("flags the steps of a finished flow", () => {
    for (const p of ["/login", "/login?next=/cart", "/register", "/forgot-password", "/reset-password/abc", "/logout", "/pay/12", "/checkout", "/checkout?address=3", "/orders/5/rate", "/account/addresses/new?next=/checkout", "/account/addresses/7", "/packages/buy/4", "/driver/login", "/driver/pending", "/cook/menu/new"]) {
      expect(isTransientPath(p), p).toBe(true);
    }
  });

  it("keeps pages worth returning to", () => {
    for (const p of ["/", "/?lat=27&lng=49", "/cooks/a?tab=ratings", "/cart", "/orders", "/orders/5", "/packages/3", "/account", "/account/addresses", "/chats/4", "/driver", "/driver/orders/51"]) {
      expect(isTransientPath(p), p).toBe(false);
    }
  });
});

describe("nextTrail", () => {
  it("adds a new page and ignores the same address twice", () => {
    expect(nextTrail([], "/", "push")).toEqual(["/"]);
    expect(nextTrail(["/"], "/cooks/a", "push")).toEqual(["/", "/cooks/a"]);
    expect(nextTrail(["/", "/cooks/a"], "/cooks/a", "push")).toEqual(["/", "/cooks/a"]);
  });

  it("goes back to the page in the trail on a history step", () => {
    expect(nextTrail(["/", "/cooks/a", "/cart"], "/cooks/a", "pop")).toEqual(["/", "/cooks/a"]);
    expect(nextTrail(["/", "/cooks/a", "/cart"], "/", "pop")).toEqual(["/"]);
    // the last visit of that page counts
    expect(nextTrail(["/", "/b", "/", "/c"], "/", "pop")).toEqual(["/", "/b", "/"]);
  });

  it("adds the page of a forward step that is not in the trail", () => {
    expect(nextTrail(["/"], "/cooks/a", "pop")).toEqual(["/", "/cooks/a"]);
  });

  it("replaces the last page", () => {
    expect(nextTrail(["/", "/cart"], "/cooks/a", "replace")).toEqual(["/", "/cooks/a"]);
    expect(nextTrail([], "/cooks/a", "replace")).toEqual(["/cooks/a"]);
  });

  it("keeps at most TRAIL_MAX pages", () => {
    let trail: string[] = [];
    for (let i = 0; i < TRAIL_MAX + 5; i++) trail = nextTrail(trail, `/p${i}`, "push");
    expect(trail).toHaveLength(TRAIL_MAX);
    expect(trail[trail.length - 1]).toBe(`/p${TRAIL_MAX + 4}`);
  });
});

describe("backTarget", () => {
  it("uses the history when the previous page is a page of the same portal", () => {
    expect(backTarget(["/?lat=1&lng=2&cat=x", "/cooks/a"], "/cooks/a", "/")).toBe("history");
    expect(backTarget(["/cooks/a", "/cart"], "/cart", "/")).toBe("history");
    expect(backTarget(["/driver", "/driver/orders/51"], "/driver/orders/51", "/driver")).toBe("history");
  });

  it("falls back when there is no previous page in this tab", () => {
    expect(backTarget([], "/cart", "/")).toBe("/");
    expect(backTarget(["/cart"], "/cart", "/cooks/a")).toBe("/cooks/a");
  });

  it("falls back when the trail does not end on the current page", () => {
    expect(backTarget(["/", "/orders"], "/cart", "/")).toBe("/");
  });

  it("falls back after a finished flow", () => {
    expect(backTarget(["/cart", "/checkout", "/orders/9?placed=1"], "/orders/9?placed=1", "/orders")).toBe("/orders");
    expect(backTarget(["/login?next=/orders", "/orders"], "/orders", "/")).toBe("/");
    expect(backTarget(["/orders/9", "/orders/9/rate", "/orders/9"], "/orders/9", "/orders")).toBe("/orders");
  });

  it("falls back when the previous page belongs to another portal", () => {
    expect(backTarget(["/driver", "/orders/3"], "/orders/3", "/orders")).toBe("/orders");
  });
});
