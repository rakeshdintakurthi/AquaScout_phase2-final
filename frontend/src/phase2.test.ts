import { describe, it, expect } from "vitest";
import { computeWqiScore, getWorst20PercentIds, computeDisturbanceScore } from "./disturbance";
import type { Reading, ThresholdSettings } from "./types";

const DEFAULT_TH: ThresholdSettings = {
  temp_warning_high: 30,
  temp_critical_high: 35,
  temp_warning_low: 10,
  turbidity_warning: 15,
  turbidity_critical: 35,
  tds_warning: 400,
  tds_critical: 700,
};

function makeReading(id: string, temp: number, turb: number, tds: number, ph: number): Reading {
  return {
    id,
    pond_id: "pond-powai",
    latitude: 19.1265,
    longitude: 72.9052,
    boat_lat: 19.1265,
    boat_lng: 72.9052,
    temperature: temp,
    turbidity: turb,
    tds,
    ph,
    status: "NORMAL",
    is_simulated: true,
    turbidity_calibrated: true,
    timestamp: new Date().toISOString(),
  };
}

describe("AquaScout Phase-2 WQI & Hotspot Detection", () => {
  it("calculates documented WQI score accurately", () => {
    const clean = makeReading("R1", 25.0, 1.0, 100.0, 7.0);
    expect(computeWqiScore(clean)).toBeLessThan(15);

    const polluted = makeReading("R2", 34.0, 30.0, 650.0, 8.8);
    expect(computeWqiScore(polluted)).toBeGreaterThan(75);
  });

  it("identifies the worst 20% WQI hotspots from >= 10 samples", () => {
    const samples = Array.from({ length: 10 }, (_, i) =>
      makeReading(`S-${i + 1}`, 25 + i * 0.8, 2 + i * 3, 150 + i * 50, 7.0 + i * 0.15)
    );
    const worst = getWorst20PercentIds(samples);
    expect(worst.size).toBe(2);
    expect(worst.has("S-10")).toBe(true);
    expect(worst.has("S-9")).toBe(true);
  });

  it("computes 5-tier disturbance severity", () => {
    const r = makeReading("R3", 36, 40, 800, 9.0);
    const d = computeDisturbanceScore(r, DEFAULT_TH, [r]);
    expect(["HIGH", "CRITICAL"]).toContain(d.severity);
  });
});
