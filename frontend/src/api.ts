import { Capacitor } from "@capacitor/core";
import type {
  AppSettings,
  LatLng,
  Mission,
  MoveDirection,
  Pond,
  Reading,
  Session,
  TelemetryPayload,
  Waypoint,
} from "./types";

const BACKEND_URL_KEY = "aquascout_backend_url";

export function getBackendBaseUrl(): string {
  const saved = localStorage.getItem(BACKEND_URL_KEY);
  if (saved !== null && saved.trim() !== "") {
    return saved.trim().replace(/\/+$/, "");
  }
  if (Capacitor.isNativePlatform()) {
    return "http://10.0.2.2:8000";
  }
  return "";
}

export function setBackendBaseUrl(url: string): void {
  const cleaned = url.trim().replace(/\/+$/, "");
  if (!cleaned) {
    localStorage.removeItem(BACKEND_URL_KEY);
  } else {
    localStorage.setItem(BACKEND_URL_KEY, cleaned);
  }
}

export function getTelemetryWsUrl(): string {
  const base = getBackendBaseUrl();
  if (base) {
    return `${base.replace(/^http/i, "ws")}/ws/telemetry`;
  }
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}/ws/telemetry`;
}

async function req<T>(url: string, options?: RequestInit): Promise<T> {
  const fullUrl = url.startsWith("http") ? url : `${getBackendBaseUrl()}${url}`;
  const res = await fetch(fullUrl, {
    headers: { "Content-Type": "application/json", ...(options?.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      msg = body.detail || msg;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => req<{ status: string; mode: string }>("/api/health"),
  getTelemetry: () => req<TelemetryPayload>("/api/telemetry"),

  // Ponds
  listPonds: () => req<Pond[]>("/api/ponds"),
  createPond: (data: Omit<Pond, "id">) =>
    req<Pond>("/api/ponds", { method: "POST", body: JSON.stringify(data) }),
  updatePond: (id: string, data: Omit<Pond, "id">) =>
    req<Pond>(`/api/ponds/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  deletePond: (id: string) => req<{ deleted: boolean }>(`/api/ponds/${id}`, { method: "DELETE" }),
  selectPond: (id: string) =>
    req<{ active_pond_id: string; pond: Pond }>(`/api/ponds/${id}/select`, { method: "POST" }),

  // Missions
  listMissions: (pondId?: string) =>
    req<Mission[]>(pondId ? `/api/missions?pond_id=${encodeURIComponent(pondId)}` : "/api/missions"),
  createMission: (data: { name: string; pond_id: string; waypoints: Waypoint[] }) =>
    req<Mission>("/api/missions", { method: "POST", body: JSON.stringify(data) }),
  deleteMission: (id: string) =>
    req<{ deleted: boolean }>(`/api/missions/${id}`, { method: "DELETE" }),

  // Boat Controls
  move: (direction: MoveDirection, speed: number) =>
    req<{ ok: boolean }>("/api/control/move", {
      method: "POST",
      body: JSON.stringify({ direction, speed }),
    }),
  emergencyStop: () => req<{ ok: boolean }>("/api/control/emergency-stop", { method: "POST" }),
  clearEstop: () => req<{ ok: boolean }>("/api/control/clear-estop", { method: "POST" }),

  // Autonomous Mission
  startMission: (pond_id: string, waypoints: Waypoint[], speed: number) =>
    req<{ ok: boolean }>("/api/mission/start", {
      method: "POST",
      body: JSON.stringify({ pond_id, waypoints, speed }),
    }),
  pauseMission: () => req<{ ok: boolean }>("/api/mission/pause", { method: "POST" }),
  resumeMission: () => req<{ ok: boolean }>("/api/mission/resume", { method: "POST" }),
  abortMission: () => req<{ ok: boolean }>("/api/mission/abort", { method: "POST" }),
  returnHome: () => req<{ ok: boolean }>("/api/mission/return-home", { method: "POST" }),

  // Sessions & Readings
  listSessions: () => req<Session[]>("/api/sessions"),
  createSession: (data: { name: string; testing_type: string; pond_id: string }) =>
    req<Session>("/api/sessions", { method: "POST", body: JSON.stringify(data) }),
  finishSession: (id: string) =>
    req<Session>(`/api/sessions/${id}/finish`, { method: "POST" }),
  deleteSession: (id: string) =>
    req<{ deleted: boolean }>(`/api/sessions/${id}`, { method: "DELETE" }),

  listReadings: (params?: { pond_id?: string; session_id?: string; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.pond_id) q.set("pond_id", params.pond_id);
    if (params?.session_id) q.set("session_id", params.session_id);
    if (params?.limit) q.set("limit", String(params.limit));
    const qs = q.toString();
    return req<Reading[]>(qs ? `/api/readings?${qs}` : "/api/readings");
  },
  collectReading: (data: {
    session_id?: string | null;
    pond_id: string;
    latitude?: number;
    longitude?: number;
  }) => req<Reading>("/api/readings/collect", { method: "POST", body: JSON.stringify(data) }),

  exportSessionCsvUrl: (sessionId: string) =>
    `${getBackendBaseUrl()}/api/export/session/${sessionId}/csv`,

  // Settings
  getSettings: () => req<AppSettings>("/api/settings"),
  updateSettings: (settings: AppSettings) =>
    req<AppSettings>("/api/settings", { method: "PUT", body: JSON.stringify(settings) }),
};

export function isPointInPolygon(lat: number, lng: number, polygon: LatLng[]): boolean {
  if (polygon.length < 3) return true;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const yi = polygon[i].lat;
    const xi = polygon[i].lng;
    const yj = polygon[j].lat;
    const xj = polygon[j].lng;
    const intersect =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi !== 0 ? yj - yi : 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dp / 2) * Math.sin(dp / 2) +
    Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
