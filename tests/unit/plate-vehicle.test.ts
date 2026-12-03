// Saudi plate check and the vehicle stored in DRIVER.vehicle_type,
// and the duration words of the driver texts.
import { describe, expect, it } from "vitest";
import { formatPlate, parsePlate, parsePlateDigits, parsePlateLetters, parseStoredPlate, plateLatinLetters, previewPlateLetters, toArabicDigits, toAsciiDigits } from "@/domain/plate";
import { checkVehicleFields, composeVehicle, parseVehicle, vehicleLabel, vehicleYearMax, type VehicleField } from "@/domain/vehicle";
import { fmtElapsedMinutes, fmtElapsedSeconds, fmtSpanMinutes } from "@/lib/duration";

describe("plate digits", () => {
  it("accepts 1 to 4 digits, Arabic-Indic too", () => {
    expect(parsePlateDigits("4521")).toEqual({ ok: true, digits: "4521" });
    expect(parsePlateDigits("٤٥٢١")).toEqual({ ok: true, digits: "4521" });
    expect(parsePlateDigits(" 7 ")).toEqual({ ok: true, digits: "7" });
    expect(toAsciiDigits("۱۲۳")).toBe("123");
    expect(toArabicDigits("4521")).toBe("٤٥٢١");
  });
  it("refuses five digits, letters and zero", () => {
    expect(parsePlateDigits("12345")).toEqual({ ok: false, code: "plate_digits" });
    expect(parsePlateDigits("12a")).toEqual({ ok: false, code: "plate_digits" });
    expect(parsePlateDigits("0000")).toEqual({ ok: false, code: "plate_digits" });
    expect(parsePlateDigits("")).toEqual({ ok: false, code: "required" });
  });
});

describe("plate letters", () => {
  it("accepts Arabic or Latin plate letters and normalises variants", () => {
    expect(parsePlateLetters("ا ب ح")).toEqual({ ok: true, letters: ["ا", "ب", "ح"] });
    expect(parsePlateLetters("abj")).toEqual({ ok: true, letters: ["ا", "ب", "ح"] });
    expect(parsePlateLetters("أبح")).toEqual({ ok: true, letters: ["ا", "ب", "ح"] });
    expect(parsePlateLetters("ه ي")).toEqual({ ok: true, letters: ["هـ", "ى"] });
    expect(parsePlateLetters("هـ")).toEqual({ ok: true, letters: ["هـ"] });
  });
  it("refuses letters not used on Saudi plates and wrong counts", () => {
    expect(parsePlateLetters("ج")).toMatchObject({ ok: false, code: "plate_letter" });
    expect(parsePlateLetters("abc")).toMatchObject({ ok: false, code: "plate_letter" }); // C is not a plate letter
    expect(parsePlateLetters("ا ب ح د")).toEqual({ ok: false, code: "plate_letters" });
    expect(parsePlateLetters("  ")).toEqual({ ok: false, code: "required" });
  });
  it("previews what was typed so far", () => {
    expect(previewPlateLetters("a b").map((l) => l.ar)).toEqual(["ا", "ب"]);
    expect(previewPlateLetters("abjd").length).toBe(3);
  });
});

describe("whole plate", () => {
  it("stores one canonical form and reads it back", () => {
    const r = parsePlate("٤٥٢١", "ABJ");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(formatPlate(r.plate)).toBe("ا ب ح 4521");
    expect(plateLatinLetters(r.plate)).toBe("A B J");
    expect(parseStoredPlate("ا ب ح 4521")).toEqual({ digits: "4521", letters: ["ا", "ب", "ح"] });
  });
  it("names the wrong part", () => {
    expect(parsePlate("123456", "ABJ")).toEqual({ ok: false, field: "plateDigits", code: "plate_digits" });
    expect(parsePlate("12", "ABCD")).toMatchObject({ ok: false, field: "plateLetters" });
  });
  it("old free-text plates read as null", () => {
    expect(parseStoredPlate("أ ب ج 4521")).toBeNull();
    expect(parseStoredPlate("12345")).toBeNull();
    expect(parseStoredPlate("")).toBeNull();
  });
});

