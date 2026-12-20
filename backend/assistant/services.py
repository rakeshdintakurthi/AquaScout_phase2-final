from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

import database as db
from models import MoveDirection, OperatingMode, Pond, Reading, ReadingCreate, TelemetryPayload, UserPublic
from wqi import detect_worst_hotspots
from assistant.intent_classifier import AssistantIntent


class SensorDataService:
    @staticmethod
    def source_label(tel: TelemetryPayload, lang: str) -> str:
        if tel.is_simulated:
            return {"en": "simulated", "te": "అనుకరణ (SIMULATED)", "hi": "सिम्युलेटेड"}[lang]
        if not tel.sensors_connected:
            return {"en": "unavailable (hardware disconnected)", "te": "అందుబాటులో లేదు (హార్డ్‌వేర్ డిస్‌కనెక్ట్)", "hi": "अनुपलब्ध (हार्डवेयर डिस्कनेक्ट)"}[lang]
        return {"en": "live hardware", "te": "లైవ్ హార్డ్‌వేర్", "hi": "लाइव हार्डवेयर"}[lang]


class WaterQualityService:
    @staticmethod
    def format_wqi(tel: TelemetryPayload, pond: Pond, lang: str) -> str:
        if not tel.sensors_connected or tel.wqi_score is None:
            return {
                "en": "WQI is currently unavailable because hardware sensors are disconnected.",
                "te": "హార్డ్‌వేర్ సెన్సార్లు డిస్‌కనెక్ట్ అయినందున WQI ప్రస్తుతం అందుబాటులో లేదు.",
                "hi": "हार्डवेयर सेंसर डिस्कनेक्ट होने के कारण WQI अभी उपलब्ध नहीं है।",
            }[lang]
        src = SensorDataService.source_label(tel, lang)
        return {
            "en": f"The current {src} Water Quality Index (WQI) at {pond.name} is {tel.wqi_score:.1f} ({tel.wqi_class}), calculated from pH ({tel.ph}), Turbidity ({tel.turbidity} NTU), TDS ({tel.tds} ppm), and Temp ({tel.temperature}°C).",
            "te": f"{pond.name} వద్ద ప్రస్తుత {src} నీటి నాణ్యత సూచిక (WQI) {tel.wqi_score:.1f} ({tel.wqi_class}). ఇది pH ({tel.ph}), మబ్బుదనం ({tel.turbidity} NTU), TDS ({tel.tds} ppm), ఉష్ణోగ్రత ({tel.temperature}°C) ఆధారంగా లెక్కించబడింది.",
            "hi": f"{pond.name} में वर्तमान {src} जल गुणवत्ता सूचकांक (WQI) {tel.wqi_score:.1f} ({tel.wqi_class}) है, जो pH ({tel.ph}), मैलापन ({tel.turbidity} NTU), TDS ({tel.tds} ppm) और तापमान ({tel.temperature}°C) से गणना किया गया है।",
        }[lang]

    @staticmethod
    def format_metric(intent: AssistantIntent, tel: TelemetryPayload, pond: Pond, lang: str) -> str:
        if not tel.sensors_connected:
            return {
                "en": "Sensor readings are unavailable because Hardware Mode is active and ESP32 sensors are disconnected.",
                "te": "హార్డ్‌వేర్ మోడ్‌లో ESP32 సెన్సార్లు డిస్‌కనెక్ట్ అయినందున రీడింగ్‌లు అందుబాటులో లేవు.",
                "hi": "हार्डवेयर मोड में ESP32 सेंसर डिस्कनेक्ट हैं, इसलिए रीडिंग उपलब्ध नहीं हैं।",
            }[lang]
        src = SensorDataService.source_label(tel, lang)
        if intent == AssistantIntent.TEMPERATURE:
            return {
                "en": f"The current {src} water temperature at {pond.name} is {tel.temperature}°C.",
                "te": f"{pond.name} వద్ద ప్రస్తుత {src} నీటి ఉష్ణోగ్రత {tel.temperature}°C.",
                "hi": f"{pond.name} में वर्तमान {src} जल तापमान {tel.temperature}°C है।",
            }[lang]
        if intent == AssistantIntent.TURBIDITY:
            return {
                "en": f"The current {src} turbidity is {tel.turbidity} NTU.",
                "te": f"ప్రస్తుత {src} నీటి మబ్బుదనం {tel.turbidity} NTU.",
                "hi": f"वर्तमान {src} मैलापन {tel.turbidity} NTU है।",
            }[lang]
        if intent == AssistantIntent.TDS:
            return {
                "en": f"The current {src} TDS is {tel.tds} ppm (Conductivity: {tel.conductivity_us_cm} µS/cm).",
                "te": f"ప్రస్తుత {src} TDS విలువ {tel.tds} ppm (కండక్టివిటీ: {tel.conductivity_us_cm} µS/cm).",
                "hi": f"वर्तमान {src} TDS मान {tel.tds} ppm (चालकता: {tel.conductivity_us_cm} µS/cm) है।",
            }[lang]
        if intent == AssistantIntent.PH_LEVEL:
            if not tel.ph_installed or tel.ph is None:
                return {
                    "en": "pH reading is unavailable because no physical pH probe is reporting in Hardware Mode.",
                    "te": "హార్డ్‌వేర్ మోడ్‌లో pH ప్రోబ్ కనెక్ట్ కాలేదు.",
                    "hi": "हार्डवेयर मोड में pH सेंसर कनेक्ट नहीं है।",
                }[lang]
            return {
                "en": f"The current {src} pH level is {tel.ph}.",
                "te": f"ప్రస్తుత {src} pH స్థాయి {tel.ph}.",
                "hi": f"वर्तमान {src} pH स्तर {tel.ph} है।",
            }[lang]
        return {
            "en": f"Current {src} water quality at {pond.name}: Temp {tel.temperature}°C, Turbidity {tel.turbidity} NTU, TDS {tel.tds} ppm, pH {tel.ph}, Status: {tel.quality_status.value}.",
            "te": f"{pond.name} వద్ద {src} నీటి నాణ్యత: ఉష్ణోగ్రత {tel.temperature}°C, మబ్బుదనం {tel.turbidity} NTU, TDS {tel.tds} ppm, pH {tel.ph}, స్థితి: {tel.quality_status.value}.",
            "hi": f"{pond.name} में {src} जल गुणवत्ता: तापमान {tel.temperature}°C, मैलापन {tel.turbidity} NTU, TDS {tel.tds} ppm, pH {tel.ph}, स्थिति: {tel.quality_status.value}।",
        }[lang]


