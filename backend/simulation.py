from __future__ import annotations

import math
import random
import time
from typing import List, Optional, Tuple

from models import (
    BoatStatus,
    LatLng,
    MoveDirection,
    QualityStatus,
    ThresholdSettings,
    Waypoint,
)


def haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371000.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lng2 - lng1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def bearing_deg(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dlambda = math.radians(lng2 - lng1)
    y = math.sin(dlambda) * math.cos(phi2)
    x = math.cos(phi1) * math.sin(phi2) - math.sin(phi1) * math.cos(phi2) * math.cos(dlambda)
    return (math.degrees(math.atan2(y, x)) + 360.0) % 360.0


def point_in_polygon(lat: float, lng: float, polygon: List[LatLng]) -> bool:
    if len(polygon) < 3:
        return True
    inside = False
    n = len(polygon)
    j = n - 1
    for i in range(n):
        yi, xi = polygon[i].lat, polygon[i].lng
        yj, xj = polygon[j].lat, polygon[j].lng
        intersect = ((yi > lat) != (yj > lat)) and (
            lng < (xj - xi) * (lat - yi) / ((yj - yi) if (yj - yi) != 0 else 1e-12) + xi
        )
        if intersect:
            inside = not inside
        j = i
    return inside


def evaluate_quality(
    temp: float, turbidity: float, tds: float, thresholds: ThresholdSettings
) -> QualityStatus:
    if (
        temp >= thresholds.temp_critical_high
        or turbidity >= thresholds.turbidity_critical
        or tds >= thresholds.tds_critical
    ):
        return QualityStatus.CRITICAL
    if (
        temp >= thresholds.temp_warning_high
        or temp <= thresholds.temp_warning_low
        or turbidity >= thresholds.turbidity_warning
        or tds >= thresholds.tds_warning
    ):
        return QualityStatus.WARNING
    return QualityStatus.NORMAL


SPEED_PROFILES = {
    "SLOW": 2.0,
    "NORMAL": 5.0,
    "FAST": 10.0,
    "TURBO": 15.0,
}


class BoatSimulator:
    """Physics & water-quality simulation engine for AquaScout (SIMULATION MODE only)."""

    def __init__(self, center_lat: float = 19.1265, center_lng: float = 72.9052) -> None:
        self.home_lat = center_lat
        self.home_lng = center_lng
        self.lat = center_lat
        self.lng = center_lng
        self.heading = 35.0  # degrees clockwise from north
        self.motor_left = 0
        self.motor_right = 0
        self._actual_left = 0.0
        self._actual_right = 0.0
        self._velocity_mps = 0.0
        self._angular_dps = 0.0
        self.speed_setting = 60
        self.sim_speed_profile = "FAST"
        self.sim_max_speed_mps = SPEED_PROFILES["FAST"]
        self.speed_mps = 0.0
        self.distance_travelled_m = 0.0
        self.boundary_warning = False
        self.manual_direction = MoveDirection.STOP
        self.boat_status = BoatStatus.IDLE
        self.movement_status = "Stationary"
        self.battery_voltage = 12.42
        self.battery_percent = 91
        self.trail: List[LatLng] = [LatLng(lat=center_lat, lng=center_lng)]

        # Autonomous mission state
        self.mission_active = False
        self.mission_paused = False
        self.returning_home = False
        self.waypoints: List[Waypoint] = []
        self.current_wp_idx = 0
        self.total_mission_distance_m = 0.0

        # Failsafe / E-Stop
        self.emergency_stop_active = False
        self.failsafe_triggered = False
        self.last_command_time = time.monotonic()

        # Sensor state (SIMULATED)
        self._rng = random.Random(42)
        self.sim_seed = 42
        self.pollution_level = "moderate"
        self.low_battery_rth_triggered = False
        self.temperature = 25.2
        self.turbidity = 9.4
        self.tds = 278.0
        self.ph = 7.32
        self.conductivity_us_cm = 427.7
        self._last_sensor_tick = 0.0

    def set_scenario(self, seed: int = 42, pollution_level: str = "moderate") -> None:
        self.sim_seed = seed
        self._rng = random.Random(seed)
        if pollution_level in ("low", "moderate", "high"):
            self.pollution_level = pollution_level

    def set_battery_percent(self, pct: int) -> None:
        pct = max(5, min(100, int(pct)))
        self.battery_percent = pct
        self.battery_voltage = round(10.8 + (pct / 100.0) * (12.6 - 10.8), 3)
        if pct >= 20:
            self.low_battery_rth_triggered = False

    def sample_environment_at(self, lat: float, lng: float) -> Tuple[float, float, float, float, float]:
        """Generate spatially correlated synthetic water-quality values at (lat, lng)."""
        mult = 0.55 if self.pollution_level == "low" else 1.55 if self.pollution_level == "high" else 1.0
        spatial_wave = math.sin((lat - self.home_lat) * 2800.0) + math.cos(
            (lng - self.home_lng) * 2800.0
        )
        hotspot = max(
            0.0,
            1.0
            - haversine_m(lat, lng, self.home_lat - 0.0009, self.home_lng - 0.0007)
            / 75.0,
        )
        temp = round(
            24.8 + spatial_wave * 1.4 + hotspot * 5.8 * mult + self._rng.uniform(-0.22, 0.22), 2
        )
        turb = round(
            max(1.5, 9.2 + spatial_wave * 3.8 + hotspot * 28.0 * mult + self._rng.uniform(-0.6, 0.6)),
            2,
        )
        tds = round(
            max(80.0, 275.0 + spatial_wave * 52.0 + hotspot * 430.0 * mult + self._rng.uniform(-6.0, 6.0)),
            1,
        )
        cond = round(tds / 0.65, 1)
        ph = round(
            max(5.2, min(9.4, 7.35 - hotspot * 0.95 * mult + spatial_wave * 0.15 + self._rng.uniform(-0.04, 0.04))),
            2,
        )
        return temp, turb, tds, ph, cond

    def reset_to_pond(self, center_lat: float, center_lng: float) -> None:
        self.home_lat = center_lat
        self.home_lng = center_lng
        self.lat = center_lat
        self.lng = center_lng
        self.heading = 0.0
        self.motor_left = 0
        self.motor_right = 0
        self._actual_left = 0.0
        self._actual_right = 0.0
        self._velocity_mps = 0.0
        self._angular_dps = 0.0
        self.speed_mps = 0.0
        self.manual_direction = MoveDirection.STOP
        self.mission_active = False
        self.mission_paused = False
        self.returning_home = False
        self.waypoints = []
        self.current_wp_idx = 0
        self.boat_status = BoatStatus.IDLE
        self.movement_status = "Positioned at Pond Home"
        self.distance_travelled_m = 0.0
        self.boundary_warning = False
        self.trail = [LatLng(lat=center_lat, lng=center_lng)]

    def set_manual_move(self, direction: MoveDirection, speed: int) -> None:
        if self.emergency_stop_active:
            return
        self.last_command_time = time.monotonic()
        self.failsafe_triggered = False
        self.speed_setting = max(0, min(100, speed))
        self.manual_direction = direction

        if direction == MoveDirection.STOP or self.speed_setting == 0:
            self.motor_left = 0
            self.motor_right = 0
            if not self.mission_active:
                self.boat_status = BoatStatus.IDLE
                self.movement_status = "Neutral / Stopped"
            return

        # Cancel autonomous mission if operator takes manual control
        self.mission_active = False
        self.mission_paused = False
        self.returning_home = False

        if direction == MoveDirection.FORWARD:
            self.motor_left = self.speed_setting
            self.motor_right = self.speed_setting
            self.movement_status = f"Manual Forward ({self.speed_setting}%)"
        elif direction == MoveDirection.BACKWARD:
            self.motor_left = -self.speed_setting
            self.motor_right = -self.speed_setting
            self.movement_status = f"Manual Reverse ({self.speed_setting}%)"
        elif direction == MoveDirection.LEFT:
            self.motor_left = -int(self.speed_setting * 0.55)
            self.motor_right = self.speed_setting
            self.movement_status = f"Turning Left ({self.speed_setting}%)"
        elif direction == MoveDirection.RIGHT:
            self.motor_left = self.speed_setting
            self.motor_right = -int(self.speed_setting * 0.55)
            self.movement_status = f"Turning Right ({self.speed_setting}%)"

        self.boat_status = BoatStatus.MOVING

    def set_differential_thrust(self, left: int, right: int) -> None:
        """Direct differential-drive thrust for interactive 2-axis joystick."""
        if self.emergency_stop_active:
            return
        self.last_command_time = time.monotonic()
        self.failsafe_triggered = False
        self.mission_active = False
        self.mission_paused = False
        self.returning_home = False

        self.motor_left = max(-100, min(100, int(left)))
        self.motor_right = max(-100, min(100, int(right)))
        if self.motor_left == 0 and self.motor_right == 0:
            self.boat_status = BoatStatus.IDLE
            self.movement_status = "Neutral / Stopped"
        else:
            self.boat_status = BoatStatus.MOVING
            self.movement_status = f"Joystick ({self.motor_left}% / {self.motor_right}%)"

    def start_mission(self, waypoints: List[Waypoint], speed: int = 65) -> None:
        if self.emergency_stop_active or not waypoints:
            return
        self.last_command_time = time.monotonic()
        self.failsafe_triggered = False
        self.manual_direction = MoveDirection.STOP
        self.speed_setting = max(10, min(100, speed))
        self.waypoints = list(waypoints)
        self.current_wp_idx = 0
        self.mission_active = True
        self.mission_paused = False
        self.returning_home = False
        self.boat_status = BoatStatus.AUTONOMOUS
        self.movement_status = f"Navigating to Waypoint 1/{len(waypoints)}"
        self.total_mission_distance_m = self._compute_remaining_distance()

    def pause_mission(self) -> None:
        if self.mission_active:
            self.mission_paused = True
            self.motor_left = 0
            self.motor_right = 0
            self.boat_status = BoatStatus.PAUSED
            self.movement_status = "Mission Paused"

    def resume_mission(self) -> None:
        if self.mission_active and not self.emergency_stop_active:
            self.mission_paused = False
            self.last_command_time = time.monotonic()
            self.boat_status = BoatStatus.RETURNING if self.returning_home else BoatStatus.AUTONOMOUS
            self.movement_status = "Resuming Autonomous Navigation"

    def abort_mission(self) -> None:
        self.mission_active = False
        self.mission_paused = False
        self.returning_home = False
        self.motor_left = 0
        self.motor_right = 0
        self.boat_status = BoatStatus.IDLE
        self.movement_status = "Mission Aborted"

    def return_to_start(self) -> None:
        if self.emergency_stop_active:
            return
        self.last_command_time = time.monotonic()
        self.waypoints = [
            Waypoint(id="HOME", lat=self.home_lat, lng=self.home_lng, label="Home / Start", order=0)
        ]
        self.current_wp_idx = 0
        self.mission_active = True
        self.mission_paused = False
        self.returning_home = True
        self.boat_status = BoatStatus.RETURNING
        self.movement_status = "Returning to Start Position"
        self.total_mission_distance_m = self._compute_remaining_distance()

    def set_speed_profile(self, profile: str) -> None:
        key = profile.upper()
        if key in SPEED_PROFILES:
            self.sim_speed_profile = key
            self.sim_max_speed_mps = SPEED_PROFILES[key]

    def trigger_emergency_stop(self) -> None:
        self.emergency_stop_active = True
        self.mission_active = False
        self.mission_paused = False
        self.returning_home = False
        self.manual_direction = MoveDirection.STOP
        self.motor_left = 0
        self.motor_right = 0
        self._actual_left = 0.0
        self._actual_right = 0.0
        self._velocity_mps = 0.0
        self._angular_dps = 0.0
        self.speed_mps = 0.0
        self.boat_status = BoatStatus.EMERGENCY_STOP
        self.movement_status = "EMERGENCY STOP ACTIVE — Operator Reset Required"

    def clear_emergency_stop(self) -> None:
        self.emergency_stop_active = False
        self.failsafe_triggered = False
        self.motor_left = 0
        self.motor_right = 0
        self.boat_status = BoatStatus.IDLE
        self.movement_status = "Ready (E-Stop Cleared)"
        self.last_command_time = time.monotonic()

    def _compute_remaining_distance(self) -> float:
        if not self.waypoints or self.current_wp_idx >= len(self.waypoints):
            return 0.0
        dist = haversine_m(
            self.lat,
            self.lng,
            self.waypoints[self.current_wp_idx].lat,
            self.waypoints[self.current_wp_idx].lng,
        )
        for i in range(self.current_wp_idx, len(self.waypoints) - 1):
            dist += haversine_m(
                self.waypoints[i].lat,
                self.waypoints[i].lng,
                self.waypoints[i + 1].lat,
                self.waypoints[i + 1].lng,
            )
        return round(dist, 1)

    def remaining_distance_m(self) -> float:
        return self._compute_remaining_distance()

    def mission_progress_pct(self) -> float:
        if not self.waypoints:
            return 0.0
        if not self.mission_active and self.current_wp_idx >= len(self.waypoints):
            return 100.0
        if self.total_mission_distance_m <= 0.1:
            return round((self.current_wp_idx / len(self.waypoints)) * 100.0, 1)
        rem = self._compute_remaining_distance()
        pct = max(0.0, min(100.0, (1.0 - rem / self.total_mission_distance_m) * 100.0))
        return round(pct, 1)

    def step(self, dt: float, boundary: List[LatLng], thresholds: ThresholdSettings) -> None:
        now = time.monotonic()

        # Autonomous guidance
        if self.mission_active and not self.mission_paused and not self.emergency_stop_active:
            if self.current_wp_idx < len(self.waypoints):
                target = self.waypoints[self.current_wp_idx]
                dist = haversine_m(self.lat, self.lng, target.lat, target.lng)
                if dist < 3.5:
                    self.current_wp_idx += 1
                    if self.current_wp_idx >= len(self.waypoints):
                        self.mission_active = False
                        self.returning_home = False
                        self.motor_left = 0
                        self.motor_right = 0
                        self.boat_status = BoatStatus.IDLE
                        self.movement_status = "Mission Complete"
                    else:
                        self.movement_status = (
                            f"Navigating to Waypoint {self.current_wp_idx + 1}/{len(self.waypoints)}"
                        )
                else:
                    desired_bearing = bearing_deg(self.lat, self.lng, target.lat, target.lng)
                    err = (desired_bearing - self.heading + 540.0) % 360.0 - 180.0
                    base = self.speed_setting
                    turn_gain = max(-1.0, min(1.0, err / 45.0))
                    # Differential thrust
                    left = int(max(-100, min(100, base * (1.0 + 0.55 * turn_gain))))
                    right = int(max(-100, min(100, base * (1.0 - 0.55 * turn_gain))))
                    self.motor_left = left
                    self.motor_right = right
                    self.boat_status = (
                        BoatStatus.RETURNING if self.returning_home else BoatStatus.AUTONOMOUS
                    )
                    label = target.label or f"WP-{self.current_wp_idx + 1}"
                    self.movement_status = f"En route to {label} ({dist:.1f} m)"

        # Smooth acceleration, momentum & hydrodynamic drag
        if self.emergency_stop_active:
            self._actual_left = 0.0
            self._actual_right = 0.0
            self._velocity_mps = 0.0
            self._angular_dps = 0.0
            self.speed_mps = 0.0
        else:
            ramp_rate = 280.0 * dt
            for attr, target in (("_actual_left", float(self.motor_left)), ("_actual_right", float(self.motor_right))):
                curr = getattr(self, attr)
                if curr < target:
                    setattr(self, attr, min(target, curr + ramp_rate))
                elif curr > target:
                    setattr(self, attr, max(target, curr - ramp_rate))

            avg_power = (self._actual_left + self._actual_right) / 200.0  # -1..1
            diff_power = (self._actual_left - self._actual_right) / 200.0  # -1..1
            target_vel = avg_power * self.sim_max_speed_mps

            # Smooth momentum + water drag
            accel_alpha = min(1.0, (3.2 if abs(target_vel) > abs(self._velocity_mps) else 2.2) * dt)
            self._velocity_mps += (target_vel - self._velocity_mps) * accel_alpha
            if abs(self._velocity_mps) < 0.02 and self.motor_left == 0 and self.motor_right == 0:
                self._velocity_mps = 0.0

            # Speed-dependent turning radius
            speed_ratio = min(1.0, abs(self._velocity_mps) / max(1.0, self.sim_max_speed_mps * 0.5))
            target_turn = diff_power * (72.0 + 36.0 * speed_ratio)
            self._angular_dps += (target_turn - self._angular_dps) * min(1.0, 6.0 * dt)
            if abs(self._angular_dps) < 0.1 and diff_power == 0:
                self._angular_dps = 0.0

        # Apply kinematics when moving or turning
        if not self.emergency_stop_active and (abs(self._velocity_mps) > 0.01 or abs(self._angular_dps) > 0.05):
            self.speed_mps = round(abs(self._velocity_mps), 2)
            self.heading = (self.heading + self._angular_dps * dt) % 360.0
            linear_m = self._velocity_mps * dt

            rad = math.radians(self.heading)
            dlat = (linear_m * math.cos(rad)) / 111320.0
            dlng = (linear_m * math.sin(rad)) / (111320.0 * max(0.2, math.cos(math.radians(self.lat))))
            cand_lat = self.lat + dlat
            cand_lng = self.lng + dlng

            if point_in_polygon(cand_lat, cand_lng, boundary):
                self.boundary_warning = False
                self.distance_travelled_m = round(self.distance_travelled_m + abs(linear_m), 2)
                self.lat = cand_lat
                self.lng = cand_lng
                last = self.trail[-1]
                if haversine_m(last.lat, last.lng, self.lat, self.lng) > 1.2:
                    self.trail.append(LatLng(lat=self.lat, lng=self.lng))
                    if len(self.trail) > 350:
                        self.trail = self.trail[-350:]
            else:
                # Boundary safety stop
                self.boundary_warning = True
                self.motor_left = 0
                self.motor_right = 0
                self._actual_left = 0.0
                self._actual_right = 0.0
                self._velocity_mps = 0.0
                self._angular_dps = 0.0
                self.speed_mps = 0.0
                if self.mission_active:
                    self.mission_active = False
                self.boat_status = BoatStatus.IDLE
                self.movement_status = "Boundary Limit Reached — Stopped"

            # Subtle battery drain during thrust
            drain = (abs(self.motor_left) + abs(self.motor_right)) * 0.000012 * dt
            self.battery_voltage = max(10.8, round(self.battery_voltage - drain, 3))
            self.battery_percent = max(
                5, min(100, int(((self.battery_voltage - 10.8) / (12.6 - 10.8)) * 100))
            )
        else:
            self.speed_mps = 0.0

        # Automatic return-to-home when battery falls below 20%
        if (
            self.battery_percent < 20
            and not self.returning_home
            and not self.emergency_stop_active
            and not self.low_battery_rth_triggered
        ):
            self.low_battery_rth_triggered = True
            self.return_to_start()
            self.movement_status = f"Low Battery ({self.battery_percent}%) — Auto Returning Home"

        # Update simulated water quality sensors every ~1.0s
        if now - self._last_sensor_tick >= 1.0:
            self._last_sensor_tick = now
            self.temperature, self.turbidity, self.tds, self.ph, self.conductivity_us_cm = (
                self.sample_environment_at(self.lat, self.lng)
            )

    def current_quality_status(self, thresholds: ThresholdSettings) -> QualityStatus:
        return evaluate_quality(self.temperature, self.turbidity, self.tds, thresholds)
