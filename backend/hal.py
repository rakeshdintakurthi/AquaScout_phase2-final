from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any, Dict, List, Optional, Tuple

from models import LatLng, MoveDirection, OperatingMode


class BoatController(ABC):
    @abstractmethod
    async def send_move(self, direction: MoveDirection, speed: int) -> bool: ...

    @abstractmethod
    async def emergency_stop(self) -> None: ...

    @abstractmethod
    async def clear_emergency_stop(self) -> None: ...


class GPSProvider(ABC):
    @abstractmethod
    def get_position(self) -> Tuple[bool, Optional[float], Optional[float], Optional[float]]: ...


class NavigationProvider(ABC):
    @abstractmethod
    def get_trail(self) -> List[LatLng]: ...


class WaterSensorProvider(ABC):
    @abstractmethod
    def get_sensors(self) -> Dict[str, Any]: ...


class BatteryProvider(ABC):
    @abstractmethod
    def get_battery(self) -> Tuple[float, int]: ...


class TelemetryProvider(ABC):
    @abstractmethod
    def is_connected(self) -> bool: ...

    @abstractmethod
    def mode(self) -> OperatingMode: ...


class SimulatedHardwareAdapter(
    BoatController, GPSProvider, NavigationProvider, WaterSensorProvider, BatteryProvider, TelemetryProvider
):
    """Virtual USV Digital Twin implementing all hardware abstraction interfaces."""

    def __init__(self, simulator: Any) -> None:
        self._sim = simulator

    async def send_move(self, direction: MoveDirection, speed: int) -> bool:
        if self._sim.emergency_stop_active:
            return False
        self._sim.set_manual_move(direction, speed)
        return True

    async def emergency_stop(self) -> None:
        self._sim.trigger_emergency_stop()

    async def clear_emergency_stop(self) -> None:
        self._sim.clear_emergency_stop()

    def get_position(self) -> Tuple[bool, Optional[float], Optional[float], Optional[float]]:
        return True, round(self._sim.lat, 6), round(self._sim.lng, 6), round(self._sim.heading, 1)

    def get_trail(self) -> List[LatLng]:
        return self._sim.trail

    def get_sensors(self) -> Dict[str, Any]:
        return {
            "sensors_connected": True,
            "temperature": self._sim.temperature,
            "turbidity": self._sim.turbidity,
            "tds": self._sim.tds,
            "ph": self._sim.ph,
            "conductivity_us_cm": self._sim.conductivity_us_cm,
            "turbidity_calibrated": True,
        }

    def get_battery(self) -> Tuple[float, int]:
        return self._sim.battery_voltage, self._sim.battery_percent

    def is_connected(self) -> bool:
        return True

    def mode(self) -> OperatingMode:
        return OperatingMode.SIMULATION


class Esp32HardwareAdapter(
    BoatController, GPSProvider, NavigationProvider, WaterSensorProvider, BatteryProvider, TelemetryProvider
):
    """Physical ESP32 USV adapter — never fabricates telemetry when disconnected."""

    def __init__(self, bridge: Any) -> None:
        self._hw = bridge

    async def send_move(self, direction: MoveDirection, speed: int) -> bool:
        return await self._hw.send_move(direction, speed)

    async def emergency_stop(self) -> None:
        await self._hw.send_emergency_stop()

    async def clear_emergency_stop(self) -> None:
        await self._hw.clear_emergency_stop()

    def get_position(self) -> Tuple[bool, Optional[float], Optional[float], Optional[float]]:
        return self._hw.gps_installed, self._hw.latitude, self._hw.longitude, self._hw.heading

    def get_trail(self) -> List[LatLng]:
        return self._hw.trail

    def get_sensors(self) -> Dict[str, Any]:
        return {
            "sensors_connected": self._hw.sensors_connected,
            "temperature": self._hw.temperature,
            "turbidity": self._hw.turbidity,
            "tds": self._hw.tds,
            "ph": self._hw.ph,
            "conductivity_us_cm": self._hw.conductivity_us_cm,
            "turbidity_calibrated": self._hw.turbidity_calibrated,
        }

    def get_battery(self) -> Tuple[float, int]:
        return self._hw.battery_voltage, self._hw.battery_percent

    def is_connected(self) -> bool:
        return bool(self._hw.connected)

    def mode(self) -> OperatingMode:
        return OperatingMode.HARDWARE
