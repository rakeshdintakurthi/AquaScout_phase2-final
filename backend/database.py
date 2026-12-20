from __future__ import annotations

import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional, Dict, Any

import bcrypt

from models import (
    Alert,
    AppSettings,
    AuditLogEntry,
    Mission,
    MissionCreate,
    OperatingMode,
    PhCalibrationRecord,
    Pond,
    PondCreate,
    QualityStatus,
    Reading,
    Session,
    SessionCreate,
    LatLng,
    UserPublic,
    UserRole,
    Waypoint,
)
from wqi import calculate_wqi

DB_PATH = Path(__file__).parent / "aquascout.db"


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


@contextmanager
def get_conn():
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


DEFAULT_PONDS: List[Dict[str, Any]] = [
    {
        "id": "pond-powai",
        "name": "Powai Lake Research Basin",
        "center_lat": 19.1265,
        "center_lng": 72.9052,
        "zoom": 17,
        "is_custom": False,
        "boundary": [
            {"lat": 19.1279, "lng": 72.9035},
            {"lat": 19.1281, "lng": 72.9062},
            {"lat": 19.1267, "lng": 72.9073},
            {"lat": 19.1251, "lng": 72.9068},
            {"lat": 19.1249, "lng": 72.9041},
            {"lat": 19.1262, "lng": 72.9031},
        ],
    },
    {
        "id": "pond-hussain",
        "name": "Hussain Sagar Lake, Hyderabad",
        "center_lat": 17.4239,
        "center_lng": 78.4738,
        "zoom": 15,
        "is_custom": False,
        "boundary": [
            {"lat": 17.4310, "lng": 78.4660},
            {"lat": 17.4325, "lng": 78.4810},
            {"lat": 17.4200, "lng": 78.4850},
            {"lat": 17.4135, "lng": 78.4765},
            {"lat": 17.4160, "lng": 78.4635},
            {"lat": 17.4255, "lng": 78.4620},
        ],
    },
    {
        "id": "pond-kolleru",
        "name": "Kolleru Lake Ramsar Basin, AP",
        "center_lat": 16.6167,
        "center_lng": 81.2000,
        "zoom": 14,
        "is_custom": False,
        "boundary": [
            {"lat": 16.6280, "lng": 81.1860},
            {"lat": 16.6295, "lng": 81.2140},
            {"lat": 16.6120, "lng": 81.2190},
            {"lat": 16.6040, "lng": 81.2030},
            {"lat": 16.6075, "lng": 81.1840},
        ],
    },
    {
        "id": "pond-samarlakota",
        "name": "Samarlakota Canal & Reservoir, AP",
        "center_lat": 17.0532,
        "center_lng": 82.1695,
        "zoom": 16,
        "is_custom": False,
        "boundary": [
            {"lat": 17.0558, "lng": 82.1665},
            {"lat": 17.0560, "lng": 82.1725},
            {"lat": 17.0510, "lng": 82.1732},
            {"lat": 17.0502, "lng": 82.1668},
        ],
    },
    {
        "id": "pond-kakinada",
        "name": "Kakinada Harbor & Creek Basin, AP",
        "center_lat": 16.9604,
        "center_lng": 82.2565,
        "zoom": 15,
        "is_custom": False,
        "boundary": [
            {"lat": 16.9660, "lng": 82.2505},
            {"lat": 16.9665, "lng": 82.2630},
            {"lat": 16.9550, "lng": 82.2640},
            {"lat": 16.9542, "lng": 82.2512},
        ],
    },
    {
        "id": "pond-rajahmundry",
        "name": "Rajahmundry Godavari River Basin, AP",
        "center_lat": 17.0005,
        "center_lng": 81.7715,
        "zoom": 15,
        "is_custom": False,
        "boundary": [
            {"lat": 17.0070, "lng": 81.7650},
            {"lat": 17.0075, "lng": 81.7780},
            {"lat": 16.9945, "lng": 81.7790},
            {"lat": 16.9938, "lng": 81.7655},
        ],
    },
    {
        "id": "pond-dal",
        "name": "Dal Lake Monitoring Sector",
        "center_lat": 34.1112,
        "center_lng": 74.8645,
        "zoom": 17,
        "is_custom": False,
        "boundary": [
            {"lat": 34.1128, "lng": 74.8625},
            {"lat": 34.1130, "lng": 74.8662},
            {"lat": 34.1110, "lng": 74.8670},
            {"lat": 34.1095, "lng": 74.8655},
            {"lat": 34.1097, "lng": 74.8622},
        ],
    },
    {
        "id": "pond-campus",
        "name": "Eco-Campus Retention Pond",
        "center_lat": 12.9916,
        "center_lng": 80.2337,
        "zoom": 18,
        "is_custom": False,
        "boundary": [
            {"lat": 12.9924, "lng": 80.2328},
            {"lat": 12.9925, "lng": 80.2345},
            {"lat": 12.9912, "lng": 80.2348},
            {"lat": 12.9907, "lng": 80.2336},
            {"lat": 12.9913, "lng": 80.2326},
        ],
    },
]


