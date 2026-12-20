# AquaScout 2.0 — Autonomous Water-Quality Monitoring USV & Command Center

**AquaScout** is a full-stack, hardware-independent **Unmanned Surface Vehicle (USV)** command-and-control platform for real-time water-quality monitoring, 3D geospatial visualization, automated WQI & CPCB alerting, multilingual voice assistance, and Android mobile deployment.

---

## Key Capabilities

- **3D Marine Digital Twin & Satellite Map:** MapLibre GL JS + Three.js 3D USV boat layer with `Satellite`, `3D View`, `Follow Boat`, `Chase`, and `Free` camera modes, terrain hillshade, and real-time differential-drive kinematics (`60 fps` client physics + `20 Hz` WebSocket telemetry).
- **Multi-Basin Environmental Simulation & Hardware Abstraction:** Unified Hardware Abstraction Layer (`hal.py`) supporting **Simulation Mode** (reproducible seeds, pollution scenarios, 10/20/50/100 batch sampling) and **Hardware Mode** (ESP32 WebSocket bridge `/ws/esp32` with failsafe watchdog).
- **4-Parameter Sampling, WQI & pH Calibration:** Geo-tagged **Temperature (°C)**, **Turbidity (NTU)**, **TDS (ppm)**, and **pH** sampling; documented Weighted Arithmetic **Water Quality Index (WQI)**; virtual **pH 4.00 / 7.00** two-point calibration; **WQI river danger heatmap** (`Green → Yellow → Orange → Red`); and **worst-20% hotspot detection**.
- **Centralized CPCB Alerts, Audio/Voice Alarms & Auto-RTH:** Documented CPCB thresholds, multilingual alert drawer + red alert banner, Web Audio API alert tones (`WARNING` / `CRITICAL`), **automatic Return-to-Home below 20% battery**, and operator **Emergency Stop**.
- **Context-Aware Multilingual AI Voice Assistant & Chatbot:** 17-intent classifier + `ConversationManager` follow-up memory + Gemini AI integration (`backend/.env` or device-local key in **Settings**) with **English**, **Telugu (`te-IN`)**, and **Hindi (`hi-IN`)** speech input/output.
- **Role-Based Security & PDF Reporting:** JWT authentication (`PyJWT`), `bcrypt` password hashing, `OPERATOR` / `ADMIN` RBAC (`401`/`403`), `slowapi` rate limiting, SQLite audit logs, **ReportLab PDF survey reports (`<10s`)**, CSV export, and side-by-side **Survey Comparison**.
- **Android Mobile Application:** Packaged with Capacitor 9 (`com.aquascout.marine`) featuring LAN backend URL configuration on the Sign-In screen and standalone **Offline Phone Simulation Mode**.

---

## System Architecture

```mermaid
flowchart LR
    UI["React 19 + Vite + TypeScript\nMapLibre 3D + Three.js + i18next"] <-->|"REST + JWT + 20Hz WS"| API["FastAPI Backend\nAuth/RBAC + Rate Limit + Audit Logs"]
    API --> HAL["Hardware Abstraction Layer (hal.py)"]
    HAL -->|"SIMULATION MODE"| SIM["Virtual USV Digital Twin\nKinematics + Env Sim + Auto-RTH"]
    HAL -->|"HARDWARE MODE"| ESP["ESP32 USV Bridge (/ws/esp32)\nMotors + GPS + Sensors + Failsafe"]
    API --> AI["AI Voice Assistant\n17 Intents + Memory + Gemini"]
    API --> WQI["WQI & CPCB Engine (wqi.py, alerts.py)"]
    API --> PDF["ReportLab PDF & Survey Compare"]
    API --> DB[("SQLite (aquascout.db)\nPonds, Readings, Alerts, Users, Logs")]
    UI -->|"Capacitor 9"| APK["Android APK (AquaScout.apk)"]
```

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, Vite 6, TypeScript, Tailwind CSS v4, Framer Motion, Lucide React, Recharts |
| **3D & Mapping** | MapLibre GL JS, Three.js (`Boat3DLayer`, `Boat3DPreview`), Esri / MapTiler / Mapbox satellite tiles |
| **Multilingual & Voice** | `i18next`, `react-i18next` (EN / TE / HI), Web Speech API (`SpeechRecognition` + `speechSynthesis`), Web Audio API |
| **Backend** | Python, FastAPI, Uvicorn, WebSockets, Pydantic v2, SQLite |
| **Security & Reporting** | `PyJWT`, `bcrypt`, `slowapi`, `ReportLab`, `httpx` |
| **Mobile & Hardware** | Capacitor 9 (`@capacitor/android`, `geolocation`, `network`, `splash-screen`, `status-bar`), ESP32 Arduino (`WebSocketsClient`, `ArduinoJson`, `DallasTemperature`) |
| **Testing** | `pytest`, `pytest-cov`, `httpx` (`TestClient`), `Vitest` |

