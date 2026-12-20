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
  wqi_score?: number;
  wqi_class?: string;
  wqi_contributions?: Record<string, number>;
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
  ph_min?: number;
  ph_max?: number;
  wqi_critical?: number;
  cpcb_source?: string;
}

export interface HardwareSettings {
  esp32_ws_url: string;
  mqtt_broker: string;
  mqtt_topic_prefix: string;
  failsafe_timeout_sec: number;
  turbidity_calibrated: boolean;
  temp_offset: number;
  tds_offset: number;
  ph_slope?: number;
  ph_offset?: number;
  ph_calibrated?: boolean;
  satellite_provider?: "esri" | "maptiler" | "mapbox";
  satellite_api_key?: string;
}

export interface AppSettings {
  mode: OperatingMode;
  active_pond_id: string;
  sim_seed?: number;
  pollution_level?: string;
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
  ph_installed?: boolean;
  conductivity_us_cm?: number | null;
  wqi_score?: number | null;
  wqi_class?: string | null;
  wqi_contributions?: Record<string, number> | null;
  quality_status: QualityStatus;
  sensors_connected: boolean;
  last_sensor_update: string;
  emergency_stop_active: boolean;
  failsafe_triggered: boolean;
  timestamp: string;
}

export interface AlertItem {
  id: string;
  alert_type: string;
  severity: "WARNING" | "CRITICAL" | string;
  description: string;
  reading_value?: number | null;
  threshold_value?: number | null;
  sample_id?: string | null;
  pond_id?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  timestamp: string;
  acknowledged: boolean;
  acknowledged_by?: string | null;
  acknowledged_at?: string | null;
  resolved: boolean;
  resolved_by?: string | null;
  resolved_at?: string | null;
  messages: Record<string, string>;
}

export interface PhCalibrationRecord {
  id: string;
  raw_ph4: number;
  raw_ph7: number;
  slope: number;
  offset: number;
  before_ph: number;
  after_ph: number;
  is_simulated: boolean;
  calibrated_by: string;
  timestamp: string;
}

export type UserRole = "OPERATOR" | "ADMIN";

export interface UserPublic {
  id: string;
  username: string;
  role: UserRole;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in_sec: number;
  user: UserPublic;
}

export interface AuditLogEntry {
  id: string;
  username: string;
  role: string;
  action: string;
  entity_type: string;
  entity_id?: string | null;
  details?: string | null;
  timestamp: string;
}

export interface SurveyMetrics {
  sample_count: number;
  avg_temperature: number;
  avg_turbidity: number;
  avg_tds: number;
  avg_ph: number;
  avg_wqi: number;
}

export interface SurveyComparison {
  session_a: Session;
  session_b: Session;
  metrics_a: SurveyMetrics;
  metrics_b: SurveyMetrics;
  deltas: {
    temperature: number;
    turbidity: number;
    tds: number;
    ph: number;
    wqi: number;
  };
}

export interface SensorPoint {
  time: string;
  temperature: number;
  turbidity: number;
  tds: number;
  ph: number;
  conductivity: number;
}