def init_db() -> None:
    with get_conn() as conn:
        cur = conn.cursor()
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS ponds (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                center_lat REAL NOT NULL,
                center_lng REAL NOT NULL,
                zoom INTEGER NOT NULL DEFAULT 17,
                boundary_json TEXT NOT NULL,
                is_custom INTEGER NOT NULL DEFAULT 1
            )
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS missions (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                pond_id TEXT NOT NULL,
                waypoints_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS sessions (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                mode TEXT NOT NULL,
                testing_type TEXT NOT NULL,
                pond_id TEXT NOT NULL,
                status TEXT NOT NULL,
                started_at TEXT NOT NULL,
                ended_at TEXT
            )
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS readings (
                id TEXT PRIMARY KEY,
                session_id TEXT,
                pond_id TEXT NOT NULL,
                latitude REAL NOT NULL,
                longitude REAL NOT NULL,
                boat_lat REAL NOT NULL,
                boat_lng REAL NOT NULL,
                temperature REAL NOT NULL,
                turbidity REAL NOT NULL,
                tds REAL NOT NULL,
                ph REAL NOT NULL DEFAULT 7.2,
                conductivity_us_cm REAL NOT NULL DEFAULT 420.0,
                status TEXT NOT NULL,
                is_simulated INTEGER NOT NULL,
                turbidity_calibrated INTEGER NOT NULL DEFAULT 1,
                timestamp TEXT NOT NULL
            )
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value_json TEXT NOT NULL
            )
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS audit_logs (
                id TEXT PRIMARY KEY,
                username TEXT NOT NULL,
                role TEXT NOT NULL,
                action TEXT NOT NULL,
                entity_type TEXT NOT NULL,
                entity_id TEXT,
                details TEXT,
                timestamp TEXT NOT NULL
            )
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS alerts (
                id TEXT PRIMARY KEY,
                alert_type TEXT NOT NULL,
                severity TEXT NOT NULL,
                description TEXT NOT NULL,
                reading_value REAL,
                threshold_value REAL,
                sample_id TEXT,
                pond_id TEXT,
                latitude REAL,
                longitude REAL,
                timestamp TEXT NOT NULL,
                acknowledged INTEGER NOT NULL DEFAULT 0,
                acknowledged_by TEXT,
                acknowledged_at TEXT,
                resolved INTEGER NOT NULL DEFAULT 0,
                resolved_by TEXT,
                resolved_at TEXT,
                messages_json TEXT NOT NULL DEFAULT '{}'
            )
            """
        )
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS ph_calibrations (
                id TEXT PRIMARY KEY,
                raw_ph4 REAL NOT NULL,
                raw_ph7 REAL NOT NULL,
                slope REAL NOT NULL,
                offset REAL NOT NULL,
                before_ph REAL NOT NULL,
                after_ph REAL NOT NULL,
                is_simulated INTEGER NOT NULL DEFAULT 1,
                calibrated_by TEXT NOT NULL,
                timestamp TEXT NOT NULL
            )
            """
        )

        # Safe schema migration for existing aquascout.db
        cols = {row["name"] for row in cur.execute("PRAGMA table_info(readings)").fetchall()}
        if "ph" not in cols:
            cur.execute("ALTER TABLE readings ADD COLUMN ph REAL NOT NULL DEFAULT 7.2")
        if "conductivity_us_cm" not in cols:
            cur.execute(
                "ALTER TABLE readings ADD COLUMN conductivity_us_cm REAL NOT NULL DEFAULT 420.0"
            )
        if "wqi_score" not in cols:
            cur.execute("ALTER TABLE readings ADD COLUMN wqi_score REAL NOT NULL DEFAULT 25.0")
        if "wqi_class" not in cols:
            cur.execute("ALTER TABLE readings ADD COLUMN wqi_class TEXT NOT NULL DEFAULT 'Good'")
        if "wqi_contributions_json" not in cols:
            cur.execute("ALTER TABLE readings ADD COLUMN wqi_contributions_json TEXT")

        # Backfill WQI on any existing rows missing contributions
        missing_wqi = cur.execute(
            "SELECT id, temperature, turbidity, tds, ph FROM readings WHERE wqi_contributions_json IS NULL"
        ).fetchall()
        for row in missing_wqi:
            res = calculate_wqi(row["temperature"], row["turbidity"], row["tds"], row["ph"])
            cur.execute(
                "UPDATE readings SET wqi_score = ?, wqi_class = ?, wqi_contributions_json = ? WHERE id = ?",
                (res["wqi_score"], res["wqi_class"], json.dumps(res["contributions"]), row["id"]),
            )

        # Ensure all built-in default ponds exist
        for p in DEFAULT_PONDS:
            cur.execute(
                """
                INSERT OR IGNORE INTO ponds (id, name, center_lat, center_lng, zoom, boundary_json, is_custom)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    p["id"],
                    p["name"],
                    p["center_lat"],
                    p["center_lng"],
                    p["zoom"],
                    json.dumps(p["boundary"]),
                    1 if p["is_custom"] else 0,
                ),
            )

        # Seed default users (admin / operator) if empty
        user_count = cur.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        if user_count == 0:
            now_iso = utc_now_iso()
            for uname, raw_pw, role in (
                ("admin", "Admin@123", UserRole.ADMIN.value),
                ("operator", "Operator@123", UserRole.OPERATOR.value),
            ):
                pw_hash = bcrypt.hashpw(raw_pw.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")
                cur.execute(
                    "INSERT INTO users (id, username, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)",
                    (f"USR-{uuid.uuid4().hex[:8].upper()}", uname, pw_hash, role, now_iso),
                )

        # Seed default settings if missing
        row = cur.execute("SELECT value_json FROM settings WHERE key = 'app'").fetchone()
        if not row:
            default_settings = AppSettings()
            cur.execute(
                "INSERT INTO settings (key, value_json) VALUES ('app', ?)",
                (default_settings.model_dump_json(),),
            )

        # Seed one initial baseline simulated session & readings so History/Reports/Map look rich on first boot
        sess_count = cur.execute("SELECT COUNT(*) FROM sessions").fetchone()[0]
        if sess_count == 0:
            seed_session_id = "SESS-BASE-01"
            cur.execute(
                """
                INSERT INTO sessions (id, name, mode, testing_type, pond_id, status, started_at, ended_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    seed_session_id,
                    "Baseline Survey — Powai Basin (Simulated)",
                    OperatingMode.SIMULATION.value,
                    "autonomous",
                    "pond-powai",
                    "COMPLETED",
                    "2026-12-19T03:30:00+00:00",
                    "2026-12-19T03:48:00+00:00",
                ),
            )
            seed_readings = [
                ("WQ-1001", 19.1271, 72.9044, 24.6, 8.2, 245.0, QualityStatus.NORMAL.value, "2026-12-19T03:34:10+00:00"),
                ("WQ-1002", 19.1268, 72.9056, 26.1, 18.4, 380.0, QualityStatus.WARNING.value, "2026-12-19T03:39:25+00:00"),
                ("WQ-1003", 19.1257, 72.9061, 25.3, 10.5, 290.0, QualityStatus.NORMAL.value, "2026-12-19T03:43:40+00:00"),
                ("WQ-1004", 19.1255, 72.9043, 31.4, 38.7, 740.0, QualityStatus.CRITICAL.value, "2026-12-19T03:47:15+00:00"),
            ]
            for rid, lat, lng, temp, turb, tds, status, ts in seed_readings:
                cur.execute(
                    """
                    INSERT INTO readings (
                        id, session_id, pond_id, latitude, longitude, boat_lat, boat_lng,
                        temperature, turbidity, tds, status, is_simulated, turbidity_calibrated, timestamp
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (rid, seed_session_id, "pond-powai", lat, lng, lat, lng, temp, turb, tds, status, 1, 1, ts),
                )


def get_settings() -> AppSettings:
    with get_conn() as conn:
        row = conn.execute("SELECT value_json FROM settings WHERE key = 'app'").fetchone()
        if row:
            return AppSettings.model_validate_json(row["value_json"])
        return AppSettings()


def save_settings(settings: AppSettings) -> AppSettings:
    with get_conn() as conn:
        conn.execute(
            "INSERT OR REPLACE INTO settings (key, value_json) VALUES ('app', ?)",
            (settings.model_dump_json(),),
        )
    return settings


def list_ponds() -> List[Pond]:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM ponds ORDER BY is_custom ASC, name ASC").fetchall()
        return [
            Pond(
                id=r["id"],
                name=r["name"],
                center_lat=r["center_lat"],
                center_lng=r["center_lng"],
                zoom=r["zoom"],
                boundary=[LatLng(**pt) for pt in json.loads(r["boundary_json"])],
                is_custom=bool(r["is_custom"]),
            )
            for r in rows
        ]


def get_pond(pond_id: str) -> Optional[Pond]:
    with get_conn() as conn:
        r = conn.execute("SELECT * FROM ponds WHERE id = ?", (pond_id,)).fetchone()
        if not r:
            return None
        return Pond(
            id=r["id"],
            name=r["name"],
            center_lat=r["center_lat"],
            center_lng=r["center_lng"],
            zoom=r["zoom"],
            boundary=[LatLng(**pt) for pt in json.loads(r["boundary_json"])],
            is_custom=bool(r["is_custom"]),
        )


def create_pond(data: PondCreate) -> Pond:
    pond_id = f"pond-{uuid.uuid4().hex[:8]}"
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO ponds (id, name, center_lat, center_lng, zoom, boundary_json, is_custom)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                pond_id,
                data.name,
                data.center_lat,
                data.center_lng,
                data.zoom,
                json.dumps([b.model_dump() for b in data.boundary]),
                1 if data.is_custom else 0,
            ),
        )
    return Pond(id=pond_id, **data.model_dump())


def delete_pond(pond_id: str) -> bool:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM ponds WHERE id = ? AND is_custom = 1", (pond_id,))
        return cur.rowcount > 0


def update_pond(pond_id: str, data: PondCreate) -> Optional[Pond]:
    with get_conn() as conn:
        cur = conn.execute(
            """
            UPDATE ponds
            SET name = ?, center_lat = ?, center_lng = ?, zoom = ?, boundary_json = ?
            WHERE id = ?
            """,
            (
                data.name,
                data.center_lat,
                data.center_lng,
                data.zoom,
                json.dumps([b.model_dump() for b in data.boundary]),
                pond_id,
            ),
        )
        if cur.rowcount == 0:
            return None
    return get_pond(pond_id)


def list_missions(pond_id: Optional[str] = None) -> List[Mission]:
    with get_conn() as conn:
        if pond_id:
            rows = conn.execute(
                "SELECT * FROM missions WHERE pond_id = ? ORDER BY created_at DESC", (pond_id,)
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM missions ORDER BY created_at DESC").fetchall()
        return [
            Mission(
                id=r["id"],
                name=r["name"],
                pond_id=r["pond_id"],
                waypoints=[Waypoint(**w) for w in json.loads(r["waypoints_json"])],
                created_at=r["created_at"],
            )
            for r in rows
        ]


def create_mission(data: MissionCreate) -> Mission:
    mission_id = f"MSN-{uuid.uuid4().hex[:6].upper()}"
    created_at = utc_now_iso()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO missions (id, name, pond_id, waypoints_json, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                mission_id,
                data.name,
                data.pond_id,
                json.dumps([w.model_dump() for w in data.waypoints]),
                created_at,
            ),
        )
    return Mission(id=mission_id, created_at=created_at, **data.model_dump())


def delete_mission(mission_id: str) -> bool:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM missions WHERE id = ?", (mission_id,))
        return cur.rowcount > 0


def list_sessions() -> List[Session]:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM sessions ORDER BY started_at DESC").fetchall()
        return [
            Session(
                id=r["id"],
                name=r["name"],
                mode=OperatingMode(r["mode"]),
                testing_type=r["testing_type"],
                pond_id=r["pond_id"],
                status=r["status"],
                started_at=r["started_at"],
                ended_at=r["ended_at"],
            )
            for r in rows
        ]


def get_session(session_id: str) -> Optional[Session]:
    with get_conn() as conn:
        r = conn.execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
        if not r:
            return None
        return Session(
            id=r["id"],
            name=r["name"],
            mode=OperatingMode(r["mode"]),
            testing_type=r["testing_type"],
            pond_id=r["pond_id"],
            status=r["status"],
            started_at=r["started_at"],
            ended_at=r["ended_at"],
        )


def create_session(data: SessionCreate, mode: OperatingMode) -> Session:
    session_id = f"SESS-{uuid.uuid4().hex[:6].upper()}"
    started_at = utc_now_iso()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO sessions (id, name, mode, testing_type, pond_id, status, started_at, ended_at)
            VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?, NULL)
            """,
            (session_id, data.name, mode.value, data.testing_type, data.pond_id, started_at),
        )
    return Session(
        id=session_id,
        name=data.name,
        mode=mode,
        testing_type=data.testing_type,
        pond_id=data.pond_id,
        status="ACTIVE",
        started_at=started_at,
        ended_at=None,
    )


