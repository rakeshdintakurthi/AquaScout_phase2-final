from __future__ import annotations

import asyncio
import csv
import io
import json
import os
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Dict, List, Optional, Set

import httpx
from fastapi import Depends, FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response, StreamingResponse
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

import auth
import database as db
from alerts import CPCB_REFERENCE_STANDARDS, create_system_alert, evaluate_reading_alerts
from assistant import (
    AlertService,
    AssistantIntent,
    BoatStatusService,
    ConversationManager,
    HistoricalDataService,
    IntentClassifier,
    MultilingualService,
    WaterQualityService,
)
from hal import Esp32HardwareAdapter, SimulatedHardwareAdapter
from hardware_bridge import HardwareBridge
from models import (
    Alert,
    AppSettings,
    AssistantChatRequest,
    AssistantChatResponse,
    AuditLogEntry,
    BatchSampleRequest,
    BoatStatus,
    LoginRequest,
    Mission,
    MissionCreate,
    MissionStartRequest,
    MoveCommand,
    MoveDirection,
    OperatingMode,
    PhCalibrationRecord,
    PhCalibrationRequest,
    Pond,
    PondCreate,
    QualityStatus,
    Reading,
    ReadingCreate,
    Session,
    SessionCreate,
    SimulationScenarioRequest,
    TelemetryPayload,
    TokenResponse,
    UserCreate,
    UserPublic,
)
from pdf_report import generate_survey_pdf
from simulation import BoatSimulator, evaluate_quality, point_in_polygon
from wqi import (
    WQI_REFERENCE_DOC,
    apply_ph_calibration,
    calculate_wqi,
    compute_ph_two_point_calibration,
    detect_worst_hotspots,
)

def _load_local_env() -> None:
    env_path = Path(__file__).parent / ".env"
    if not env_path.exists():
        return
    for line in env_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


_load_local_env()

simulator = BoatSimulator()
hw_bridge = HardwareBridge()
sim_adapter = SimulatedHardwareAdapter(simulator)
hw_adapter = Esp32HardwareAdapter(hw_bridge)
conversation_manager = ConversationManager()
dashboard_clients: Set[WebSocket] = set()
app_settings: AppSettings = AppSettings()
limiter = Limiter(key_func=get_remote_address)


def get_active_pond() -> Pond:
    pond = db.get_pond(app_settings.active_pond_id)
    if pond:
        return pond
    ponds = db.list_ponds()
    return ponds[0]


def build_telemetry() -> TelemetryPayload:
    now_iso = db.utc_now_iso()
    if app_settings.mode == OperatingMode.SIMULATION:
        wqi_info = calculate_wqi(simulator.temperature, simulator.turbidity, simulator.tds, simulator.ph)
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
            ph_installed=True,
            conductivity_us_cm=simulator.conductivity_us_cm,
            wqi_score=wqi_info["wqi_score"],
            wqi_class=wqi_info["wqi_class"],
            wqi_contributions=wqi_info["contributions"],
            quality_status=simulator.current_quality_status(app_settings.thresholds),
            sensors_connected=True,
            last_sensor_update=now_iso,
            emergency_stop_active=simulator.emergency_stop_active,
            failsafe_triggered=simulator.failsafe_triggered,
            timestamp=now_iso,
        )

    # HARDWARE MODE — never fabricate GPS, heading, or sensor data
    hw_wqi = (
        calculate_wqi(hw_bridge.temperature, hw_bridge.turbidity, hw_bridge.tds, hw_bridge.ph)
        if hw_bridge.sensors_connected
        else None
    )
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
        ph=hw_bridge.ph,
        ph_installed=hw_bridge.ph_installed,
        conductivity_us_cm=hw_bridge.conductivity_us_cm,
        wqi_score=hw_wqi["wqi_score"] if hw_wqi else None,
        wqi_class=hw_wqi["wqi_class"] if hw_wqi else None,
        wqi_contributions=hw_wqi["contributions"] if hw_wqi else None,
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

            was_rth = simulator.low_battery_rth_triggered
            simulator.step(dt, pond.boundary, app_settings.thresholds)
            if simulator.low_battery_rth_triggered and not was_rth:
                db.save_alert(
                    create_system_alert(
                        "LOW_BATTERY",
                        "CRITICAL",
                        f"Battery dropped below 20% ({simulator.battery_percent}%) — Automatic Return-to-Home engaged",
                        f"బ్యాటరీ 20% కంటే తగ్గింది ({simulator.battery_percent}%) — ఆటోమేటిక్ హోమ్ రిటర్న్ ప్రారంభమైంది",
                        f"बैटरी 20% से कम ({simulator.battery_percent}%) — स्वचालित रिटर्न-टू-होम सक्रिय",
                        reading_value=float(simulator.battery_percent),
                        threshold_value=20.0,
                        pond_id=pond.id,
                        latitude=round(simulator.lat, 6),
                        longitude=round(simulator.lng, 6),
                    )
                )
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


