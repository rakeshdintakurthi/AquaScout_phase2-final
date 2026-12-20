import React, { useMemo, useState } from "react";
import {
  Thermometer,
  Waves,
  Droplets,
  FlaskConical,
  AlertTriangle,
  CheckCircle2,
  Wifi,
  WifiOff,
  Clock,
  Activity,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { useI18n } from "../i18n";
import type { Reading, SensorPoint, TelemetryPayload, ThresholdSettings } from "../types";

interface WaterQualityProps {
  telemetry: TelemetryPayload | null;
  sensorHistory: SensorPoint[];
  readings: Reading[];
  thresholds: ThresholdSettings;
}

type TimeRange = "15m" | "1h" | "24h" | "custom";

function getMetricStatus(
  val: number | null,
  warn: number,
  crit: number,
  lowWarn?: number
): "NORMAL" | "WARNING" | "CRITICAL" | "N/A" {
  if (val === null) return "N/A";
  if (val >= crit) return "CRITICAL";
  if (val >= warn || (lowWarn !== undefined && val <= lowWarn)) return "WARNING";
  return "NORMAL";
}

const STATUS_STYLE: Record<string, string> = {
  NORMAL: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  WARNING: "bg-amber-50 text-amber-700 ring-amber-200",
  CRITICAL: "bg-red-50 text-red-700 ring-red-200",
  "N/A": "bg-slate-100 text-slate-500 ring-slate-200",
};

export const WaterQuality: React.FC<WaterQualityProps> = ({
  telemetry,
  sensorHistory,
  readings,
  thresholds,
}) => {
  const { t } = useI18n();
  const [timeRange, setTimeRange] = useState<TimeRange>("15m");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");

  const isSimulated = telemetry?.is_simulated ?? true;
  const connected = telemetry?.sensors_connected ?? false;
  const temp = telemetry?.temperature ?? null;
  const turb = telemetry?.turbidity ?? null;
  const tds = telemetry?.tds ?? null;
  const ph = telemetry?.ph ?? null;
  const wqiScore = telemetry?.wqi_score ?? null;
  const wqiClass = telemetry?.wqi_class ?? null;

  const chartData = useMemo(() => {
    if (timeRange === "15m") return sensorHistory;
    const now = Date.now();
    const cutoff =
      timeRange === "1h"
        ? now - 3600_000
        : timeRange === "24h"
        ? now - 86400_000
        : customStart
        ? new Date(customStart).getTime()
        : 0;
    const endMs = timeRange === "custom" && customEnd ? new Date(customEnd).getTime() : now;

    const filtered = [...readings]
      .reverse()
      .filter((r) => {
        const t = new Date(r.timestamp).getTime();
        return t >= cutoff && t <= endMs;
      })
      .map((r) => ({
        time: new Date(r.timestamp).toLocaleTimeString([], {
          hour12: false,
          hour: "2-digit",
          minute: "2-digit",
        }),
        temperature: r.temperature,
        turbidity: r.turbidity,
        tds: r.tds,
        ph: r.ph ?? 7.2,
      }));
    return filtered.length > 0 ? filtered : sensorHistory;
  }, [timeRange, sensorHistory, readings, customStart, customEnd]);

  const tempStatus = getMetricStatus(
    temp,
    thresholds.temp_warning_high,
    thresholds.temp_critical_high,
    thresholds.temp_warning_low
  );
  const turbStatus = getMetricStatus(
    turb,
    thresholds.turbidity_warning,
    thresholds.turbidity_critical
  );
  const tdsStatus = getMetricStatus(tds, thresholds.tds_warning, thresholds.tds_critical);
  const phMin = thresholds.ph_min ?? 6.5;
  const phMax = thresholds.ph_max ?? 8.5;
  const phStatus: "NORMAL" | "WARNING" | "CRITICAL" | "N/A" =
    ph === null ? "N/A" : ph < 5.8 || ph > 9.2 ? "CRITICAL" : ph < phMin || ph > phMax ? "WARNING" : "NORMAL";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold ${
              connected ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
            }`}
          >
            {connected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            {connected ? t("sensorsOnline") : t("sensorsDisconnected")}
          </div>

          {isSimulated ? (
            <div className="flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">
              <AlertTriangle className="h-3.5 w-3.5" />
              {t("simulatedWarningBanner")}
            </div>
          ) : (
            <div className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {t("hardwareActiveBanner")}
            </div>
          )}

          {wqiScore !== null && (
            <div className="flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-bold text-sky-800">
              <Activity className="h-3.5 w-3.5" />
              {t("wqiLabel")}: {wqiScore.toFixed(1)} ({wqiClass})
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs">
            {(["15m", "1h", "24h", "custom"] as TimeRange[]).map((rng) => (
              <button
                key={rng}
                onClick={() => setTimeRange(rng)}
                className={`rounded-md px-2.5 py-1 font-medium uppercase transition ${
                  timeRange === rng
                    ? "bg-white text-sky-700 shadow-xs"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                {rng}
              </button>
            ))}
          </div>
          {timeRange === "custom" && (
            <div className="flex items-center gap-1.5 text-xs">
              <input
                type="datetime-local"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-slate-800"
              />
              <input
                type="datetime-local"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-slate-800"
              />
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {[
          {
            title: t("waterTemp"),
            unit: "°C",
            val: temp,
            status: tempStatus,
            key: "temperature",
            color: "#0284c7",
            icon: Thermometer,
            sub: "Thermal Probe (°C)",
          },
          {
            title: t("turbidity"),
            unit: "NTU",
            val: turb,
            status: turbStatus,
            key: "turbidity",
            color: "#d97706",
            icon: Waves,
            sub: telemetry?.turbidity_calibrated ? "Calibrated Optical (NTU)" : "Raw Analog (NTU)",
          },
          {
            title: t("tds"),
            unit: "ppm",
            val: tds,
            status: tdsStatus,
            key: "tds",
            color: "#059669",
            icon: Droplets,
            sub: "Total Dissolved Solids (ppm)",
          },
          {
            title: t("phLevel"),
            unit: "pH",
            val: ph,
            status: phStatus,
            key: "ph",
            color: "#7c3aed",
            icon: FlaskConical,
            sub: `CPCB Range ${phMin}-${phMax}`,
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.key} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <div
                    className="flex h-10 w-10 items-center justify-center rounded-xl"
                    style={{ backgroundColor: `${card.color}15`, color: card.color }}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold tracking-wide text-slate-900">{card.title}</h3>
                      {isSimulated && (
                        <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 ring-1 ring-amber-200">
                          SIM
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">{card.sub}</p>
                  </div>
                </div>
                <span
                  className={`rounded-lg px-2 py-0.5 text-[11px] font-bold ring-1 ${
                    STATUS_STYLE[card.status]
                  }`}
                >
                  {card.status}
                </span>
              </div>

              <div className="mt-4 font-mono text-3xl font-bold text-slate-900">
                {card.val !== null
                  ? `${card.val.toFixed(card.key === "tds" ? 0 : 2)} ${card.unit}`
                  : `-- ${card.unit}`}
              </div>

              <div className="mt-4 h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData}>
                    <defs>
                      <linearGradient id={`grad-${card.key}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={card.color} stopOpacity={0.25} />
                        <stop offset="95%" stopColor={card.color} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="time" tick={{ fill: "#64748b", fontSize: 10 }} minTickGap={20} />
                    <YAxis tick={{ fill: "#64748b", fontSize: 10 }} domain={["auto", "auto"]} width={36} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#ffffff",
                        borderColor: "#cbd5e1",
                        color: "#0f172a",
                        fontSize: "12px",
                        borderRadius: "8px",
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey={card.key}
                      stroke={card.color}
                      strokeWidth={2}
                      fill={`url(#grad-${card.key})`}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-xs">
        <div className="flex items-center gap-2 text-slate-600">
          <Clock className="h-4 w-4 text-sky-600" />
          Last Reading:{" "}
          <span className="font-mono font-medium text-slate-900">
            {telemetry?.last_sensor_update
              ? new Date(telemetry.last_sensor_update).toLocaleString()
              : "--"}
          </span>
        </div>
        <div className="flex gap-4 font-mono text-slate-700">
          <span>Persisted Samples: {readings.length}</span>
          <span>Overall Status: {telemetry?.quality_status ?? "NORMAL"}</span>
        </div>
      </div>
    </div>
  );
};
