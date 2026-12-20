import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Square,
  Play,
  Pause,
  RotateCcw,
  Home,
  XOctagon,
  OctagonAlert,
  ShieldCheck,
  Compass,
  Gauge,
  AlertTriangle,
  FlaskConical,
  MapPin,
} from "lucide-react";
import { api } from "../api";
import { PondMap3D } from "./PondMap3D";
import { Boat3DPreview } from "./Boat3DPreview";
import { JoystickControl } from "./JoystickControl";
import { useI18n } from "../i18n";
import { useBoat } from "../BoatContext";
import type {
  AppSettings,
  MoveDirection,
  Pond,
  Reading,
  TelemetryPayload,
  Waypoint,
} from "../types";

interface BoatControlsProps {
  telemetry: TelemetryPayload | null;
  ponds: Pond[];
  activePond: Pond | null;
  readings: Reading[];
  waypoints: Waypoint[];
  setWaypoints: React.Dispatch<React.SetStateAction<Waypoint[]>>;
  settings: AppSettings;
  onSelectPond: (pondId: string) => void;
  onRefreshReadings: () => void;
  sendWsCommand: (payload: Record<string, unknown>) => void;
}

export const BoatControls: React.FC<BoatControlsProps> = ({
  telemetry,
  ponds,
  activePond,
  readings,
  waypoints,
  setWaypoints,
  settings,
  onSelectPond,
  onRefreshReadings,
  sendWsCommand,
}) => {
  const { t } = useI18n();
  const {
    boatState,
    throttle,
    setThrottle,
    activeDir,
    startHold,
    stopHold,
    triggerEmergencyStop,
    clearEmergencyStop,
  } = useBoat();
  const [boostActive, setBoostActive] = useState(false);
  const [controllerMode, setControllerMode] = useState<"dpad" | "gamepad">("dpad");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sampleMsg, setSampleMsg] = useState<string | null>(null);
  const [lastSample, setLastSample] = useState<Reading | null>(null);
  const [testingNow, setTestingNow] = useState(false);

  const heldKeysRef = useRef<Set<string>>(new Set());
  const keyTimerRef = useRef<number | null>(null);
  const throttleRef = useRef<number>(throttle);
  throttleRef.current = throttle;
  const estopRef = useRef<boolean>(false);
  estopRef.current = telemetry?.emergency_stop_active ?? false;
  const isSimRef = useRef<boolean>(true);
  isSimRef.current = telemetry?.is_simulated ?? true;

  const activePondId = activePond?.id ?? settings.active_pond_id;

  // Game-style multi-key driving: W/Up=Fwd, S/Down=Rev, A/Left=Steer L, D/Right=Steer R, Shift=Boost, Space=Stop
  const computeKeyThrust = useCallback((): [number, number] | null => {
    const keys = heldKeysRef.current;
    const fwd = keys.has("w") || keys.has("arrowup");
    const rev = keys.has("s") || keys.has("arrowdown");
    const left = keys.has("a") || keys.has("arrowleft");
    const right = keys.has("d") || keys.has("arrowright");
    if (!fwd && !rev && !left && !right) return null;

    const shiftBoost = keys.has("shift") && isSimRef.current;
    const base = shiftBoost ? Math.min(100, Math.round(throttleRef.current * 1.45)) : throttleRef.current;

    const thr = (fwd ? 1 : 0) - (rev ? 1 : 0);
    const steer = (right ? 1 : 0) - (left ? 1 : 0);

    if (thr !== 0 && steer === 0) {
      return [thr * base, thr * base];
    }
    if (thr === 0 && steer !== 0) {
      // In-place spin turn
      return [steer * base, -steer * Math.round(base * 0.6)];
    }
    // Simultaneous throttle + steering (car-style carving turn)
    if (steer > 0) {
      return [thr * base, Math.round(thr * base * 0.35)];
    }
    return [Math.round(thr * base * 0.35), thr * base];
  }, []);

  useEffect(() => {
    const relevant = new Set(["w", "s", "a", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", "shift"]);

    const syncKeys = () => {
      if (estopRef.current) {
        heldKeysRef.current.clear();
        setBoostActive(false);
        return;
      }
      setBoostActive(heldKeysRef.current.has("shift") && isSimRef.current);
      const thrust = computeKeyThrust();
      if (!thrust) {
        if (keyTimerRef.current !== null) {
          window.clearInterval(keyTimerRef.current);
          keyTimerRef.current = null;
        }
        sendWsCommand({ command: "STOP" });
        return;
      }
      sendWsCommand({ command: "THRUST", left: thrust[0], right: thrust[1] });
      if (keyTimerRef.current === null) {
        keyTimerRef.current = window.setInterval(() => {
          const next = computeKeyThrust();
          if (!next || estopRef.current) {
            if (keyTimerRef.current !== null) {
              window.clearInterval(keyTimerRef.current);
              keyTimerRef.current = null;
            }
            return;
          }
          sendWsCommand({ command: "THRUST", left: next[0], right: next[1] });
        }, 220);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === "Space") {
        e.preventDefault();
        heldKeysRef.current.clear();
        setBoostActive(false);
        if (keyTimerRef.current !== null) {
          window.clearInterval(keyTimerRef.current);
          keyTimerRef.current = null;
        }
        stopHold();
        sendWsCommand({ command: "STOP" });
        return;
      }
      const k = e.key.toLowerCase();
      if (relevant.has(k) && !heldKeysRef.current.has(k)) {
        e.preventDefault();
        heldKeysRef.current.add(k);
        syncKeys();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (heldKeysRef.current.has(k)) {
        heldKeysRef.current.delete(k);
        syncKeys();
      }
    };

    const onClearKeys = () => {
      if (heldKeysRef.current.size > 0) {
        heldKeysRef.current.clear();
        setBoostActive(false);
        if (keyTimerRef.current !== null) {
          window.clearInterval(keyTimerRef.current);
          keyTimerRef.current = null;
        }
        sendWsCommand({ command: "STOP" });
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onClearKeys);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onClearKeys);
      if (keyTimerRef.current !== null) {
        window.clearInterval(keyTimerRef.current);
        keyTimerRef.current = null;
      }
    };
  }, [computeKeyThrust, sendWsCommand, stopHold]);

  const handleThrottleChange = (val: number) => {
    setThrottle(val);
    throttleRef.current = val;
  };

  const handleAction = async (fn: () => Promise<unknown>) => {
    setErrorMsg(null);
    try {
      await fn();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Command failed");
    }
  };

  const handleCollectSample = async (): Promise<Reading | null> => {
    setErrorMsg(null);
    setTestingNow(true);
    try {
      const saved = await api.collectReading({
        pond_id: activePondId,
        latitude: boatState.latitude ?? undefined,
        longitude: boatState.longitude ?? undefined,
      });
      setLastSample(saved);
      await onRefreshReadings();
      setSampleMsg(`Test ${saved.id} complete (${saved.status}) — WQI ${(saved.wqi_score ?? 25).toFixed(1)}`);
      setTimeout(() => setSampleMsg(null), 4000);
      return saved;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to collect sample");
      return null;
    } finally {
      setTestingNow(false);
    }
  };

  const estop = telemetry?.emergency_stop_active ?? false;
  const missionWpList =
    telemetry?.mission_active && telemetry.waypoints.length > 0 ? telemetry.waypoints : waypoints;

  return (
    <div className="flex h-full flex-col gap-3">
      {(errorMsg || telemetry?.boundary_warning) && (
        <div className="flex items-center gap-2 rounded-xl border border-[#FF5364]/45 bg-[#FF5364]/12 px-4 py-2 text-xs font-medium text-[#FF5364]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {errorMsg || "Pond Boundary Safety: Boat halted at boundary limit."}
        </div>
      )}
      {sampleMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-[#31D6A0]/40 bg-[#31D6A0]/12 px-4 py-2 text-xs font-medium text-[#31D6A0]">
          <FlaskConical className="h-4 w-4 shrink-0" />
          {sampleMsg}
        </div>
      )}

      {/* Main 65% Satellite Navigation Map (Left) + 35% Control Panel (Right) */}
      <div className="grid min-h-[540px] flex-1 grid-cols-1 gap-3 lg:grid-cols-12">
        {/* LEFT SECTION (~65%): Satellite Navigation Map */}
        <div className="min-h-[460px] lg:col-span-8">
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
            onStartMission={() =>
              handleAction(() => api.startMission(activePondId, waypoints, throttle))
            }
            onTestAtLocation={handleCollectSample}
            compact
          />
        </div>

        {/* RIGHT SECTION (~35%): 3D Digital Twin + Tactile Boat Control Panel */}
        <div className="card-3d flex flex-col gap-3 overflow-y-auto rounded-xl p-4 lg:col-span-4">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
            <div>
              <h2 className="text-sm font-bold tracking-wide text-slate-900">
                {t("boatStationTitle")}
              </h2>
              <p className="text-[11px] text-slate-500">{t("boatStationHint")}</p>
            </div>
            <button
              onClick={handleCollectSample}
              className="btn-3d flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
              title="Collect water-quality reading at boat location"
            >
              <FlaskConical className="h-3.5 w-3.5" />
              {t("sampleBtn")}
            </button>
          </div>

          {/* Interactive 3D USV Digital Twin */}
          <Boat3DPreview
            heading={boatState.heading}
            speedMps={boatState.speed}
            portMotor={boatState.portMotorSpeed}
            starboardMotor={boatState.starboardMotorSpeed}
            title={t("vesselTwinTitle")}
            hint={t("vesselTwinHint")}
          />

          {/* Controller Mode Switcher (D-Pad vs Gamepad) + Boost Badge */}
          <div className="flex items-center justify-between gap-2">
            <div className="recessed-3d flex rounded-lg p-0.5 text-[10px] font-semibold">
              <button
                onClick={() => setControllerMode("dpad")}
                className={`rounded-md px-2.5 py-1 ${
                  controllerMode === "dpad" ? "bg-white text-sky-700 shadow-xs" : "text-slate-500"
                }`}
              >
                D-Pad
              </button>
              <button
                onClick={() => setControllerMode("gamepad")}
                className={`rounded-md px-2.5 py-1 ${
                  controllerMode === "gamepad" ? "bg-white text-sky-700 shadow-xs" : "text-slate-500"
                }`}
              >
                Game Stick
              </button>
            </div>
            {boostActive && (
              <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 ring-1 ring-amber-300">
                SHIFT BOOST
              </span>
            )}
          </div>

          {/* Controller Body */}
          {controllerMode === "gamepad" ? (
            <div className="flex items-center justify-between gap-3 py-1">
              <JoystickControl
                disabled={estop}
                onThrust={(left, right) => sendWsCommand({ command: "THRUST", left, right })}
                onStop={() => sendWsCommand({ command: "STOP" })}
              />
              <div className="flex flex-1 flex-col gap-2">
                <button
                  onPointerDown={(e) => {
                    e.preventDefault();
                    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
                    startHold("FORWARD");
                  }}
                  onPointerUp={stopHold}
                  onPointerCancel={stopHold}
                  disabled={estop}
                  className="btn-3d flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 py-3 text-xs font-bold text-white disabled:opacity-40 touch-none"
                >
                  <ArrowUp className="h-4 w-4" />
                  FWD THROTTLE
                </button>
                <button
                  onPointerDown={(e) => {
                    e.preventDefault();
                    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
                    startHold("BACKWARD");
                  }}
                  onPointerUp={stopHold}
                  onPointerCancel={stopHold}
                  disabled={estop}
                  className="btn-3d flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white py-3 text-xs font-bold text-slate-700 disabled:opacity-40 touch-none"
                >
                  <ArrowDown className="h-4 w-4" />
                  REV THROTTLE
                </button>
              </div>
            </div>
          ) : (
          /* Circular 3D Recessed Press-and-Hold Directional Controller */
          <div className="flex items-center justify-center py-1 select-none">
            <div className="recessed-3d relative flex h-44 w-44 items-center justify-center rounded-full">
              <button
                onPointerDown={(e) => {
                  e.preventDefault();
                  try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
                  startHold("FORWARD");
                }}
                onPointerUp={stopHold}
                onPointerCancel={stopHold}
                disabled={estop}
                className={`btn-3d absolute top-2 flex h-11 w-11 flex-col items-center justify-center rounded-full border text-[9px] font-bold touch-none ${
                  activeDir === "FORWARD"
                    ? "border-sky-700 bg-sky-600 text-white"
                    : "border-slate-300 bg-white text-slate-700 hover:border-sky-500"
                } disabled:opacity-40`}
              >
                <ArrowUp className="h-4 w-4" />
                FWD
              </button>

              <button
                onPointerDown={(e) => {
                  e.preventDefault();
                  try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
                  startHold("LEFT");
                }}
                onPointerUp={stopHold}
                onPointerCancel={stopHold}
                disabled={estop}
                className={`btn-3d absolute left-2 flex h-11 w-11 flex-col items-center justify-center rounded-full border text-[9px] font-bold touch-none ${
                  activeDir === "LEFT"
                    ? "border-sky-700 bg-sky-600 text-white"
                    : "border-slate-300 bg-white text-slate-700 hover:border-sky-500"
                } disabled:opacity-40`}
              >
                <ArrowLeft className="h-4 w-4" />
                LEFT
              </button>

              <button
                onClick={() => {
                  stopHold();
                  sendWsCommand({ command: "STOP" });
                }}
                className="btn-3d flex h-13 w-13 flex-col items-center justify-center rounded-full border border-amber-400 bg-amber-50 text-[9px] font-bold text-amber-800 hover:bg-amber-100"
              >
                <Square className="h-4 w-4 fill-current" />
                STOP
              </button>

              <button
                onPointerDown={(e) => {
                  e.preventDefault();
                  try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
                  startHold("RIGHT");
                }}
                onPointerUp={stopHold}
                onPointerCancel={stopHold}
                disabled={estop}
                className={`btn-3d absolute right-2 flex h-11 w-11 flex-col items-center justify-center rounded-full border text-[9px] font-bold touch-none ${
                  activeDir === "RIGHT"
                    ? "border-sky-700 bg-sky-600 text-white"
                    : "border-slate-300 bg-white text-slate-700 hover:border-sky-500"
                } disabled:opacity-40`}
              >
                <ArrowRight className="h-4 w-4" />
                RIGHT
              </button>

              <button
                onPointerDown={(e) => {
                  e.preventDefault();
                  try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
                  startHold("BACKWARD");
                }}
                onPointerUp={stopHold}
                onPointerCancel={stopHold}
                disabled={estop}
                className={`btn-3d absolute bottom-2 flex h-11 w-11 flex-col items-center justify-center rounded-full border text-[9px] font-bold touch-none ${
                  activeDir === "BACKWARD"
                    ? "border-sky-700 bg-sky-600 text-white"
                    : "border-slate-300 bg-white text-slate-700 hover:border-sky-500"
                } disabled:opacity-40`}
              >
                <ArrowDown className="h-4 w-4" />
                REV
              </button>
            </div>
          </div>
          )}

          {/* Throttle Slider + Simulation Speed Profile */}
          <div className="recessed-3d space-y-2 rounded-xl p-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-medium text-slate-700">
                <Gauge className="h-3.5 w-3.5 text-sky-600" />
                {t("throttle")}
              </span>
              <span className="font-mono font-bold text-sky-700">{boatState.throttle}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={boatState.throttle}
              onChange={(e) => handleThrottleChange(Number(e.target.value))}
              className="w-full accent-sky-600"
            />
            {boatState.isSimulated && (
              <div className="grid grid-cols-4 gap-1 pt-0.5 text-[10px] font-semibold">
                {(
                  [
                    { id: "SLOW", label: "Slow 2m/s" },
                    { id: "NORMAL", label: "Norm 5m/s" },
                    { id: "FAST", label: "Fast 10m/s" },
                    { id: "TURBO", label: "Turbo 15" },
                  ] as const
                ).map((p) => {
                  const active = (telemetry?.sim_speed_profile ?? "FAST") === p.id;
                  return (
                    <button
                      key={p.id}
                      onClick={() =>
                        sendWsCommand({ command: "SET_SPEED_PROFILE", profile: p.id })
                      }
                      className={`rounded-md py-1 transition ${
                        active
                          ? "bg-sky-600 text-white shadow-xs"
                          : "bg-white text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Motor Speeds + Unified Telemetry */}
          <div className="grid grid-cols-2 gap-2">
            <div className="recessed-3d rounded-xl p-2.5">
              <div className="text-[10px] text-slate-500">{t("portMotor")}</div>
              <div className="font-mono text-sm font-bold text-slate-900">
                {boatState.portMotorSpeed}%
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className={`h-full ${
                    boatState.portMotorSpeed >= 0 ? "bg-sky-600" : "bg-amber-500"
                  }`}
                  style={{ width: `${Math.abs(boatState.portMotorSpeed)}%` }}
                />
              </div>
            </div>
            <div className="recessed-3d rounded-xl p-2.5">
              <div className="text-[10px] text-slate-500">{t("starboardMotor")}</div>
              <div className="font-mono text-sm font-bold text-slate-900">
                {boatState.starboardMotorSpeed}%
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className={`h-full ${
                    boatState.starboardMotorSpeed >= 0 ? "bg-sky-600" : "bg-amber-500"
                  }`}
                  style={{ width: `${Math.abs(boatState.starboardMotorSpeed)}%` }}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
            <div className="recessed-3d rounded-xl p-2">
              <div className="flex items-center justify-center gap-1 text-[10px] text-slate-500">
                <Compass className="h-3 w-3 text-sky-600" />
                {t("heading")}
              </div>
              <div className="font-mono font-bold text-slate-900">
                {boatState.headingAvailable ? `${boatState.heading.toFixed(0)}°` : "N/A"}
              </div>
            </div>
            <div className="recessed-3d rounded-xl p-2">
              <div className="text-[10px] text-slate-500">{t("speed")}</div>
              <div className="font-mono font-bold text-emerald-700">
                {boatState.speed.toFixed(2)} m/s
              </div>
            </div>
            <div className="recessed-3d rounded-xl p-2">
              <div className="text-[10px] text-slate-500">{t("travelled")}</div>
              <div className="font-mono font-bold text-sky-700">
                {boatState.travelledDistance.toFixed(1)} m
              </div>
            </div>
          </div>

          <div className="recessed-3d flex items-center justify-between rounded-xl px-3 py-1.5 font-mono text-[11px] text-slate-700">
            <span className="flex items-center gap-1 text-slate-500">
              <MapPin className="h-3 w-3 text-sky-600" />
              GPS
            </span>
            <span>
              {boatState.latitude !== null && boatState.longitude !== null
                ? `${boatState.latitude.toFixed(6)}, ${boatState.longitude.toFixed(6)}`
                : "Unavailable"}
            </span>
          </div>

          {/* Autonomous Mission Controls */}
          <div className="recessed-3d space-y-2 rounded-xl p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800">
                {t("autonomous")} ({missionWpList.length} WP)
              </span>
              <span className="font-mono text-emerald-700">
                {telemetry?.mission_progress_pct?.toFixed(0) ?? 0}% •{" "}
                {telemetry?.remaining_distance_m?.toFixed(0) ?? 0}m
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full bg-emerald-600 transition-all"
                style={{ width: `${telemetry?.mission_progress_pct ?? 0}%` }}
              />
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              <button
                onClick={() =>
                  handleAction(() => api.startMission(activePondId, waypoints, throttle))
                }
                disabled={waypoints.length === 0 || estop || telemetry?.mission_active}
                className="btn-3d flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white disabled:opacity-40"
              >
                <Play className="h-3.5 w-3.5" />
                {t("start")}
              </button>
              <button
                onClick={() =>
                  handleAction(() =>
                    telemetry?.mission_paused ? api.resumeMission() : api.pauseMission()
                  )
                }
                disabled={!telemetry?.mission_active}
                className="btn-3d flex items-center gap-1 rounded-lg bg-amber-100 px-2.5 py-1.5 text-[11px] font-bold text-amber-800 disabled:opacity-40"
              >
                {telemetry?.mission_paused ? (
                  <RotateCcw className="h-3.5 w-3.5" />
                ) : (
                  <Pause className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                onClick={() => handleAction(() => api.abortMission())}
                disabled={!telemetry?.mission_active}
                className="btn-3d flex items-center gap-1 rounded-lg bg-red-100 px-2.5 py-1.5 text-[11px] font-bold text-red-700 disabled:opacity-40"
                title="Abort Mission"
              >
                <XOctagon className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => handleAction(() => api.returnHome())}
                disabled={estop}
                className="btn-3d flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                title="Return to Start"
              >
                <Home className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* On-Location Water Quality Test & Results Card */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-900">
                  Location Water Test
                </div>
                <div className="text-[10px] text-emerald-700">
                  Test Temp, TDS, Turbidity, pH & WQI at boat GPS
                </div>
              </div>
              <button
                onClick={handleCollectSample}
                disabled={testingNow}
                className="btn-3d flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <FlaskConical className="h-3.5 w-3.5" />
                {testingNow ? "Testing..." : "Test Here"}
              </button>
            </div>

            {lastSample && (
              <div className="mt-2.5 rounded-lg border border-emerald-200 bg-white p-2.5 text-[11px]">
                <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                  <span className="font-mono font-bold text-sky-700">
                    {lastSample.id}{" "}
                    <span className="ml-1 rounded bg-amber-50 px-1 text-[9px] text-amber-700">
                      {lastSample.is_simulated ? "SIMULATED" : "HARDWARE"}
                    </span>
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      lastSample.status === "CRITICAL"
                        ? "bg-red-50 text-red-700"
                        : lastSample.status === "WARNING"
                        ? "bg-amber-50 text-amber-700"
                        : "bg-emerald-50 text-emerald-700"
                    }`}
                  >
                    {lastSample.status}
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1.5 font-mono text-[11px]">
                  <div className="rounded bg-slate-50 px-2 py-1">
                    <span className="text-slate-500">Temp:</span>{" "}
                    <strong>{lastSample.temperature.toFixed(1)} °C</strong>
                  </div>
                  <div className="rounded bg-slate-50 px-2 py-1">
                    <span className="text-slate-500">TDS:</span>{" "}
                    <strong>{lastSample.tds.toFixed(0)} ppm</strong>
                  </div>
                  <div className="rounded bg-slate-50 px-2 py-1">
                    <span className="text-slate-500">Turb:</span>{" "}
                    <strong>{lastSample.turbidity.toFixed(1)} NTU</strong>
                  </div>
                  <div className="rounded bg-slate-50 px-2 py-1">
                    <span className="text-slate-500">pH:</span>{" "}
                    <strong>{(lastSample.ph ?? 7.2).toFixed(2)}</strong>
                  </div>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500">
                  <span>
                    WQI: <strong className="text-slate-800">{(lastSample.wqi_score ?? 25).toFixed(1)}</strong> ({lastSample.wqi_class || "Good"})
                  </span>
                  <span className="font-mono">
                    {lastSample.latitude.toFixed(4)}, {lastSample.longitude.toFixed(4)}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Emergency Stop */}
          {estop ? (
            <button
              onClick={() => handleAction(() => clearEmergencyStop())}
              className="btn-3d flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-2.5 text-xs font-extrabold text-white hover:bg-amber-600"
            >
              <ShieldCheck className="h-4 w-4" />
              {t("resetEstop")}
            </button>
          ) : (
            <button
              onClick={() => handleAction(() => triggerEmergencyStop())}
              className="btn-3d flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 py-2.5 text-xs font-extrabold tracking-wider text-white hover:bg-red-700"
            >
              <OctagonAlert className="h-4 w-4" />
              {t("estop")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