def finish_session(session_id: str) -> Optional[Session]:
    ended_at = utc_now_iso()
    with get_conn() as conn:
        conn.execute(
            "UPDATE sessions SET status = 'COMPLETED', ended_at = ? WHERE id = ?",
            (ended_at, session_id),
        )
    return get_session(session_id)


def delete_session(session_id: str) -> bool:
    with get_conn() as conn:
        conn.execute("DELETE FROM readings WHERE session_id = ?", (session_id,))
        cur = conn.execute("DELETE FROM sessions WHERE id = ?", (session_id,))
        return cur.rowcount > 0


def list_readings(
    pond_id: Optional[str] = None,
    session_id: Optional[str] = None,
    limit: int = 500,
) -> List[Reading]:
    query = "SELECT * FROM readings WHERE 1=1"
    params: List[Any] = []
    if pond_id:
        query += " AND pond_id = ?"
        params.append(pond_id)
    if session_id:
        query += " AND session_id = ?"
        params.append(session_id)
    query += " ORDER BY timestamp DESC LIMIT ?"
    params.append(limit)

    with get_conn() as conn:
        rows = conn.execute(query, params).fetchall()
        results: List[Reading] = []
        for r in rows:
            keys = r.keys()
            contribs = None
            if "wqi_contributions_json" in keys and r["wqi_contributions_json"]:
                try:
                    contribs = json.loads(r["wqi_contributions_json"])
                except Exception:
                    contribs = None
            results.append(
                Reading(
                    id=r["id"],
                    session_id=r["session_id"],
                    pond_id=r["pond_id"],
                    latitude=r["latitude"],
                    longitude=r["longitude"],
                    boat_lat=r["boat_lat"],
                    boat_lng=r["boat_lng"],
                    temperature=r["temperature"],
                    turbidity=r["turbidity"],
                    tds=r["tds"],
                    ph=r["ph"] if "ph" in keys else 7.2,
                    conductivity_us_cm=r["conductivity_us_cm"]
                    if "conductivity_us_cm" in keys
                    else round(r["tds"] / 0.65, 1),
                    wqi_score=r["wqi_score"] if "wqi_score" in keys else 25.0,
                    wqi_class=r["wqi_class"] if "wqi_class" in keys else "Good",
                    wqi_contributions=contribs,
                    status=QualityStatus(r["status"]),
                    is_simulated=bool(r["is_simulated"]),
                    turbidity_calibrated=bool(r["turbidity_calibrated"]),
                    timestamp=r["timestamp"],
                )
            )
        return results


