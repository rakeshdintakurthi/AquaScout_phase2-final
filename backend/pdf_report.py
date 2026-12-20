from __future__ import annotations

import io
from typing import List, Optional

from reportlab.graphics.shapes import Circle, Drawing, Rect, String
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from models import Alert, Pond, Reading, Session
from wqi import WQI_REFERENCE_DOC, detect_worst_hotspots


def _build_spatial_map_drawing(pond: Optional[Pond], readings: List[Reading]) -> Drawing:
    """Render a compact 2D spatial pollution heatmap & sample scatter graphic."""
    width, height = 480, 170
    d = Drawing(width, height)
    d.add(Rect(0, 0, width, height, fillColor=colors.HexColor("#f8fafc"), strokeColor=colors.HexColor("#cbd5e1"), strokeWidth=1))

    if not readings:
        d.add(String(20, 80, "No geo-tagged samples recorded for this selection.", fontSize=10, fillColor=colors.HexColor("#64748b")))
        return d

    lats = [r.latitude for r in readings]
    lngs = [r.longitude for r in readings]
    if pond and pond.boundary:
        lats.extend(pt.lat for pt in pond.boundary)
        lngs.extend(pt.lng for pt in pond.boundary)

    min_lat, max_lat = min(lats), max(lats)
    min_lng, max_lng = min(lngs), max(lngs)
    lat_span = max(0.0005, max_lat - min_lat)
    lng_span = max(0.0005, max_lng - min_lng)

    pad = 18
    for r in readings:
        x = pad + ((r.longitude - min_lng) / lng_span) * (width - 2 * pad)
        y = pad + ((r.latitude - min_lat) / lat_span) * (height - 2 * pad)
        if r.wqi_score > 75:
            col = colors.HexColor("#ef4444")
        elif r.wqi_score > 50:
            col = colors.HexColor("#f97316")
        elif r.wqi_score > 25:
            col = colors.HexColor("#eab308")
        else:
            col = colors.HexColor("#10b981")
        # Soft outer halo + solid sample dot
        d.add(Circle(x, y, 10, fillColor=col, fillOpacity=0.22, strokeWidth=0))
        d.add(Circle(x, y, 4.2, fillColor=col, strokeColor=colors.white, strokeWidth=0.8))

    d.add(String(10, height - 12, "Spatial WQI Pollution Distribution (Green <=25, Yellow <=50, Orange <=75, Red >75)", fontSize=7.5, fillColor=colors.HexColor("#334155")))
    return d


