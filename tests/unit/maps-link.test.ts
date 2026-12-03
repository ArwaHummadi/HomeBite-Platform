// Reading a position out of a pasted Google Maps link or typed coordinates.
import { describe, expect, it } from "vitest";
import { asUrl, isGoogleMapsHost, isShortMapsLink, mapsLinkOf, parseMapsText } from "@/lib/maps-link";

describe("parseMapsText", () => {
  it("reads typed coordinates", () => {
    expect(parseMapsText("27.0123, 49.6578")).toEqual({ lat: 27.0123, lng: 49.6578 });
    expect(parseMapsText(" 27.0123 49.6578 ")).toEqual({ lat: 27.0123, lng: 49.6578 });
  });

  it("reads the map centre of a long link", () => {
    expect(parseMapsText("https://www.google.com/maps/@27.0123,49.6578,17z")).toEqual({ lat: 27.0123, lng: 49.6578 });
  });

  it("prefers the exact pin over the map centre", () => {
    const url = "https://www.google.com/maps/place/X/@27.1,49.1,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d27.0222!4d49.6333";
    expect(parseMapsText(url)).toEqual({ lat: 27.0222, lng: 49.6333 });
  });

  it("reads query links, encoded or not", () => {
    expect(parseMapsText("https://www.google.com/maps?q=27.01,49.66")).toEqual({ lat: 27.01, lng: 49.66 });
    expect(parseMapsText("https://maps.google.com/?q=loc:27.01%2C49.66")).toEqual({ lat: 27.01, lng: 49.66 });
    expect(parseMapsText("https://www.google.com/maps/search/27.01,+49.66?entry=tts")).toEqual({ lat: 27.01, lng: 49.66 });
  });

  it("finds the position inside a consent page's continue link", () => {
    const url = "https://consent.google.com/m?continue=https://www.google.com/maps/place/@27.05,49.61,15z&gl=SA";
    expect(parseMapsText(url)).toEqual({ lat: 27.05, lng: 49.61 });
  });

  it("refuses text without a position and impossible values", () => {
    expect(parseMapsText("")).toBeNull();
    expect(parseMapsText("my house")).toBeNull();
    expect(parseMapsText("https://maps.app.goo.gl/AbCdEf123")).toBeNull();
    expect(parseMapsText("95, 49")).toBeNull();
    expect(parseMapsText("0, 0")).toBeNull();
  });
});

describe("short links and hosts", () => {
  it("knows Google short share links", () => {
    expect(isShortMapsLink(asUrl("https://maps.app.goo.gl/AbCdEf123")!)).toBe(true);
    expect(isShortMapsLink(asUrl("https://goo.gl/maps/AbC")!)).toBe(true);
    expect(isShortMapsLink(asUrl("https://goo.gl/other")!)).toBe(false);
    expect(isShortMapsLink(asUrl("https://example.com/maps")!)).toBe(false);
  });

  it("follows only Google hosts", () => {
    expect(isGoogleMapsHost("www.google.com")).toBe(true);
    expect(isGoogleMapsHost("maps.google.com.sa")).toBe(true);
    expect(isGoogleMapsHost("google.co.uk")).toBe(true);
    expect(isGoogleMapsHost("evil.example.com")).toBe(false);
    expect(isGoogleMapsHost("google.com.evil.io")).toBe(false);
  });

  it("asUrl accepts only http(s) links", () => {
    expect(asUrl("javascript:alert(1)")).toBeNull();
    expect(asUrl("27.01, 49.66")).toBeNull();
  });

  it("builds the stored map link", () => {
    expect(mapsLinkOf({ lat: 27.01, lng: 49.66 })).toBe("https://www.google.com/maps?q=27.01,49.66");
  });
});
