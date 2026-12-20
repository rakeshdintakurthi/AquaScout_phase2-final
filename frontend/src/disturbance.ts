import type { Reading, ThresholdSettings } from "./types";

export type DisturbanceSeverity = "NORMAL" | "MILD" | "MODERATE" | "HIGH" | "CRITICAL";

export interface DisturbanceResult {
  score: number; // 0..100
  severity: DisturbanceSeverity;
  color: string;
}

/**
 * Interface for future physical water-motion / wave turbulence hardware
 * (e.g., onboard IMU accelerometer heave/pitch variance or optical surface sensor).
 * Kept strictly separate from water-quality chemical/optical anomaly scoring.
 */
export interface PhysicalWaterMotionSensor {
  imu_installed: boolean;
  vertical_accel_rms_ms2?: number;
  wave_turbulence_index?: number;
}

export const DISTURBANCE_COLORS: Record<DisturbanceSeverity, string> = {
  NORMAL: "#22c55e",
  MILD: "#eab308",
  MODERATE: "#f97316",
  HIGH: "#ef4444",
  CRITICAL: "#991b1b",
};

/**
 * Computes a 0-100 Water-Quality Disturbance / Anomaly Score from
 * turbidity, TDS, temperature, pH, and repeated-location variance.
 */
export function computeDisturbanceScore(
  r: Reading,
  th: ThresholdSettings,
  allReadings: Reading[] = []
): DisturbanceResult {
  const turbRatio = Math.min(1.3, r.turbidity / Math.max(1, th.turbidity_critical));
  const tdsRatio = Math.min(1.3, r.tds / Math.max(1, th.tds_critical));
  const tempExcess = Math.max(0, r.temperature - th.temp_warning_high) /
    Math.max(1, th.temp_critical_high - th.temp_warning_high);
  const phVal = r.ph ?? 7.2;
  const phDev = Math.max(0, Math.abs(phVal - 7.2) - 0.6) / 1.8;

  // Repeated-location anomaly: check nearby readings within ~25m
  let repeatAnomaly = 0;
  for (const other of allReadings) {
    if (other.id === r.id) continue;
    const dLat = Math.abs(other.latitude - r.latitude);
    const dLng = Math.abs(other.longitude - r.longitude);
    if (dLat < 0.00025 && dLng < 0.00025) {
      const turbJump = Math.abs(r.turbidity - other.turbidity) / 25;
      repeatAnomaly = Math.max(repeatAnomaly, Math.min(1, turbJump));
    }
  }

  const raw =
    turbRatio * 38 +
    tdsRatio * 30 +
    Math.min(1, tempExcess) * 16 +
    Math.min(1, phDev) * 10 +
    repeatAnomaly * 6;

  const score = Math.max(0, Math.min(100, Math.round(raw)));
  let severity: DisturbanceSeverity = "NORMAL";
  if (score >= 81) severity = "CRITICAL";
  else if (score >= 61) severity = "HIGH";
  else if (score >= 41) severity = "MODERATE";
  else if (score >= 21) severity = "MILD";

  return { score, severity, color: DISTURBANCE_COLORS[severity] };
}

export function computeWqiScore(r: Reading): number {
  if (typeof r.wqi_score === "number") return r.wqi_score;
  const qPh = Math.min(250, (100 * Math.abs((r.ph ?? 7.0) - 7.0)) / 1.5);
  const qTurb = Math.min(250, (100 * Math.max(0, r.turbidity)) / 10.0);
  const qTds = Math.min(250, (100 * Math.max(0, r.tds)) / 500.0);
  const qTemp = Math.min(250, (100 * Math.abs(r.temperature - 25.0)) / 10.0);
  return Number((0.28 * qPh + 0.28 * qTurb + 0.24 * qTds + 0.2 * qTemp).toFixed(2));
}

export function getWorst20PercentIds(readings: Reading[]): Set<string> {
  if (readings.length === 0) return new Set();
  const count = Math.max(1, Math.ceil(readings.length * 0.2));
  const sorted = [...readings].sort((a, b) => computeWqiScore(b) - computeWqiScore(a));
  return new Set(sorted.slice(0, count).map((r) => r.id));
}
