from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from models import Alert, ThresholdSettings

CPCB_REFERENCE_STANDARDS: Dict[str, Any] = {
    "source": "Central Pollution Control Board (CPCB), India — Designated Best Use Class A/B/C",
    "reference_date": "2023-06",
    "official_limits": {
        "ph_min": 6.5,
        "ph_max": 8.5,
        "tds_class_a_ppm": 500.0,
        "tds_class_c_ppm": 1500.0,
        "turbidity_drinking_ntu": 5.0,
        "turbidity_surface_ntu": 25.0,
        "temp_max_c": 35.0,
        "wqi_critical": 75.0,
    },
    "note": "Official CPCB limits are documented separately from user-configurable demo alert thresholds.",
}


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _make_alert(
    alert_type: str,
    severity: str,
    en_msg: str,
    te_msg: str,
    hi_msg: str,
    reading_value: Optional[float] = None,
    threshold_value: Optional[float] = None,
    sample_id: Optional[str] = None,
    pond_id: Optional[str] = None,
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
) -> Alert:
    return Alert(
        id=f"ALT-{uuid.uuid4().hex[:8].upper()}",
        alert_type=alert_type,
        severity=severity,
        description=en_msg,
        reading_value=reading_value,
        threshold_value=threshold_value,
        sample_id=sample_id,
        pond_id=pond_id,
        latitude=latitude,
        longitude=longitude,
        timestamp=_utc_now(),
        acknowledged=False,
        resolved=False,
        messages={"en": en_msg, "te": te_msg, "hi": hi_msg},
    )


def evaluate_reading_alerts(
    *,
    sample_id: Optional[str],
    pond_id: str,
    latitude: Optional[float],
    longitude: Optional[float],
    temperature: float,
    turbidity: float,
    tds: float,
    ph: float,
    wqi_score: float,
    thresholds: ThresholdSettings,
) -> List[Alert]:
    alerts: List[Alert] = []

    if ph < thresholds.ph_min or ph > thresholds.ph_max:
        sev = "CRITICAL" if (ph < 5.8 or ph > 9.2) else "WARNING"
        alerts.append(
            _make_alert(
                "ABNORMAL_PH",
                sev,
                f"Abnormal pH {ph:.2f} outside CPCB range ({thresholds.ph_min}-{thresholds.ph_max})",
                f"అసాధారణ pH {ph:.2f} (CPCB పరిధి {thresholds.ph_min}-{thresholds.ph_max} వెలుపల)",
                f"असामान्य pH {ph:.2f} (CPCB सीमा {thresholds.ph_min}-{thresholds.ph_max} से बाहर)",
                reading_value=ph,
                threshold_value=thresholds.ph_max if ph > thresholds.ph_max else thresholds.ph_min,
                sample_id=sample_id,
                pond_id=pond_id,
                latitude=latitude,
                longitude=longitude,
            )
        )

    if tds >= thresholds.tds_warning:
        sev = "CRITICAL" if tds >= thresholds.tds_critical else "WARNING"
        th = thresholds.tds_critical if sev == "CRITICAL" else thresholds.tds_warning
        alerts.append(
            _make_alert(
                "HIGH_TDS",
                sev,
                f"High TDS {tds:.1f} ppm exceeded {th:.0f} ppm",
                f"అధిక TDS {tds:.1f} ppm ({th:.0f} ppm మించిపోయింది)",
                f"उच्च TDS {tds:.1f} ppm ({th:.0f} ppm से अधिक)",
                reading_value=tds,
                threshold_value=th,
                sample_id=sample_id,
                pond_id=pond_id,
                latitude=latitude,
                longitude=longitude,
            )
        )

    if turbidity >= thresholds.turbidity_warning:
        sev = "CRITICAL" if turbidity >= thresholds.turbidity_critical else "WARNING"
        th = thresholds.turbidity_critical if sev == "CRITICAL" else thresholds.turbidity_warning
        alerts.append(
            _make_alert(
                "HIGH_TURBIDITY",
                sev,
                f"High Turbidity {turbidity:.2f} NTU exceeded {th:.1f} NTU",
                f"అధిక మబ్బుదనం {turbidity:.2f} NTU ({th:.1f} NTU మించిపోయింది)",
                f"उच्च मैलापन {turbidity:.2f} NTU ({th:.1f} NTU से अधिक)",
                reading_value=turbidity,
                threshold_value=th,
                sample_id=sample_id,
                pond_id=pond_id,
                latitude=latitude,
                longitude=longitude,
            )
        )

    if temperature >= thresholds.temp_warning_high or temperature <= thresholds.temp_warning_low:
        sev = "CRITICAL" if temperature >= thresholds.temp_critical_high else "WARNING"
        th = (
            thresholds.temp_critical_high
            if sev == "CRITICAL"
            else (thresholds.temp_warning_low if temperature <= thresholds.temp_warning_low else thresholds.temp_warning_high)
        )
        alerts.append(
            _make_alert(
                "ABNORMAL_TEMPERATURE",
                sev,
                f"Abnormal Water Temperature {temperature:.1f}°C (threshold {th:.1f}°C)",
                f"అసాధారణ నీటి ఉష్ణోగ్రత {temperature:.1f}°C (పరిమితి {th:.1f}°C)",
                f"असामान्य जल तापमान {temperature:.1f}°C (सीमा {th:.1f}°C)",
                reading_value=temperature,
                threshold_value=th,
                sample_id=sample_id,
                pond_id=pond_id,
                latitude=latitude,
                longitude=longitude,
            )
        )

    if wqi_score >= thresholds.wqi_critical:
        alerts.append(
            _make_alert(
                "CRITICAL_WQI",
                "CRITICAL",
                f"Critical WQI {wqi_score:.1f} exceeded {thresholds.wqi_critical:.0f}",
                f"క్లిష్టమైన WQI {wqi_score:.1f} ({thresholds.wqi_critical:.0f} మించిపోయింది)",
                f"गंभीर WQI {wqi_score:.1f} ({thresholds.wqi_critical:.0f} से अधिक)",
                reading_value=wqi_score,
                threshold_value=thresholds.wqi_critical,
                sample_id=sample_id,
                pond_id=pond_id,
                latitude=latitude,
                longitude=longitude,
            )
        )

    return alerts


def create_system_alert(
    alert_type: str,
    severity: str,
    en_msg: str,
    te_msg: str,
    hi_msg: str,
    reading_value: Optional[float] = None,
    threshold_value: Optional[float] = None,
    pond_id: Optional[str] = None,
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
) -> Alert:
    return _make_alert(
        alert_type,
        severity,
        en_msg,
        te_msg,
        hi_msg,
        reading_value=reading_value,
        threshold_value=threshold_value,
        pond_id=pond_id,
        latitude=latitude,
        longitude=longitude,
    )
