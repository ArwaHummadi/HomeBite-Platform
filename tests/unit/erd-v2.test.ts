// ERD v2 pure rules: names split into first and last, trips gone from the settings, new settings complete.
import { describe, expect, it } from "vitest";
import { displayName, splitFullName } from "@/domain/names";
import { SETTING_DEFS, validateSetting } from "@/domain/settings";

describe("names", () => {
  it("joins first and last name", () => {
    expect(displayName({ firstName: "Noura", lastName: "Alsubaie" })).toBe("Noura Alsubaie");
  });
  it("splits an old full name: first word is the first name, the rest the last name", () => {
    expect(splitFullName("Khalid Al Harbi")).toEqual({ firstName: "Khalid", lastName: "Al Harbi" });
    expect(splitFullName("  Hind   Alshammari ")).toEqual({ firstName: "Hind", lastName: "Alshammari" });
  });
  it("uses a single word for both names", () => {
    expect(splitFullName("Noura")).toEqual({ firstName: "Noura", lastName: "Noura" });
  });
});

describe("settings after ERD v2", () => {
  it("has no trip settings", () => {
    expect(SETTING_DEFS.some((d) => /trip/i.test(d.key))).toBe(false);
  });
  it("defines the new settings with default, min, max and unit", () => {
    const keys = ["driver_offer_radius_km", "location_freshness_minutes", "logout_grace_minutes", "max_active_deliveries_per_driver", "max_meals_per_package", "unpaid_order_timeout_minutes"];
    for (const key of keys) {
      const d = SETTING_DEFS.find((x) => x.key === key);
      expect(d, key).toBeTruthy();
      expect(d!.min, key).toBeTypeOf("number");
      expect(d!.max, key).toBeTypeOf("number");
      expect(d!.unit, key).toBeTruthy();
      expect(validateSetting(key, d!.default), key).toBeNull();
    }
  });
  it("uses the chosen defaults for the logout grace (60) and the location freshness (30)", () => {
    expect(SETTING_DEFS.find((d) => d.key === "logout_grace_minutes")!.default).toBe("60");
    expect(SETTING_DEFS.find((d) => d.key === "location_freshness_minutes")!.default).toBe("30");
  });
});
