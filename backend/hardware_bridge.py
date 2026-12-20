from __future__ import annotations

import json
import time
from typing import Any, Dict, List, Optional

from fastapi import WebSocket

from models import (
    BoatStatus,
    LatLng,
    MoveDirection,
    QualityStatus,
    ThresholdSettings,
)
from simulation import evaluate_quality


class HardwareBridge:
    """Manages real ESP32 hardware WebSocket connection, JSON commands, and telemetry."""

    def __init__(self) -> None:
        self.ws: Optional[WebSocket] = None
        self.connected: bool = False
        self.last_telemetry_ts: float = 0.0
        self.last_update_iso: str = ""

        # Hardware-reported state (never fabricated when hardware is absent)
        self.boat_status: BoatStatus = BoatStatus.OFFLINE
        self.movement_status: str = "Waiting for ESP32 connection"
        self.motor_left: int = 0
        self.motor_right: int = 0
        self.speed_setting: int = 60
        self.battery_voltage: float = 0.0
        self.battery_percent: int = 0

        # Explicit sensor presence flags — never assumed unless ESP32 reports installed=true
        self.gps_installed: bool = False
        self.heading_installed: bool = False
        self.latitude: Optional[float] = None
        self.longitude: Optional[float] = None
        self.heading: Optional[float] = None
        self.trail: List[LatLng] = []

        # Water quality sensors
        self.sensors_connected: bool = False
        self.temperature: Optional[float] = None
        self.turbidity: Optional[float] = None
        self.turbidity_calibrated: bool = False
        self.tds: Optional[float] = None
        self.ph_installed: bool = False
        self.ph: Optional[float] = None
        self.conductivity_us_cm: Optional[float] = None

        # Safety
        self.emergency_stop_active: bool = False
        self.failsafe_triggered: bool = False

    async def attach(self, ws: WebSocket) -> None:
        await ws.accept()
        self.ws = ws
        self.connected = True
        self.last_telemetry_ts = time.monotonic()
        self.failsafe_triggered = False
        self.boat_status = BoatStatus.IDLE
        self.movement_status = "ESP32 Connected"

    def detach(self) -> None:
        self.ws = None
        self.connected = False
        self.motor_left = 0
        self.motor_right = 0
        self.boat_status = BoatStatus.OFFLINE
        self.movement_status = "ESP32 Disconnected — Failsafe Engaged"
        self.failsafe_triggered = True

    def check_watchdog(self, timeout_sec: float) -> None:
        if self.connected and (time.monotonic() - self.last_telemetry_ts > timeout_sec):
            self.failsafe_triggered = True
            self.motor_left = 0
            self.motor_right = 0
            self.boat_status = BoatStatus.OFFLINE
            self.movement_status = f"Failsafe: No ESP32 telemetry for {timeout_sec:.0f}s"

    def ingest_telemetry(self, data: Dict[str, Any], iso_now: str) -> None:
        self.last_telemetry_ts = time.monotonic()
        self.last_update_iso = iso_now
        self.failsafe_triggered = False

        raw_status = str(data.get("boat_status", "IDLE")).upper()
        try:
            self.boat_status = BoatStatus(raw_status)
        except ValueError:
            self.boat_status = BoatStatus.IDLE

        self.motor_left = int(data.get("motor_left", 0))
        self.motor_right = int(data.get("motor_right", 0))
        self.movement_status = str(data.get("movement_status", self.boat_status.value))
        self.battery_voltage = float(data.get("battery_voltage", 0.0))
        if self.battery_voltage > 0:
            self.battery_percent = max(
                0, min(100, int(((self.battery_voltage - 10.5) / (12.6 - 10.5)) * 100))
            )
        else:
            self.battery_percent = 0

        self.gps_installed = bool(data.get("gps_installed", False))
        self.heading_installed = bool(data.get("heading_installed", False))

        if self.gps_installed and data.get("latitude") is not None and data.get("longitude") is not None:
            lat = float(data["latitude"])
            lng = float(data["longitude"])
            self.latitude = lat
            self.longitude = lng
            if not self.trail or abs(self.trail[-1].lat - lat) > 1e-5 or abs(self.trail[-1].lng - lng) > 1e-5:
                self.trail.append(LatLng(lat=lat, lng=lng))
                if len(self.trail) > 350:
                    self.trail = self.trail[-350:]
        else:
            self.latitude = None
            self.longitude = None

        if self.heading_installed and data.get("heading") is not None:
            self.heading = float(data["heading"]) % 360.0
        else:
            self.heading = None

        sensors = data.get("sensors") or {}
        self.sensors_connected = bool(sensors.get("sensors_connected", False))
        self.temperature = (
            float(sensors["temperature"]) if sensors.get("temperature") is not None else None
        )
        self.turbidity = (
            float(sensors["turbidity"]) if sensors.get("turbidity") is not None else None
        )
        self.turbidity_calibrated = bool(sensors.get("turbidity_calibrated", False))
        self.tds = float(sensors["tds"]) if sensors.get("tds") is not None else None
        self.ph_installed = bool(sensors.get("ph_installed", False))
        self.ph = float(sensors["ph"]) if (self.ph_installed and sensors.get("ph") is not None) else None
        self.conductivity_us_cm = (
            round(self.tds / 0.65, 1) if self.tds is not None else None
        )

        if data.get("emergency_stop_active") is not None:
            self.emergency_stop_active = bool(data["emergency_stop_active"])

    async def send_command(self, payload: Dict[str, Any]) -> bool:
        if not self.ws or not self.connected:
            return False
        try:
            await self.ws.send_text(json.dumps(payload))
            return True
        except Exception:
            self.detach()
            return False

    async def send_move(self, direction: MoveDirection, speed: int) -> bool:
        if self.emergency_stop_active:
            return False
        self.speed_setting = speed
        if direction == MoveDirection.STOP or speed == 0:
            return await self.send_command({"command": "STOP"})
        return await self.send_command(
            {"command": "MOVE", "direction": direction.value, "speed": speed}
        )

    async def send_emergency_stop(self) -> bool:
        self.emergency_stop_active = True
        self.motor_left = 0
        self.motor_right = 0
        self.boat_status = BoatStatus.EMERGENCY_STOP
        self.movement_status = "EMERGENCY STOP ACTIVE"
        return await self.send_command({"command": "EMERGENCY_STOP"})

    async def clear_emergency_stop(self) -> bool:
        self.emergency_stop_active = False
        return await self.send_command({"command": "CLEAR_ESTOP"})

    def current_quality_status(self, thresholds: ThresholdSettings) -> QualityStatus:
        if self.temperature is None or self.turbidity is None or self.tds is None:
            return QualityStatus.NORMAL
        return evaluate_quality(self.temperature, self.turbidity, self.tds, thresholds)