app = FastAPI(title="AquaScout Command API", version="2.0.0", lifespan=lifespan)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------- AUTHENTICATION & USERS (R4) ----------------
@app.post("/api/auth/login", response_model=TokenResponse)
@limiter.limit("15/minute")
def login(request: Request, req: LoginRequest) -> TokenResponse:
    row = db.get_user_by_username(req.username.strip())
    if not row or not auth.verify_password(req.password, row["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid username or password")
    user = UserPublic(
        id=row["id"],
        username=row["username"],
        role=row["role"],
        created_at=row["created_at"],
    )
    token = auth.create_access_token(user)
    db.add_audit_log(user.username, user.role.value, "LOGIN", "user", user.id, "JWT issued")
    return TokenResponse(access_token=token, expires_in_sec=auth.JWT_EXP_SECONDS, user=user)


@app.get("/api/auth/me", response_model=UserPublic)
def auth_me(user: UserPublic = Depends(auth.require_user)) -> UserPublic:
    return user


@app.get("/api/users", response_model=List[UserPublic])
def list_users(_admin: UserPublic = Depends(auth.require_admin)) -> List[UserPublic]:
    return db.list_users()


@app.post("/api/users", response_model=UserPublic)
def create_user_endpoint(
    data: UserCreate, admin: UserPublic = Depends(auth.require_admin)
) -> UserPublic:
    if db.get_user_by_username(data.username.strip()):
        raise HTTPException(status_code=409, detail="Username already exists")
    created = db.create_user(data.username.strip(), data.password, data.role)
    db.add_audit_log(
        admin.username, admin.role.value, "CREATE_USER", "user", created.id, f"role={created.role.value}"
    )
    return created


@app.delete("/api/users/{user_id}")
def delete_user_endpoint(
    user_id: str, admin: UserPublic = Depends(auth.require_admin)
) -> Dict[str, bool]:
    if user_id == admin.id:
        raise HTTPException(status_code=400, detail="Cannot delete currently logged-in admin")
    if not db.delete_user(user_id):
        raise HTTPException(status_code=404, detail="User not found")
    db.add_audit_log(admin.username, admin.role.value, "DELETE_USER", "user", user_id)
    return {"deleted": True}


@app.get("/api/audit-logs", response_model=List[AuditLogEntry])
def get_audit_logs(
    limit: int = 200, _admin: UserPublic = Depends(auth.require_admin)
) -> List[AuditLogEntry]:
    return db.list_audit_logs(limit=limit)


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
def create_pond(data: PondCreate, admin: UserPublic = Depends(auth.require_admin)) -> Pond:
    if len(data.boundary) < 3:
        raise HTTPException(status_code=400, detail="Pond boundary requires at least 3 points")
    pond = db.create_pond(data)
    db.add_audit_log(admin.username, admin.role.value, "CREATE_POND", "pond", pond.id, pond.name)
    return pond


@app.put("/api/ponds/{pond_id}", response_model=Pond)
def update_pond(
    pond_id: str, data: PondCreate, admin: UserPublic = Depends(auth.require_admin)
) -> Pond:
    if len(data.boundary) < 3:
        raise HTTPException(status_code=400, detail="Pond boundary requires at least 3 points")
    updated = db.update_pond(pond_id, data)
    if not updated:
        raise HTTPException(status_code=404, detail="Pond not found")
    db.add_audit_log(admin.username, admin.role.value, "UPDATE_POND", "pond", pond_id, data.name)
    return updated


@app.delete("/api/ponds/{pond_id}")
def delete_pond(pond_id: str, admin: UserPublic = Depends(auth.require_admin)) -> Dict[str, bool]:
    deleted = db.delete_pond(pond_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Custom pond not found")
    db.add_audit_log(admin.username, admin.role.value, "DELETE_POND", "pond", pond_id)
    return {"deleted": True}


@app.post("/api/ponds/{pond_id}/select")
def select_pond(pond_id: str, user: UserPublic = Depends(auth.require_user)) -> Dict[str, Any]:
    global app_settings
    pond = db.get_pond(pond_id)
    if not pond:
        raise HTTPException(status_code=404, detail="Pond not found")
    app_settings.active_pond_id = pond_id
    db.save_settings(app_settings)
    simulator.reset_to_pond(pond.center_lat, pond.center_lng)
    db.add_audit_log(user.username, user.role.value, "SELECT_POND", "pond", pond_id, pond.name)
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
@limiter.limit("120/minute")
async def control_move(
    request: Request, cmd: MoveCommand, user: UserPublic = Depends(auth.require_user)
) -> Dict[str, Any]:
    if app_settings.mode == OperatingMode.SIMULATION:
        if simulator.emergency_stop_active:
            raise HTTPException(status_code=409, detail="Emergency stop is active")
        await sim_adapter.send_move(cmd.direction, cmd.speed)
        return {"ok": True, "mode": "SIMULATION", "direction": cmd.direction, "speed": cmd.speed}

    ok = await hw_adapter.send_move(cmd.direction, cmd.speed)
    if not ok:
        raise HTTPException(status_code=503, detail="ESP32 hardware is not connected or E-Stop active")
    db.add_audit_log(user.username, user.role.value, "HARDWARE_MOVE", "boat", None, f"{cmd.direction.value}@{cmd.speed}")
    return {"ok": True, "mode": "HARDWARE", "direction": cmd.direction, "speed": cmd.speed}


@app.post("/api/control/emergency-stop")
async def emergency_stop(user: UserPublic = Depends(auth.require_user)) -> Dict[str, Any]:
    await sim_adapter.emergency_stop()
    await hw_adapter.emergency_stop()
    db.add_audit_log(user.username, user.role.value, "EMERGENCY_STOP", "boat", None, "Operator triggered E-Stop")
    return {"ok": True, "emergency_stop_active": True}


@app.post("/api/control/clear-estop")
async def clear_estop(user: UserPublic = Depends(auth.require_user)) -> Dict[str, Any]:
    await sim_adapter.clear_emergency_stop()
    await hw_adapter.clear_emergency_stop()
    db.add_audit_log(user.username, user.role.value, "CLEAR_ESTOP", "boat", None, "E-Stop cleared")
    return {"ok": True, "emergency_stop_active": False}


@app.post("/api/mission/start")
async def start_mission(
    req: MissionStartRequest, user: UserPublic = Depends(auth.require_user)
) -> Dict[str, Any]:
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
    db.add_audit_log(
        user.username, user.role.value, "START_MISSION", "mission", req.pond_id, f"waypoints={len(req.waypoints)}"
    )
    return {"ok": True, "waypoints": len(req.waypoints)}


@app.post("/api/mission/pause")
def pause_mission(user: UserPublic = Depends(auth.require_user)) -> Dict[str, bool]:
    simulator.pause_mission()
    return {"ok": True}


@app.post("/api/mission/resume")
def resume_mission(user: UserPublic = Depends(auth.require_user)) -> Dict[str, bool]:
    if simulator.emergency_stop_active:
        raise HTTPException(status_code=409, detail="Emergency stop is active")
    simulator.resume_mission()
    return {"ok": True}


@app.post("/api/mission/abort")
def abort_mission(user: UserPublic = Depends(auth.require_user)) -> Dict[str, bool]:
    simulator.abort_mission()
    db.add_audit_log(user.username, user.role.value, "ABORT_MISSION", "mission", None)
    return {"ok": True}


@app.post("/api/mission/return-home")
def return_home(user: UserPublic = Depends(auth.require_user)) -> Dict[str, bool]:
    if simulator.emergency_stop_active:
        raise HTTPException(status_code=409, detail="Emergency stop is active")
    simulator.return_to_start()
    db.add_audit_log(user.username, user.role.value, "RETURN_HOME", "boat", None)
    return {"ok": True}


# ---------------- TESTING SESSIONS & READINGS ----------------
@app.get("/api/sessions", response_model=List[Session])
def list_sessions() -> List[Session]:
    return db.list_sessions()


@app.post("/api/sessions", response_model=Session)
def create_session(data: SessionCreate, user: UserPublic = Depends(auth.require_user)) -> Session:
    sess = db.create_session(data, app_settings.mode)
    db.add_audit_log(user.username, user.role.value, "CREATE_SESSION", "session", sess.id, sess.name)
    return sess


@app.post("/api/sessions/{session_id}/finish", response_model=Session)
def finish_session(session_id: str, user: UserPublic = Depends(auth.require_user)) -> Session:
    sess = db.finish_session(session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="Session not found")
    db.add_audit_log(user.username, user.role.value, "FINISH_SESSION", "session", session_id)
    return sess


@app.delete("/api/sessions/{session_id}")
def delete_session(session_id: str, admin: UserPublic = Depends(auth.require_admin)) -> Dict[str, bool]:
    if not db.delete_session(session_id):
        raise HTTPException(status_code=404, detail="Session not found")
    db.add_audit_log(admin.username, admin.role.value, "DELETE_SESSION", "session", session_id)
    return {"deleted": True}


@app.get("/api/readings", response_model=List[Reading])
def list_readings(
    pond_id: Optional[str] = None, session_id: Optional[str] = None, limit: int = 500
) -> List[Reading]:
    return db.list_readings(pond_id=pond_id, session_id=session_id, limit=limit)


@app.post("/api/readings/collect", response_model=Reading)
async def collect_reading(
    req: ReadingCreate, user: UserPublic = Depends(auth.require_user)
) -> Reading:
    now_iso = db.utc_now_iso()
    reading_id = f"WQ-{uuid.uuid4().hex[:6].upper()}"

    if app_settings.mode == OperatingMode.SIMULATION:
        lat = req.latitude if req.latitude is not None else round(simulator.lat, 6)
        lng = req.longitude if req.longitude is not None else round(simulator.lng, 6)
        temp = round(simulator.temperature + app_settings.hardware.temp_offset, 2)
        turb = round(simulator.turbidity, 2)
        tds = round(simulator.tds + app_settings.hardware.tds_offset, 1)
        ph_val = simulator.ph
        if app_settings.hardware.ph_calibrated:
            ph_val = apply_ph_calibration(ph_val, app_settings.hardware.ph_slope, app_settings.hardware.ph_offset)
        wqi_info = calculate_wqi(temp, turb, tds, ph_val)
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
            ph=ph_val,
            conductivity_us_cm=round(tds / 0.65, 1),
            wqi_score=wqi_info["wqi_score"],
            wqi_class=wqi_info["wqi_class"],
            wqi_contributions=wqi_info["contributions"],
            status=status,
            is_simulated=True,
            turbidity_calibrated=True,
            timestamp=now_iso,
        )
        saved = db.save_reading(reading)
        for al in evaluate_reading_alerts(
            sample_id=saved.id,
            pond_id=saved.pond_id,
            latitude=saved.latitude,
            longitude=saved.longitude,
            temperature=saved.temperature,
            turbidity=saved.turbidity,
            tds=saved.tds,
            ph=saved.ph,
            wqi_score=saved.wqi_score,
            thresholds=app_settings.thresholds,
        ):
            db.save_alert(al)
        db.add_audit_log(
            user.username, user.role.value, "COLLECT_SAMPLE", "reading", saved.id, f"WQI={saved.wqi_score}"
        )
        return saved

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
    ph_val = hw_bridge.ph if hw_bridge.ph is not None else 7.2
    wqi_info = calculate_wqi(temp, turb, tds, ph_val)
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
        ph=ph_val,
        conductivity_us_cm=round(tds / 0.65, 1),
        wqi_score=wqi_info["wqi_score"],
        wqi_class=wqi_info["wqi_class"],
        wqi_contributions=wqi_info["contributions"],
        status=status,
        is_simulated=False,
        turbidity_calibrated=hw_bridge.turbidity_calibrated
        or app_settings.hardware.turbidity_calibrated,
        timestamp=now_iso,
    )
    saved = db.save_reading(reading)
    for al in evaluate_reading_alerts(
        sample_id=saved.id,
        pond_id=saved.pond_id,
        latitude=saved.latitude,
        longitude=saved.longitude,
        temperature=saved.temperature,
        turbidity=saved.turbidity,
        tds=saved.tds,
        ph=saved.ph,
        wqi_score=saved.wqi_score,
        thresholds=app_settings.thresholds,
    ):
        db.save_alert(al)
    return saved


