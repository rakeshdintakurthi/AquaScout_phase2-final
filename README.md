# AquaScout 2.0 — Autonomous Water-Quality Monitoring USV & Command Center

AquaScout is an autonomous unmanned surface vehicle (USV) command-and-control platform with a **Virtual USV Digital Twin**, **MapLibre 3D + Three.js satellite visualization**, **WQI & CPCB alert engine**, **Role-Based JWT Security**, **ReportLab PDF reporting**, **Multilingual UI + TTS (English, Telugu, Hindi)**, and **Capacitor Android APK**.

---

## System Architecture

```mermaid
flowchart LR
    UI["React + Vite + TypeScript\nMapLibre 3D + Three.js + i18next + TTS"] <-->|REST + JWT + 20Hz WS| API["FastAPI Backend\nAuth/RBAC + Rate Limiter + Audit Logs"]
    API --> HAL["Hardware Abstraction Layer (hal.py)"]
    HAL -->|SIMULATION MODE| SIM["Virtual USV Digital Twin\n60fps/20Hz Physics + Env Sim + <20% RTH"]
    HAL -->|HARDWARE MODE| ESP["ESP32 USV Bridge (/ws/esp32)\nMotors + GPS + Sensors + Failsafe"]
    API --> WQI["WQI & CPCB Engine (wqi.py, alerts.py)"]
    API --> PDF["ReportLab PDF & Survey Compare"]
    API --> DB[("SQLite (aquascout.db)\nPonds, Sessions, Readings, Alerts, Users, AuditLogs")]
    UI -->|Capacitor 9| APK["Android APK (com.aquascout.marine)"]
```

---

## One-Command Setup & Launch (Windows PowerShell)

```powershell
.\setup.ps1
```

This installs Python & npm dependencies, runs backend (`pytest --cov`) and frontend (`vitest`) tests, and starts:
- **Frontend:** `http://127.0.0.1:5173`
- **Backend API & Docs:** `http://127.0.0.1:8000/docs`

### Demo Credentials (Seeded on First Boot)
| Role | Username | Password | Permissions |
|---|---|---|---|
| **Operator** | `operator` | `Operator@123` | View dashboard, control boat, run missions, collect samples, calibrate pH, export PDF/CSV |
| **Admin** | `admin` | `Admin@123` | All Operator permissions + user management, thresholds, pond management, system settings, audit logs |

---

## Key Phase-2 Capabilities

- **R1 (Navigation & Sampling):** 4+ waypoint autonomous missions, WASD/D-Pad/Joystick controls, boundary protection, geo-tagged 4-parameter sampling (`Temperature`, `Turbidity`, `TDS`, `pH`), 20 Hz WebSocket telemetry (`< 2s`).
- **R2 (WQI, pH 4/7 Calibration & Heatmap):** Documented Weighted Arithmetic WQI (`wqi.py`), virtual pH 4.00/7.00 two-point calibration, spatial WQI pollution heatmap (`≥10` samples), and automatic **worst-20% hotspot detection**.
- **R3 (Alerts, Auto-RTH & PDF Reports):** CPCB reference thresholds + multilingual alerts (`en`, `te`, `hi`) with voice announcements, automatic Return-to-Home below 20% battery, ReportLab PDF generation (`< 10s`), and side-by-side survey comparison.
- **R4 (Security):** JWT authentication (`PyJWT`), `bcrypt` password hashing, Operator/Admin RBAC (`401`/`403`), `slowapi` rate limiting, and SQLite `audit_logs`.
- **R5 (Multilingual & Accessible):** `i18next` translations for English, Telugu, and Hindi, Web Speech API TTS, responsive mobile/360px layout, and 5-step replayable onboarding.
- **Environmental Simulation:** Powai Lake (`pond-powai`), Hussain Sagar (`pond-hussain`), Kolleru Lake (`pond-kolleru`), and custom basins with reproducible seeds and 10/20/50/100 batch sampling.

---

## Android APK
See [APK_INSTALLATION_GUIDE.md](APK_INSTALLATION_GUIDE.md) and [ANDROID_BUILD.md](ANDROID_BUILD.md) for installing `AquaScout.apk` (`com.aquascout.marine`).
