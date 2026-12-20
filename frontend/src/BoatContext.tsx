import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, getTelemetryWsUrl, isPointInPolygon } from "./api";
import type { Boat3DState } from "./components/Boat3DLayer";
import type { LatLng, MoveDirection, SensorPoint, TelemetryPayload } from "./types";

const SPEED_PROFILES: Record<string, number> = {
  SLOW: 2.0,
  NORMAL: 5.0,
  FAST: 10.0,
  TURBO: 15.0,
};

export interface GlobalBoatState {
  latitude: number | null;
  longitude: number | null;
  heading: number;
  headingAvailable: boolean;
  speed: number;
  throttle: number;
  portMotorSpeed: number;
  starboardMotorSpeed: number;
  travelledDistance: number;
  movementStatus: string;
  boatStatus: string;
  batteryPercent: number;
  batteryVoltage: number;
  emergencyStopActive: boolean;
  isSimulated: boolean;
  hardwareConnected: boolean;
  gpsInstalled: boolean;
}

interface BoatContextValue {
  telemetry: TelemetryPayload | null;
  boatState: GlobalBoatState;
  liveBoatRef: React.MutableRefObject<Boat3DState>;
  wsConnected: boolean;
  sensorHistory: SensorPoint[];
  throttle: number;
  setThrottle: (val: number) => void;
  activeDir: MoveDirection | null;
  boostActive: boolean;
  startHold: (dir: MoveDirection) => void;
  stopHold: () => void;
  sendWsCommand: (payload: Record<string, unknown>) => void;
  triggerEmergencyStop: () => Promise<void>;
  clearEmergencyStop: () => Promise<void>;
  setSimBoundary: (boundary: LatLng[], centerLat: number, centerLng: number) => void;
  reconnectWs: () => void;
}

const BoatContext = createContext<BoatContextValue | null>(null);

const INITIAL_SIM_TELEMETRY: TelemetryPayload = {
  mode: "SIMULATION",
  is_simulated: true,
  connection_status: "SIMULATED",
  hardware_connected: false,
  boat_status: "IDLE",
  movement_status: "Ready (Local Sim)",
  motor_left: 0,
  motor_right: 0,
  speed_setting: 60,
  speed_mps: 0,
  sim_speed_profile: "FAST",
  sim_max_speed_mps: 10.0,
  distance_travelled_m: 0,
  boundary_warning: false,
  battery_voltage: 12.42,
  battery_percent: 91,
  gps_installed: true,
  heading_installed: true,
  latitude: 19.1265,
  longitude: 72.9052,
  heading: 35,
  trail: [{ lat: 19.1265, lng: 72.9052 }],
  mission_active: false,
  mission_paused: false,
  waypoints: [],
  current_waypoint_index: 0,
  completed_waypoints: 0,
  remaining_distance_m: 0,
  mission_progress_pct: 0,
  temperature: 25.4,
  turbidity: 9.2,
  turbidity_calibrated: true,
  tds: 280.0,
  ph: 7.3,
  conductivity_us_cm: 430.8,
  quality_status: "NORMAL",
  sensors_connected: true,
  last_sensor_update: new Date().toISOString(),
  emergency_stop_active: false,
  failsafe_triggered: false,
  timestamp: new Date().toISOString(),
};