@app.post("/api/readings/batch", response_model=List[Reading])
def generate_batch_readings(
    req: BatchSampleRequest, user: UserPublic = Depends(auth.require_user)
) -> List[Reading]:
    """Generate 10, 20, 50, or 100 spatially correlated simulated geo-tagged samples."""
    pond = db.get_pond(req.pond_id)
    if not pond:
        raise HTTPException(status_code=404, detail="Pond not found")
    if req.seed is not None or req.pollution_level is not None:
        simulator.set_scenario(
            seed=req.seed if req.seed is not None else app_settings.sim_seed,
            pollution_level=req.pollution_level or app_settings.pollution_level,
        )
    simulator.home_lat = pond.center_lat
    simulator.home_lng = pond.center_lng

    lats = [p.lat for p in pond.boundary]
    lngs = [p.lng for p in pond.boundary]
    min_lat, max_lat = min(lats), max(lats)
    min_lng, max_lng = min(lngs), max(lngs)

    created: List[Reading] = []
    for _ in range(req.count):
        lat, lng = pond.center_lat, pond.center_lng
        for _attempt in range(30):
            cand_lat = round(simulator._rng.uniform(min_lat, max_lat), 6)
            cand_lng = round(simulator._rng.uniform(min_lng, max_lng), 6)
            if point_in_polygon(cand_lat, cand_lng, pond.boundary):
                lat, lng = cand_lat, cand_lng
                break
        temp, turb, tds, ph_val, cond = simulator.sample_environment_at(lat, lng)
        wqi_info = calculate_wqi(temp, turb, tds, ph_val)
        status = evaluate_quality(temp, turb, tds, app_settings.thresholds)
        reading = Reading(
            id=f"WQ-{uuid.uuid4().hex[:6].upper()}",
            session_id=req.session_id,
            pond_id=pond.id,
            latitude=lat,
            longitude=lng,
            boat_lat=lat,
            boat_lng=lng,
            temperature=temp,
            turbidity=turb,
            tds=tds,
            ph=ph_val,
            conductivity_us_cm=cond,
            wqi_score=wqi_info["wqi_score"],
            wqi_class=wqi_info["wqi_class"],
            wqi_contributions=wqi_info["contributions"],
            status=status,
            is_simulated=True,
            turbidity_calibrated=True,
            timestamp=db.utc_now_iso(),
        )
        saved = db.save_reading(reading)
        created.append(saved)
        for al in evaluate_reading_alerts(
            sample_id=saved.id,
            pond_id=saved.pond_id,
            latitude=saved.latitude,
            longitude=saved.longitude,
            temperature=saved.temperature,
            turbidity=saved.turbidity,
            tds=saved.tds,
            ph=saved.ph,
            wqi_score=saved.wqi_score,
            thresholds=app_settings.thresholds,
        ):
            db.save_alert(al)

    db.add_audit_log(
        user.username, user.role.value, "BATCH_SAMPLE_SIM", "pond", pond.id, f"count={len(created)}"
    )
    return created


