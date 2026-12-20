import React, { useState } from "react";
import {
  FlaskConical,
  Play,
  CheckCircle,
  Download,
  Navigation,
  MapPin,
  PlusCircle,
  AlertTriangle,
} from "lucide-react";
import { api } from "../api";
import { useI18n } from "../i18n";
import type { PhCalibrationRecord, Pond, Reading, Session, TelemetryPayload, Waypoint } from "../types";

interface TestingCenterProps {
  activePond: Pond | null;
  telemetry: TelemetryPayload | null;
  waypoints: Waypoint[];
  sessions: Session[];
  readings: Reading[];
  onRefreshSessions: () => void;
  onRefreshReadings: () => void;
  onGoToMap: () => void;
}

export const TestingCenter: React.FC<TestingCenterProps> = ({
  activePond,
  telemetry,
  waypoints,
  sessions,
  readings,
  onRefreshSessions,
  onRefreshReadings,
  onGoToMap,
}) => {
  const { t } = useI18n();
  const [sessionName, setSessionName] = useState("");
  const [testingType, setTestingType] = useState<"manual" | "autonomous">("autonomous");
  const [activeSessionId, setActiveSessionId] = useState<string | null>(() => {
    const active = sessions.find((s) => s.status === "ACTIVE");
    return active ? active.id : null;
  });
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [rawPh4, setRawPh4] = useState<number>(4.22);
  const [rawPh7, setRawPh7] = useState<number>(7.18);
  const [calHistory, setCalHistory] = useState<PhCalibrationRecord[]>([]);
  const [batchCount, setBatchCount] = useState<number>(10);

  const handleCalibratePh = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const rec = await api.calibratePh(rawPh4, rawPh7);
      const list = await api.listPhCalibrations();
      setCalHistory(list);
      setSuccessMsg(
        `Simulated pH 4/7 calibrated: slope=${rec.slope}, offset=${rec.offset} (${rec.before_ph} → ${rec.after_ph})`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Calibration failed");
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateBatch = async () => {
    if (!activePond) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const created = await api.generateBatchReadings({
        pond_id: activePond.id,
        session_id: activeSessionId,
        count: batchCount,
      });
      await onRefreshReadings();
      setSuccessMsg(`Generated ${created.length} simulated geo-tagged samples in ${activePond.name}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Batch generation failed");
    } finally {
      setBusy(false);
    }
  };

  const activeSession = sessions.find((s) => s.id === activeSessionId) || null;
  const sessionReadings = activeSession
    ? [...readings.filter((r) => r.session_id === activeSession.id)].reverse()
    : [];

  const currentStep = !activeSession
    ? 1
    : activeSession.status === "COMPLETED"
    ? 5
    : sessionReadings.length > 0
    ? 4
    : telemetry?.mission_active
    ? 3
    : 2;

  const timelineSteps = [
    { num: 1, label: "Start Test Session" },
    { num: 2, label: "Select Waypoints" },
    { num: 3, label: "Navigate Boat" },
    { num: 4, label: "Save Sample" },
    { num: 5, label: "Finish Session" },
  ];

  const handleStartSession = async () => {
    if (!activePond || !sessionName.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const sess = await api.createSession({
        name: sessionName.trim(),
        testing_type: testingType,
        pond_id: activePond.id,
      });
      setActiveSessionId(sess.id);
      setSessionName("");
      await onRefreshSessions();
      setSuccessMsg(`Session "${sess.name}" started.`);
      setTimeout(() => setSuccessMsg(null), 3000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to start session");
    } finally {
      setBusy(false);
    }
  };

  const handleFinishSession = async () => {
    if (!activeSession) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await api.finishSession(activeSession.id);
      await onRefreshSessions();
      setSuccessMsg(`Session "${activeSession.name}" completed.`);
      setTimeout(() => setSuccessMsg(null), 3000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to finish session");
    } finally {
      setBusy(false);
    }
  };

  const handleCollectMeasurement = async () => {
    if (!activePond || !activeSession) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const saved = await api.collectReading({
        session_id: activeSession.id,
        pond_id: activePond.id,
      });
      await onRefreshReadings();
      setSuccessMsg(`Saved ${saved.id} (${saved.status}) and placed marker on map.`);
      setTimeout(() => setSuccessMsg(null), 3000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to collect reading");
    } finally {
      setBusy(false);
    }
  };

  const handleStartAutonomous = async () => {
    if (!activePond || waypoints.length === 0) return;
    setErrorMsg(null);
    try {
      await api.startMission(activePond.id, waypoints, 65);
      setSuccessMsg("Boat dispatched to testing waypoints.");
      setTimeout(() => setSuccessMsg(null), 3000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to start boat");
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white px-5 py-3.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {timelineSteps.map((st, idx) => {
            const done = currentStep > st.num;
            const active = currentStep === st.num;
            return (
              <div key={st.num} className="flex items-center gap-2 text-xs">
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full font-mono text-[11px] font-bold ${
                    done
                      ? "bg-emerald-600 text-white"
                      : active
                      ? "bg-sky-600 text-white"
                      : "border border-slate-300 bg-slate-100 text-slate-500"
                  }`}
                >
                  {done ? "✓" : st.num}
                </span>
                <span className={active || done ? "font-semibold text-slate-900" : "text-slate-500"}>
                  {st.label}
                </span>
                {idx < timelineSteps.length - 1 && (
                  <div className="mx-2 hidden h-px w-8 bg-slate-200 md:block" />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          <AlertTriangle className="h-4 w-4" />
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-700">
          <CheckCircle className="h-4 w-4" />
          {successMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <FlaskConical className="h-5 w-5 text-sky-600" />
            Water Testing Controls
          </h2>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="text-xs font-semibold text-sky-700">Start Test Session</div>
            <input
              type="text"
              placeholder="e.g., North Basin Survey"
              value={sessionName}
              onChange={(e) => setSessionName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
            />
            <div className="flex gap-2">
              <button
                onClick={() => setTestingType("manual")}
                className={`flex-1 rounded-xl border px-3 py-1.5 text-xs font-medium ${
                  testingType === "manual"
                    ? "border-sky-600 bg-sky-50 text-sky-700"
                    : "border-slate-200 bg-white text-slate-600"
                }`}
              >
                Manual
              </button>
              <button
                onClick={() => setTestingType("autonomous")}
                className={`flex-1 rounded-xl border px-3 py-1.5 text-xs font-medium ${
                  testingType === "autonomous"
                    ? "border-sky-600 bg-sky-50 text-sky-700"
                    : "border-slate-200 bg-white text-slate-600"
                }`}
              >
                Autonomous
              </button>
            </div>
            <button
              onClick={handleStartSession}
              disabled={busy || !sessionName.trim() || !activePond}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-3 py-2 text-xs font-bold text-white hover:bg-sky-700 disabled:opacity-40"
            >
              <PlusCircle className="h-4 w-4" />
              Start Test
            </button>
          </div>

          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <label className="text-xs font-semibold text-slate-700">Active Session</label>
            <select
              value={activeSessionId ?? ""}
              onChange={(e) => setActiveSessionId(e.target.value || null)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:outline-none"
            >
              <option value="">-- Select a session --</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} [{s.status}] ({s.id})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex gap-2">
              <button
                onClick={handleStartAutonomous}
                disabled={waypoints.length === 0 || telemetry?.emergency_stop_active}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-40"
              >
                <Play className="h-3.5 w-3.5" />
                Navigate Route ({waypoints.length})
              </button>
              <button
                onClick={onGoToMap}
                className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 hover:bg-slate-100"
              >
                <MapPin className="h-3.5 w-3.5 text-sky-600" />
                3D Map
              </button>
            </div>

            <button
              onClick={handleCollectMeasurement}
              disabled={!activeSession || activeSession.status !== "ACTIVE" || busy}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-sky-700 disabled:opacity-40"
            >
              <Navigation className="h-4 w-4" />
              Save Reading
            </button>

            <div className="flex gap-2">
              <button
                onClick={handleFinishSession}
                disabled={!activeSession || activeSession.status !== "ACTIVE" || busy}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 disabled:opacity-40"
              >
                <CheckCircle className="h-3.5 w-3.5" />
                Finish Session
              </button>
              {activeSession && (
                <a
                  href={api.exportSessionCsvUrl(activeSession.id)}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  CSV
                </a>
              )}
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Recorded Samples</h3>
              <p className="text-xs text-slate-500">
                {activeSession ? activeSession.name : "Select or create a session"}
              </p>
            </div>
            <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs font-semibold text-sky-700">
              {sessionReadings.length} Samples
            </span>
          </div>

          <div className="max-h-[460px] overflow-auto">
            {sessionReadings.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-xs text-slate-500">
                No samples recorded in this session yet.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-slate-200 bg-white text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Sample ID</th>
                    <th className="py-2 pr-3">GPS</th>
                    <th className="py-2 pr-3">Temp</th>
                    <th className="py-2 pr-3">Turbidity</th>
                    <th className="py-2 pr-3">TDS</th>
                    <th className="py-2 pr-3">pH</th>
                    <th className="py-2 pr-3">WQI</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sessionReadings.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2 pr-3 font-mono font-semibold text-sky-700">{r.id}</td>
                      <td className="py-2 pr-3 font-mono text-[11px] text-slate-600">
                        {r.latitude.toFixed(5)}, {r.longitude.toFixed(5)}
                      </td>
                      <td className="py-2 pr-3 font-mono">{r.temperature.toFixed(1)}°C</td>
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
                      <td className="py-2 text-[11px] text-slate-500">
                        {new Date(r.timestamp).toLocaleTimeString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {/* Virtual pH 4/7 Calibration & Batch Sample Generator (R2 / Sim) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900">{t("phCalibrationTitle")}</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Two-point buffer calibration (pH 4.00 & pH 7.00) — clearly labeled as simulated calibration.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="mb-1 block text-slate-600">Raw Buffer @ pH 4.00</label>
              <input
                type="number"
                step="0.01"
                value={rawPh4}
                onChange={(e) => setRawPh4(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-600">Raw Buffer @ pH 7.00</label>
              <input
                type="number"
                step="0.01"
                value={rawPh7}
                onChange={(e) => setRawPh7(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono"
              />
            </div>
          </div>
          <button
            onClick={handleCalibratePh}
            disabled={busy}
            className="mt-3 rounded-lg bg-violet-600 px-4 py-2 text-xs font-bold text-white hover:bg-violet-700 disabled:opacity-50"
          >
            {t("calibratePhBtn")}
          </button>
          {calHistory.length > 0 && (
            <div className="mt-3 max-h-28 overflow-auto rounded-lg border border-slate-100 bg-slate-50 p-2 text-[11px] font-mono">
              {calHistory.slice(0, 5).map((c) => (
                <div key={c.id}>
                  {c.id}: slope={c.slope} offset={c.offset} ({c.before_ph}→{c.after_ph}) [SIM]
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900">{t("generateBatchBtn")}</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Generate 10, 20, 50, or 100 spatially correlated SIMULATED samples inside {activePond?.name || "selected pond"}.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {[10, 20, 50, 100].map((cnt) => (
              <button
                key={cnt}
                onClick={() => setBatchCount(cnt)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                  batchCount === cnt
                    ? "bg-sky-600 text-white"
                    : "border border-slate-200 bg-slate-50 text-slate-700"
                }`}
              >
                {cnt} Samples
              </button>
            ))}
            <button
              onClick={handleGenerateBatch}
              disabled={busy || !activePond}
              className="ml-auto rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {t("generateBatchBtn")} ({batchCount})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
