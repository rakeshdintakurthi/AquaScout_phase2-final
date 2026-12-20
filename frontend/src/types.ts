export type OperatingMode = "SIMULATION" | "HARDWARE";

export type BoatStatus =
  | "IDLE"
  | "MOVING"
  | "AUTONOMOUS"
  | "PAUSED"
  | "RETURNING"
  | "EMERGENCY_STOP"
  | "OFFLINE";

export type QualityStatus = "NORMAL" | "WARNING" | "CRITICAL";

export type MoveDirection = "FORWARD" | "BACKWARD" | "LEFT" | "RIGHT" | "STOP";

export type NavTab =
  | "overview"
  | "map"
  | "controls"
  | "water-quality"
  | "testing"
  | "history"
  | "reports"
  | "settings";

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Waypoint {
  id: string;
  lat: number;
  lng: number;
  label?: string;
  order: number;
}

export interface Pond {
  id: string;
  name: string;
  center_lat: number;
  center_lng: number;
  zoom: number;
  boundary: LatLng[];
  is_custom: boolean;
}

export interface Mission {
  id: string;
  name: string;
  pond_id: string;
  waypoints: Waypoint[];
  created_at: string;
}

export interface Session {
  id: string;
  name: string;
  mode: OperatingMode;
  testing_type: "manual" | "autonomous" | string;
  pond_id: string;
  status: "ACTIVE" | "COMPLETED" | string;
  started_at: string;
  ended_at?: string | null;
}

export interface Reading {
  id: string;
  session_id?: string | null;
  pond_id: string;
  latitude: number;
  longitude: number;
  boat_lat: number;
  boat_lng: number;
  temperature: number;
  turbidity: number;
  tds: number;
  ph?: number;
  conductivity_us_cm?: number;
  status: QualityStatus;
  is_simulated: boolean;
  turbidity_calibrated: boolean;
  timestamp: string;
}

export interface ThresholdSettings {
  temp_warning_high: number;
  temp_critical_high: number;
  temp_warning_low: number;
  turbidity_warning: number;
  turbidity_critical: number;
  tds_warning: number;
  tds_critical: number;
}

export interface HardwareSettings {
  esp32_ws_url: string;
  mqtt_broker: string;
  mqtt_topic_prefix: string;
  failsafe_timeout_sec: number;
  turbidity_calibrated: boolean;
  temp_offset: number;
  tds_offset: number;
  satellite_provider?: "esri" | "maptiler" | "mapbox";
  satellite_api_key?: string;
}

export interface AppSettings {
  mode: OperatingMode;
  active_pond_id: string;
  thresholds: ThresholdSettings;
  hardware: HardwareSettings;
}

export interface TelemetryPayload {
  mode: OperatingMode;
  is_simulated: boolean;
  connection_status: string;
  hardware_connected: boolean;
  boat_status: BoatStatus;
  movement_status: string;
  motor_left: number;
  motor_right: number;
  speed_setting: number;
  speed_mps: number;
  sim_speed_profile?: string;
  sim_max_speed_mps?: number;
  distance_travelled_m: number;
  boundary_warning: boolean;
  battery_voltage: number;
  battery_percent: number;
  gps_installed: boolean;
  heading_installed: boolean;
  latitude: number | null;
  longitude: number | null;
  heading: number | null;
  trail: LatLng[];
  mission_active: boolean;
  mission_paused: boolean;
  waypoints: Waypoint[];
  current_waypoint_index: number;
  completed_waypoints: number;
  remaining_distance_m: number;
  mission_progress_pct: number;
  temperature: number | null;
  turbidity: number | null;
  turbidity_calibrated: boolean;
  tds: number | null;
  ph?: number | null;
  conductivity_us_cm?: number | null;
  quality_status: QualityStatus;
  sensors_connected: boolean;
  last_sensor_update: string;
  emergency_stop_active: boolean;
  failsafe_triggered: boolean;
  timestamp: string;
}

export interface SensorPoint {
  time: string;
  temperature: number;
  turbidity: number;
  tds: number;
  ph: number;
  conductivity: number;
}
