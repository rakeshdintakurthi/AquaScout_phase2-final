import React, { useMemo, useState } from "react";
import {
  Thermometer,
  Waves,
  Droplets,
  FlaskConical,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Activity,
  ArrowRight,
} from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from "recharts";
import { PondMap3D } from "./PondMap3D";
import { useI18n } from "../i18n";
import type {
  AppSettings,
  NavTab,
  Pond,
  Reading,
  SensorPoint,
  Session,
  TelemetryPayload,
  Waypoint,
} from "../types";

interface OverviewProps {
  telemetry: TelemetryPayload | null;
  activePond: Pond | null;
  ponds: Pond[];
  readings: Reading[];
  sessions: Session[];
  sensorHistory: SensorPoint[];
  waypoints: Waypoint[];
  setWaypoints: React.Dispatch<React.SetStateAction<Waypoint[]>>;
  settings: AppSettings;
  onSelectTab: (tab: NavTab) => void;
  onSelectPond: (id: string) => void;
}

type DateRange = "live" | "24h" | "7d" | "all";

function badgeClass(status: "NORMAL" | "WARNING" | "CRITICAL" | "N/A") {
  if (status === "CRITICAL") return "bg-red-50 text-red-700 border-red-200";
  if (status === "WARNING") return "bg-amber-50 text-amber-700 border-amber-200";
  if (status === "NORMAL") return "bg-emerald-50 text-emerald-700 border-emerald-200";
  return "bg-slate-100 text-slate-500 border-slate-200";
}