def save_reading(reading: Reading) -> Reading:
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO readings (
                id, session_id, pond_id, latitude, longitude, boat_lat, boat_lng,
                temperature, turbidity, tds, ph, conductivity_us_cm,
                wqi_score, wqi_class, wqi_contributions_json,
                status, is_simulated, turbidity_calibrated, timestamp
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                reading.id,
                reading.session_id,
                reading.pond_id,
                reading.latitude,
                reading.longitude,
                reading.boat_lat,
                reading.boat_lng,
                reading.temperature,
                reading.turbidity,
                reading.tds,
                reading.ph,
                reading.conductivity_us_cm,
                reading.wqi_score,
                reading.wqi_class,
                json.dumps(reading.wqi_contributions) if reading.wqi_contributions else None,
                reading.status.value,
                1 if reading.is_simulated else 0,
                1 if reading.turbidity_calibrated else 0,
                reading.timestamp,
            ),
        )
    return reading


# ---------------- USERS & AUDIT LOGS ----------------
def get_user_by_username(username: str) -> Optional[Dict[str, Any]]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
        return dict(row) if row else None


def list_users() -> List[UserPublic]:
    with get_conn() as conn:
        rows = conn.execute("SELECT id, username, role, created_at FROM users ORDER BY created_at ASC").fetchall()
        return [
            UserPublic(id=r["id"], username=r["username"], role=UserRole(r["role"]), created_at=r["created_at"])
            for r in rows
        ]


