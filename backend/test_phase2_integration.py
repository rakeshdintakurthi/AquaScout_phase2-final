from __future__ import annotations

import time
from fastapi.testclient import TestClient

import database as db
from main import app, simulator
from models import LatLng
from wqi import calculate_wqi, compute_ph_two_point_calibration, detect_worst_hotspots


def _get_token(client: TestClient, username: str, password: str) -> str:
    res = client.post("/api/auth/login", json={"username": username, "password": password})
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


def test_wqi_calculation_and_hotspots():
    res = calculate_wqi(temperature=25.0, turbidity=2.0, tds=150.0, ph=7.0)
    assert res["wqi_score"] < 25.0
    assert res["wqi_class"] == "Excellent"
    assert set(res["contributions"].keys()) == {"ph", "turbidity", "tds", "temperature"}

    bad = calculate_wqi(temperature=35.0, turbidity=35.0, tds=800.0, ph=9.0)
    assert bad["wqi_score"] > 75.0

    ranked = detect_worst_hotspots(
        [{"id": f"S{i}", "wqi_score": float(i * 10)} for i in range(1, 11)],
        top_fraction=0.20,
    )
    assert len(ranked) == 2
    assert [r["id"] for r in ranked] == ["S10", "S9"]


def test_ph_two_point_calibration():
    slope, offset = compute_ph_two_point_calibration(4.2, 7.2)
    assert abs(slope - 1.0) < 0.01
    assert abs(offset - (-0.2)) < 0.01


def test_auth_rbac_and_audit_logs():
    with TestClient(app) as client:
        # Unauthenticated request must return 401
        r_unauth = client.post("/api/control/emergency-stop")
        assert r_unauth.status_code == 401

        op_token = _get_token(client, "operator", "Operator@123")
        op_headers = {"Authorization": f"Bearer {op_token}"}

        # Operator cannot access Admin endpoints -> 403
        assert client.get("/api/users", headers=op_headers).status_code == 403
        assert client.get("/api/audit-logs", headers=op_headers).status_code == 403

        admin_token = _get_token(client, "admin", "Admin@123")
        admin_headers = {"Authorization": f"Bearer {admin_token}"}
        assert client.get("/api/users", headers=admin_headers).status_code == 200
        logs = client.get("/api/audit-logs", headers=admin_headers)
        assert logs.status_code == 200
        assert any(item["action"] == "LOGIN" for item in logs.json())


def test_full_end_to_end_survey_pdf_compare_and_low_battery():
    with TestClient(app) as client:
        op_token = _get_token(client, "operator", "Operator@123")
        headers = {"Authorization": f"Bearer {op_token}"}

        # 1. Select Powai Lake scenario
        r_scen = client.post(
            "/api/simulation/scenario",
            headers=headers,
            json={"pond_id": "pond-powai", "seed": 42, "pollution_level": "high", "battery_percent": 90},
        )
        assert r_scen.status_code == 200

        # 2. Start mission with 4 waypoints inside Powai Lake
        wps = [
            {"id": "W1", "lat": 19.1270, "lng": 72.9045, "label": "WP1", "order": 0},
            {"id": "W2", "lat": 19.1271, "lng": 72.9056, "label": "WP2", "order": 1},
            {"id": "W3", "lat": 19.1258, "lng": 72.9059, "label": "WP3", "order": 2},
            {"id": "W4", "lat": 19.1257, "lng": 72.9044, "label": "WP4", "order": 3},
        ]
        assert client.post("/api/mission/start", headers=headers, json={"pond_id": "pond-powai", "waypoints": wps, "speed": 65}).status_code == 200

        # 3. Create two sessions & generate 10 samples in session A, 10 in session B
        s1 = client.post("/api/sessions", headers=headers, json={"name": "E2E Survey A", "testing_type": "autonomous", "pond_id": "pond-powai"}).json()
        s2 = client.post("/api/sessions", headers=headers, json={"name": "E2E Survey B", "testing_type": "manual", "pond_id": "pond-powai"}).json()

        b1 = client.post("/api/readings/batch", headers=headers, json={"pond_id": "pond-powai", "session_id": s1["id"], "count": 10, "seed": 11, "pollution_level": "moderate"})
        assert b1.status_code == 200
        assert len(b1.json()) == 10

        b2 = client.post("/api/readings/batch", headers=headers, json={"pond_id": "pond-powai", "session_id": s2["id"], "count": 10, "seed": 22, "pollution_level": "high"})
        assert b2.status_code == 200

        # 4. Verify heatmap & worst-20% hotspots
        hm = client.get("/api/heatmap", params={"pond_id": "pond-powai", "session_id": s1["id"]})
        assert hm.status_code == 200
        hm_data = hm.json()
        assert hm_data["min_samples_met"] is True
        assert len(hm_data["worst_20pct_hotspots"]) == 2

        # 5. Verify pH 4/7 calibration
        cal = client.post("/api/calibration/ph", headers=headers, json={"raw_ph4": 4.2, "raw_ph7": 7.2})
        assert cal.status_code == 200

        # 6. Verify PDF generation < 10s
        t0 = time.monotonic()
        pdf_res = client.get(f"/api/export/session/{s1['id']}/pdf", headers=headers)
        elapsed = time.monotonic() - t0
        assert pdf_res.status_code == 200
        assert elapsed < 10.0
        assert pdf_res.content[:4] == b"%PDF"

        # 7. Verify survey comparison
        cmp_res = client.get("/api/reports/compare", params={"session_a": s1["id"], "session_b": s2["id"]})
        assert cmp_res.status_code == 200
        assert "deltas" in cmp_res.json()

        # 8. Simulate battery < 20% -> automatic return-to-home
        simulator.set_battery_percent(18)
        pond = db.get_pond("pond-powai")
        assert pond is not None
        simulator.step(0.1, pond.boundary, db.get_settings().thresholds)
        assert simulator.returning_home is True
        assert simulator.low_battery_rth_triggered is True

        # 9. Verify Voice Assistant & Chatbot endpoint
        chat_wq = client.post("/api/assistant/chat", headers=headers, json={"message": "water quality index", "lang": "en"})
        assert chat_wq.status_code == 200
        assert "WQI" in chat_wq.json()["reply"]

        chat_cmd = client.post("/api/assistant/chat", headers=headers, json={"message": "collect sample", "lang": "te"})
        assert chat_cmd.status_code == 200
        assert chat_cmd.json()["action_taken"] == "COLLECT_SAMPLE"
