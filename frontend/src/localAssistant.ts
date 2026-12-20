import { computeWqiScore } from "./disturbance";
import type { LanguageCode } from "./i18n";
import type { AlertItem, Pond, Reading, TelemetryPayload } from "./types";

export interface LocalAssistantReply {
  reply: string;
  intent: string;
  dataSource: string;
}

export function buildLocalAssistantReply(
  rawText: string,
  lang: LanguageCode,
  telemetry: TelemetryPayload | null,
  activePond: Pond | null,
  readings: Reading[],
  alerts: AlertItem[]
): LocalAssistantReply {
  const t = rawText.trim().toLowerCase();
  const pondName = activePond?.name || "Powai Lake Research Basin";
  const l: "en" | "te" | "hi" = lang === "te" || lang === "hi" ? lang : "en";

  const isHist = [
    "history",
    "historical",
    "past",
    "yesterday",
    "previous",
    "trend",
    "increasing",
    "decreasing",
    "గత",
    "నిన్న",
    "చరిత్ర",
    "पिछला",
    "कल",
    "इतिहास",
  ].some((k) => t.includes(k));

  if (isHist) {
    if (readings.length === 0) {
      return {
        intent: "HISTORICAL_DATA",
        dataSource: "LOCAL",
        reply: {
          en: "No historical water-quality samples are cached locally yet.",
          te: "లోకల్‌గా ఇంకా చారిత్రక నమూనాలు లేవు.",
          hi: "स्थानीय रूप से अभी कोई ऐतिहासिक नमूना सहेजा नहीं गया है।",
        }[l],
      };
    }
    const avgWqi =
      readings.reduce((acc, r) => acc + computeWqiScore(r), 0) / readings.length;
    return {
      intent: "HISTORICAL_DATA",
      dataSource: "HISTORICAL",
      reply: {
        en: `Across ${readings.length} recorded samples at ${pondName}, average WQI is ${avgWqi.toFixed(1)} (latest Temp ${readings[0].temperature}°C, TDS ${readings[0].tds} ppm, pH ${readings[0].ph ?? 7.2}).`,
        te: `${pondName} లోని ${readings.length} చారిత్రక నమూనాలలో సగటు WQI ${avgWqi.toFixed(1)} (తాజా ఉష్ణోగ్రత ${readings[0].temperature}°C).`,
        hi: `${pondName} के ${readings.length} ऐतिहासिक नमूनों में औसत WQI ${avgWqi.toFixed(1)} है (नवीनतम तापमान ${readings[0].temperature}°C)।`,
      }[l],
    };
  }

  if (["alert", "alerts", "warning", "critical", "hotspot", "హెచ్చరిక", "अलर्ट"].some((k) => t.includes(k))) {
    const unresolved = alerts.filter((a) => !a.resolved);
    if (unresolved.length === 0) {
      return {
        intent: "ACTIVE_ALERTS",
        dataSource: "LOCAL",
        reply: {
          en: `No active unresolved alerts are recorded for ${pondName}.`,
          te: `${pondName} కోసం సక్రియ హెచ్చరికలు ఏవీ లేవు.`,
          hi: `${pondName} के लिए कोई सक्रिय अलर्ट दर्ज नहीं है।`,
        }[l],
      };
    }
    const latest = unresolved[0];
    return {
      intent: "ACTIVE_ALERTS",
      dataSource: "LOCAL",
      reply: {
        en: `There are ${unresolved.length} active alerts. Latest: ${latest.messages?.[l] || latest.description}`,
        te: `${unresolved.length} సక్రియ హెచ్చరికలు ఉన్నాయి. తాజాది: ${latest.messages?.[l] || latest.description}`,
        hi: `${unresolved.length} सक्रिय अलर्ट हैं। नवीनतम: ${latest.messages?.[l] || latest.description}`,
      }[l],
    };
  }

  if (["battery", "charge", "voltage", "బ్యాటరీ", "बैटरी"].some((k) => t.includes(k))) {
    const pct = telemetry?.battery_percent ?? 0;
    const v = telemetry?.battery_voltage ?? 0;
    return {
      intent: "BATTERY_STATUS",
      dataSource: telemetry?.is_simulated ? "SIMULATED" : "LOCAL",
      reply: {
        en: `The boat battery is at ${pct}% (${v.toFixed(2)}V).`,
        te: `బోట్ బ్యాటరీ ${pct}% (${v.toFixed(2)}V) వద్ద ఉంది.`,
        hi: `बोट की बैटरी ${pct}% (${v.toFixed(2)}V) पर है।`,
      }[l],
    };
  }

  if (["where is", "location", "gps", "coordinates", "ఎక్కడ", "స్థానం", "कहाँ", "स्थान"].some((k) => t.includes(k))) {
    if (!telemetry || telemetry.latitude === null || telemetry.longitude === null) {
      return {
        intent: "BOAT_LOCATION",
        dataSource: "UNAVAILABLE",
        reply: {
          en: "Boat GPS location is currently unavailable.",
          te: "బోట్ GPS స్థానం ప్రస్తుతం అందుబాటులో లేదు.",
          hi: "बोट का GPS स्थान अभी उपलब्ध नहीं है।",
        }[l],
      };
    }
    return {
      intent: "BOAT_LOCATION",
      dataSource: telemetry.is_simulated ? "SIMULATED" : "LOCAL",
      reply: {
        en: `The boat is at ${pondName} (coordinates: ${telemetry.latitude.toFixed(6)}, ${telemetry.longitude.toFixed(6)}, heading ${(telemetry.heading ?? 0).toFixed(0)}°).`,
        te: `బోట్ ${pondName} లో ఉంది (${telemetry.latitude.toFixed(6)}, ${telemetry.longitude.toFixed(6)}).`,
        hi: `बोट ${pondName} में है (${telemetry.latitude.toFixed(6)}, ${telemetry.longitude.toFixed(6)})।`,
      }[l],
    };
  }

  if (["wqi", "water quality index", "quality index", "సూచిక", "सूचकांक"].some((k) => t.includes(k))) {
    const temp = telemetry?.temperature ?? 25.4;
    const turb = telemetry?.turbidity ?? 9.2;
    const tds = telemetry?.tds ?? 280;
    const ph = telemetry?.ph ?? 7.3;
    const wqi =
      telemetry?.wqi_score ??
      Number(
        (
          0.28 * Math.min(250, (100 * Math.abs(ph - 7.0)) / 1.5) +
          0.28 * Math.min(250, (100 * turb) / 10.0) +
          0.24 * Math.min(250, (100 * tds) / 500.0) +
          0.2 * Math.min(250, (100 * Math.abs(temp - 25.0)) / 10.0)
        ).toFixed(1)
      );
    const wqiClass =
      telemetry?.wqi_class ||
      (wqi <= 25 ? "Excellent" : wqi <= 50 ? "Good" : wqi <= 75 ? "Poor" : wqi <= 100 ? "Very Poor" : "Unsuitable");
    return {
      intent: "WATER_QUALITY_INDEX",
      dataSource: telemetry?.is_simulated !== false ? "SIMULATED" : "HARDWARE",
      reply: {
        en: `The current simulated Water Quality Index (WQI) at ${pondName} is ${wqi.toFixed(1)} (${wqiClass}), calculated from pH (${ph}), Turbidity (${turb} NTU), TDS (${tds} ppm), and Temp (${temp}°C).`,
        te: `${pondName} వద్ద ప్రస్తుత అనుకరణ WQI ${wqi.toFixed(1)} (${wqiClass}) — pH (${ph}), మబ్బుదనం (${turb} NTU), TDS (${tds} ppm), ఉష్ణోగ్రత (${temp}°C).`,
        hi: `${pondName} में वर्तमान सिम्युलेटेड WQI ${wqi.toFixed(1)} (${wqiClass}) है — pH (${ph}), मैलापन (${turb} NTU), TDS (${tds} ppm), तापमान (${temp}°C)।`,
      }[l],
    };
  }

  if (["temperature", "temp", "ఉష్ణోగ్రత", "तापमान"].some((k) => t.includes(k))) {
    return {
      intent: "TEMPERATURE",
      dataSource: "SIMULATED",
      reply: {
        en: `The current simulated water temperature at ${pondName} is ${telemetry?.temperature ?? "--"}°C.`,
        te: `${pondName} వద్ద ప్రస్తుత నీటి ఉష్ణోగ్రత ${telemetry?.temperature ?? "--"}°C.`,
        hi: `${pondName} में वर्तमान जल तापमान ${telemetry?.temperature ?? "--"}°C है।`,
      }[l],
    };
  }

  if (["turbidity", "ntu", "మబ్బుదనం", "मैलापन"].some((k) => t.includes(k))) {
    return {
      intent: "TURBIDITY",
      dataSource: "SIMULATED",
      reply: {
        en: `The current simulated turbidity is ${telemetry?.turbidity ?? "--"} NTU.`,
        te: `ప్రస్తుత మబ్బుదనం ${telemetry?.turbidity ?? "--"} NTU.`,
        hi: `वर्तमान मैलापन ${telemetry?.turbidity ?? "--"} NTU है।`,
      }[l],
    };
  }

  if (["tds", "ppm", "టీడీఎస్", "टीडीएस"].some((k) => t.includes(k))) {
    return {
      intent: "TDS",
      dataSource: "SIMULATED",
      reply: {
        en: `The current simulated TDS is ${telemetry?.tds ?? "--"} ppm.`,
        te: `ప్రస్తుత TDS ${telemetry?.tds ?? "--"} ppm.`,
        hi: `वर्तमान TDS ${telemetry?.tds ?? "--"} ppm है।`,
      }[l],
    };
  }

  if (["ph", "పీహెచ్", "पीएच"].some((k) => t.includes(k))) {
    return {
      intent: "PH_LEVEL",
      dataSource: "SIMULATED",
      reply: {
        en: `The current simulated pH level is ${telemetry?.ph ?? "--"}.`,
        te: `ప్రస్తుత pH స్థాయి ${telemetry?.ph ?? "--"}.`,
        hi: `वर्तमान pH स्तर ${telemetry?.ph ?? "--"} है।`,
      }[l],
    };
  }

  if (["boat", "speed", "status", "heading", "బోట్", "बोट"].some((k) => t.includes(k))) {
    return {
      intent: "BOAT_STATUS",
      dataSource: "SIMULATED",
      reply: {
        en: `Boat status is ${telemetry?.boat_status ?? "IDLE"} at ${pondName}. Speed: ${(telemetry?.speed_mps ?? 0).toFixed(2)} m/s, Heading: ${(telemetry?.heading ?? 0).toFixed(0)}°.`,
        te: `బోట్ స్థితి ${telemetry?.boat_status ?? "IDLE"}. వేగం ${(telemetry?.speed_mps ?? 0).toFixed(2)} m/s.`,
        hi: `बोट की स्थिति ${telemetry?.boat_status ?? "IDLE"} है। गति ${(telemetry?.speed_mps ?? 0).toFixed(2)} m/s है।`,
      }[l],
    };
  }

  if (["help", "explain", "aquascout", "సహాయం", "मदद"].some((k) => t.includes(k))) {
    return {
      intent: "GENERAL_HELP",
      dataSource: "SYSTEM",
      reply: {
        en: "AquaScout monitors water quality using an autonomous USV. Ask me about WQI, temperature, turbidity, TDS, pH, battery, GPS location, alerts, or historical data.",
        te: "AquaScout స్వయంచాలక USV ద్వారా నీటి నాణ్యతను పర్యవేక్షిస్తుంది. WQI, ఉష్ణోగ్రత, మబ్బుదనం, TDS, pH, బ్యాటరీ, GPS, హెచ్చరికలు అడగండి.",
        hi: "AquaScout स्वायत्त USV से जल गुणवत्ता की निगरानी करता है। WQI, तापमान, मैलापन, TDS, pH, बैटरी, GPS, अलर्ट पूछें।",
      }[l],
    };
  }

  return {
    intent: "UNKNOWN_QUERY",
    dataSource: "SYSTEM",
    reply: {
      en: "Could you clarify what you would like AquaScout to check (e.g., WQI, temperature, battery, GPS location, alerts, or history)?",
      te: "మీరు AquaScout ఏమి తనిఖీ చేయాలో స్పష్టంగా చెప్పండి (ఉదా. WQI, ఉష్ణోగ్రత, బ్యాటరీ, GPS, హెచ్చరికలు).",
      hi: "कृपया स्पष्ट करें कि आप AquaScout से क्या जांचना चाहते हैं (जैसे WQI, तापमान, बैटरी, GPS, अलर्ट, या इतिहास)?",
    }[l],
  };
}