def create_user(username: str, password: str, role: UserRole) -> UserPublic:
    pw_hash = bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")
    uid = f"USR-{uuid.uuid4().hex[:8].upper()}"
    now_iso = utc_now_iso()
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO users (id, username, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)",
            (uid, username, pw_hash, role.value, now_iso),
        )
    return UserPublic(id=uid, username=username, role=role, created_at=now_iso)


def delete_user(user_id: str) -> bool:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM users WHERE id = ?", (user_id,))
        return cur.rowcount > 0


def add_audit_log(
    username: str,
    role: str,
    action: str,
    entity_type: str,
    entity_id: Optional[str] = None,
    details: Optional[str] = None,
) -> AuditLogEntry:
    entry = AuditLogEntry(
        id=f"AUD-{uuid.uuid4().hex[:8].upper()}",
        username=username,
        role=role,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        details=details,
        timestamp=utc_now_iso(),
    )
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO audit_logs (id, username, role, action, entity_type, entity_id, details, timestamp)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                entry.id,
                entry.username,
                entry.role,
                entry.action,
                entry.entity_type,
                entry.entity_id,
                entry.details,
                entry.timestamp,
            ),
        )
    return entry


def list_audit_logs(limit: int = 200) -> List[AuditLogEntry]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT ?", (limit,)
        ).fetchall()
        return [
            AuditLogEntry(
                id=r["id"],
                username=r["username"],
                role=r["role"],
                action=r["action"],
                entity_type=r["entity_type"],
                entity_id=r["entity_id"],
                details=r["details"],
                timestamp=r["timestamp"],
            )
            for r in rows
        ]


