from __future__ import annotations

from fastapi.testclient import TestClient

from main import app


def _login(client: TestClient) -> dict[str, str]:
    res = client.post("/api/auth/login", json={"username": "operator", "password": "Operator@123"})
    assert res.status_code == 200
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_all_15_required_questions_produce_distinct_accurate_intents():
    with TestClient(app) as client:
        headers = _login(client)
        cases = [
            ("What is the water quality index?", "WATER_QUALITY_INDEX", "WQI"),
            ("What is the current temperature?", "TEMPERATURE", "°C"),
            ("How much turbidity is detected?", "TURBIDITY", "NTU"),
            ("What is the TDS value?", "TDS", "ppm"),
            ("What is the pH level?", "PH_LEVEL", "pH"),
            ("What is my boat's battery?", "BATTERY_STATUS", "%"),
            ("Where is the boat currently located?", "BOAT_LOCATION", "coordinates"),
            ("Are there any active alerts?", "ACTIVE_ALERTS", "alert"),
            ("Show historical water-quality measurements.", "HISTORICAL_DATA", "historical"),
            ("Collect a water sample.", "COLLECT_SAMPLE", "sample"),
            ("Start autonomous monitoring.", "AUTONOMOUS_MODE", "autonomous"),
            ("Stop the boat.", "NAVIGATION_COMMAND", "stopped"),
            ("What is the boat's current speed?", "BOAT_STATUS", "m/s"),
            ("Explain what AquaScout does.", "GENERAL_HELP", "AquaScout"),
            ("What is the weather like?", "UNKNOWN_QUERY", "clarify"),
        ]

        replies = set()
        for question, expected_intent, expected_substr in cases:
            res = client.post(
                "/api/assistant/chat",
                headers=headers,
                json={"message": question, "lang": "en", "session_id": "t15"},
            )
            assert res.status_code == 200, res.text
            body = res.json()
            assert body["intent"] == expected_intent, f"{question} -> {body}"
            assert expected_substr.lower() in body["reply"].lower(), f"{question} -> {body['reply']}"
            replies.add(body["reply"])

        # All 15 questions must NOT return one generic response
        assert len(replies) == 15


def test_past_samples_not_confused_with_collect_and_followup_memory():
    with TestClient(app) as client:
        headers = _login(client)

        # "Collect samples from the past." must classify as HISTORICAL_DATA, NOT COLLECT_SAMPLE
        r_past = client.post(
            "/api/assistant/chat",
            headers=headers,
            json={"message": "Collect samples from the past.", "lang": "en", "session_id": "mem1"},
        )
        assert r_past.json()["intent"] == "HISTORICAL_DATA"
        assert r_past.json()["action_taken"] is None

        # Follow-up memory: ask temperature -> "What about yesterday?" -> "Is it increasing?"
        r1 = client.post(
            "/api/assistant/chat",
            headers=headers,
            json={"message": "What is the current temperature?", "lang": "en", "session_id": "mem2"},
        )
        assert r1.json()["intent"] == "TEMPERATURE"

        r2 = client.post(
            "/api/assistant/chat",
            headers=headers,
            json={"message": "What about yesterday?", "lang": "en", "session_id": "mem2"},
        )
        assert r2.json()["intent"] == "HISTORICAL_DATA"
        assert "TEMPERATURE" in r2.json()["reply"]

        r3 = client.post(
            "/api/assistant/chat",
            headers=headers,
            json={"message": "Is it increasing?", "lang": "en", "session_id": "mem2"},
        )
        assert r3.json()["intent"] == "HISTORICAL_DATA"
        assert "TEMPERATURE" in r3.json()["reply"]


def test_telugu_and_hindi_assistant_intents():
    with TestClient(app) as client:
        headers = _login(client)

        te_bat = client.post(
            "/api/assistant/chat",
            headers=headers,
            json={"message": "బోట్ బ్యాటరీ ఎంత ఉంది?", "lang": "te", "session_id": "te1"},
        )
        assert te_bat.status_code == 200
        assert te_bat.json()["intent"] == "BATTERY_STATUS"
        assert "బ్యాటరీ" in te_bat.json()["reply"]

        hi_bat = client.post(
            "/api/assistant/chat",
            headers=headers,
            json={"message": "बोट की बैटरी कितनी है?", "lang": "hi", "session_id": "hi1"},
        )
        assert hi_bat.status_code == 200
        assert hi_bat.json()["intent"] == "BATTERY_STATUS"
        assert "बैटरी" in hi_bat.json()["reply"]

        te_wq = client.post(
            "/api/assistant/chat",
            headers=headers,
            json={"message": "ప్రస్తుత నీటి ఉష్ణోగ్రత ఎంత?", "lang": "te", "session_id": "te1"},
        )
        assert te_wq.json()["intent"] == "TEMPERATURE"

        hi_al = client.post(
            "/api/assistant/chat",
            headers=headers,
            json={"message": "क्या कोई अलर्ट है?", "lang": "hi", "session_id": "hi1"},
        )
        assert hi_al.json()["intent"] == "ACTIVE_ALERTS"