export const Overview: React.FC<OverviewProps> = ({
  telemetry,
  activePond,
  ponds,
  readings,
  sessions,
  sensorHistory,
  waypoints,
  setWaypoints,
  settings,
  onSelectTab,
  onSelectPond,
}) => {
  const { t } = useI18n();
  const [dateRange, setDateRange] = useState<DateRange>("all");
  const [visibleLines, setVisibleLines] = useState({
    temperature: true,
    turbidity: true,
    tds: true,
    ph: true,
  });

  const isSim = telemetry?.is_simulated ?? true;
  const th = settings.thresholds;

  const temp = telemetry?.temperature ?? null;
  const turb = telemetry?.turbidity ?? null;
  const tds = telemetry?.tds ?? null;
  const ph = telemetry?.ph ?? (isSim ? 7.3 : null);

  const prevReading = readings[0] ?? null;

  const tempStatus: "NORMAL" | "WARNING" | "CRITICAL" | "N/A" =
    temp === null
      ? "N/A"
      : temp >= th.temp_critical_high
      ? "CRITICAL"
      : temp >= th.temp_warning_high || temp <= th.temp_warning_low
      ? "WARNING"
      : "NORMAL";

  const turbStatus: "NORMAL" | "WARNING" | "CRITICAL" | "N/A" =
    turb === null
      ? "N/A"
      : turb >= th.turbidity_critical
      ? "CRITICAL"
      : turb >= th.turbidity_warning
      ? "WARNING"
      : "NORMAL";

  const tdsStatus: "NORMAL" | "WARNING" | "CRITICAL" | "N/A" =
    tds === null
      ? "N/A"
      : tds >= th.tds_critical
      ? "CRITICAL"
      : tds >= th.tds_warning
      ? "WARNING"
      : "NORMAL";

  const phStatus: "NORMAL" | "WARNING" | "CRITICAL" | "N/A" =
    ph === null ? "N/A" : ph < 6.0 || ph > 9.0 ? "CRITICAL" : ph < 6.5 || ph > 8.5 ? "WARNING" : "NORMAL";

  const trendData = useMemo(() => {
    if (dateRange === "live") {
      return sensorHistory.map((pt) => ({
        dateLabel: pt.time,
        temperature: pt.temperature,
        turbidity: pt.turbidity,
        tds: Number((pt.tds / 10).toFixed(1)),
        ph: pt.ph,
      }));
    }

    const now = Date.now();
    const cutoff =
      dateRange === "24h" ? now - 86400_000 : dateRange === "7d" ? now - 7 * 86400_000 : 0;

    const dbRows = [...readings]
      .reverse()
      .filter((r) => new Date(r.timestamp).getTime() >= cutoff)
      .map((r) => ({
        dateLabel: new Date(r.timestamp).toLocaleDateString([], {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }),
        temperature: r.temperature,
        turbidity: r.turbidity,
        tds: Number((r.tds / 10).toFixed(1)),
        ph: r.ph ?? 7.2,
      }));

    if (dbRows.length > 0) return dbRows;

    return sensorHistory.map((pt) => ({
      dateLabel: pt.time,
      temperature: pt.temperature,
      turbidity: pt.turbidity,
      tds: Number((pt.tds / 10).toFixed(1)),
      ph: pt.ph,
    }));
  }, [dateRange, readings, sensorHistory]);

  const toggleLine = (key: keyof typeof visibleLines) =>
    setVisibleLines((prev) => ({ ...prev, [key]: !prev[key] }));

  const formatDelta = (curr: number | null, prev: number | undefined, unit: string) => {
    if (curr === null || prev === undefined) return "No baseline";
    const diff = curr - prev;
    const sign = diff >= 0 ? "+" : "";
    return `${sign}${diff.toFixed(1)} ${unit} vs last`;
  };

  return (
    <div className="space-y-3">
      {/* TOP SECTION: Geographical Pond Map (Left) | Trend Chart + 4 Sensor Cards (Right) */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* TOP LEFT */}
        <div className="card-3d flex flex-col rounded-xl p-3.5 lg:col-span-6">
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              {t("pondMapTitle")} — {activePond?.name}
            </h2>
            <button
              onClick={() => onSelectTab("map")}
              className="flex items-center gap-1 text-xs font-semibold text-sky-600 hover:text-sky-700"
            >
              {t("missionMapLink")} <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="h-[430px] w-full flex-1">
            <PondMap3D
              ponds={ponds}
              activePond={activePond}
              telemetry={telemetry}
              readings={readings}
              waypoints={waypoints}
              setWaypoints={setWaypoints}
              missions={[]}
              settings={settings}
              onSelectPond={onSelectPond}
              onRefreshPonds={() => {}}
              onRefreshMissions={() => {}}
              onStartMission={() => onSelectTab("controls")}
              compact
            />
          </div>
        </div>

        {/* TOP RIGHT + MIDDLE RIGHT */}
        <div className="flex flex-col gap-3 lg:col-span-6">
          {/* Historical Trend Chart */}
          <div className="card-3d rounded-xl p-3.5">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  {t("trendTitle")}
                </h2>
                {isSim && (
                  <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold text-amber-700 ring-1 ring-amber-200">
                    {t("simulatedBadge")}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { key: "temperature", label: "Temp", color: "#0284c7" },
                    { key: "turbidity", label: "Turb", color: "#d97706" },
                    { key: "tds", label: "TDS/10", color: "#059669" },
                    { key: "ph", label: "pH", color: "#7c3aed" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    onClick={() => toggleLine(item.key)}
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-medium transition ${
                      visibleLines[item.key]
                        ? "border-slate-200 bg-slate-50 text-slate-800"
                        : "border-transparent bg-transparent text-slate-400 line-through"
                    }`}
                  >
                    <span
                      className="mr-1 inline-block h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: item.color }}
                    />
                    {item.label}
                  </button>
                ))}

                <select
                  value={dateRange}
                  onChange={(e) => setDateRange(e.target.value as DateRange)}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700 focus:outline-none"
                >
                  <option value="all">All Records</option>
                  <option value="7d">Last 7 Days</option>
                  <option value="24h">Last 24 Hours</option>
                  <option value="live">Live Stream</option>
                </select>
              </div>
            </div>

            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="dateLabel" tick={{ fill: "#64748b", fontSize: 10 }} minTickGap={22} />
                  <YAxis tick={{ fill: "#64748b", fontSize: 10 }} width={34} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#ffffff",
                      borderColor: "#cbd5e1",
                      color: "#0f172a",
                      borderRadius: "8px",
                      fontSize: "11px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  {visibleLines.temperature && (
                    <Line
                      type="monotone"
                      dataKey="temperature"
                      name="Temp (°C)"
                      stroke="#0284c7"
                      strokeWidth={2}
                      dot={false}
                      isAnimationActive={false}
                    />
                  )}
                  {visibleLines.turbidity && (
                    <Line
                      type="monotone"
                      dataKey="turbidity"
                      name="Turbidity (NTU)"
                      stroke="#d97706"
                      strokeWidth={2}
                      dot={false}
                      isAnimationActive={false}
                    />
                  )}
                  {visibleLines.tds && (
                    <Line
                      type="monotone"
                      dataKey="tds"
                      name="TDS (×10 ppm)"
                      stroke="#059669"
                      strokeWidth={2}
                      dot={false}
                      isAnimationActive={false}
                    />
                  )}
                  {visibleLines.ph && (
                    <Line
                      type="monotone"
                      dataKey="ph"
                      name="pH"
                      stroke="#7c3aed"
                      strokeWidth={2}
                      dot={false}
                      isAnimationActive={false}
                    />
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* 4 Compact 3D Sensor Measurement Cards */}
          <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-4">
            <div className="card-3d rounded-xl p-3">
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase text-slate-500">
                <span>{t("waterTemp")}</span>
                <Thermometer className="h-3.5 w-3.5 text-sky-600" />
              </div>
              <div className="mt-1.5 font-mono text-xl font-bold text-slate-900">
                {temp !== null ? `${temp.toFixed(1)} °C` : "-- °C"}
              </div>
              <div className="mt-1 text-[10px] text-slate-500">
                {formatDelta(temp, prevReading?.temperature, "°C")}
              </div>
              <span
                className={`mt-2 inline-block rounded border px-1.5 py-0.5 text-[9px] font-bold ${badgeClass(
                  tempStatus
                )}`}
              >
                {tempStatus}
              </span>
            </div>

            <div className="card-3d rounded-xl p-3">
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase text-slate-500">
                <span>{t("turbidity")}</span>
                <Waves className="h-3.5 w-3.5 text-amber-600" />
              </div>
              <div className="mt-1.5 font-mono text-xl font-bold text-slate-900">
                {turb !== null ? `${turb.toFixed(1)} NTU` : "-- NTU"}
              </div>
              <div className="mt-1 text-[10px] text-slate-500">
                {turb === null ? "No signal" : turb < 10 ? "Clear water" : turb < 25 ? "Moderate" : "Turbid"}
              </div>
              <span
                className={`mt-2 inline-block rounded border px-1.5 py-0.5 text-[9px] font-bold ${badgeClass(
                  turbStatus
                )}`}
              >
                {turbStatus}
              </span>
            </div>

            <div className="card-3d rounded-xl p-3">
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase text-slate-500">
                <span>{t("tds")}</span>
                <Droplets className="h-3.5 w-3.5 text-emerald-600" />
              </div>
              <div className="mt-1.5 font-mono text-xl font-bold text-slate-900">
                {tds !== null ? `${tds.toFixed(0)} ppm` : "-- ppm"}
              </div>
              <div className="mt-1 text-[10px] text-slate-500">
                {formatDelta(tds, prevReading?.tds, "ppm")}
              </div>
              <span
                className={`mt-2 inline-block rounded border px-1.5 py-0.5 text-[9px] font-bold ${badgeClass(
                  tdsStatus
                )}`}
              >
                {tdsStatus}
              </span>
            </div>

            <div className="card-3d rounded-xl p-3">
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase text-slate-500">
                <span>{t("phLevel")}</span>
                <FlaskConical className="h-3.5 w-3.5 text-violet-600" />
              </div>
              <div className="mt-1.5 font-mono text-xl font-bold text-slate-900">
                {ph !== null ? ph.toFixed(2) : "--"}
              </div>
              <div className="mt-1 text-[10px] text-slate-500">
                {ph === null ? "No signal" : ph < 6.5 ? "Acidic" : ph > 8.5 ? "Alkaline" : "Neutral"}
              </div>
              <span
                className={`mt-2 inline-block rounded border px-1.5 py-0.5 text-[9px] font-bold ${badgeClass(
                  phStatus
                )}`}
              >
                {phStatus}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* BOTTOM SECTION */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="card-3d rounded-xl p-3.5 lg:col-span-6">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              {t("recentRecords")}
            </h3>
            <button
              onClick={() => onSelectTab("history")}
              className="text-xs font-semibold text-sky-600 hover:underline"
            >
              {t("fullHistory")}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px]">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-1.5 pr-2">Sample ID</th>
                  <th className="py-1.5 pr-2">Temp</th>
                  <th className="py-1.5 pr-2">Turb</th>
                  <th className="py-1.5 pr-2">TDS</th>
                  <th className="py-1.5 pr-2">pH</th>
                  <th className="py-1.5 pr-2">Status</th>
                  <th className="py-1.5">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {readings.slice(0, 5).map((r) => (
                  <tr key={r.id} className="text-slate-700">
                    <td className="py-1.5 pr-2 font-mono font-semibold text-sky-700">{r.id}</td>
                    <td className="py-1.5 pr-2 font-mono">{r.temperature.toFixed(1)}°C</td>
                    <td className="py-1.5 pr-2 font-mono">{r.turbidity.toFixed(1)}</td>
                    <td className="py-1.5 pr-2 font-mono">{r.tds.toFixed(0)}</td>
                    <td className="py-1.5 pr-2 font-mono">{(r.ph ?? 7.2).toFixed(1)}</td>
                    <td className="py-1.5 pr-2">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[9px] font-bold ${badgeClass(
                          r.status
                        )}`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="py-1.5 text-slate-500">
                      {new Date(r.timestamp).toLocaleTimeString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card-3d rounded-xl p-3.5 lg:col-span-6">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
              <Activity className="h-3.5 w-3.5 text-sky-600" />
              {t("sensorHealth")}
            </h3>
            <button
              onClick={() => onSelectTab("testing")}
              className="text-xs font-semibold text-sky-600 hover:underline"
            >
              {t("openTestingCenter")}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {[
              { name: "Temp Probe", ok: telemetry?.sensors_connected ?? false },
              { name: "Turbidity", ok: telemetry?.sensors_connected ?? false },
              { name: "TDS / EC", ok: telemetry?.sensors_connected ?? false },
              { name: "pH Sensor", ok: telemetry?.sensors_connected ?? false },
              { name: "GPS Receiver", ok: telemetry?.gps_installed ?? false },
              { name: "USV Link", ok: telemetry?.connection_status !== "DISCONNECTED" },
            ].map((s) => (
              <div
                key={s.name}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px]"
              >
                <span className="font-medium text-slate-700">{s.name}</span>
                {s.ok ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <XCircle className="h-3.5 w-3.5 text-red-500" />
                )}
              </div>
            ))}
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px]">
            <span className="text-slate-600">
              Sessions: <strong className="font-mono text-slate-900">{sessions.length}</strong> •
              Total Samples:{" "}
              <strong className="font-mono text-sky-700">{readings.length}</strong>
            </span>
            <span className="flex items-center gap-1 text-slate-500">
              {isSim ? (
                <>
                  <AlertTriangle className="h-3 w-3 text-amber-500" />
                  Simulation Mode Active
                </>
              ) : (
                "Hardware Telemetry Active"
              )}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