class BoatStatusService:
    @staticmethod
    def format_battery(tel: TelemetryPayload, lang: str) -> str:
        if not tel.is_simulated and not tel.hardware_connected:
            return {
                "en": "Battery telemetry is unavailable because the ESP32 boat is disconnected.",
                "te": "ESP32 బోట్ డిస్‌కనెక్ట్ అయినందున బ్యాటరీ సమాచారం అందుబాటులో లేదు.",
                "hi": "ESP32 बोट डिस्कनेक्ट होने के कारण बैटरी जानकारी उपलब्ध नहीं है।",
            }[lang]
        low_note = " (Low battery <20%: Auto Return-to-Home active)" if tel.battery_percent < 20 else ""
        return {
            "en": f"The boat battery is at {tel.battery_percent}% ({tel.battery_voltage:.2f}V){low_note}.",
            "te": f"బోట్ బ్యాటరీ {tel.battery_percent}% ({tel.battery_voltage:.2f}V) వద్ద ఉంది{low_note}.",
            "hi": f"बोट की बैटरी {tel.battery_percent}% ({tel.battery_voltage:.2f}V) पर है{low_note}।",
        }[lang]

    @staticmethod
    def format_location(tel: TelemetryPayload, pond: Pond, lang: str) -> str:
        if not tel.gps_installed or tel.latitude is None or tel.longitude is None:
            return {
                "en": "Boat GPS location is currently unavailable (no GPS lock in Hardware Mode).",
                "te": "హార్డ్‌వేర్ మోడ్‌లో GPS లాక్ లేనందున బోట్ స్థానం అందుబాటులో లేదు.",
                "hi": "हार्डवेयर मोड में GPS लॉक न होने से बोट का स्थान उपलब्ध नहीं है।",
            }[lang]
        src = "simulated" if tel.is_simulated else "live GPS"
        return {
            "en": f"The boat is at {pond.name} ({src} coordinates: {tel.latitude:.6f}, {tel.longitude:.6f}, heading {tel.heading}°).",
            "te": f"బోట్ {pond.name} లో ఉంది ({src} కోఆర్డినేట్లు: {tel.latitude:.6f}, {tel.longitude:.6f}, దిశ {tel.heading}°).",
            "hi": f"बोट {pond.name} में है ({src} निर्देशांक: {tel.latitude:.6f}, {tel.longitude:.6f}, दिशा {tel.heading}°)।",
        }[lang]

    @staticmethod
    def format_status(tel: TelemetryPayload, pond: Pond, lang: str) -> str:
        return {
            "en": f"Boat status is {tel.boat_status.value} ({tel.movement_status}) in {tel.mode.value} mode at {pond.name}. Speed: {tel.speed_mps:.2f} m/s, Heading: {tel.heading or '--'}°, Distance travelled: {tel.distance_travelled_m:.1f} m.",
            "te": f"బోట్ స్థితి {tel.boat_status.value} ({tel.movement_status}), మోడ్ {tel.mode.value}. వేగం: {tel.speed_mps:.2f} m/s, ప్రయాణించిన దూరం: {tel.distance_travelled_m:.1f} m.",
            "hi": f"बोट की स्थिति {tel.boat_status.value} ({tel.movement_status}) है ({tel.mode.value} मोड)। गति: {tel.speed_mps:.2f} m/s, तय दूरी: {tel.distance_travelled_m:.1f} m।",
        }[lang]

    @staticmethod
    def format_mission(tel: TelemetryPayload, lang: str) -> str:
        if not tel.mission_active:
            return {
                "en": f"No autonomous mission is currently running. {len(tel.waypoints)} waypoints configured.",
                "te": f"ప్రస్తుతం స్వయంచాలక మిషన్ ఏదీ నడవడం లేదు. {len(tel.waypoints)} వేపాయింట్లు ఉన్నాయి.",
                "hi": f"अभी कोई स्वायत्त मिशन नहीं चल रहा है। {len(tel.waypoints)} वेपॉइंट सेट हैं।",
            }[lang]
        return {
            "en": f"Autonomous mission is {'PAUSED' if tel.mission_paused else 'ACTIVE'}: waypoint {tel.current_waypoint_index + 1}/{len(tel.waypoints)}, progress {tel.mission_progress_pct:.0f}%, remaining {tel.remaining_distance_m:.1f} m.",
            "te": f"స్వయంచాలక మిషన్ {'నిలిపివేయబడింది' if tel.mission_paused else 'నడుస్తోంది'}: వేపాయింట్ {tel.current_waypoint_index + 1}/{len(tel.waypoints)}, పురోగతి {tel.mission_progress_pct:.0f}%.",
            "hi": f"स्वायत्त मिशन {'रुका हुआ है' if tel.mission_paused else 'सक्रिय है'}: वेपॉइंट {tel.current_waypoint_index + 1}/{len(tel.waypoints)}, प्रगति {tel.mission_progress_pct:.0f}%।",
        }[lang]