# ---------------- ALERTS ----------------
def save_alert(alert: Alert) -> Alert:
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO alerts (
                id, alert_type, severity, description, reading_value, threshold_value,
                sample_id, pond_id, latitude, longitude, timestamp,
                acknowledged, acknowledged_by, acknowledged_at,
                resolved, resolved_by, resolved_at, messages_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                alert.id,
                alert.alert_type,
                alert.severity,
                alert.description,
                alert.reading_value,
                alert.threshold_value,
                alert.sample_id,
                alert.pond_id,
                alert.latitude,
                alert.longitude,
                alert.timestamp,
                1 if alert.acknowledged else 0,
                alert.acknowledged_by,
                alert.acknowledged_at,
                1 if alert.resolved else 0,
                alert.resolved_by,
                alert.resolved_at,
                json.dumps(alert.messages),
            ),
        )
    return alert


def list_alerts(
    severity: Optional[str] = None,
    resolved: Optional[bool] = None,
    limit: int = 200,
) -> List[Alert]:
    query = "SELECT * FROM alerts WHERE 1=1"
    params: List[Any] = []
    if severity:
        query += " AND severity = ?"
        params.append(severity.upper())
    if resolved is not None:
        query += " AND resolved = ?"
        params.append(1 if resolved else 0)
    query += " ORDER BY timestamp DESC LIMIT ?"
    params.append(limit)
    with get_conn() as conn:
        rows = conn.execute(query, params).fetchall()
        return [
            Alert(
                id=r["id"],
                alert_type=r["alert_type"],
                severity=r["severity"],
                description=r["description"],
                reading_value=r["reading_value"],
                threshold_value=r["threshold_value"],
                sample_id=r["sample_id"],
                pond_id=r["pond_id"],
                latitude=r["latitude"],
                longitude=r["longitude"],
                timestamp=r["timestamp"],
                acknowledged=bool(r["acknowledged"]),
                acknowledged_by=r["acknowledged_by"],
                acknowledged_at=r["acknowledged_at"],
                resolved=bool(r["resolved"]),
                resolved_by=r["resolved_by"],
                resolved_at=r["resolved_at"],
                messages=json.loads(r["messages_json"] or "{}"),
            )
            for r in rows
        ]