export const BoatProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [telemetry, setTelemetry] = useState<TelemetryPayload | null>(INITIAL_SIM_TELEMETRY);
  const [wsConnected, setWsConnected] = useState(false);
  const [sensorHistory, setSensorHistory] = useState<SensorPoint[]>([]);
  const [throttle, setThrottleState] = useState<number>(60);
  const [activeDir, setActiveDir] = useState<MoveDirection | null>(null);
  const [boostActive, setBoostActive] = useState(false);
  const [wsEpoch, setWsEpoch] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const lastSampledSecRef = useRef<number>(0);
  const heartbeatRef = useRef<number | null>(null);
  const activeDirRef = useRef<MoveDirection | null>(null);
  const throttleRef = useRef<number>(60);
  throttleRef.current = throttle;

  // Shared 60fps mutable boat state read directly by Three.js Boat3DLayer & MapLibre rAF loop
  const liveBoatRef = useRef<Boat3DState>({
    lng: 72.9052,
    lat: 19.1265,
    heading: 35,
    speedMps: 0,
    portMotor: 0,
    starboardMotor: 0,
    visible: true,
  });

  // Client-side 60fps physics engine state (used in SIMULATION mode for zero-latency movement)
  const simRef = useRef({
    lat: 19.1265,
    lng: 72.9052,
    heading: 35,
    targetLeft: 0,
    targetRight: 0,
    actualLeft: 0,
    actualRight: 0,
    velocityMps: 0,
    angularDps: 0,
    distanceM: 0,
    maxSpeedMps: 10.0,
    profile: "FAST",
    estop: false,
    boundaryWarning: false,
    manualActive: false,
    trail: [{ lat: 19.1265, lng: 72.9052 }] as LatLng[],
    boundary: [] as LatLng[],
  });

  const isSimRef = useRef<boolean>(true);
  const estopRef = useRef<boolean>(false);

  // Persistent WebSocket connection
  useEffect(() => {
    let closed = false;
    let reconnectTimer: number | undefined;

    const connect = () => {
      const ws = new WebSocket(getTelemetryWsUrl());
      wsRef.current = ws;
      ws.onopen = () => setWsConnected(true);

      ws.onmessage = (evt) => {
        try {
          const payload = JSON.parse(evt.data) as TelemetryPayload;
          isSimRef.current = payload.is_simulated;
          estopRef.current = payload.emergency_stop_active;

          if (!payload.is_simulated) {
            // HARDWARE MODE: Strictly mirror real ESP32 telemetry
            setTelemetry(payload);
            if (payload.latitude !== null && payload.longitude !== null) {
              liveBoatRef.current = {
                lng: payload.longitude,
                lat: payload.latitude,
                heading: payload.heading ?? 0,
                speedMps: payload.speed_mps ?? 0,
                portMotor: payload.motor_left,
                starboardMotor: payload.motor_right,
                visible: true,
              };
            } else {
              liveBoatRef.current.visible = false;
            }
          } else {
            // SIMULATION MODE: Sync non-manual fields (sensors, battery, autonomous mission)
            if (payload.mission_active) {
              // Autonomous mission runs on backend; mirror backend position
              simRef.current.lat = payload.latitude ?? simRef.current.lat;
              simRef.current.lng = payload.longitude ?? simRef.current.lng;
              simRef.current.heading = payload.heading ?? simRef.current.heading;
              simRef.current.velocityMps = payload.speed_mps ?? 0;
              simRef.current.distanceM = payload.distance_travelled_m ?? simRef.current.distanceM;
              simRef.current.trail = payload.trail;
              setTelemetry(payload);
            } else if (!simRef.current.manualActive) {
              setTelemetry((prev) => ({
                ...payload,
                latitude: simRef.current.lat,
                longitude: simRef.current.lng,
                heading: Number(simRef.current.heading.toFixed(1)),
                speed_mps: Number(Math.abs(simRef.current.velocityMps).toFixed(2)),
                motor_left: Math.round(simRef.current.actualLeft),
                motor_right: Math.round(simRef.current.actualRight),
                distance_travelled_m: Number(simRef.current.distanceM.toFixed(2)),
                sim_speed_profile: simRef.current.profile,
                sim_max_speed_mps: simRef.current.maxSpeedMps,
                boundary_warning: simRef.current.boundaryWarning,
                trail: simRef.current.trail,
                boat_status: simRef.current.estop
                  ? "EMERGENCY_STOP"
                  : Math.abs(simRef.current.velocityMps) > 0.05 ||
                    Math.abs(simRef.current.angularDps) > 0.5
                  ? "MOVING"
                  : prev?.boat_status === "IDLE"
                  ? "IDLE"
                  : payload.boat_status,
              }));
            }
          }

          const nowSec = Math.floor(Date.now() / 1000);
          if (
            nowSec > lastSampledSecRef.current &&
            payload.temperature !== null &&
            payload.turbidity !== null &&
            payload.tds !== null
          ) {
            lastSampledSecRef.current = nowSec;
            const timeLabel = new Date().toLocaleTimeString([], {
              hour12: false,
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            });
            setSensorHistory((prev) => [
              ...prev.slice(-59),
              {
                time: timeLabel,
                temperature: payload.temperature as number,
                turbidity: payload.turbidity as number,
                tds: payload.tds as number,
                ph: payload.ph ?? 7.2,
                conductivity:
                  payload.conductivity_us_cm ?? Math.round((payload.tds as number) / 0.65),
              },
            ]);
          }
        } catch {
          // ignore malformed packet
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        wsRef.current = null;
        if (!closed) reconnectTimer = window.setTimeout(connect, 1500);
      };
      ws.onerror = () => ws.close();
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [wsEpoch]);

  // Dedicated 60fps requestAnimationFrame delta-time physics engine for SIMULATION mode
  useEffect(() => {
    let animId = 0;
    let lastMs = performance.now();
    let lastUiSyncMs = 0;

    const stepPhysics = (nowMs: number) => {
      animId = requestAnimationFrame(stepPhysics);
      const dt = Math.min(0.08, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;

      if (!isSimRef.current) return;
      const s = simRef.current;

      if (s.estop) {
        s.targetLeft = 0;
        s.targetRight = 0;
        s.actualLeft = 0;
        s.actualRight = 0;
        s.velocityMps = 0;
        s.angularDps = 0;
      } else {
        const ramp = 300 * dt;
        if (s.actualLeft < s.targetLeft) s.actualLeft = Math.min(s.targetLeft, s.actualLeft + ramp);
        else if (s.actualLeft > s.targetLeft)
          s.actualLeft = Math.max(s.targetLeft, s.actualLeft - ramp);

        if (s.actualRight < s.targetRight)
          s.actualRight = Math.min(s.targetRight, s.actualRight + ramp);
        else if (s.actualRight > s.targetRight)
          s.actualRight = Math.max(s.targetRight, s.actualRight - ramp);

        const avgPower = (s.actualLeft + s.actualRight) / 200;
        const diffPower = (s.actualLeft - s.actualRight) / 200;
        const targetVel = avgPower * s.maxSpeedMps;
        const accelAlpha = Math.min(1, (Math.abs(targetVel) > Math.abs(s.velocityMps) ? 3.5 : 2.3) * dt);
        s.velocityMps += (targetVel - s.velocityMps) * accelAlpha;
        if (Math.abs(s.velocityMps) < 0.02 && s.targetLeft === 0 && s.targetRight === 0) {
          s.velocityMps = 0;
        }

        const speedRatio = Math.min(1, Math.abs(s.velocityMps) / Math.max(1, s.maxSpeedMps * 0.5));
        const targetTurn = diffPower * (75 + 35 * speedRatio);
        s.angularDps += (targetTurn - s.angularDps) * Math.min(1, 6.5 * dt);
        if (Math.abs(s.angularDps) < 0.1 && diffPower === 0) s.angularDps = 0;

        if (Math.abs(s.velocityMps) > 0.01 || Math.abs(s.angularDps) > 0.05) {
          s.heading = (s.heading + s.angularDps * dt + 360) % 360;
          const linearM = s.velocityMps * dt;
          const rad = (s.heading * Math.PI) / 180;
          const dlat = (linearM * Math.cos(rad)) / 111320;
          const dlng =
            (linearM * Math.sin(rad)) /
            (111320 * Math.max(0.2, Math.cos((s.lat * Math.PI) / 180)));
          const candLat = s.lat + dlat;
          const candLng = s.lng + dlng;

          if (s.boundary.length < 3 || isPointInPolygon(candLat, candLng, s.boundary)) {
            s.boundaryWarning = false;
            s.lat = candLat;
            s.lng = candLng;
            s.distanceM += Math.abs(linearM);
            const lastPt = s.trail[s.trail.length - 1];
            if (!lastPt || Math.hypot(candLat - lastPt.lat, candLng - lastPt.lng) > 0.000015) {
              s.trail = [...s.trail.slice(-349), { lat: candLat, lng: candLng }];
            }
          } else {
            s.boundaryWarning = true;
            s.targetLeft = 0;
            s.targetRight = 0;
            s.actualLeft = 0;
            s.actualRight = 0;
            s.velocityMps = 0;
          }
        }
      }

      // Always keep liveBoatRef updated at 60fps for Three.js & MapLibre camera
      liveBoatRef.current = {
        lng: s.lng,
        lat: s.lat,
        heading: s.heading,
        speedMps: Math.abs(s.velocityMps),
        portMotor: Math.round(s.actualLeft),
        starboardMotor: Math.round(s.actualRight),
        visible: true,
      };

      // Throttle React telemetry state updates to ~15Hz
      if (nowMs - lastUiSyncMs >= 66) {
        lastUiSyncMs = nowMs;
        setTelemetry((prev) =>
          prev
            ? {
                ...prev,
                latitude: Number(s.lat.toFixed(6)),
                longitude: Number(s.lng.toFixed(6)),
                heading: Number(s.heading.toFixed(1)),
                speed_mps: Number(Math.abs(s.velocityMps).toFixed(2)),
                motor_left: Math.round(s.actualLeft),
                motor_right: Math.round(s.actualRight),
                distance_travelled_m: Number(s.distanceM.toFixed(2)),
                sim_speed_profile: s.profile,
                sim_max_speed_mps: s.maxSpeedMps,
                boundary_warning: s.boundaryWarning,
                trail: s.trail,
                boat_status: s.estop
                  ? "EMERGENCY_STOP"
                  : Math.abs(s.velocityMps) > 0.05 || Math.abs(s.angularDps) > 0.5
                  ? "MOVING"
                  : "IDLE",
              }
            : prev
        );
      }
    };

    animId = requestAnimationFrame(stepPhysics);
    return () => cancelAnimationFrame(animId);
  }, []);

  const sendWsCommand = useCallback((payload: Record<string, unknown>) => {
    const cmd = String(payload.command || "").toUpperCase();
    const s = simRef.current;

    if (isSimRef.current) {
      if (cmd === "EMERGENCY_STOP") {
        s.estop = true;
        s.manualActive = false;
        s.targetLeft = 0;
        s.targetRight = 0;
      } else if (cmd === "CLEAR_ESTOP") {
        s.estop = false;
      } else if (cmd === "SET_SPEED_PROFILE") {
        const p = String(payload.profile || "FAST").toUpperCase();
        if (SPEED_PROFILES[p]) {
          s.profile = p;
          s.maxSpeedMps = SPEED_PROFILES[p];
        }
      } else if (!s.estop) {
        if (cmd === "STOP") {
          s.manualActive = false;
          s.targetLeft = 0;
          s.targetRight = 0;
        } else if (cmd === "THRUST") {
          s.manualActive = true;
          s.targetLeft = Math.max(-100, Math.min(100, Number(payload.left ?? 0)));
          s.targetRight = Math.max(-100, Math.min(100, Number(payload.right ?? 0)));
        } else if (cmd === "MOVE") {
          const dir = String(payload.direction || "STOP").toUpperCase();
          const spd = Math.max(0, Math.min(100, Number(payload.speed ?? 60)));
          s.manualActive = dir !== "STOP" && spd > 0;
          if (dir === "FORWARD") {
            s.targetLeft = spd;
            s.targetRight = spd;
          } else if (dir === "BACKWARD") {
            s.targetLeft = -spd;
            s.targetRight = -spd;
          } else if (dir === "LEFT") {
            s.targetLeft = -Math.round(spd * 0.55);
            s.targetRight = spd;
          } else if (dir === "RIGHT") {
            s.targetLeft = spd;
            s.targetRight = -Math.round(spd * 0.55);
          } else {
            s.targetLeft = 0;
            s.targetRight = 0;
          }
        }
      }
    }

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    } else if (cmd === "MOVE") {
      api.move(payload.direction as MoveDirection, Number(payload.speed ?? 60)).catch(() => {});
    } else if (cmd === "STOP") {
      api.move("STOP", 0).catch(() => {});
    } else if (cmd === "EMERGENCY_STOP") {
      api.emergencyStop().catch(() => {});
    }
  }, []);

  const stopHold = useCallback(() => {
    if (heartbeatRef.current !== null) {
      window.clearInterval(heartbeatRef.current);
      heartbeatRef.current = null;
    }
    if (activeDirRef.current !== null) {
      activeDirRef.current = null;
      setActiveDir(null);
      sendWsCommand({ command: "STOP" });
    }
  }, [sendWsCommand]);

  const startHold = useCallback(
    (dir: MoveDirection) => {
      if (estopRef.current) return;
      if (activeDirRef.current === dir && heartbeatRef.current !== null) return;
      if (heartbeatRef.current !== null) {
        window.clearInterval(heartbeatRef.current);
        heartbeatRef.current = null;
      }
      activeDirRef.current = dir;
      setActiveDir(dir);
      sendWsCommand({ command: "MOVE", direction: dir, speed: throttleRef.current });

      heartbeatRef.current = window.setInterval(() => {
        if (estopRef.current || activeDirRef.current !== dir) {
          stopHold();
          return;
        }
        sendWsCommand({ command: "MOVE", direction: dir, speed: throttleRef.current });
      }, 250);
    },
    [sendWsCommand, stopHold]
  );

  const setThrottle = useCallback(
    (val: number) => {
      setThrottleState(val);
      throttleRef.current = val;
      if (activeDirRef.current !== null && !estopRef.current) {
        sendWsCommand({ command: "MOVE", direction: activeDirRef.current, speed: val });
      }
    },
    [sendWsCommand]
  );

  const triggerEmergencyStop = useCallback(async () => {
    stopHold();
    setBoostActive(false);
    sendWsCommand({ command: "EMERGENCY_STOP" });
    await api.emergencyStop().catch(() => {});
  }, [sendWsCommand, stopHold]);

  const clearEmergencyStop = useCallback(async () => {
    simRef.current.estop = false;
    estopRef.current = false;
    sendWsCommand({ command: "CLEAR_ESTOP" });
    await api.clearEstop().catch(() => {});
  }, [sendWsCommand]);

  const setSimBoundary = useCallback((boundary: LatLng[], centerLat: number, centerLng: number) => {
    const s = simRef.current;
    s.boundary = boundary;
    if (boundary.length >= 3 && !isPointInPolygon(s.lat, s.lng, boundary)) {
      s.lat = centerLat;
      s.lng = centerLng;
      s.trail = [{ lat: centerLat, lng: centerLng }];
      liveBoatRef.current.lat = centerLat;
      liveBoatRef.current.lng = centerLng;
    }
  }, []);

  const reconnectWs = useCallback(() => setWsEpoch((n) => n + 1), []);

  useEffect(() => {
    const onBlurOrHide = () => {
      stopHold();
      setBoostActive(false);
    };
    window.addEventListener("blur", onBlurOrHide);
    document.addEventListener("visibilitychange", onBlurOrHide);
    return () => {
      window.removeEventListener("blur", onBlurOrHide);
      document.removeEventListener("visibilitychange", onBlurOrHide);
      stopHold();
    };
  }, [stopHold]);

  const boatState: GlobalBoatState = useMemo(
    () => ({
      latitude: telemetry?.latitude ?? null,
      longitude: telemetry?.longitude ?? null,
      heading: telemetry?.heading ?? 0,
      headingAvailable: telemetry?.heading_installed ?? false,
      speed: telemetry?.speed_mps ?? 0,
      throttle,
      portMotorSpeed: telemetry?.motor_left ?? 0,
      starboardMotorSpeed: telemetry?.motor_right ?? 0,
      travelledDistance: telemetry?.distance_travelled_m ?? 0,
      movementStatus: telemetry?.movement_status ?? "Stationary",
      boatStatus: telemetry?.boat_status ?? "OFFLINE",
      batteryPercent: telemetry?.battery_percent ?? 0,
      batteryVoltage: telemetry?.battery_voltage ?? 0,
      emergencyStopActive: telemetry?.emergency_stop_active ?? false,
      isSimulated: telemetry?.is_simulated ?? true,
      hardwareConnected: telemetry?.hardware_connected ?? false,
      gpsInstalled: telemetry?.gps_installed ?? false,
    }),
    [telemetry, throttle]
  );

  return (
    <BoatContext.Provider
      value={{
        telemetry,
        boatState,
        liveBoatRef,
        wsConnected,
        sensorHistory,
        throttle,
        setThrottle,
        activeDir,
        boostActive,
        startHold,
        stopHold,
        sendWsCommand,
        triggerEmergencyStop,
        clearEmergencyStop,
        setSimBoundary,
        reconnectWs,
      }}
    >
      {children}
    </BoatContext.Provider>
  );
};

export function useBoat(): BoatContextValue {
  const ctx = useContext(BoatContext);
  if (!ctx) throw new Error("useBoat must be used inside BoatProvider");
  return ctx;
}
