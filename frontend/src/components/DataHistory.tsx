import React, { useState } from "react";
import { Download, Search, Trash2, History, Filter } from "lucide-react";
import { api } from "../api";
import { useI18n } from "../i18n";
import type { Pond, Reading, Session } from "../types";

interface DataHistoryProps {
  sessions: Session[];
  readings: Reading[];
  ponds: Pond[];
  onRefreshSessions: () => void;
  onRefreshReadings: () => void;
}

export const DataHistory: React.FC<DataHistoryProps> = ({
  sessions,
  readings,
  ponds,
  onRefreshSessions,
  onRefreshReadings,
}) => {
  const { t } = useI18n();
  const [selectedSessionId, setSelectedSessionId] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchTerm, setSearchTerm] = useState<string>("");

  const pondName = (id: string) => ponds.find((p) => p.id === id)?.name || id;

  const filteredReadings = readings.filter((r) => {
    if (selectedSessionId !== "ALL" && r.session_id !== selectedSessionId) return false;
    if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
    if (
      searchTerm.trim() &&
      !r.id.toLowerCase().includes(searchTerm.toLowerCase()) &&
      !(r.session_id || "").toLowerCase().includes(searchTerm.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const handleDeleteSession = async (id: string) => {
    await api.deleteSession(id);
    if (selectedSessionId === id) setSelectedSessionId("ALL");
    await onRefreshSessions();
    await onRefreshReadings();
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <History className="h-5 w-5 text-sky-600" />
            {t("historyTitle")} ({sessions.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2 pr-3">Session ID</th>
                <th className="py-2 pr-3">Name</th>
                <th className="py-2 pr-3">Pond</th>
                <th className="py-2 pr-3">Mode</th>
                <th className="py-2 pr-3">Type</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Started</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sessions.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="py-2.5 pr-3 font-mono font-semibold text-sky-700">{s.id}</td>
                  <td className="py-2.5 pr-3 font-medium text-slate-900">{s.name}</td>
                  <td className="py-2.5 pr-3 text-slate-600">{pondName(s.pond_id)}</td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        s.mode === "SIMULATION"
                          ? "bg-amber-50 text-amber-700"
                          : "bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {s.mode}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 uppercase text-slate-500">{s.testing_type}</td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        s.status === "ACTIVE"
                          ? "bg-sky-50 text-sky-700"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {s.status}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 text-slate-500">
                    {new Date(s.started_at).toLocaleString()}
                  </td>
                  <td className="py-2.5 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        onClick={() => setSelectedSessionId(s.id)}
                        className="font-medium text-sky-600 hover:underline"
                      >
                        Filter
                      </button>
                      <a
                        href={api.exportSessionCsvUrl(s.id)}
                        className="inline-flex items-center gap-1 rounded bg-sky-50 px-2 py-1 text-sky-700 hover:bg-sky-100"
                      >
                        <Download className="h-3 w-3" />
                        CSV
                      </a>
                      <button
                        onClick={() => handleDeleteSession(s.id)}
                        className="rounded p-1 text-red-600 hover:bg-red-50"
                        title="Delete session"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900">
            {t("sampleRecordsTitle")} ({filteredReadings.length})
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search ID..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <Filter className="h-3.5 w-3.5 text-slate-400" />
              <select
                value={selectedSessionId}
                onChange={(e) => setSelectedSessionId(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none"
              >
                <option value="ALL">All Sessions</option>
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none"
              >
                <option value="ALL">All Statuses</option>
                <option value="NORMAL">NORMAL</option>
                <option value="WARNING">WARNING</option>
                <option value="CRITICAL">CRITICAL</option>
              </select>
            </div>
          </div>
        </div>

        <div className="max-h-96 overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 border-b border-slate-200 bg-white text-slate-500">
              <tr>
                <th className="py-2 pr-3">Test ID</th>
                <th className="py-2 pr-3">Session</th>
                <th className="py-2 pr-3">Lat / Lng</th>
                <th className="py-2 pr-3">Temp</th>
                <th className="py-2 pr-3">Turbidity</th>
                <th className="py-2 pr-3">TDS</th>
                <th className="py-2 pr-3">pH</th>
                <th className="py-2 pr-3">WQI</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredReadings.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="py-2 pr-3 font-mono font-semibold text-sky-700">
                    {r.id}
                    {r.is_simulated && (
                      <span className="ml-1 rounded bg-amber-50 px-1 text-[9px] text-amber-700">
                        SIM
                      </span>
                    )}
                  </td>
                  <td className="py-2 pr-3 font-mono text-slate-500">{r.session_id || "--"}</td>
                  <td className="py-2 pr-3 font-mono text-[11px] text-slate-600">
                    {r.latitude.toFixed(5)}, {r.longitude.toFixed(5)}
                  </td>
                  <td className="py-2 pr-3 font-mono">{r.temperature.toFixed(1)} °C</td>
                  <td className="py-2 pr-3 font-mono">{r.turbidity.toFixed(1)} NTU</td>
                  <td className="py-2 pr-3 font-mono">{r.tds.toFixed(0)} ppm</td>
                  <td className="py-2 pr-3 font-mono">{(r.ph ?? 7.2).toFixed(2)}</td>
                  <td className="py-2 pr-3 font-mono font-semibold">{(r.wqi_score ?? 25).toFixed(1)}</td>
                  <td className="py-2 pr-3">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        r.status === "CRITICAL"
                          ? "bg-red-50 text-red-700"
                          : r.status === "WARNING"
                          ? "bg-amber-50 text-amber-700"
                          : "bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {r.status}
                    </span>
                  </td>
                  <td className="py-2 text-slate-500">{new Date(r.timestamp).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
