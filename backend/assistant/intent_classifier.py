from __future__ import annotations

from enum import Enum
from typing import Optional, Tuple


class AssistantIntent(str, Enum):
    WATER_QUALITY = "WATER_QUALITY"
    WATER_QUALITY_INDEX = "WATER_QUALITY_INDEX"
    TEMPERATURE = "TEMPERATURE"
    TURBIDITY = "TURBIDITY"
    TDS = "TDS"
    PH_LEVEL = "PH_LEVEL"
    BOAT_STATUS = "BOAT_STATUS"
    BOAT_LOCATION = "BOAT_LOCATION"
    BATTERY_STATUS = "BATTERY_STATUS"
    ACTIVE_ALERTS = "ACTIVE_ALERTS"
    HISTORICAL_DATA = "HISTORICAL_DATA"
    COLLECT_SAMPLE = "COLLECT_SAMPLE"
    MISSION_STATUS = "MISSION_STATUS"
    AUTONOMOUS_MODE = "AUTONOMOUS_MODE"
    NAVIGATION_COMMAND = "NAVIGATION_COMMAND"
    GENERAL_HELP = "GENERAL_HELP"
    UNKNOWN_QUERY = "UNKNOWN_QUERY"


HISTORICAL_KEYWORDS = (
    "history",
    "historical",
    "past",
    "yesterday",
    "previous",
    "earlier",
    "trend",
    "increasing",
    "decreasing",
    "changing",
    "last week",
    "records",
    "గత",
    "నిన్న",
    "చరిత్ర",
    "పెరుగుతోందా",
    "తగ్గుతోందా",
    "पिछला",
    "पिछले",
    "कल",
    "इतिहास",
    "बढ़ रहा",
    "कम हो रहा",
    "पुराने",
)

METRIC_KEYWORDS = {
    "temperature": ("temperature", "temp", "heat", "warm", "ఉష్ణోగ్రత", "వేడి", "तापमान"),
    "turbidity": ("turbidity", "clarity", "murky", "ntu", "మబ్బుదనం", "మసక", "मैलापन", "धुंधलापन"),
    "tds": ("tds", "dissolved solids", "conductivity", "ppm", "టీడీఎస్", "टीडीएस"),
    "ph": ("ph", "acid", "alkaline", "పీహెచ్", "पीएच"),
    "wqi": ("wqi", "water quality index", "quality index", "సూచిక", "सूचकांक"),
}


