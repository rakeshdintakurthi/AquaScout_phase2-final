from __future__ import annotations

from enum import Enum
from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field


class OperatingMode(str, Enum):
    SIMULATION = "SIMULATION"
    HARDWARE = "HARDWARE"


class BoatStatus(str, Enum):
    IDLE = "IDLE"
    MOVING = "MOVING"
    AUTONOMOUS = "AUTONOMOUS"
    PAUSED = "PAUSED"
    RETURNING = "RETURNING"
    EMERGENCY_STOP = "EMERGENCY_STOP"
    OFFLINE = "OFFLINE"


class QualityStatus(str, Enum):
    NORMAL = "NORMAL"
    WARNING = "WARNING"
    CRITICAL = "CRITICAL"


class MoveDirection(str, Enum):
    FORWARD = "FORWARD"
    BACKWARD = "BACKWARD"
    LEFT = "LEFT"
    RIGHT = "RIGHT"
    STOP = "STOP"


class LatLng(BaseModel):
    lat: float
    lng: float


class Waypoint(BaseModel):
    id: str
    lat: float
    lng: float
    label: Optional[str] = None
    order: int = 0


class PondCreate(BaseModel):
    name: str
    center_lat: float
    center_lng: float
    zoom: int = 17
    boundary: List[LatLng]
    is_custom: bool = True


class Pond(PondCreate):
    id: str


class MissionCreate(BaseModel):
    name: str
    pond_id: str
    waypoints: List[Waypoint]


class Mission(MissionCreate):
    id: str
    created_at: str


class MoveCommand(BaseModel):
    direction: MoveDirection
    speed: int = Field(default=60, ge=0, le=100)


class MissionStartRequest(BaseModel):
    pond_id: str
    waypoints: List[Waypoint]
    speed: int = Field(default=65, ge=10, le=100)


class SessionCreate(BaseModel):
    name: str
    testing_type: str = Field(default="manual")  # manual | autonomous
    pond_id: str


class Session(BaseModel):
    id: str
    name: str
    mode: OperatingMode
    testing_type: str
    pond_id: str
    status: str  # ACTIVE | COMPLETED
    started_at: str
    ended_at: Optional[str] = None


class ReadingCreate(BaseModel):
    session_id: Optional[str] = None
    pond_id: str
    latitude: Optional[float] = None
    longitude: Optional[float] = None


class Reading(BaseModel):
    id: str
    session_id: Optional[str] = None
    pond_id: str
    latitude: float
    longitude: float
    boat_lat: float
    boat_lng: float
    temperature: float
    turbidity: float
    tds: float
    ph: float = 7.2
    conductivity_us_cm: float = 420.0
    status: QualityStatus
    is_simulated: bool
    turbidity_calibrated: bool = True
    timestamp: str


class ThresholdSettings(BaseModel):
    temp_warning_high: float = 30.0
    temp_critical_high: float = 35.0
    temp_warning_low: float = 10.0
    turbidity_warning: float = 15.0
    turbidity_critical: float = 35.0
    tds_warning: float = 400.0
    tds_critical: float = 700.0


class HardwareSettings(BaseModel):
    esp32_ws_url: str = "ws://192.168.4.1:81"
    mqtt_broker: str = "mqtt://localhost:1883"
    mqtt_topic_prefix: str = "aquascout/boat1"
    failsafe_timeout_sec: float = 5.0
    turbidity_calibrated: bool = False
    temp_offset: float = 0.0
    tds_offset: float = 0.0
    satellite_provider: str = "esri"  # esri | maptiler | mapbox
    satellite_api_key: str = ""


class AppSettings(BaseModel):
    mode: OperatingMode = OperatingMode.SIMULATION
    active_pond_id: str = "pond-powai"
    thresholds: ThresholdSettings = Field(default_factory=ThresholdSettings)
    hardware: HardwareSettings = Field(default_factory=HardwareSettings)


class TelemetryPayload(BaseModel):
    mode: OperatingMode
    is_simulated: bool
    connection_status: str  # CONNECTED | DISCONNECTED | SIMULATED
    hardware_connected: bool
    boat_status: BoatStatus
    movement_status: str
    motor_left: int  # -100 to 100
    motor_right: int  # -100 to 100
    speed_setting: int
    speed_mps: float = 0.0
    sim_speed_profile: str = "FAST"
    sim_max_speed_mps: float = 10.0
    distance_travelled_m: float = 0.0
    boundary_warning: bool = False
    battery_voltage: float
    battery_percent: int
    gps_installed: bool
    heading_installed: bool
    latitude: Optional[float]
    longitude: Optional[float]
    heading: Optional[float]
    trail: List[LatLng]
    # Autonomous mission state
    mission_active: bool
    mission_paused: bool
    waypoints: List[Waypoint]
    current_waypoint_index: int
    completed_waypoints: int
    remaining_distance_m: float
    mission_progress_pct: float
    # Live water quality
    temperature: Optional[float]
    turbidity: Optional[float]
    turbidity_calibrated: bool
    tds: Optional[float]
    ph: Optional[float] = None
    conductivity_us_cm: Optional[float] = None
    quality_status: QualityStatus
    sensors_connected: bool
    last_sensor_update: str
    # Failsafe
    emergency_stop_active: bool
    failsafe_triggered: bool
    timestamp: str
