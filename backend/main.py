from __future__ import annotations

import asyncio
import csv
import io
import json
import time
import uuid
from contextlib import asynccontextmanager
from typing import Any, Dict, List, Optional, Set

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

import database as db
from hardware_bridge import HardwareBridge
from models import (
    AppSettings,
    BoatStatus,
    Mission,
    MissionCreate,
    MissionStartRequest,
    MoveCommand,
    MoveDirection,
    OperatingMode,
    Pond,
    PondCreate,
    QualityStatus,
    Reading,
    ReadingCreate,
    Session,
    SessionCreate,
    TelemetryPayload,
)
from simulation import BoatSimulator, evaluate_quality, point_in_polygon

simulator = BoatSimulator()
hw_bridge = HardwareBridge()
dashboard_clients: Set[WebSocket] = set()
app_settings: AppSettings = AppSettings()


def get_active_pond() -> Pond:
    pond = db.get_pond(app_settings.active_pond_id)
    if pond:
        return pond
    ponds = db.list_ponds()
    return ponds[0]


def build_telemetry() -> TelemetryPayload:
    now_iso = db.utc_now_iso()
    if app_settings.mode == OperatingMode.SIMULATION:
        return TelemetryPayload(
            mode=OperatingMode.SIMULATION,
            is_simulated=True,
            connection_status="SIMULATED",
            hardware_connected=False,
            boat_status=simulator.boat_status,
            movement_status=simulator.movement_status,
            motor_left=simulator.motor_left,
            motor_right=simulator.motor_right,
            speed_setting=simulator.speed_setting,
            speed_mps=simulator.speed_mps,
            sim_speed_profile=simulator.sim_speed_profile,
            sim_max_speed_mps=simulator.sim_max_speed_mps,
            distance_travelled_m=simulator.distance_travelled_m,
            boundary_warning=simulator.boundary_warning,
            battery_voltage=simulator.battery_voltage,
            battery_percent=simulator.battery_percent,
            gps_installed=True,
            heading_installed=True,
            latitude=round(simulator.lat, 6),
            longitude=round(simulator.lng, 6),
            heading=round(simulator.heading, 1),
            trail=simulator.trail,
            mission_active=simulator.mission_active,
            mission_paused=simulator.mission_paused,
            waypoints=simulator.waypoints,
            current_waypoint_index=simulator.current_wp_idx,
            completed_waypoints=min(simulator.current_wp_idx, len(simulator.waypoints)),
            remaining_distance_m=simulator.remaining_distance_m(),
            mission_progress_pct=simulator.mission_progress_pct(),
            temperature=simulator.temperature,
            turbidity=simulator.turbidity,
            turbidity_calibrated=True,
            tds=simulator.tds,
            ph=simulator.ph,
            conductivity_us_cm=simulator.conductivity_us_cm,
            quality_status=simulator.current_quality_status(app_settings.thresholds),
            sensors_connected=True,
            last_sensor_update=now_iso,
            emergency_stop_active=simulator.emergency_stop_active,
            failsafe_triggered=simulator.failsafe_triggered,
            timestamp=now_iso,
        )

    # HARDWARE MODE — never fabricate GPS, heading, or sensor data
    return TelemetryPayload(
        mode=OperatingMode.HARDWARE,
        is_simulated=False,
        connection_status="CONNECTED" if hw_bridge.connected else "DISCONNECTED",
        hardware_connected=hw_bridge.connected,
        boat_status=hw_bridge.boat_status,
        movement_status=hw_bridge.movement_status,
        motor_left=hw_bridge.motor_left,
        motor_right=hw_bridge.motor_right,
        speed_setting=hw_bridge.speed_setting,
        battery_voltage=hw_bridge.battery_voltage,
        battery_percent=hw_bridge.battery_percent,
        gps_installed=hw_bridge.gps_installed,
        heading_installed=hw_bridge.heading_installed,
        latitude=hw_bridge.latitude,
        longitude=hw_bridge.longitude,
        heading=hw_bridge.heading,
        trail=hw_bridge.trail,
        mission_active=False,
        mission_paused=False,
        waypoints=[],
        current_waypoint_index=0,
        completed_waypoints=0,
        remaining_distance_m=0.0,
        mission_progress_pct=0.0,
        temperature=hw_bridge.temperature,
        turbidity=hw_bridge.turbidity,
        turbidity_calibrated=hw_bridge.turbidity_calibrated
        or app_settings.hardware.turbidity_calibrated,
        tds=hw_bridge.tds,
        quality_status=hw_bridge.current_quality_status(app_settings.thresholds),
        sensors_connected=hw_bridge.sensors_connected,
        last_sensor_update=hw_bridge.last_update_iso or now_iso,
        emergency_stop_active=hw_bridge.emergency_stop_active,
        failsafe_triggered=hw_bridge.failsafe_triggered,
        timestamp=now_iso,
    )


