import React, { useState } from "react";
import { FileBarChart2, Download, Printer } from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  LineChart,
  Line,
  Legend,
} from "recharts";
import { api } from "../api";
import type { Pond, Reading, Session } from "../types";

interface ReportsProps {
  sessions: Session[];
  readings: Reading[];
  ponds: Pond[];
}

export const Reports: React.FC<ReportsProps> = ({ sessions, readings, ponds }) => {
  const [selectedSessionId, setSelectedSessionId] = useState<string>(
    sessions[0]?.id ?? "ALL"
  );

  const scopedReadings =
    selectedSessionId === "ALL"
      ? [...readings].reverse()
      : [...readings.filter((r) => r.session_id === selectedSessionId)].reverse();

  const selectedSession = sessions.find((s) => s.id === selectedSessionId) || null;
  const pondName = selectedSession
    ? ponds.find((p) => p.id === selectedSession.pond_id)?.name || selectedSession.pond_id
    : "All Ponds";

  const normalCount = scopedReadings.filter((r) => r.status === "NORMAL").length;
  const warningCount = scopedReadings.filter((r) => r.status === "WARNING").length;
  const criticalCount = scopedReadings.filter((r) => r.status === "CRITICAL").length;

  const avg = (arr: number[]) =>
    arr.length ? (arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2) : "--";

  const chartData = scopedReadings.map((r, idx) => ({
    sample: `#${idx + 1}`,
    temp: r.temperature,
    turbidity: r.turbidity,
    tds: r.tds,
  }));

  const statusDist = [
    { name: "Normal", count: normalCount, fill: "#10b981" },
    { name: "Warning", count: warningCount, fill: "#f59e0b" },
    { name: "Critical", count: criticalCount, fill: "#ef4444" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex items-center gap-2.5">
          <FileBarChart2 className="h-5 w-5 text-sky-600" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">Water-Quality Mission Reports</h2>
            <p className="text-xs text-slate-500">
              {pondName} • {scopedReadings.length} Samples Analyzed
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedSessionId}
            onChange={(e) => setSelectedSessionId(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-800 focus:outline-none"
          >
            <option value="ALL">All Sessions Combined</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.id})
              </option>
            ))}
          </select>

          {selectedSession && (
            <a
              href={api.exportSessionCsvUrl(selectedSession.id)}
              className="flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </a>
          )}

          <button
            onClick={() => window.print()}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / PDF
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs text-slate-500">Total Samples</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900">{scopedReadings.length}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs text-slate-500">Avg Temperature</div>
          <div className="mt-1 font-mono text-2xl font-bold text-sky-700">
            {avg(scopedReadings.map((r) => r.temperature))} °C
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs text-slate-500">Avg Turbidity</div>
          <div className="mt-1 font-mono text-2xl font-bold text-amber-600">
            {avg(scopedReadings.map((r) => r.turbidity))} NTU
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs text-slate-500">Avg TDS</div>
          <div className="mt-1 font-mono text-2xl font-bold text-emerald-700">
            {avg(scopedReadings.map((r) => r.tds))} ppm
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs text-slate-500">Alerts (Warn/Crit)</div>
          <div className="mt-1 font-mono text-2xl font-bold text-red-600">
            {warningCount} / {criticalCount}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-8">
          <h3 className="mb-3 text-sm font-semibold text-slate-900">
            Parameter Trends Across Samples
          </h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="sample" tick={{ fill: "#64748b", fontSize: 11 }} />
                <YAxis tick={{ fill: "#64748b", fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#ffffff",
                    borderColor: "#cbd5e1",
                    color: "#0f172a",
                    fontSize: "12px",
                  }}
                />
                <Legend />
                <Line type="monotone" dataKey="temp" name="Temp (°C)" stroke="#0284c7" strokeWidth={2} />
                <Line
                  type="monotone"
                  dataKey="turbidity"
                  name="Turbidity (NTU)"
                  stroke="#d97706"
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-4">
          <h3 className="mb-3 text-sm font-semibold text-slate-900">Quality Status Distribution</h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={statusDist}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fill: "#64748b", fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fill: "#64748b", fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#ffffff",
                    borderColor: "#cbd5e1",
                    color: "#0f172a",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="count" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