@app.post("/api/simulation/scenario")
def set_simulation_scenario(
    req: SimulationScenarioRequest, user: UserPublic = Depends(auth.require_user)
) -> Dict[str, Any]:
    global app_settings
    pond = db.get_pond(req.pond_id)
    if not pond:
        raise HTTPException(status_code=404, detail="Pond not found")
    app_settings.active_pond_id = pond.id
    app_settings.sim_seed = req.seed
    app_settings.pollution_level = req.pollution_level
    db.save_settings(app_settings)
    simulator.reset_to_pond(pond.center_lat, pond.center_lng)
    simulator.set_scenario(req.seed, req.pollution_level)
    if req.battery_percent is not None:
        simulator.set_battery_percent(req.battery_percent)
    db.add_audit_log(
        user.username,
        user.role.value,
        "SIM_SCENARIO",
        "pond",
        pond.id,
        f"seed={req.seed},pollution={req.pollution_level},battery={req.battery_percent}",
    )
    return {
        "ok": True,
        "pond_id": pond.id,
        "seed": req.seed,
        "pollution_level": req.pollution_level,
        "battery_percent": simulator.battery_percent,
    }


# ---------------- WQI, HEATMAP, CALIBRATION & ALERTS (R2/R3) ----------------
@app.get("/api/wqi/methodology")
def get_wqi_methodology() -> Dict[str, Any]:
    return {"wqi": WQI_REFERENCE_DOC, "cpcb": CPCB_REFERENCE_STANDARDS}