def acknowledge_alert(alert_id: str, username: str) -> Optional[Alert]:
    now_iso = utc_now_iso()
    with get_conn() as conn:
        cur = conn.execute(
            "UPDATE alerts SET acknowledged = 1, acknowledged_by = ?, acknowledged_at = ? WHERE id = ?",
            (username, now_iso, alert_id),
        )
        if cur.rowcount == 0:
            return None
    items = [a for a in list_alerts(limit=500) if a.id == alert_id]
    return items[0] if items else None


def resolve_alert(alert_id: str, username: str) -> Optional[Alert]:
    now_iso = utc_now_iso()
    with get_conn() as conn:
        cur = conn.execute(
            "UPDATE alerts SET resolved = 1, resolved_by = ?, resolved_at = ?, acknowledged = 1 WHERE id = ?",
            (username, now_iso, alert_id),
        )
        if cur.rowcount == 0:
            return None
    items = [a for a in list_alerts(limit=500) if a.id == alert_id]
    return items[0] if items else None


# ---------------- PH CALIBRATIONS ----------------
def save_ph_calibration(rec: PhCalibrationRecord) -> PhCalibrationRecord:
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO ph_calibrations (
                id, raw_ph4, raw_ph7, slope, offset, before_ph, after_ph, is_simulated, calibrated_by, timestamp
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                rec.id,
                rec.raw_ph4,
                rec.raw_ph7,
                rec.slope,
                rec.offset,
                rec.before_ph,
                rec.after_ph,
                1 if rec.is_simulated else 0,
                rec.calibrated_by,
                rec.timestamp,
            ),
        )
    return rec


def list_ph_calibrations(limit: int = 50) -> List[PhCalibrationRecord]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM ph_calibrations ORDER BY timestamp DESC LIMIT ?", (limit,)
        ).fetchall()
        return [
            PhCalibrationRecord(
                id=r["id"],
                raw_ph4=r["raw_ph4"],
                raw_ph7=r["raw_ph7"],
                slope=r["slope"],
                offset=r["offset"],
                before_ph=r["before_ph"],
                after_ph=r["after_ph"],
                is_simulated=bool(r["is_simulated"]),
                calibrated_by=r["calibrated_by"],
                timestamp=r["timestamp"],
            )
            for r in rows
        ]
