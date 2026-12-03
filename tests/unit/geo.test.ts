// Straight-line distances and coordinate parsing.
import { describe, expect, it } from "vitest";
import { directionsLink, haversineKm, mapsLink, parseCoordinates, roundKm, toLatLng } from "@/lib/geo";

describe("haversineKm", () => {
  it("measures one degree of longitude on the equator as about 111.2 km", () => {
    expect(haversineKm({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeCloseTo(111.195, 2);
  });

  it("is zero for the same point and symmetric", () => {
    const a = { lat: 27.021, lng: 49.629 };
    const b = { lat: 27.03, lng: 49.633 };
    expect(haversineKm(a, a)).toBe(0);
    expect(haversineKm(a, b)).toBeCloseTo(haversineKm(b, a), 10);
  });

  it("gives a realistic Jubail distance (kitchen to a customer about 1 km away)", () => {
    const km = haversineKm({ lat: 27.021, lng: 49.629 }, { lat: 27.03, lng: 49.633 });
    expect(km).toBeGreaterThan(1.0);
    expect(km).toBeLessThan(1.2);
  });

  it("measures Riyadh to Jeddah at roughly 846 km", () => {
    expect(haversineKm({ lat: 24.7136, lng: 46.6753 }, { lat: 21.4858, lng: 39.1925 })).toBeCloseTo(846, -1);
  });
});

describe("parseCoordinates", () => {
  it("reads typed pairs separated by a comma or spaces", () => {
    expect(parseCoordinates("26.95, 49.60")).toEqual({ lat: 26.95, lng: 49.6 });
    expect(parseCoordinates("26.95 49.60")).toEqual({ lat: 26.95, lng: 49.6 });
    expect(parseCoordinates("  27 , 49.6  ")).toEqual({ lat: 27, lng: 49.6 });
  });

  it("reads Google Maps links", () => {
    expect(parseCoordinates("https://www.google.com/maps/@27.021,49.629,15z")).toEqual({ lat: 27.021, lng: 49.629 });
    expect(parseCoordinates("https://www.google.com/maps?q=27.021000,49.629000")).toEqual({ lat: 27.021, lng: 49.629 });
    expect(parseCoordinates("https://maps.google.com/?ll=27.0,49.6&z=14")).toEqual({ lat: 27, lng: 49.6 });
    expect(parseCoordinates("https://www.google.com/maps/dir/?api=1&destination=27.030000,49.633000")).toEqual({ lat: 27.03, lng: 49.633 });
  });

  it("returns null for text, empty input and impossible values", () => {
    expect(parseCoordinates("hello")).toBeNull();
    expect(parseCoordinates("")).toBeNull();
    expect(parseCoordinates("95, 49")).toBeNull();
    expect(parseCoordinates("27, 200")).toBeNull();
  });
});

describe("links and rounding", () => {
  it("builds maps links with six decimals", () => {
    expect(mapsLink({ lat: 27.021, lng: 49.629 })).toBe("https://www.google.com/maps?q=27.021000,49.629000");
    expect(directionsLink({ lat: 27.021, lng: 49.629 })).toBe("https://www.google.com/maps/dir/?api=1&destination=27.021000,49.629000");
    expect(parseCoordinates(mapsLink({ lat: 27.021, lng: 49.629 }))).toEqual({ lat: 27.021, lng: 49.629 });
  });

  it("rounds to one decimal and converts stored values", () => {
    expect(roundKm(2.34)).toBe(2.3);
    expect(roundKm(2.35)).toBe(2.4);
    expect(toLatLng("27.0", "49.6")).toEqual({ lat: 27, lng: 49.6 });
    expect(toLatLng("x", 1)).toBeNull();
    expect(toLatLng(undefined, 1)).toBeNull();
  });
});
