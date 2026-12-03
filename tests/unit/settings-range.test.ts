// Ranges of the settings and the security settings added in.
import { describe, expect, it } from "vitest";
import { SETTING_DEFS, int, settingDefaults, validateSetting } from "@/domain/settings";

const NEW_KEYS = [
  "password_reset_link_minutes",
  "rate_limit_window_minutes",
  "rate_limit_login_failures",
  "rate_limit_forgot_requests",
  "rate_limit_register_accounts",
  "rate_limit_chat_messages_per_minute",
  "rate_limit_location_posts_per_minute",
];

describe("setting ranges", () => {
  it("refuses values outside min and max", () => {
    expect(validateSetting("password_reset_link_minutes", "60")).toBeNull();
    expect(validateSetting("password_reset_link_minutes", "5")).toBeNull();
    expect(validateSetting("password_reset_link_minutes", "4")).toBe("range");
    expect(validateSetting("password_reset_link_minutes", "1441")).toBe("range");
    expect(validateSetting("login_max_failed_attempts", "2")).toBe("range");
    expect(validateSetting("login_lockout_minutes", "0")).toBe("range");
  });

  it("still checks the shape first", () => {
    expect(validateSetting("rate_limit_window_minutes", "1.5")).toBe("int_required");
    expect(validateSetting("rate_limit_window_minutes", "")).toBe("int_required");
  });

  it("gives every new security setting a range, a unit and a default inside it", () => {
    const d = settingDefaults();
    for (const key of NEW_KEYS) {
      const def = SETTING_DEFS.find((x) => x.key === key);
      expect(def, key).toBeDefined();
      expect(def!.group).toBe("security");
      expect(def!.min).toBeTypeOf("number");
      expect(def!.max).toBeTypeOf("number");
      expect(def!.unit).toBeTypeOf("string");
      expect(validateSetting(key, d[key])).toBeNull();
      expect(def!.label.ar && def!.label.en && def!.description.ar && def!.description.en).toBeTruthy();
    }
  });

  it("keeps the location limit above what the default update interval sends", () => {
    const d = settingDefaults();
    expect(int(d, "rate_limit_location_posts_per_minute")).toBeGreaterThan(60 / int(d, "location_update_interval_seconds"));
  });
});
