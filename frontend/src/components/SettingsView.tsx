import React, { useEffect, useState } from "react";
import { Settings, Save, CheckCircle, Cpu, Sliders, ShieldAlert, Server, Users, HelpCircle, BatteryWarning } from "lucide-react";
import { api, getBackendBaseUrl, getGeminiApiKey, setBackendBaseUrl, setGeminiApiKey } from "../api";
import { useI18n } from "../i18n";
import type { AppSettings, AuditLogEntry, TelemetryPayload, UserPublic, UserRole } from "../types";

interface SettingsViewProps {
  settings: AppSettings;
  telemetry: TelemetryPayload | null;
  currentUser?: UserPublic | null;
  onSaveSettings: (s: AppSettings) => Promise<void>;
  onReplayOnboarding?: () => void;
  onRefreshAll?: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  telemetry,
  currentUser,
  onSaveSettings,
  onReplayOnboarding,
  onRefreshAll,
}) => {
  const { t } = useI18n();
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [backendUrl, setBackendUrl] = useState<string>(() => getBackendBaseUrl());
  const [geminiKey, setGeminiKeyState] = useState<string>(() => getGeminiApiKey());
  const [connTest, setConnTest] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [users, setUsers] = useState<UserPublic[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<UserRole>("OPERATOR");
  const [simBattery, setSimBattery] = useState<number>(telemetry?.battery_percent ?? 90);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  useEffect(() => {
    if (currentUser?.role === "ADMIN") {
      api.listUsers().then(setUsers).catch(() => {});
      api.listAuditLogs(100).then(setAuditLogs).catch(() => {});
    }
  }, [currentUser]);

  const handleSave = async () => {
    setSaveErr(null);
    setBackendBaseUrl(backendUrl);
    setGeminiApiKey(geminiKey);
    try {
      await onSaveSettings(draft);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setSaveErr(err instanceof Error ? err.message : "Failed to save (Admin required)");
    }
  };

  const handleTestBackend = async () => {
    setBackendBaseUrl(backendUrl);
    setConnTest("Testing...");
    try {
      const res = await api.health();
      setConnTest(`Connected (${res.mode})`);
    } catch {
      setConnTest("Connection failed — check IP & port 8000");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex items-center gap-2.5">
          <Settings className="h-5 w-5 text-sky-600" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">System & Hardware Configuration</h2>
            <p className="text-xs text-slate-500">
              Configure operating mode, ESP32 telemetry link, failsafe timeout, and alert thresholds.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onReplayOnboarding && (
            <button
              onClick={onReplayOnboarding}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <HelpCircle className="h-4 w-4" />
              {t("replayOnboarding")}
            </button>
          )}
          <button
            onClick={handleSave}
            className="flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-700"
          >
            {saved ? <CheckCircle className="h-4 w-4" /> : <Save className="h-4 w-4" />}
            {saved ? t("savedMsg") : t("saveSettings")}
          </button>
        </div>
      </div>

      {saveErr && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {saveErr}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Cpu className="h-4 w-4 text-sky-600" />
            Operating Mode & ESP32 Link
          </h3>

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => setDraft({ ...draft, mode: "SIMULATION" })}
              className={`rounded-lg border p-3 text-left text-xs ${
                draft.mode === "SIMULATION"
                  ? "border-amber-400 bg-amber-50 text-amber-900"
                  : "border-slate-200 bg-slate-50 text-slate-600"
              }`}
            >
              <div className="font-bold">SIMULATION MODE</div>
              <div className="mt-1 text-[11px] opacity-80">
                Simulate boat kinematics & water-quality sensors without hardware.
              </div>
            </button>
            <button
              onClick={() => setDraft({ ...draft, mode: "HARDWARE" })}
              className={`rounded-lg border p-3 text-left text-xs ${
                draft.mode === "HARDWARE"
                  ? "border-emerald-500 bg-emerald-50 text-emerald-900"
                  : "border-slate-200 bg-slate-50 text-slate-600"
              }`}
            >
              <div className="font-bold">HARDWARE MODE</div>
              <div className="mt-1 text-[11px] opacity-80">
                Connect to physical ESP32 boat via WebSocket / MQTT JSON protocol.
              </div>
            </button>
          </div>

          <div className="space-y-3 pt-2 text-xs">
            <div>
              <label className="mb-1 flex items-center gap-1.5 text-slate-600">
                <Server className="h-3.5 w-3.5 text-sky-600" />
                Backend API Server URL (Android / LAN)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="http://192.168.1.100:8000 (blank = same host)"
                  value={backendUrl}
                  onChange={(e) => setBackendUrl(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                />
                <button
                  onClick={handleTestBackend}
                  className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 font-semibold text-sky-700 hover:bg-sky-100"
                >
                  Test
                </button>
              </div>
              {connTest && (
                <div className="mt-1 text-[11px] font-medium text-sky-700">{connTest}</div>
              )}
            </div>

            <div>
              <label className="mb-1 block text-slate-600">
                Gemini AI API Key (Saved Locally on Phone/Browser)
              </label>
              <input
                type="password"
                placeholder="Enter Gemini API key for Voice Assistant..."
                value={geminiKey}
                onChange={(e) => {
                  setGeminiKeyState(e.target.value);
                  setGeminiApiKey(e.target.value);
                }}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-slate-600">ESP32 WebSocket Endpoint</label>
              <input
                type="text"
                value={draft.hardware.esp32_ws_url}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    hardware: { ...draft.hardware, esp32_ws_url: e.target.value },
                  })
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-slate-600">MQTT Broker (Optional)</label>
                <input
                  type="text"
                  value={draft.hardware.mqtt_broker}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      hardware: { ...draft.hardware, mqtt_broker: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-600">Failsafe Timeout (sec)</label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  step={0.5}
                  value={draft.hardware.failsafe_timeout_sec}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      hardware: {
                        ...draft.hardware,
                        failsafe_timeout_sec: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-slate-600">Satellite Tile Provider</label>
                <select
                  value={draft.hardware.satellite_provider || "esri"}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      hardware: {
                        ...draft.hardware,
                        satellite_provider: e.target.value as "esri" | "maptiler" | "mapbox",
                      },
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                >
                  <option value="esri">Esri World Imagery (Default)</option>
                  <option value="maptiler">MapTiler Satellite</option>
                  <option value="mapbox">Mapbox Satellite</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-slate-600">Provider API Key (Optional)</label>
                <input
                  type="password"
                  placeholder="Required for MapTiler / Mapbox"
                  value={draft.hardware.satellite_api_key || ""}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      hardware: { ...draft.hardware, satellite_api_key: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 pt-1 text-slate-700">
              <input
                type="checkbox"
                checked={draft.hardware.turbidity_calibrated}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    hardware: { ...draft.hardware, turbidity_calibrated: e.target.checked },
                  })
                }
                className="accent-sky-600"
              />
              Real Turbidity Sensor Calibrated (NTU)
            </label>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
            <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-slate-700">
              <ShieldAlert className="h-3.5 w-3.5 text-sky-600" />
              Detected Hardware Interfaces
            </div>
            <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
              <div>
                ESP32:{" "}
                <span className={telemetry?.hardware_connected ? "text-emerald-700" : "text-slate-500"}>
                  {telemetry?.hardware_connected ? "ONLINE" : "OFFLINE"}
                </span>
              </div>
              <div>
                GPS:{" "}
                <span className={telemetry?.gps_installed ? "text-emerald-700" : "text-amber-600"}>
                  {telemetry?.gps_installed ? "INSTALLED" : "NONE"}
                </span>
              </div>
              <div>
                IMU/Compass:{" "}
                <span className={telemetry?.heading_installed ? "text-emerald-700" : "text-amber-600"}>
                  {telemetry?.heading_installed ? "INSTALLED" : "NONE"}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Sliders className="h-4 w-4 text-sky-600" />
            Water-Quality Alert Thresholds
          </h3>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="mb-1 block text-slate-600">Temp Warning High (°C)</label>
              <input
                type="number"
                value={draft.thresholds.temp_warning_high}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    thresholds: { ...draft.thresholds, temp_warning_high: Number(e.target.value) },
                  })
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-600">Temp Critical High (°C)</label>
              <input
                type="number"
                value={draft.thresholds.temp_critical_high}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    thresholds: {
                      ...draft.thresholds,
                      temp_critical_high: Number(e.target.value),
                    },
                  })
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-slate-600">Turbidity Warning (NTU)</label>
              <input
                type="number"
                value={draft.thresholds.turbidity_warning}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    thresholds: { ...draft.thresholds, turbidity_warning: Number(e.target.value) },
                  })
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-600">Turbidity Critical (NTU)</label>
              <input
                type="number"
                value={draft.thresholds.turbidity_critical}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    thresholds: {
                      ...draft.thresholds,
                      turbidity_critical: Number(e.target.value),
                    },
                  })
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-slate-600">TDS Warning (ppm)</label>
              <input
                type="number"
                value={draft.thresholds.tds_warning}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    thresholds: { ...draft.thresholds, tds_warning: Number(e.target.value) },
                  })
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-600">TDS Critical (ppm)</label>
              <input
                type="number"
                value={draft.thresholds.tds_critical}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    thresholds: { ...draft.thresholds, tds_critical: Number(e.target.value) },
                  })
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Simulation Scenario & Low-Battery Auto-RTH Testing */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <BatteryWarning className="h-4 w-4 text-amber-600" />
          Environmental Simulation Scenario & Low-Battery Auto-RTH
        </h3>
        <div className="mt-3 grid grid-cols-1 gap-3 text-xs md:grid-cols-4">
          <div>
            <label className="mb-1 block text-slate-600">Seed (Reproducible)</label>
            <input
              type="number"
              value={draft.sim_seed ?? 42}
              onChange={(e) => setDraft({ ...draft, sim_seed: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block text-slate-600">Pollution Level</label>
            <select
              value={draft.pollution_level ?? "moderate"}
              onChange={(e) => setDraft({ ...draft, pollution_level: e.target.value })}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
            >
              <option value="low">Low</option>
              <option value="moderate">Moderate</option>
              <option value="high">High (Hotspots)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-slate-600">Sim Battery Test ({simBattery}%)</label>
            <input
              type="range"
              min={10}
              max={100}
              value={simBattery}
              onChange={(e) => setSimBattery(Number(e.target.value))}
              className="w-full accent-amber-600"
            />
          </div>
          <div className="flex items-end gap-2">
            <button
              onClick={async () => {
                await api.setSimulationScenario({
                  pond_id: draft.active_pond_id,
                  seed: draft.sim_seed ?? 42,
                  pollution_level: draft.pollution_level ?? "moderate",
                  battery_percent: simBattery,
                });
                onRefreshAll?.();
              }}
              className="w-full rounded-lg bg-amber-600 px-3 py-2 font-bold text-white hover:bg-amber-700"
            >
              Apply Scenario / Battery
            </button>
          </div>
        </div>
      </div>

      {/* Admin-Only User Management & Security Audit Logs (R4) */}
      {currentUser?.role === "ADMIN" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Users className="h-4 w-4 text-sky-600" />
              {t("userManagementTitle")}
            </h3>
            <div className="mb-3 flex flex-wrap gap-2 text-xs">
              <input
                type="text"
                placeholder="Username"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5"
              />
              <input
                type="password"
                placeholder="Password (6+ chars)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5"
              />
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as UserRole)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5"
              >
                <option value="OPERATOR">OPERATOR</option>
                <option value="ADMIN">ADMIN</option>
              </select>
              <button
                onClick={async () => {
                  if (!newUsername.trim() || newPassword.length < 6) return;
                  await api.createUser({ username: newUsername.trim(), password: newPassword, role: newRole });
                  setNewUsername("");
                  setNewPassword("");
                  setUsers(await api.listUsers());
                }}
                className="rounded-lg bg-sky-600 px-3 py-1.5 font-bold text-white hover:bg-sky-700"
              >
                Add User
              </button>
            </div>
            <div className="max-h-44 overflow-auto text-xs">
              {users.map((u) => (
                <div key={u.id} className="flex items-center justify-between border-b border-slate-100 py-1.5">
                  <span>
                    <strong>{u.username}</strong> ({u.role})
                  </span>
                  {u.id !== currentUser.id && (
                    <button
                      onClick={async () => {
                        await api.deleteUser(u.id);
                        setUsers(await api.listUsers());
                      }}
                      className="text-red-600 hover:underline"
                    >
                      Delete
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">{t("auditLogsTitle")}</h3>
            <div className="max-h-56 overflow-auto font-mono text-[11px]">
              {auditLogs.map((l) => (
                <div key={l.id} className="border-b border-slate-100 py-1 text-slate-700">
                  [{new Date(l.timestamp).toLocaleTimeString()}] <strong>{l.username}</strong> ({l.role}) →{" "}
                  <span className="text-sky-700">{l.action}</span> {l.entity_type} {l.entity_id || ""} {l.details || ""}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