def generate_survey_pdf(
    *,
    session: Optional[Session],
    pond: Optional[Pond],
    readings: List[Reading],
    alerts: List[Alert],
) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=14 * mm,
        rightMargin=14 * mm,
        topMargin=14 * mm,
        bottomMargin=14 * mm,
    )
    styles = getSampleStyleSheet()
    story = []

    title = "AquaScout Water-Quality Survey Report"
    story.append(Paragraph(title, styles["Title"]))
    sub = (
        f"Survey: {session.name} ({session.id}) | Mode: {session.mode.value}"
        if session
        else "Combined Multi-Survey Environmental Report"
    )
    pond_label = pond.name if pond else "All Monitored Water Bodies"
    story.append(Paragraph(f"{sub} | Basin: {pond_label}", styles["Normal"]))
    story.append(Spacer(1, 6))

    # Summary KPIs
    count = len(readings)
    avg_temp = round(sum(r.temperature for r in readings) / count, 2) if count else 0.0
    avg_turb = round(sum(r.turbidity for r in readings) / count, 2) if count else 0.0
    avg_tds = round(sum(r.tds for r in readings) / count, 1) if count else 0.0
    avg_ph = round(sum(r.ph for r in readings) / count, 2) if count else 0.0
    avg_wqi = round(sum(r.wqi_score for r in readings) / count, 2) if count else 0.0

    kpi_table = Table(
        [
            ["Total Samples", "Avg Temp (°C)", "Avg Turbidity (NTU)", "Avg TDS (ppm)", "Avg pH", "Overall WQI"],
            [str(count), f"{avg_temp:.2f}", f"{avg_turb:.2f}", f"{avg_tds:.1f}", f"{avg_ph:.2f}", f"{avg_wqi:.1f}"],
        ],
        colWidths=[75, 78, 92, 80, 65, 80],
    )
    kpi_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0284c7")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                ("BACKGROUND", (0, 1), (-1, 1), colors.HexColor("#f1f5f9")),
            ]
        )
    )
    story.append(kpi_table)
    story.append(Spacer(1, 8))

    # Spatial Map / Heatmap
    story.append(Paragraph("Spatial Sample Map & WQI Pollution Heatmap", styles["Heading2"]))
    story.append(_build_spatial_map_drawing(pond, readings))
    story.append(Spacer(1, 8))

    # WQI Methodology Note
    story.append(Paragraph("WQI Methodology & Limitations", styles["Heading3"]))
    story.append(Paragraph(f"{WQI_REFERENCE_DOC['method']}: {WQI_REFERENCE_DOC['formula']}", styles["Normal"]))
    story.append(Paragraph(f"Limitations: {WQI_REFERENCE_DOC['limitations']}", styles["Normal"]))
    story.append(Spacer(1, 8))

    # Worst-20% Hotspots
    hotspots = detect_worst_hotspots([r.model_dump() for r in readings], 0.20)
    story.append(Paragraph(f"Worst-20% WQI Hotspots ({len(hotspots)} flagged)", styles["Heading2"]))
    if hotspots:
        hs_rows = [["Sample ID", "Coordinates", "WQI", "Class", "Turb (NTU)", "TDS (ppm)", "pH"]]
        for h in hotspots[:12]:
            hs_rows.append(
                [
                    h["id"],
                    f"{h['latitude']:.5f}, {h['longitude']:.5f}",
                    f"{h['wqi_score']:.1f}",
                    h["wqi_class"],
                    f"{h['turbidity']:.1f}",
                    f"{h['tds']:.0f}",
                    f"{h['ph']:.2f}",
                ]
            )
        hs_table = Table(hs_rows, colWidths=[62, 118, 45, 65, 62, 62, 45])
        hs_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#dc2626")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#e2e8f0")),
                ]
            )
        )
        story.append(hs_table)
    else:
        story.append(Paragraph("No samples available for hotspot ranking.", styles["Normal"]))
    story.append(Spacer(1, 8))

    # Alerts
    story.append(Paragraph(f"Recorded Alerts ({len(alerts)})", styles["Heading2"]))
    if alerts:
        al_rows = [["Alert ID", "Severity", "Type", "Description", "Status"]]
        for a in alerts[:12]:
            al_rows.append(
                [
                    a.id,
                    a.severity,
                    a.alert_type,
                    a.description[:60],
                    "Resolved" if a.resolved else ("Ack" if a.acknowledged else "Open"),
                ]
            )
        al_table = Table(al_rows, colWidths=[65, 58, 92, 200, 55])
        al_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#d97706")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTSIZE", (0, 0), (-1, -1), 7.5),
                    ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#e2e8f0")),
                ]
            )
        )
        story.append(al_table)
    else:
        story.append(Paragraph("No alerts recorded for this scope.", styles["Normal"]))
    story.append(Spacer(1, 8))

    # Sample Records Table
    story.append(Paragraph("Geo-Tagged Water-Quality Samples (4 Parameters + WQI)", styles["Heading2"]))
    if readings:
        s_rows = [["ID", "Lat, Lng", "Temp", "Turb", "TDS", "pH", "WQI", "Source"]]
        for r in readings[:40]:
            s_rows.append(
                [
                    r.id,
                    f"{r.latitude:.4f},{r.longitude:.4f}",
                    f"{r.temperature:.1f}",
                    f"{r.turbidity:.1f}",
                    f"{r.tds:.0f}",
                    f"{r.ph:.2f}",
                    f"{r.wqi_score:.1f}",
                    "SIM" if r.is_simulated else "HW",
                ]
            )
        s_table = Table(s_rows, colWidths=[56, 102, 42, 42, 44, 40, 48, 42])
        s_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e293b")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTSIZE", (0, 0), (-1, -1), 7.5),
                    ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
                ]
            )
        )
        story.append(s_table)

    story.append(Spacer(1, 8))
    rec = (
        "Recommendation: Immediate field verification advised at flagged worst-20% WQI hotspots."
        if avg_wqi > 50
        else "Recommendation: Water quality is within acceptable CPCB Class A/C guidelines; continue periodic USV monitoring."
    )
    story.append(Paragraph(rec, styles["Normal"]))

    doc.build(story)
    return buf.getvalue()
