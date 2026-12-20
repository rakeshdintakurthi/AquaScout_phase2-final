from __future__ import annotations

import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional, Dict, Any

from models import (
    AppSettings,
    Mission,
    MissionCreate,
    OperatingMode,
    Pond,
    PondCreate,
    QualityStatus,
    Reading,
    Session,
    SessionCreate,
    LatLng,
    Waypoint,
)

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

        # Safe schema migration for existing aquascout.db
        cols = {row["name"] for row in cur.execute("PRAGMA table_info(readings)").fetchall()}
        if "ph" not in cols:
            cur.execute("ALTER TABLE readings ADD COLUMN ph REAL NOT NULL DEFAULT 7.2")
        if "conductivity_us_cm" not in cols:
            cur.execute(
                "ALTER TABLE readings ADD COLUMN conductivity_us_cm REAL NOT NULL DEFAULT 420.0"
            )

        # Seed default ponds if empty
        count = cur.execute("SELECT COUNT(*) FROM ponds").fetchone()[0]
        if count == 0:
            for p in DEFAULT_PONDS:
                cur.execute(
                    """
                    INSERT INTO ponds (id, name, center_lat, center_lng, zoom, boundary_json, is_custom)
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
        return [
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
                ph=r["ph"] if "ph" in r.keys() else 7.2,
                conductivity_us_cm=r["conductivity_us_cm"]
                if "conductivity_us_cm" in r.keys()
                else round(r["tds"] / 0.65, 1),
                status=QualityStatus(r["status"]),
                is_simulated=bool(r["is_simulated"]),
                turbidity_calibrated=bool(r["turbidity_calibrated"]),
                timestamp=r["timestamp"],
            )
            for r in rows
        ]


def save_reading(reading: Reading) -> Reading:
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO readings (
                id, session_id, pond_id, latitude, longitude, boat_lat, boat_lng,
                temperature, turbidity, tds, ph, conductivity_us_cm, status, is_simulated, turbidity_calibrated, timestamp
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
                reading.status.value,
                1 if reading.is_simulated else 0,
                1 if reading.turbidity_calibrated else 0,
                reading.timestamp,
            ),
        )
    return reading