class AlertService:
    @staticmethod
    def format_alerts(pond: Pond, lang: str) -> str:
        unresolved = db.list_alerts(resolved=False, limit=50)
        if not unresolved:
            return {
                "en": f"No active unresolved alerts are recorded for {pond.name}.",
                "te": f"{pond.name} కోసం ప్రస్తుతం సక్రియ హెచ్చరికలు ఏవీ లేవు.",
                "hi": f"{pond.name} के लिए कोई सक्रिय अलर्ट दर्ज नहीं है।",
            }[lang]
        latest = unresolved[0]
        latest_msg = latest.messages.get(lang) or latest.description
        crit = sum(1 for a in unresolved if a.severity == "CRITICAL")
        warn = len(unresolved) - crit
        return {
            "en": f"There are {len(unresolved)} active alerts ({crit} Critical, {warn} Warning). Latest: {latest_msg}",
            "te": f"{len(unresolved)} సక్రియ హెచ్చరికలు ఉన్నాయి ({crit} క్రిటికల్, {warn} వార్నింగ్). తాజాది: {latest_msg}",
            "hi": f"{len(unresolved)} सक्रिय अलर्ट हैं ({crit} गंभीर, {warn} चेतावनी)। नवीनतम: {latest_msg}",
        }[lang]


class HistoricalDataService:
    @staticmethod
    def format_history(pond: Pond, metric: Optional[str], lang: str) -> str:
        rows = db.list_readings(pond_id=pond.id, limit=50)
        if not rows:
            rows = db.list_readings(limit=50)
        if not rows:
            return {
                "en": "No historical water-quality samples are recorded in the database yet.",
                "te": "డేటాబేస్‌లో ఇంకా చారిత్రక నీటి నాణ్యత నమూనాలు లేవు.",
                "hi": "डेटाबेस में अभी कोई ऐतिहासिक जल गुणवत्ता नमूना दर्ज नहीं है।",
            }[lang]

        # rows are newest-first
        newest = rows[0]
        oldest = rows[-1]
        m = metric or "wqi"
        attr = {"temperature": "temperature", "turbidity": "turbidity", "tds": "tds", "ph": "ph", "wqi": "wqi_score"}[m]
        unit = {"temperature": "°C", "turbidity": "NTU", "tds": "ppm", "ph": "pH", "wqi": "WQI"}[m]
        vals = [float(getattr(r, attr)) for r in rows]
        avg_v = sum(vals) / len(vals)
        new_v = float(getattr(newest, attr))
        old_v = float(getattr(oldest, attr))
        delta = new_v - old_v
        trend_en = "increasing" if delta > 0.2 else "decreasing" if delta < -0.2 else "stable"
        trend_te = "పెరుగుతోంది" if delta > 0.2 else "తగ్గుతోంది" if delta < -0.2 else "స్థిరంగా ఉంది"
        trend_hi = "बढ़ रहा है" if delta > 0.2 else "कम हो रहा है" if delta < -0.2 else "स्थिर है"

        return {
            "en": f"Across {len(rows)} historical samples at {pond.name}, {m.upper()} averages {avg_v:.2f} {unit} (latest {new_v:.2f}, earlier {old_v:.2f}) — trend is {trend_en}.",
            "te": f"{pond.name} లోని {len(rows)} చారిత్రక నమూనాలలో {m.upper()} సగటు {avg_v:.2f} {unit} (తాజా {new_v:.2f}, మునుపటి {old_v:.2f}) — ధోరణి {trend_te}.",
            "hi": f"{pond.name} के {len(rows)} ऐतिहासिक नमूनों में {m.upper()} औसत {avg_v:.2f} {unit} (नवीनतम {new_v:.2f}, पुराना {old_v:.2f}) — रुझान {trend_hi}।",
        }[lang]