class IntentClassifier:
    """Multilingual (EN/TE/HI) intent & metric classifier for AquaScout Voice Assistant."""

    @staticmethod
    def extract_metric(text: str) -> Optional[str]:
        t = text.lower()
        for metric, kws in METRIC_KEYWORDS.items():
            for kw in kws:
                if kw in t:
                    return metric
        return None

    @staticmethod
    def classify(
        raw_text: str,
        last_metric: Optional[str] = None,
        last_intent: Optional[str] = None,
    ) -> Tuple[AssistantIntent, Optional[str]]:
        t = raw_text.strip().lower()
        metric = IntentClassifier.extract_metric(t)

        # 1. Historical / Trend queries (must run BEFORE collect_sample so "samples from the past" -> HISTORICAL_DATA)
        if any(k in t for k in HISTORICAL_KEYWORDS):
            return AssistantIntent.HISTORICAL_DATA, metric or last_metric

        # Follow-up short queries ("what about yesterday?", "how about now?", "is it high?")
        if len(t.split()) <= 5 and any(k in t for k in ("what about", "how about", "and now", "trend")):
            if last_metric or last_intent:
                return AssistantIntent.HISTORICAL_DATA, metric or last_metric

        # 2. Emergency / Navigation commands
        if any(
            k in t
            for k in (
                "emergency",
                "e-stop",
                "estop",
                "return home",
                "go home",
                "rth",
                "forward",
                "reverse",
                "backward",
                "turn left",
                "turn right",
                "stop the boat",
                "stop boat",
                "halt",
                "ముందుకు",
                "వెనక్కి",
                "ఆపు",
                "హోమ్",
                "అత్యవసర",
                "आगे",
                "पीछे",
                "रोको",
                "घर",
                "वापस",
                "आपातकाल",
            )
        ) or t in ("stop", "left", "right", "forward", "reverse"):
            return AssistantIntent.NAVIGATION_COMMAND, None

        # 3. Autonomous Mode / Start Autonomous Monitoring
        if any(
            k in t
            for k in (
                "start autonomous",
                "autonomous mode",
                "autonomous monitoring",
                "auto mode",
                "start mission",
                "స్వయంచాలక",
                "మిషన్ ప్రారంభించు",
                "स्वायत्त",
                "मिशन शुरू",
            )
        ):
            return AssistantIntent.AUTONOMOUS_MODE, None

        # 4. Mission Status
        if any(k in t for k in ("mission", "waypoint", "waypoints", "progress", "మిషన్", "వేపాయింట్", "मिशन", "वेपॉइंट")):
            return AssistantIntent.MISSION_STATUS, None

        # 5. Collect Sample
        if any(
            k in t
            for k in (
                "collect",
                "take sample",
                "take a sample",
                "collect a water sample",
                "new sample",
                "test water",
                "నమూనా సేకరించు",
                "శాంపిల్",
                "नमूना लें",
                "नमूना इकट्ठा",
            )
        ):
            return AssistantIntent.COLLECT_SAMPLE, None

        # 6. Active Alerts & Hotspots
        if any(k in t for k in ("alert", "alerts", "warning", "critical", "hotspot", "హెచ్చరిక", "अलर्ट", "चेतावनी")):
            return AssistantIntent.ACTIVE_ALERTS, None

        # 7. Battery Status
        if any(k in t for k in ("battery", "charge", "power", "voltage", "బ్యాటరీ", "చార్జ్", "बैटरी", "चार्ज")):
            return AssistantIntent.BATTERY_STATUS, None

        # 8. Boat Location
        if any(
            k in t
            for k in (
                "where is",
                "location",
                "gps",
                "coordinates",
                "position",
                "ఎక్కడ",
                "స్థానం",
                "జీపీఎస్",
                "कहाँ",
                "स्थान",
                "जीपीएस",
            )
        ):
            return AssistantIntent.BOAT_LOCATION, None

        # 9. Boat Status / Speed / Heading
        if any(k in t for k in ("boat", "speed", "heading", "motor", "status", "బోట్", "వేగం", "స్థితి", "बोट", "गति", "स्थिति")):
            return AssistantIntent.BOAT_STATUS, None

        # 10. Specific Water Quality Parameters & WQI
        if any(k in t for k in ("wqi", "water quality index", "quality index", "సూచిక", "सूचकांक")):
            return AssistantIntent.WATER_QUALITY_INDEX, "wqi"
        if metric == "temperature":
            return AssistantIntent.TEMPERATURE, "temperature"
        if metric == "turbidity":
            return AssistantIntent.TURBIDITY, "turbidity"
        if metric == "tds":
            return AssistantIntent.TDS, "tds"
        if metric == "ph":
            return AssistantIntent.PH_LEVEL, "ph"
        if any(k in t for k in ("water quality", "water", "sensors", "నీటి నాణ్యత", "నీరు", "जल गुणवत्ता", "पानी")):
            return AssistantIntent.WATER_QUALITY, "wqi"

        # 11. General Help / What does AquaScout do
        if any(
            k in t
            for k in (
                "what does aquascout",
                "what is aquascout",
                "explain",
                "help",
                "commands",
                "capabilities",
                "what can you do",
                "సహాయం",
                "ఏమి చేయగలవు",
                "मदद",
                "क्या कर सकते",
            )
        ):
            return AssistantIntent.GENERAL_HELP, None

        # 12. Unknown / Out-of-domain
        return AssistantIntent.UNKNOWN_QUERY, None