---

## Built-In Water Bodies

| ID | Water Body | Coordinates | Default Zoom |
|---|---|---|---|
| `pond-powai` | Powai Lake Research Basin | `19.1265, 72.9052` | `17` |
| `pond-samarlakota` | Samarlakota Canal & Reservoir, AP | `17.0532, 82.1695` | `16` |
| `pond-kakinada` | Kakinada Harbor & Creek Basin, AP | `16.9604, 82.2565` | `15` |
| `pond-rajahmundry` | Rajahmundry Godavari River Basin, AP | `17.0005, 81.7715` | `15` |
| `pond-hussain` | Hussain Sagar Lake, Hyderabad | `17.4239, 78.4738` | `15` |
| `pond-kolleru` | Kolleru Lake Ramsar Basin, AP | `16.6167, 81.2000` | `14` |
| `pond-dal` | Dal Lake Monitoring Sector | `34.1112, 74.8645` | `17` |
| `pond-campus` | Eco-Campus Retention Pond | `12.9916, 80.2337` | `18` |

*(Custom polygons can also be drawn, edited, and saved directly on the Mission Map.)*

---

## Quick Start

### Option 1: One-Command Setup & Launch (Windows PowerShell)

```powershell
.\setup.ps1
```

This creates/updates `backend\.venv`, installs Python & npm dependencies, runs backend + frontend tests, and starts:
- **Web Dashboard:** `http://127.0.0.1:5173`
- **FastAPI & Swagger Docs:** `http://127.0.0.1:8000/docs`

### Option 2: Manual Start

```powershell
# Terminal 1 — Backend (0.0.0.0 allows LAN/Android connections)
cd backend
.\.venv\Scripts\uvicorn.exe main:app --host 0.0.0.0 --port 8000

# Terminal 2 — Frontend
cd frontend
npm run dev -- --host 127.0.0.1 --port 5173
```

### Demo Credentials (Seeded on First Boot)

| Role | Username | Password | Access Scope |
|---|---|---|---|
| **Operator** | `operator` | `Operator@123` | Dashboard, boat controls, missions, sampling, pH calibration, alerts, PDF/CSV export, voice assistant |
| **Admin** | `admin` | `Admin@123` | All Operator permissions + user management, thresholds, custom ponds, system settings, security audit logs |

---

## Environment & Gemini AI Configuration

- **Server-side key:** Place `GEMINI_API_KEY=...` in `backend/.env` (gitignored via `.gitignore` — never committed).
- **Phone / Browser key:** Enter your Gemini API key directly under **Settings → Gemini AI API Key (Saved Locally on Phone/Browser)**; it is stored in `localStorage` and forwarded via `X-Gemini-Api-Key`.

---

## Key REST & WebSocket Endpoints

- **Auth & Governance:** `POST /api/auth/login`, `GET /api/auth/me`, `GET/POST/DELETE /api/users`, `GET /api/audit-logs`
- **Telemetry & Control:** `WS /ws/telemetry`, `WS /ws/esp32`, `POST /api/control/move`, `POST /api/control/emergency-stop`, `POST /api/control/clear-estop`
- **Missions & Ponds:** `GET/POST /api/ponds`, `POST /api/ponds/{id}/select`, `POST /api/mission/start|pause|resume|abort|return-home`
- **Sampling, WQI & Calibration:** `POST /api/readings/collect`, `POST /api/readings/batch`, `GET /api/heatmap`, `GET /api/wqi/methodology`, `GET/POST /api/calibration/ph`
- **Alerts, Reports & AI:** `GET /api/alerts`, `POST /api/alerts/{id}/acknowledge|resolve`, `GET /api/export/session/{id}/pdf|csv`, `GET /api/reports/compare`, `POST /api/assistant/chat`

---

## Automated Testing & Coverage

```powershell
# Backend unit + integration tests with coverage
cd backend
.\.venv\Scripts\python.exe -m pytest --cov=. --cov-report=term-missing

# Frontend TypeScript & Vitest checks
cd frontend
npx tsc -b --noEmit
npx vitest run
```

Latest verified results: **14/14 backend tests passed (76% total coverage)** and **3/3 frontend Vitest tests passed**.

---

## Additional Documentation

- **Android APK Installation & Wi-Fi Setup:** [APK_INSTALLATION_GUIDE.md](APK_INSTALLATION_GUIDE.md)
- **Android Studio & Gradle Build Notes:** [ANDROID_BUILD.md](ANDROID_BUILD.md)
- **ESP32 Firmware & Wiring:** [hardware/README.md](hardware/README.md)
- **Sample Generated PDF Report:** [AquaScout_Sample_Report.pdf](AquaScout_Sample_Report.pdf)
