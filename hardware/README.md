# AquaScout ESP32 Hardware Integration

## 1. Wiring & Pinout

| Subsystem | ESP32 GPIO | Notes |
|---|---|---|
| Left Motor PWM (ENA) | GPIO 25 | PWM 0–255 |
| Left Motor IN1 / IN2 | GPIO 26 / 27 | Differential drive direction |
| Right Motor PWM (ENB) | GPIO 32 | PWM 0–255 |
| Right Motor IN3 / IN4 | GPIO 33 / 14 | Differential drive direction |
| DS18B20 Temp Probe | GPIO 4 | 4.7 kΩ pull-up to 3.3V |
| Analog Turbidity Sensor | GPIO 34 | ADC1 input (requires calibration for certified NTU) |
| Analog TDS Sensor | GPIO 35 | ADC1 input with temperature compensation |
| Battery Voltage Divider | GPIO 36 | 100 kΩ / 27 kΩ divider for 3S LiPo |

## 2. Optional Autonomous Navigation Sensors
Autonomous waypoint navigation in **HARDWARE MODE** requires:
- **GPS Module** (e.g., NEO-6M / NEO-M8N via UART2) -> set `#define HAS_GPS true`
- **Compass / IMU** (e.g., HMC5883L / QMC5883L / BNO055 via I2C) -> set `#define HAS_COMPASS_IMU true`

When these flags are `false`, the ESP32 explicitly reports `gps_installed: false` and `heading_installed: false`, and the dashboard will not fabricate GPS coordinates or heading.

## 3. JSON Command & Telemetry Protocol (`/ws/esp32`)

### Commands (Backend -> ESP32)
```json
{ "command": "MOVE", "direction": "FORWARD", "speed": 60 }
```
```json
{ "command": "STOP" }
```
```json
{ "command": "EMERGENCY_STOP" }
```

### Telemetry (ESP32 -> Backend)
```json
{
  "boat_status": "MOVING",
  "movement_status": "Forward",
  "motor_left": 60,
  "motor_right": 60,
  "battery_voltage": 12.18,
  "gps_installed": false,
  "heading_installed": false,
  "connection_status": "CONNECTED",
  "sensors": {
    "sensors_connected": true,
    "temperature": 25.4,
    "turbidity": 11.2,
    "turbidity_calibrated": false,
    "tds": 284.0
  }
}
```