@app.get("/api/heatmap")
def get_wqi_heatmap(pond_id: Optional[str] = None, session_id: Optional[str] = None) -> Dict[str, Any]:
    items = db.list_readings(pond_id=pond_id, session_id=session_id, limit=500)
    raw_dicts = [r.model_dump() for r in items]
    hotspots = detect_worst_hotspots(raw_dicts, 0.20)
    hotspot_ids = {h["id"] for h in hotspots}
    avg_wqi = round(sum(r.wqi_score for r in items) / len(items), 2) if items else 0.0
    return {
        "sample_count": len(items),
        "min_samples_required": 10,
        "min_samples_met": len(items) >= 10,
        "overall_wqi": avg_wqi,
        "hotspot_ids": list(hotspot_ids),
        "worst_20pct_hotspots": hotspots,
        "points": [
            {
                "id": r.id,
                "latitude": r.latitude,
                "longitude": r.longitude,
                "wqi_score": r.wqi_score,
                "wqi_class": r.wqi_class,
                "is_worst_20pct": r.id in hotspot_ids,
                "is_simulated": r.is_simulated,
                "timestamp": r.timestamp,
            }
            for r in items
        ],
    }


@app.get("/api/calibration/ph", response_model=List[PhCalibrationRecord])
def list_ph_calibrations() -> List[PhCalibrationRecord]:
    return db.list_ph_calibrations()


@app.post("/api/calibration/ph", response_model=PhCalibrationRecord)
def calibrate_ph(
    req: PhCalibrationRequest, user: UserPublic = Depends(auth.require_user)
) -> PhCalibrationRecord:
    global app_settings
    try:
        slope, offset = compute_ph_two_point_calibration(req.raw_ph4, req.raw_ph7)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    before_ph = simulator.ph if app_settings.mode == OperatingMode.SIMULATION else (hw_bridge.ph or 7.0)
    after_ph = apply_ph_calibration(before_ph, slope, offset)

    app_settings.hardware.ph_slope = slope
    app_settings.hardware.ph_offset = offset
    app_settings.hardware.ph_calibrated = True
    db.save_settings(app_settings)

    rec = PhCalibrationRecord(
        id=f"CAL-{uuid.uuid4().hex[:6].upper()}",
        raw_ph4=req.raw_ph4,
        raw_ph7=req.raw_ph7,
        slope=slope,
        offset=offset,
        before_ph=before_ph,
        after_ph=after_ph,
        is_simulated=(app_settings.mode == OperatingMode.SIMULATION),
        calibrated_by=user.username,
        timestamp=db.utc_now_iso(),
    )
    saved = db.save_ph_calibration(rec)
    db.add_audit_log(
        user.username, user.role.value, "PH_CALIBRATION", "sensor", saved.id, f"slope={slope},offset={offset}"
    )
    return saved


@app.get("/api/alerts", response_model=List[Alert])
def get_alerts(
    severity: Optional[str] = None, resolved: Optional[bool] = None, limit: int = 200
) -> List[Alert]:
    return db.list_alerts(severity=severity, resolved=resolved, limit=limit)


@app.post("/api/alerts/{alert_id}/acknowledge", response_model=Alert)
def ack_alert(alert_id: str, user: UserPublic = Depends(auth.require_user)) -> Alert:
    al = db.acknowledge_alert(alert_id, user.username)
    if not al:
        raise HTTPException(status_code=404, detail="Alert not found")
    db.add_audit_log(user.username, user.role.value, "ACK_ALERT", "alert", alert_id)
    return al


@app.post("/api/alerts/{alert_id}/resolve", response_model=Alert)
def resolve_alert_endpoint(alert_id: str, user: UserPublic = Depends(auth.require_user)) -> Alert:
    al = db.resolve_alert(alert_id, user.username)
    if not al:
        raise HTTPException(status_code=404, detail="Alert not found")
    db.add_audit_log(user.username, user.role.value, "RESOLVE_ALERT", "alert", alert_id)
    return al


@app.get("/api/export/session/{session_id}/csv")
def export_session_csv(session_id: str, _user: UserPublic = Depends(auth.require_user)):
    sess = None if session_id == "ALL" else db.get_session(session_id)
    if session_id != "ALL" and not sess:
        raise HTTPException(status_code=404, detail="Session not found")
    readings = db.list_readings(session_id=None if session_id == "ALL" else session_id, limit=2000)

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
            "pH",
            "Conductivity (uS/cm)",
            "WQI Score",
            "WQI Class",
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
                sess.name if sess else "All Sessions",
                sess.mode.value if sess else ("SIMULATION" if r.is_simulated else "HARDWARE"),
                r.pond_id,
                r.latitude,
                r.longitude,
                r.boat_lat,
                r.boat_lng,
                r.temperature,
                r.turbidity,
                "YES" if r.turbidity_calibrated else "NO (RAW)",
                r.tds,
                r.ph,
                r.conductivity_us_cm,
                r.wqi_score,
                r.wqi_class,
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


