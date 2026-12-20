from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

# Documented CPCB / BIS / WHO Reference Standards for Surface Water (Freshwater Class A/C)
# Source: Central Pollution Control Board (CPCB), India — Primary Water Quality Criteria (2019/2023)
# & BIS IS 10500:2012 Drinking Water / Freshwater Ecological Guidelines.
WQI_REFERENCE_DOC: Dict[str, Any] = {
    "method": "Weighted Arithmetic Water Quality Index (Brown et al., 1972 / CPCB-adapted)",
    "formula": "WQI = sum(Wi * Qi) / sum(Wi), where Qi = 100 * |Vi - Videal| / |Si - Videal|",
    "sources": [
        "CPCB Primary Water Quality Criteria for Bathing & Designated Best Use (Class A-C, 2019)",
        "BIS IS 10500:2012 Acceptable Limits for Surface/Drinking Water",
    ],
    "limitations": (
        "4-parameter USV subset (pH, Turbidity, TDS, Temperature). Dissolved Oxygen (DO), BOD, "
        "and Fecal Coliform require lab/optical probes not mounted on the base USV."
    ),
    "parameters": {
        "ph": {"ideal": 7.0, "standard": 8.5, "weight": 0.28, "unit": "pH"},
        "turbidity": {"ideal": 0.0, "standard": 10.0, "weight": 0.28, "unit": "NTU"},
        "tds": {"ideal": 0.0, "standard": 500.0, "weight": 0.24, "unit": "ppm"},
        "temperature": {"ideal": 25.0, "standard": 35.0, "weight": 0.20, "unit": "°C"},
    },
    "scale": [
        {"range": "0 - 25", "class": "Excellent", "color": "#10b981"},
        {"range": "26 - 50", "class": "Good", "color": "#22c55e"},
        {"range": "51 - 75", "class": "Poor", "color": "#eab308"},
        {"range": "76 - 100", "class": "Very Poor", "color": "#f97316"},
        {"range": "> 100", "class": "Unsuitable (Critical)", "color": "#ef4444"},
    ],
}


def classify_wqi(wqi_score: float) -> str:
    if wqi_score <= 25.0:
        return "Excellent"
    if wqi_score <= 50.0:
        return "Good"
    if wqi_score <= 75.0:
        return "Poor"
    if wqi_score <= 100.0:
        return "Very Poor"
    return "Unsuitable"


def calculate_wqi(
    temperature: Optional[float],
    turbidity: Optional[float],
    tds: Optional[float],
    ph: Optional[float] = 7.0,
) -> Dict[str, Any]:
    """Compute documented Weighted Arithmetic WQI and per-parameter contributions."""
    t_val = 25.0 if temperature is None else float(temperature)
    turb_val = 0.0 if turbidity is None else max(0.0, float(turbidity))
    tds_val = 0.0 if tds is None else max(0.0, float(tds))
    ph_val = 7.0 if ph is None else float(ph)

    # Sub-index Qi = 100 * |Vi - Videal| / |Si - Videal|, capped at 250 to prevent single-metric blowup
    q_ph = min(250.0, 100.0 * abs(ph_val - 7.0) / 1.5)
    q_turb = min(250.0, 100.0 * turb_val / 10.0)
    q_tds = min(250.0, 100.0 * tds_val / 500.0)
    q_temp = min(250.0, 100.0 * abs(t_val - 25.0) / 10.0)

    w_ph, w_turb, w_tds, w_temp = 0.28, 0.28, 0.24, 0.20
    c_ph = round(w_ph * q_ph, 2)
    c_turb = round(w_turb * q_turb, 2)
    c_tds = round(w_tds * q_tds, 2)
    c_temp = round(w_temp * q_temp, 2)

    score = round(c_ph + c_turb + c_tds + c_temp, 2)
    return {
        "wqi_score": score,
        "wqi_class": classify_wqi(score),
        "contributions": {
            "ph": c_ph,
            "turbidity": c_turb,
            "tds": c_tds,
            "temperature": c_temp,
        },
        "sub_indices": {
            "ph": round(q_ph, 1),
            "turbidity": round(q_turb, 1),
            "tds": round(q_tds, 1),
            "temperature": round(q_temp, 1),
        },
    }


def compute_ph_two_point_calibration(raw_ph4: float, raw_ph7: float) -> Tuple[float, float]:
    """Compute slope and offset from 2-point pH 4.00 and pH 7.00 buffer readings.

    Linear model: calibrated_ph = 7.0 + (raw - raw_ph7) * slope
    where slope = (7.0 - 4.0) / (raw_ph7 - raw_ph4).
    """
    denom = raw_ph7 - raw_ph4
    if abs(denom) < 0.2:
        raise ValueError("Invalid calibration buffers: raw_ph7 and raw_ph4 must differ by >= 0.2")
    slope = round(3.0 / denom, 4)
    offset = round(7.0 - raw_ph7 * slope, 4)
    return slope, offset


def apply_ph_calibration(raw_ph: float, slope: float, offset: float) -> float:
    return round(max(0.0, min(14.0, raw_ph * slope + offset)), 2)


def detect_worst_hotspots(
    readings: List[Dict[str, Any]], top_fraction: float = 0.20
) -> List[Dict[str, Any]]:
    """Return the worst top_fraction (default 20%) of geo-tagged samples by WQI score."""
    if not readings:
        return []
    count = max(1, int((len(readings) * top_fraction) + 0.9999))
    ranked = sorted(readings, key=lambda r: float(r.get("wqi_score", 0.0)), reverse=True)
    return ranked[:count]