async def broadcast_telemetry() -> None:
    if not dashboard_clients:
        return
    payload = build_telemetry().model_dump_json()
    dead: List[WebSocket] = []
    for ws in list(dashboard_clients):
        try:
            await ws.send_text(payload)
        except Exception:
            dead.append(ws)
    for ws in dead:
        dashboard_clients.discard(ws)


async def telemetry_loop() -> None:
    last = time.monotonic()
    while True:
        await asyncio.sleep(0.05)
        now = time.monotonic()
        dt = min(0.25, now - last)
        last = now

        if app_settings.mode == OperatingMode.SIMULATION:
            pond = get_active_pond()
            # Manual communication-loss failsafe in simulation
            if (
                simulator.boat_status == BoatStatus.MOVING
                and not simulator.mission_active
                and (now - simulator.last_command_time > app_settings.hardware.failsafe_timeout_sec)
            ):
                simulator.set_manual_move(MoveDirection.STOP, simulator.speed_setting)
                simulator.failsafe_triggered = True
                simulator.movement_status = "Comms Failsafe: Auto-Stopped"

            simulator.step(dt, pond.boundary, app_settings.thresholds)
        else:
            hw_bridge.check_watchdog(app_settings.hardware.failsafe_timeout_sec)

        await broadcast_telemetry()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global app_settings
    db.init_db()
    app_settings = db.get_settings()
    pond = get_active_pond()
    simulator.reset_to_pond(pond.center_lat, pond.center_lng)
    task = asyncio.create_task(telemetry_loop())
    try:
        yield
    finally:
        task.cancel()