@app.get("/api/export/session/{session_id}/pdf")
def export_session_pdf(session_id: str, user: UserPublic = Depends(auth.require_user)):
    sess = None if session_id == "ALL" else db.get_session(session_id)
    if session_id != "ALL" and not sess:
        raise HTTPException(status_code=404, detail="Session not found")
    readings = list(
        reversed(db.list_readings(session_id=None if session_id == "ALL" else session_id, limit=2000))
    )
    pond = db.get_pond(sess.pond_id) if sess else None
    all_alerts = db.list_alerts(limit=200)
    sample_ids = {r.id for r in readings}
    scoped_alerts = [a for a in all_alerts if (not a.sample_id or a.sample_id in sample_ids)]
    pdf_bytes = generate_survey_pdf(session=sess, pond=pond, readings=readings, alerts=scoped_alerts)
    db.add_audit_log(user.username, user.role.value, "EXPORT_PDF", "report", session_id)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="aquascout_{session_id}.pdf"'},
    )


@app.get("/api/reports/compare")
def compare_surveys(session_a: str, session_b: str) -> Dict[str, Any]:
    sa = db.get_session(session_a)
    sb = db.get_session(session_b)
    if not sa or not sb:
        raise HTTPException(status_code=404, detail="One or both sessions not found")

    def summarize(sid: str) -> Dict[str, Any]:
        rows = db.list_readings(session_id=sid, limit=2000)
        n = len(rows)
        return {
            "sample_count": n,
            "avg_temperature": round(sum(r.temperature for r in rows) / n, 2) if n else 0.0,
            "avg_turbidity": round(sum(r.turbidity for r in rows) / n, 2) if n else 0.0,
            "avg_tds": round(sum(r.tds for r in rows) / n, 1) if n else 0.0,
            "avg_ph": round(sum(r.ph for r in rows) / n, 2) if n else 0.0,
            "avg_wqi": round(sum(r.wqi_score for r in rows) / n, 2) if n else 0.0,
        }

    sum_a = summarize(session_a)
    sum_b = summarize(session_b)
    return {
        "session_a": sa,
        "session_b": sb,
        "metrics_a": sum_a,
        "metrics_b": sum_b,
        "deltas": {
            "temperature": round(sum_b["avg_temperature"] - sum_a["avg_temperature"], 2),
            "turbidity": round(sum_b["avg_turbidity"] - sum_a["avg_turbidity"], 2),
            "tds": round(sum_b["avg_tds"] - sum_a["avg_tds"], 1),
            "ph": round(sum_b["avg_ph"] - sum_a["avg_ph"], 2),
            "wqi": round(sum_b["avg_wqi"] - sum_a["avg_wqi"], 2),
        },
    }


async def _ask_gemini(question: str, context: str, lang: str, api_key: str) -> Optional[str]:
    if not api_key.strip():
        return None
    lang_name = {"en": "English", "te": "Telugu", "hi": "Hindi"}.get(lang, "English")
    system_prompt = (
        f"You are AquaScout AI, a marine robotics and water-quality assistant. "
        f"Answer concisely in {lang_name} using ONLY the provided live telemetry/context. "
        f"Never invent sensor readings.\n\nContext:\n{context}"
    )
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key={api_key.strip()}"
    payload = {
        "contents": [{"parts": [{"text": f"{system_prompt}\n\nUser: {question}"}]}],
        "generationConfig": {"temperature": 0.3, "maxOutputTokens": 220},
    }
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.post(url, json=payload)
            if resp.status_code != 200:
                return None
            data = resp.json()
            parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
            if parts and "text" in parts[0]:
                return str(parts[0]["text"]).strip()
    except Exception:
        return None
    return None


