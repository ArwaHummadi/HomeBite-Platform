// Step math of the Test Lab drive simulator.
import { describe, expect, it } from "vitest";
import { haversineKm } from "@/lib/geo";
import { advance, clampTo, lerp, pathLengthKm, pointAlong, SIM_INTERVAL_SECONDS, SIM_SPEED_KMH, stepKm, stepPoints, stepsFor } from "@/lib/route-sim";

const A = { lat: 27.0, lng: 49.6 };
const B = { lat: 27.01, lng: 49.6 }; // about 1.11 km north of A
const C = { lat: 27.01, lng: 49.61 }; // about 0.99 km east of B

describe("stepKm", () => {
  it("is speed x interval", () => {
    expect(stepKm(36, 10)).toBeCloseTo(0.1, 10); // 36 km/h for 10 s = 100 m
    expect(stepKm(30, 3)).toBeCloseTo(0.025, 10);
    expect(stepKm(0, 5)).toBe(0);
    expect(stepKm(-10, 5)).toBe(0);
  });
});

describe("clampTo", () => {
  it("keeps the controls inside their limits", () => {
    expect(clampTo(500, SIM_SPEED_KMH)).toBe(SIM_SPEED_KMH.max);
    expect(clampTo(0, SIM_SPEED_KMH)).toBe(SIM_SPEED_KMH.min);
    expect(clampTo("abc", SIM_INTERVAL_SECONDS)).toBe(SIM_INTERVAL_SECONDS.default);
    expect(clampTo(undefined, SIM_SPEED_KMH)).toBe(SIM_SPEED_KMH.default);
    expect(clampTo(12, SIM_INTERVAL_SECONDS)).toBe(12);
  });
});

describe("lerp and pointAlong", () => {
  it("lerp gives the ends and the middle", () => {
    expect(lerp(A, B, 0)).toEqual(A);
    expect(lerp(A, B, 1)).toEqual(B);
    expect(lerp(A, B, 0.5).lat).toBeCloseTo(27.005, 10);
    expect(lerp(A, B, 2)).toEqual(B); // clamped
  });

  it("pointAlong walks the segments and clamps at both ends", () => {
    const path = [A, B, C];
    const ab = haversineKm(A, B);
    expect(pointAlong(path, -1)).toEqual(A);
    expect(pointAlong(path, ab / 2).lat).toBeCloseTo(27.005, 6);
    const p = pointAlong(path, ab + haversineKm(B, C) / 2);
    expect(p.lat).toBeCloseTo(27.01, 6);
    expect(p.lng).toBeCloseTo(49.605, 6);
    expect(pointAlong(path, 999)).toEqual(C);
    expect(pointAlong([A], 5)).toEqual(A);
  });

  it("pathLengthKm is the sum of the segments", () => {
    expect(pathLengthKm([A, B, C])).toBeCloseTo(haversineKm(A, B) + haversineKm(B, C), 10);
    expect(pathLengthKm([A])).toBe(0);
  });
});

describe("steps", () => {
  it("stepsFor rounds up and never gives zero for a real path", () => {
    expect(stepsFor(1, 0.25)).toBe(4);
    expect(stepsFor(1.01, 0.25)).toBe(5);
    expect(stepsFor(0.1, 5)).toBe(1);
    expect(stepsFor(0, 1)).toBe(0);
  });

  it("advance moves one step and stops exactly at the end", () => {
    expect(advance(0, 0.4, 1)).toEqual({ progressKm: 0.4, arrived: false });
    const last = advance(0.8, 0.4, 1);
    expect(last.progressKm).toBe(1);
    expect(last.arrived).toBe(true);
    expect(advance(1, 0.4, 1).arrived).toBe(true);
  });

  it("stepPoints: one point per step, the last one exactly at the end, evenly spaced", () => {
    const path = [A, B];
    const len = pathLengthKm(path);
    const step = len / 4;
    const pts = stepPoints(path, step);
    expect(pts).toHaveLength(4);
    expect(pts[3]).toEqual(B);
    for (let i = 1; i < pts.length; i++) expect(haversineKm(pts[i - 1], pts[i])).toBeCloseTo(step, 3);
  });

  it("a whole simulated drive covers the path in the expected number of steps", () => {
    const path = [A, B, C];
    const len = pathLengthKm(path); // about 2.1 km
    const step = stepKm(30, 3); // 25 m a step
    let progress = 0;
    let n = 0;
    for (;;) {
      const a = advance(progress, step, len);
      progress = a.progressKm;
      n++;
      if (a.arrived) break;
    }
    expect(n).toBe(stepsFor(len, step));
    expect(pointAlong(path, progress)).toEqual(C);
  });
});