app = FastAPI(title="AquaScout Command API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> Dict[str, Any]:
    return {
        "status": "ok",
        "mode": app_settings.mode.value,
        "hardware_connected": hw_bridge.connected,
        "timestamp": db.utc_now_iso(),
    }


@app.get("/api/telemetry", response_model=TelemetryPayload)
def get_telemetry() -> TelemetryPayload:
    return build_telemetry()


# ---------------- PONDS ----------------
@app.get("/api/ponds", response_model=List[Pond])
def list_ponds() -> List[Pond]:
    return db.list_ponds()


@app.post("/api/ponds", response_model=Pond)
def create_pond(data: PondCreate) -> Pond:
    if len(data.boundary) < 3:
        raise HTTPException(status_code=400, detail="Pond boundary requires at least 3 points")
    return db.create_pond(data)


@app.put("/api/ponds/{pond_id}", response_model=Pond)
def update_pond(pond_id: str, data: PondCreate) -> Pond:
    if len(data.boundary) < 3:
        raise HTTPException(status_code=400, detail="Pond boundary requires at least 3 points")
    updated = db.update_pond(pond_id, data)
    if not updated:
        raise HTTPException(status_code=404, detail="Pond not found")
    return updated


@app.delete("/api/ponds/{pond_id}")
def delete_pond(pond_id: str) -> Dict[str, bool]:
    deleted = db.delete_pond(pond_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Custom pond not found")
    return {"deleted": True}


@app.post("/api/ponds/{pond_id}/select")
def select_pond(pond_id: str) -> Dict[str, Any]:
    global app_settings
    pond = db.get_pond(pond_id)
    if not pond:
        raise HTTPException(status_code=404, detail="Pond not found")
    app_settings.active_pond_id = pond_id
    db.save_settings(app_settings)
    simulator.reset_to_pond(pond.center_lat, pond.center_lng)
    return {"active_pond_id": pond_id, "pond": pond}


# ---------------- MISSIONS ----------------
@app.get("/api/missions", response_model=List[Mission])
def list_missions(pond_id: Optional[str] = None) -> List[Mission]:
    return db.list_missions(pond_id)


@app.post("/api/missions", response_model=Mission)
def create_mission(data: MissionCreate) -> Mission:
    pond = db.get_pond(data.pond_id)
    if not pond:
        raise HTTPException(status_code=404, detail="Pond not found")
    for wp in data.waypoints:
        if not point_in_polygon(wp.lat, wp.lng, pond.boundary):
            raise HTTPException(
                status_code=400,
                detail=f"Waypoint {wp.label or wp.id} is outside the defined pond boundary",
            )
    return db.create_mission(data)


@app.delete("/api/missions/{mission_id}")
def delete_mission(mission_id: str) -> Dict[str, bool]:
    if not db.delete_mission(mission_id):
        raise HTTPException(status_code=404, detail="Mission not found")
    return {"deleted": True}


# ---------------- BOAT CONTROLS ----------------
@app.post("/api/control/move")
async def control_move(cmd: MoveCommand) -> Dict[str, Any]:
    if app_settings.mode == OperatingMode.SIMULATION:
        if simulator.emergency_stop_active:
            raise HTTPException(status_code=409, detail="Emergency stop is active")
        simulator.set_manual_move(cmd.direction, cmd.speed)
        return {"ok": True, "mode": "SIMULATION", "direction": cmd.direction, "speed": cmd.speed}

    ok = await hw_bridge.send_move(cmd.direction, cmd.speed)
    if not ok:
        raise HTTPException(status_code=503, detail="ESP32 hardware is not connected or E-Stop active")
    return {"ok": True, "mode": "HARDWARE", "direction": cmd.direction, "speed": cmd.speed}


@app.post("/api/control/emergency-stop")
async def emergency_stop() -> Dict[str, Any]:
    simulator.trigger_emergency_stop()
    await hw_bridge.send_emergency_stop()
    return {"ok": True, "emergency_stop_active": True}


@app.post("/api/control/clear-estop")
async def clear_estop() -> Dict[str, Any]:
    simulator.clear_emergency_stop()
    await hw_bridge.clear_emergency_stop()
    return {"ok": True, "emergency_stop_active": False}


@app.post("/api/mission/start")
async def start_mission(req: MissionStartRequest) -> Dict[str, Any]:
    if app_settings.mode == OperatingMode.HARDWARE:
        if not hw_bridge.gps_installed or not hw_bridge.heading_installed:
            raise HTTPException(
                status_code=400,
                detail=(
                    "Autonomous navigation in HARDWARE mode requires both GPS and Compass/IMU "
                    "sensors installed and reporting on the ESP32."
                ),
            )
        raise HTTPException(
            status_code=501,
            detail="Hardware autonomous waypoint upload requires active GPS/IMU lock on ESP32.",
        )

    pond = db.get_pond(req.pond_id)
    if not pond:
        raise HTTPException(status_code=404, detail="Pond not found")
    if not req.waypoints:
        raise HTTPException(status_code=400, detail="At least one waypoint is required")
    for wp in req.waypoints:
        if not point_in_polygon(wp.lat, wp.lng, pond.boundary):
            raise HTTPException(
                status_code=400,
                detail=f"Waypoint {wp.label or wp.id} is outside pond boundary",
            )
    if simulator.emergency_stop_active:
        raise HTTPException(status_code=409, detail="Emergency stop is active")

    simulator.start_mission(req.waypoints, req.speed)
    return {"ok": True, "waypoints": len(req.waypoints)}


@app.post("/api/mission/pause")
def pause_mission() -> Dict[str, bool]:
    simulator.pause_mission()
    return {"ok": True}


@app.post("/api/mission/resume")
def resume_mission() -> Dict[str, bool]:
    if simulator.emergency_stop_active:
        raise HTTPException(status_code=409, detail="Emergency stop is active")
    simulator.resume_mission()
    return {"ok": True}


@app.post("/api/mission/abort")
def abort_mission() -> Dict[str, bool]:
    simulator.abort_mission()
    return {"ok": True}


@app.post("/api/mission/return-home")
def return_home() -> Dict[str, bool]:
    if simulator.emergency_stop_active:
        raise HTTPException(status_code=409, detail="Emergency stop is active")
    simulator.return_to_start()
    return {"ok": True}


# ---------------- TESTING SESSIONS & READINGS ----------------
@app.get("/api/sessions", response_model=List[Session])
def list_sessions() -> List[Session]:
    return db.list_sessions()


@app.post("/api/sessions", response_model=Session)
def create_session(data: SessionCreate) -> Session:
    return db.create_session(data, app_settings.mode)


@app.post("/api/sessions/{session_id}/finish", response_model=Session)
def finish_session(session_id: str) -> Session:
    sess = db.finish_session(session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="Session not found")
    return sess


@app.delete("/api/sessions/{session_id}")
def delete_session(session_id: str) -> Dict[str, bool]:
    if not db.delete_session(session_id):
        raise HTTPException(status_code=404, detail="Session not found")
    return {"deleted": True}


@app.get("/api/readings", response_model=List[Reading])
def list_readings(
    pond_id: Optional[str] = None, session_id: Optional[str] = None, limit: int = 500
) -> List[Reading]:
    return db.list_readings(pond_id=pond_id, session_id=session_id, limit=limit)


@app.post("/api/readings/collect", response_model=Reading)
async def collect_reading(req: ReadingCreate) -> Reading:
    now_iso = db.utc_now_iso()
    reading_id = f"WQ-{uuid.uuid4().hex[:6].upper()}"

    if app_settings.mode == OperatingMode.SIMULATION:
        lat = req.latitude if req.latitude is not None else round(simulator.lat, 6)
        lng = req.longitude if req.longitude is not None else round(simulator.lng, 6)
        temp = round(simulator.temperature + app_settings.hardware.temp_offset, 2)
        turb = round(simulator.turbidity, 2)
        tds = round(simulator.tds + app_settings.hardware.tds_offset, 1)
        status = evaluate_quality(temp, turb, tds, app_settings.thresholds)
        reading = Reading(
            id=reading_id,
            session_id=req.session_id,
            pond_id=req.pond_id,
            latitude=lat,
            longitude=lng,
            boat_lat=round(simulator.lat, 6),
            boat_lng=round(simulator.lng, 6),
            temperature=temp,
            turbidity=turb,
            tds=tds,
            ph=simulator.ph,
            conductivity_us_cm=round(tds / 0.65, 1),
            status=status,
            is_simulated=True,
            turbidity_calibrated=True,
            timestamp=now_iso,
        )
        return db.save_reading(reading)

    # HARDWARE MODE
    if not hw_bridge.connected or not hw_bridge.sensors_connected:
        raise HTTPException(
            status_code=503, detail="ESP32 water quality sensors are not connected"
        )
    if hw_bridge.temperature is None or hw_bridge.turbidity is None or hw_bridge.tds is None:
        raise HTTPException(status_code=503, detail="Incomplete sensor telemetry from ESP32")

    lat = req.latitude if req.latitude is not None else hw_bridge.latitude
    lng = req.longitude if req.longitude is not None else hw_bridge.longitude
    if lat is None or lng is None:
        pond = get_active_pond()
        lat, lng = pond.center_lat, pond.center_lng

    temp = round(hw_bridge.temperature + app_settings.hardware.temp_offset, 2)
    turb = round(hw_bridge.turbidity, 2)
    tds = round(hw_bridge.tds + app_settings.hardware.tds_offset, 1)
    status = evaluate_quality(temp, turb, tds, app_settings.thresholds)

    reading = Reading(
        id=reading_id,
        session_id=req.session_id,
        pond_id=req.pond_id,
        latitude=lat,
        longitude=lng,
        boat_lat=hw_bridge.latitude or lat,
        boat_lng=hw_bridge.longitude or lng,
        temperature=temp,
        turbidity=turb,
        tds=tds,
        status=status,
        is_simulated=False,
        turbidity_calibrated=hw_bridge.turbidity_calibrated
        or app_settings.hardware.turbidity_calibrated,
        timestamp=now_iso,
    )
    return db.save_reading(reading)


@app.get("/api/export/session/{session_id}/csv")
def export_session_csv(session_id: str):
    sess = db.get_session(session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="Session not found")
    readings = db.list_readings(session_id=session_id, limit=2000)

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "Test ID",
            "Session ID",
            "Session Name",
            "Mode",
            "Pond ID",
            "Latitude",
            "Longitude",
            "Boat Lat",
            "Boat Lng",
            "Temperature (C)",
            "Turbidity (NTU)",
            "Turbidity Calibrated",
            "TDS (ppm)",
            "Status",
            "Simulated",
            "Timestamp",
        ]
    )
    for r in reversed(readings):
        writer.writerow(
            [
                r.id,
                r.session_id or "",
                sess.name,
                sess.mode.value,
                r.pond_id,
                r.latitude,
                r.longitude,
                r.boat_lat,
                r.boat_lng,
                r.temperature,
                r.turbidity,
                "YES" if r.turbidity_calibrated else "NO (RAW)",
                r.tds,
                r.status.value,
                "SIMULATED" if r.is_simulated else "HARDWARE",
                r.timestamp,
            ]
        )

    buf.seek(0)
    filename = f"aquascout_{session_id}.csv"
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ---------------- SETTINGS ----------------
@app.get("/api/settings", response_model=AppSettings)
def get_settings() -> AppSettings:
    return app_settings