# ---------------- VOICE ASSISTANT & CHATBOT ----------------
@app.post("/api/assistant/chat", response_model=AssistantChatResponse)
async def assistant_chat(
    request: Request,
    req: AssistantChatRequest,
    user: UserPublic = Depends(auth.require_user),
) -> AssistantChatResponse:
    lang = req.lang if req.lang in ("en", "te", "hi") else "en"
    conv_key = f"{user.username}:{req.session_id}"
    conv = conversation_manager.get(conv_key)
    intent, metric = IntentClassifier.classify(
        req.message, last_metric=conv.last_metric, last_intent=conv.last_intent
    )

    tel = build_telemetry()
    pond = get_active_pond()
    data_source = "SIMULATED" if tel.is_simulated else ("HARDWARE" if tel.hardware_connected else "UNAVAILABLE")
    text = req.message.strip().lower()
    action_taken: Optional[str] = None
    refresh_readings = False
    refresh_alerts = False

    if intent == AssistantIntent.NAVIGATION_COMMAND:
        if any(k in text for k in ("emergency", "e-stop", "estop", "అత్యవసర", "आपातकाल")):
            await sim_adapter.emergency_stop()
            await hw_adapter.emergency_stop()
            db.add_audit_log(user.username, user.role.value, "ASSISTANT_ESTOP", "boat", None)
            action_taken = "EMERGENCY_STOP"
            reply = {
                "en": "Emergency stop activated. All motors are halted.",
                "te": "అత్యవసర స్టాప్ యాక్టివేట్ అయింది. అన్ని మోటార్లు ఆగిపోయాయి.",
                "hi": "इमरजेंसी स्टॉप सक्रिय हो गया है। सभी मोटरें बंद कर दी गई हैं।",
            }[lang]
        elif any(k in text for k in ("return home", "go home", "rth", "హోమ్", "వాపస్", "घर", "वापस")):
            if app_settings.mode == OperatingMode.HARDWARE and not hw_bridge.connected:
                reply = {
                    "en": "Cannot execute Return-to-Home: ESP32 hardware is disconnected.",
                    "te": "ESP32 హార్డ్‌వేర్ డిస్‌కనెక్ట్ అయినందున హోమ్ రిటర్న్ సాధ్యం కాదు.",
                    "hi": "ESP32 हार्डवेयर डिस्कनेक्ट होने के कारण रिटर्न-टू-होम संभव नहीं है।",
                }[lang]
            elif simulator.emergency_stop_active:
                reply = {
                    "en": "Cannot return home while Emergency Stop is active. Clear E-Stop first.",
                    "te": "E-Stop యాక్టివ్‌గా ఉన్నప్పుడు తిరిగి వెళ్ళలేరు.",
                    "hi": "E-Stop सक्रिय रहते हुए होम रिटर्न नहीं हो सकता।",
                }[lang]
            else:
                simulator.return_to_start()
                db.add_audit_log(user.username, user.role.value, "ASSISTANT_RTH", "boat", None)
                action_taken = "RETURN_HOME"
                reply = {
                    "en": f"Returning AquaScout to home position at {pond.name}.",
                    "te": f"{pond.name} లోని హోమ్ స్థానానికి AquaScout తిరిగి వస్తోంది.",
                    "hi": f"AquaScout {pond.name} के होम स्थान पर लौट रही है।",
                }[lang]
        else:
            direction = MoveDirection.STOP
            en_m, te_m, hi_m = "Boat stopped.", "బోట్ ఆగిపోయింది.", "बोट रुक गई है।"
            for keys, d, em, tm, hm in (
                (("forward", "ahead", "ముందుకు", "आगे"), MoveDirection.FORWARD, "Moving forward.", "ముందుకు వెళ్తోంది.", "आगे बढ़ रही है।"),
                (("reverse", "backward", "వెనక్కి", "पीछे"), MoveDirection.BACKWARD, "Moving backward.", "వెనక్కి వెళ్తోంది.", "पीछे जा रही है।"),
                (("left", "ఎడమ", "बाएं"), MoveDirection.LEFT, "Turning left.", "ఎడమ వైపుకు తిరుగుతోంది.", "बाएं मुड़ रही है।"),
                (("right", "కుడి", "दाएं"), MoveDirection.RIGHT, "Turning right.", "కుడి వైపుకు తిరుగుతోంది.", "दाएं मुड़ रही है।"),
            ):
                if any(k in text for k in keys):
                    direction, en_m, te_m, hi_m = d, em, tm, hm
                    break

            if app_settings.mode == OperatingMode.HARDWARE:
                ok = await hw_adapter.send_move(direction, 60 if direction != MoveDirection.STOP else 0)
                if not ok:
                    reply = {
                        "en": "Hardware command failed: ESP32 is disconnected or E-Stop is active.",
                        "te": "హార్డ్‌వేర్ ఆదేశం విఫలమైంది: ESP32 డిస్‌కనెక్ట్ అయింది.",
                        "hi": "हार्डवेयर कमांड विफल: ESP32 डिस्कनेक्ट है या E-Stop सक्रिय है।",
                    }[lang]
                else:
                    action_taken = f"MOVE_{direction.value}"
                    reply = {"en": en_m, "te": te_m, "hi": hi_m}[lang]
            else:
                await sim_adapter.send_move(direction, simulator.speed_setting)
                action_taken = f"MOVE_{direction.value}"
                reply = {"en": en_m, "te": te_m, "hi": hi_m}[lang]

    elif intent == AssistantIntent.AUTONOMOUS_MODE:
        if app_settings.mode == OperatingMode.HARDWARE:
            reply = {
                "en": "Autonomous monitoring in Hardware Mode requires active GPS and Compass/IMU lock on the ESP32. Switch to Simulation Mode to run a virtual autonomous mission.",
                "te": "హార్డ్‌వేర్ మోడ్‌లో స్వయంచాలక మిషన్‌కు GPS మరియు కంపాస్ అవసరం. వర్చువల్ మిషన్ కోసం సిమ్యులేషన్ మోడ్‌కు మారండి.",
                "hi": "हार्डवेयर मोड में स्वायत्त मिशन के लिए GPS और कंपास आवश्यक है। वर्चुअल मिशन के लिए सिमुलेशन मोड चुनें।",
            }[lang]
        elif simulator.waypoints:
            simulator.start_mission(simulator.waypoints, simulator.speed_setting)
            action_taken = "START_MISSION"
            reply = {
                "en": f"Started autonomous monitoring across {len(simulator.waypoints)} waypoints at {pond.name}.",
                "te": f"{pond.name} లో {len(simulator.waypoints)} వేపాయింట్లతో స్వయంచాలక పర్యవేక్షణ ప్రారంభమైంది.",
                "hi": f"{pond.name} में {len(simulator.waypoints)} वेपॉइंट के साथ स्वायत्त निगरानी शुरू हो गई है।",
            }[lang]
        else:
            reply = {
                "en": f"Ready for autonomous monitoring at {pond.name}, but no waypoints are set yet. Add waypoints on the Mission Map to start.",
                "te": f"{pond.name} లో స్వయంచాలక పర్యవేక్షణకు సిద్ధంగా ఉంది, కానీ ఇంకా వేపాయింట్లు లేవు. మిషన్ మ్యాప్‌లో వేపాయింట్లు జోడించండి.",
                "hi": f"{pond.name} में स्वायत्त निगरानी तैयार है, लेकिन अभी कोई वेपॉइंट सेट नहीं है। मिशन मैप पर वेपॉइंट जोड़ें।",
            }[lang]

    elif intent == AssistantIntent.MISSION_STATUS:
        reply = BoatStatusService.format_mission(tel, lang)

    elif intent == AssistantIntent.COLLECT_SAMPLE:
        if app_settings.mode == OperatingMode.HARDWARE and (not hw_bridge.connected or not hw_bridge.sensors_connected):
            reply = {
                "en": "Physical sample collection is unavailable because ESP32 sensors are disconnected. Switch to Simulation Mode if you want to collect a clearly labeled simulated sample.",
                "te": "ESP32 సెన్సార్లు డిస్‌కనెక్ట్ అయినందున భౌతిక నమూనా సేకరణ సాధ్యం కాదు. సిమ్యులేషన్ మోడ్‌లో అనుకరణ నమూనా తీసుకోవచ్చు.",
                "hi": "ESP32 सेंसर डिस्कनेक्ट होने के कारण वास्तविक नमूना संग्रह उपलब्ध नहीं है। सिम्युलेटेड नमूना लेने के लिए सिमुलेशन मोड में स्विच करें।",
            }[lang]
        else:
            saved = await collect_reading(ReadingCreate(pond_id=pond.id), user=user)
            action_taken = "COLLECT_SAMPLE"
            refresh_readings = True
            refresh_alerts = True
            src = "simulated" if saved.is_simulated else "hardware"
            reply = {
                "en": f"Collected {src} sample {saved.id} at {pond.name}: Temp {saved.temperature}°C, Turbidity {saved.turbidity} NTU, TDS {saved.tds} ppm, pH {saved.ph}, WQI {saved.wqi_score} ({saved.wqi_class}).",
                "te": f"{pond.name} వద్ద {src} నమూనా {saved.id} సేకరించబడింది: ఉష్ణోగ్రత {saved.temperature}°C, మబ్బుదనం {saved.turbidity} NTU, TDS {saved.tds} ppm, pH {saved.ph}, WQI {saved.wqi_score}.",
                "hi": f"{pond.name} में {src} नमूना {saved.id} एकत्र किया गया: तापमान {saved.temperature}°C, मैलापन {saved.turbidity} NTU, TDS {saved.tds} ppm, pH {saved.ph}, WQI {saved.wqi_score}।",
            }[lang]

    elif intent == AssistantIntent.ACTIVE_ALERTS:
        data_source = "DATABASE"
        reply = AlertService.format_alerts(pond, lang)

    elif intent == AssistantIntent.HISTORICAL_DATA:
        data_source = "HISTORICAL"
        reply = HistoricalDataService.format_history(pond, metric, lang)

    elif intent == AssistantIntent.BATTERY_STATUS:
        reply = BoatStatusService.format_battery(tel, lang)

    elif intent == AssistantIntent.BOAT_LOCATION:
        reply = BoatStatusService.format_location(tel, pond, lang)

    elif intent == AssistantIntent.BOAT_STATUS:
        reply = BoatStatusService.format_status(tel, pond, lang)

    elif intent == AssistantIntent.WATER_QUALITY_INDEX:
        reply = WaterQualityService.format_wqi(tel, pond, lang)

    elif intent in (
        AssistantIntent.TEMPERATURE,
        AssistantIntent.TURBIDITY,
        AssistantIntent.TDS,
        AssistantIntent.PH_LEVEL,
        AssistantIntent.WATER_QUALITY,
    ):
        reply = WaterQualityService.format_metric(intent, tel, pond, lang)

    elif intent == AssistantIntent.GENERAL_HELP:
        data_source = "SYSTEM"
        reply = MultilingualService.help_text(lang)

    else:
        data_source = "SYSTEM"
        reply = MultilingualService.unknown_text(lang)

    conv.record_turn(req.message, reply, intent.value, metric, lang)
    return AssistantChatResponse(
        reply=reply,
        intent=intent.value,
        data_source=data_source,
        action_taken=action_taken,
        refresh_readings=refresh_readings,
        refresh_alerts=refresh_alerts,
    )


# ---------------- SETTINGS ----------------
@app.get("/api/settings", response_model=AppSettings)
def get_settings() -> AppSettings:
    return app_settings


@app.put("/api/settings", response_model=AppSettings)
def update_settings(
    new_settings: AppSettings, admin: UserPublic = Depends(auth.require_admin)
) -> AppSettings:
    global app_settings
    prev_pond = app_settings.active_pond_id
    app_settings = db.save_settings(new_settings)
    if new_settings.active_pond_id != prev_pond:
        pond = get_active_pond()
        simulator.reset_to_pond(pond.center_lat, pond.center_lng)
    simulator.set_scenario(new_settings.sim_seed, new_settings.pollution_level)
    db.add_audit_log(
        admin.username,
        admin.role.value,
        "UPDATE_SETTINGS",
        "settings",
        "app",
        f"mode={new_settings.mode.value},pond={new_settings.active_pond_id}",
    )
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