class MultilingualService:
    @staticmethod
    def help_text(lang: str) -> str:
        return {
            "en": "AquaScout monitors water bodies using an autonomous USV. Ask me for WQI, temperature, turbidity, TDS, pH, battery, GPS location, active alerts, historical trends, or command me to collect a sample, move, stop, or return home.",
            "te": "AquaScout స్వయంచాలక USV ద్వారా నీటి నాణ్యతను పర్యవేక్షిస్తుంది. మీరు WQI, ఉష్ణోగ్రత, మబ్బుదనం, TDS, pH, బ్యాటరీ, GPS స్థానం, హెచ్చరికలు, చరిత్ర అడగవచ్చు లేదా నమూనా సేకరించమని/బోట్ ఆపమని చెప్పవచ్చు.",
            "hi": "AquaScout स्वायत्त USV से जल निकायों की निगरानी करता है। आप मुझसे WQI, तापमान, मैलापन, TDS, pH, बैटरी, GPS स्थान, अलर्ट, इतिहास पूछ सकते हैं या नमूना लेने/बोट रोकने का आदेश दे सकते हैं।",
        }[lang]

    @staticmethod
    def unknown_text(lang: str) -> str:
        return {
            "en": "I'm not sure how to help with that request. Could you clarify what you would like AquaScout to check or do (e.g., WQI, battery, alerts, location, history, or boat control)?",
            "te": "మీరు అడిగినది స్పష్టంగా అర్థం కాలేదు. AquaScout ఏమి తనిఖీ చేయాలో లేదా చేయాలో దయచేసి స్పష్టంగా చెప్పండి (ఉదా. WQI, బ్యాటరీ, హెచ్చరికలు, స్థానం, చరిత్ర).",
            "hi": "मैं आपका प्रश्न स्पष्ट रूप से समझ नहीं पाया। कृपया बताएं कि आप AquaScout से क्या जांचना या कराना चाहते हैं (जैसे WQI, बैटरी, अलर्ट, स्थान, इतिहास, या बोट नियंत्रण)?",
        }[lang]