@app.put("/api/settings", response_model=AppSettings)
def update_settings(new_settings: AppSettings) -> AppSettings:
    global app_settings
    prev_pond = app_settings.active_pond_id
    app_settings = db.save_settings(new_settings)
    if new_settings.active_pond_id != prev_pond:
        pond = get_active_pond()
        simulator.reset_to_pond(pond.center_lat, pond.center_lng)
    return app_settings


# ---------------- WEBSOCKETS ----------------
@app.websocket("/ws/telemetry")
async def ws_telemetry(ws: WebSocket) -> None:
    await ws.accept()
    dashboard_clients.add(ws)
    try:
        await ws.send_text(build_telemetry().model_dump_json())
        while True:
            raw = await ws.receive_text()
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                continue

            cmd = str(msg.get("command", "")).upper()
            if cmd == "MOVE":
                direction = MoveDirection(str(msg.get("direction", "STOP")).upper())
                speed = int(msg.get("speed", 60))
                if app_settings.mode == OperatingMode.SIMULATION:
                    simulator.set_manual_move(direction, speed)
                else:
                    await hw_bridge.send_move(direction, speed)
            elif cmd == "THRUST":
                left = int(msg.get("left", 0))
                right = int(msg.get("right", 0))
                if app_settings.mode == OperatingMode.SIMULATION:
                    simulator.set_differential_thrust(left, right)
                else:
                    # Map joystick vector to directional MOVE or STOP for ESP32
                    if left == 0 and right == 0:
                        await hw_bridge.send_move(MoveDirection.STOP, 0)
                    elif left > 0 and right > 0:
                        await hw_bridge.send_move(MoveDirection.FORWARD, max(left, right))
                    elif left < 0 and right < 0:
                        await hw_bridge.send_move(MoveDirection.BACKWARD, max(abs(left), abs(right)))
                    elif left < right:
                        await hw_bridge.send_move(MoveDirection.LEFT, max(abs(left), abs(right)))
                    else:
                        await hw_bridge.send_move(MoveDirection.RIGHT, max(abs(left), abs(right)))
            elif cmd == "STOP":
                if app_settings.mode == OperatingMode.SIMULATION:
                    simulator.set_manual_move(MoveDirection.STOP, simulator.speed_setting)
                else:
                    await hw_bridge.send_move(MoveDirection.STOP, 0)
            elif cmd == "HEARTBEAT":
                simulator.last_command_time = time.monotonic()
            elif cmd == "EMERGENCY_STOP":
                simulator.trigger_emergency_stop()
                await hw_bridge.send_emergency_stop()
            elif cmd == "CLEAR_ESTOP":
                simulator.clear_emergency_stop()
                await hw_bridge.clear_emergency_stop()
            elif cmd == "SET_SPEED_PROFILE":
                profile = str(msg.get("profile", "FAST")).upper()
                simulator.set_speed_profile(profile)
    except WebSocketDisconnect:
        dashboard_clients.discard(ws)
    except Exception:
        dashboard_clients.discard(ws)


@app.websocket("/ws/esp32")
async def ws_esp32(ws: WebSocket) -> None:
    await hw_bridge.attach(ws)
    try:
        while True:
            raw = await ws.receive_text()
            try:
                data = json.loads(raw)
                hw_bridge.ingest_telemetry(data, db.utc_now_iso())
            except json.JSONDecodeError:
                continue
    except WebSocketDisconnect:
        hw_bridge.detach()
    except Exception:
        hw_bridge.detach()
