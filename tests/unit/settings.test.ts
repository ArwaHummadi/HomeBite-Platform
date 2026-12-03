// Platform settings: parsing, validation and typed reads with defaults.
import { describe, expect, it } from "vitest";
import { SETTING_DEFS, SETTING_KEYS, crossSettingProblems, int, num, parseWindows, settingDefaults, validateSetting, windows } from "@/domain/settings";

describe("parseWindows", () => {
  it("parses the default windows with their names", () => {
    const w = parseWindows(settingDefaults()["delivery_windows"]);
    expect(w).toEqual([
      { start: "08:00", end: "10:00", name: "فطور" },
      { start: "12:00", end: "14:00", name: "غداء" },
      { start: "19:00", end: "21:00", name: "عشاء" },
    ]);
  });

  it("skips invalid parts and tolerates spacing and a missing name", () => {
    expect(parseWindows("abc; 08:00-10:00 ;12:00-14:00 Lunch")).toEqual([
      { start: "08:00", end: "10:00", name: "" },
      { start: "12:00", end: "14:00", name: "Lunch" },
    ]);
    expect(parseWindows("")).toEqual([]);
    expect(parseWindows("8:00-10:00")).toEqual([]);
  });

  it("windows() reads the map and falls back to the default", () => {
    expect(windows({ delivery_windows: "18:00-20:00 Dinner" })).toEqual([{ start: "18:00", end: "20:00", name: "Dinner" }]);
    expect(windows({})).toHaveLength(3);
  });
});

describe("validateSetting", () => {
  it("rejects unknown keys", () => {
    expect(validateSetting("nope", "1")).toBe("unknown_key");
  });

  it("checks integers", () => {
    expect(validateSetting("offer_wave_size", "3")).toBeNull();
    expect(validateSetting("offer_wave_size", " 3 ")).toBeNull();
    expect(validateSetting("offer_wave_size", "1.5")).toBe("int_required");
    expect(validateSetting("offer_wave_size", "-1")).toBe("int_required");
    expect(validateSetting("offer_wave_size", "")).toBe("int_required");
  });

  it("checks decimals", () => {
    expect(validateSetting("delivery_extra_fee_per_km_sar", "1.5")).toBeNull();
    expect(validateSetting("delivery_extra_fee_per_km_sar", "2")).toBeNull();
    expect(validateSetting("delivery_extra_fee_per_km_sar", "abc")).toBe("decimal_required");
    expect(validateSetting("delivery_extra_fee_per_km_sar", "1,5")).toBe("decimal_required");
  });

  it("checks choices and windows", () => {
    expect(validateSetting("payout_frequency", "weekly")).toBeNull();
    expect(validateSetting("payout_frequency", "daily")).toBe("invalid_choice");
    expect(validateSetting("delivery_windows", "08:00-10:00 فطور")).toBeNull();
    expect(validateSetting("delivery_windows", "whenever")).toBe("windows_invalid:whenever");
  });

  it("refuses a delivery windows text when any part is wrong", () => {
    expect(validateSetting("delivery_windows", "12:00-14:00 غداء; 7pm-9pm عشاء")).toBe("windows_invalid:7pm-9pm عشاء");
    expect(validateSetting("delivery_windows", "25:00-26:00 x")).toBe("windows_invalid:25:00-26:00 x");
    expect(validateSetting("delivery_windows", "12:00-14:00")).toBe("windows_name:12:00-14:00");
    expect(validateSetting("delivery_windows", "14:00-12:00 غداء")).toBe("windows_order:14:00-12:00 غداء");
    expect(validateSetting("delivery_windows", "12:00-14:00 أ; 13:00-15:00 ب")).toBe("windows_overlap:13:00-15:00 ب");
    expect(validateSetting("delivery_windows", "12:00-14:00 أ; 14:00-16:00 ب")).toBeNull();
    expect(validateSetting("delivery_windows", " ; ")).toBe("windows_required");
  });

  it("gives every number setting a range and a unit that contains its default", () => {
    for (const def of SETTING_DEFS.filter((d) => d.type === "int" || d.type === "decimal")) {
      expect(def.min, def.key).toBeTypeOf("number");
      expect(def.max, def.key).toBeTypeOf("number");
      expect(def.unit, def.key).toBeTypeOf("string");
      expect(validateSetting(def.key, def.default), def.key).toBeNull();
    }
  });

  it("checks the default package validity against the maximum", () => {
    const base = settingDefaults();
    expect(crossSettingProblems(base, new Set(["package_validity_default_days"]))).toEqual({});
    const bad = { ...base, package_validity_default_days: "120" };
    expect(crossSettingProblems(bad, new Set(["package_validity_default_days"]))).toEqual({ package_validity_default_days: "above_max" });
    const low = { ...base, package_validity_max_days: "10" };
    expect(crossSettingProblems(low, new Set(["package_validity_max_days"]))).toEqual({ package_validity_max_days: "below_default" });
  });
});

describe("num / int / defaults", () => {
  it("reads numbers and falls back to the default of the key", () => {
    expect(num(settingDefaults(), "delivery_base_fee_sar")).toBe(7);
    expect(num({}, "delivery_base_fee_sar")).toBe(7);
    expect(num({ delivery_base_fee_sar: "9.5" }, "delivery_base_fee_sar")).toBe(9.5);
    expect(num({ delivery_base_fee_sar: "abc" }, "delivery_base_fee_sar")).toBe(7);
    expect(num({}, "no_such_key")).toBe(0);
  });

  it("rounds integers", () => {
    expect(int({ offer_wave_size: "2.6" }, "offer_wave_size")).toBe(3);
    expect(int({}, "offer_timeout_seconds")).toBe(60);
    expect(int({}, "platform_commission_rate")).toBe(20);
  });

  it("has one default per definition with unique keys", () => {
    const d = settingDefaults();
    expect(Object.keys(d)).toHaveLength(SETTING_DEFS.length);
    expect(new Set(SETTING_KEYS).size).toBe(SETTING_KEYS.length);
    for (const def of SETTING_DEFS) expect(validateSetting(def.key, def.default)).toBeNull();
  });
});
