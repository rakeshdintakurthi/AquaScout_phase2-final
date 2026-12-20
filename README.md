# AquaScout — Autonomous Water Monitoring Boat & Command Dashboard

Full-stack marine robotics command station for **AquaScout**, supporting both **SIMULATION MODE** (real-time differential-drive physics + spatially-varying simulated sensors) and **HARDWARE MODE** (ESP32 JSON WebSocket telemetry & motor control).

## Project Structure

- `frontend/` — React + Vite + TypeScript + Tailwind CSS + Leaflet.js + Recharts + Lucide Icons
- `backend/` — Python FastAPI + WebSockets + REST API + SQLite (`aquascout.db`) + Simulation & Hardware Bridge
- `hardware/` — ESP32 Arduino firmware (`aquascout_esp32/aquascout_esp32.ino`) and wiring/protocol docs

## Running Locally

### 1. Start the Backend (FastAPI)
```powershell
cd backend
.\.venv\Scripts\uvicorn.exe main:app --host 127.0.0.1 --port 8000 --reload
```

### 2. Start the Frontend (Vite)
```powershell
cd frontend
npm run dev
```
Open `http://localhost:5173` in your browser.