describe("vehicle", () => {
  it("joins and splits the four parts", () => {
    const stored = composeVehicle({ kind: "car", model: " Toyota  Camry ", year: 2020, color: "white" });
    expect(stored).toBe("car · Toyota Camry · 2020 · white");
    expect(parseVehicle(stored)).toEqual({ kind: "car", model: "Toyota Camry", year: 2020, color: "white" });
    expect(vehicleLabel(stored, "ar")).toBe("سيارة · Toyota Camry · 2020 · أبيض");
    expect(vehicleLabel(stored, "en")).toBe("Car · Toyota Camry · 2020 · White");
  });
  it("reads older rows that hold the kind only", () => {
    expect(parseVehicle("motorcycle")).toEqual({ kind: "motorcycle", model: "", year: null, color: "" });
    expect(vehicleLabel("motorcycle", "ar")).toBe("دراجة نارية");
  });

  const now = new Date("2026-11-28T12:00:00Z");
  const form = (over: Partial<Record<VehicleField, string>> = {}) => {
    const v: Record<VehicleField, string> = { vehicleType: "car", vehicleModel: "Toyota Camry", vehicleYear: "2021", vehicleColor: "white", plateDigits: "4521", plateLetters: "ابح", ...over };
    return (name: VehicleField) => v[name];
  };
  it("checks the six inputs and returns the stored values", () => {
    expect(checkVehicleFields(form(), now)).toEqual({ ok: true, vehicleType: "car · Toyota Camry · 2021 · white", plateNumber: "ا ب ح 4521" });
  });
  it("returns one code per wrong field", () => {
    const r = checkVehicleFields(form({ vehicleType: "bus", vehicleModel: "T", vehicleYear: "1975", vehicleColor: "", plateLetters: "ج" }), now);
    expect(r).toEqual({ ok: false, fields: { vehicleType: "invalid", vehicleModel: "min_chars:2", vehicleYear: "min_value:1980", vehicleColor: "required", plateLetters: "plate_letter" } });
    expect(checkVehicleFields(form({ vehicleYear: String(vehicleYearMax(now) + 1) }), now)).toMatchObject({ ok: false, fields: { vehicleYear: `max_value:${vehicleYearMax(now)}` } });
    expect(checkVehicleFields(form({ vehicleYear: "2020.5" }), now)).toMatchObject({ ok: false, fields: { vehicleYear: "whole" } });
  });
});

describe("duration words", () => {
  it("writes the logout grace time", () => {
    expect(fmtSpanMinutes(60, "ar")).toBe("ساعة");
    expect(fmtSpanMinutes(120, "ar")).toBe("ساعتين");
    expect(fmtSpanMinutes(180, "ar")).toBe("3 ساعات");
    expect(fmtSpanMinutes(90, "ar")).toBe("90 دقيقة");
    expect(fmtSpanMinutes(5, "ar")).toBe("5 دقائق");
    expect(fmtSpanMinutes(60, "en")).toBe("1 hour");
    expect(fmtSpanMinutes(45, "en")).toBe("45 minutes");
  });
  it("writes elapsed times", () => {
    expect(fmtElapsedMinutes(45, "ar")).toBe("45 دقيقة");
    expect(fmtElapsedMinutes(130, "ar")).toBe("ساعتين");
    expect(fmtElapsedMinutes(1500, "ar")).toBe("يوم");
    expect(fmtElapsedSeconds(12, "ar")).toBe("12 ثانية");
    expect(fmtElapsedSeconds(3, "ar")).toBe("3 ثوانٍ");
    expect(fmtElapsedSeconds(75, "en")).toBe("1 minute");
  });
});
