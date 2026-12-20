import React, { createContext, useContext, useState } from "react";

export type LanguageCode = "en" | "hi" | "te" | "es" | "fr" | "ja";

export const LANGUAGES: { code: LanguageCode; label: string; native: string }[] = [
  { code: "en", label: "EN", native: "English" },
  { code: "hi", label: "HI", native: "हिन्दी" },
  { code: "te", label: "TE", native: "తెలుగు" },
  { code: "es", label: "ES", native: "Español" },
  { code: "fr", label: "FR", native: "Français" },
  { code: "ja", label: "JA", native: "日本語" },
];

type TranslationDict = {
  subtitle: string;
  navOverview: string;
  navMap: string;
  navQuality: string;
  navControls: string;
  navHistory: string;
  navTesting: string;
  navReports: string;
  navSettings: string;
  online: string;
  offline: string;
  estop: string;
  resetEstop: string;
  operator: string;
  pondMapTitle: string;
  missionMapLink: string;
  trendTitle: string;
  waterTemp: string;
  turbidity: string;
  tds: string;
  phLevel: string;
  recentRecords: string;
  fullHistory: string;
  sensorHealth: string;
  openTestingCenter: string;
  boatStationTitle: string;
  boatStationHint: string;
  sampleBtn: string;
  throttle: string;
  portMotor: string;
  starboardMotor: string;
  heading: string;
  speed: string;
  travelled: string;
  autonomous: string;
  start: string;
  vesselTwinTitle: string;
  vesselTwinHint: string;
  languageLabel: string;
  simulatedBadge: string;
  normal: string;
  warning: string;
  critical: string;
};

const TRANSLATIONS: Record<LanguageCode, TranslationDict> = {
  en: {
    subtitle: "Marine Environmental Monitoring",
    navOverview: "Overview",
    navMap: "Mission Map",
    navQuality: "Water Quality",
    navControls: "Boat Controls",
    navHistory: "Testing History",
    navTesting: "Testing Center",
    navReports: "Reports",
    navSettings: "Settings",
    online: "ONLINE",
    offline: "OFFLINE",
    estop: "E-STOP",
    resetEstop: "RESET",
    operator: "Operator",
    pondMapTitle: "Geographical Pond Map",
    missionMapLink: "Mission Map",
    trendTitle: "Historical Water Quality Trend",
    waterTemp: "Water Temp",
    turbidity: "Turbidity",
    tds: "TDS",
    phLevel: "pH Level",
    recentRecords: "Recent Water-Quality Testing Records",
    fullHistory: "Full History",
    sensorHealth: "Sensor Health & Testing Status",
    openTestingCenter: "Open Testing Center",
    boatStationTitle: "BOAT CONTROL STATION",
    boatStationHint: "Hold D-Pad or WASD • Space = E-Stop",
    sampleBtn: "Sample",
    throttle: "Throttle",
    portMotor: "Port Motor",
    starboardMotor: "Starboard Motor",
    heading: "Heading",
    speed: "Speed",
    travelled: "Travelled",
    autonomous: "Autonomous",
    start: "Start",
    vesselTwinTitle: "3D USV Digital Twin",
    vesselTwinHint: "Drag to orbit • Live heading & thrusters",
    languageLabel: "Language",
    simulatedBadge: "SIMULATED",
    normal: "NORMAL",
    warning: "WARNING",
    critical: "CRITICAL",
  },
  hi: {
    subtitle: "समुद्री पर्यावरण निगरानी",
    navOverview: "अवलोकन",
    navMap: "मिशन मैप",
    navQuality: "जल गुणवत्ता",
    navControls: "नाव नियंत्रण",
    navHistory: "परीक्षण इतिहास",
    navTesting: "परीक्षण केंद्र",
    navReports: "रिपोर्ट्स",
    navSettings: "सेटिंग्स",
    online: "ऑनलाइन",
    offline: "ऑफ़लाइन",
    estop: "आपात रोक",
    resetEstop: "रीसेट",
    operator: "ऑपरेटर",
    pondMapTitle: "भौगोलिक तालाब मानचित्र",
    missionMapLink: "मिशन मैप",
    trendTitle: "ऐतिहासिक जल गुणवत्ता रुझान",
    waterTemp: "जल तापमान",
    turbidity: "गंदलापन",
    tds: "टीडीएस (TDS)",
    phLevel: "पीएच स्तर",
    recentRecords: "हालिया जल गुणवत्ता परीक्षण रिकॉर्ड",
    fullHistory: "पूरा इतिहास",
    sensorHealth: "सेंसर स्वास्थ्य और परीक्षण स्थिति",
    openTestingCenter: "परीक्षण केंद्र खोलें",
    boatStationTitle: "नाव नियंत्रण केंद्र",
    boatStationHint: "D-Pad या WASD दबाए रखें • Space = E-Stop",
    sampleBtn: "नमूना लें",
    throttle: "थ्रॉटल",
    portMotor: "बायाँ मोटर",
    starboardMotor: "दायाँ मोटर",
    heading: "दिशा",
    speed: "गति",
    travelled: "तय दूरी",
    autonomous: "स्वायत्त मिशन",
    start: "शुरू करें",
    vesselTwinTitle: "3D डिजिटल ट्विन नाव",
    vesselTwinHint: "घुमाने के लिए खींचें • लाइव थ्रस्टर्स",
    languageLabel: "भाषा",
    simulatedBadge: "सिम्युलेटेड",
    normal: "सामान्य",
    warning: "चेतावनी",
    critical: "गंभीर",
  },
  te: {
    subtitle: "సముద్ర పర్యావరణ పర్యవేక్షణ",
    navOverview: "అవలోకనం",
    navMap: "మిషన్ మ్యాప్",
    navQuality: "నీటి నాణ్యత",
    navControls: "పడవ నియంత్రణ",
    navHistory: "పరీక్ష చరిత్ర",
    navTesting: "పరీక్షా కేంద్రం",
    navReports: "నివేదికలు",
    navSettings: "సెట్టింగ్‌లు",
    online: "ఆన్‌లైన్",
    offline: "ఆఫ్‌లైన్",
    estop: "అత్యవసర ఆపు",
    resetEstop: "రీసెట్",
    operator: "ఆపరేటర్",
    pondMapTitle: "భౌగోళిక చెరువు మ్యాప్",
    missionMapLink: "మిషన్ మ్యాప్",
    trendTitle: "చారిత్రక నీటి నాణ్యత ధోరణి",
    waterTemp: "నీటి ఉష్ణోగ్రత",
    turbidity: "మసకదనం (Turbidity)",
    tds: "టీడీఎస్ (TDS)",
    phLevel: "pH స్థాయి",
    recentRecords: "ఇటీవలి నీటి నాణ్యత పరీక్ష రికార్డులు",
    fullHistory: "పూర్తి చరిత్ర",
    sensorHealth: "సెన్సార్ ఆరోగ్యం & పరీక్ష స్థితి",
    openTestingCenter: "పరీక్షా కేంద్రాన్ని తెరవండి",
    boatStationTitle: "పడవ నియంత్రణ కేంద్రం",
    boatStationHint: "D-Pad లేదా WASD నొక్కి ఉంచండి • Space = ఆపు",
    sampleBtn: "నమూనా",
    throttle: "థ్రాటిల్",
    portMotor: "ఎడమ మోటార్",
    starboardMotor: "కుడి మోటార్",
    heading: "దిశ",
    speed: "వేగం",
    travelled: "ప్రయాణించిన దూరం",
    autonomous: "స్వయంప్రతిపత్తి",
    start: "ప్రారంభించు",
    vesselTwinTitle: "3D USV డిజిటల్ ట్విన్",
    vesselTwinHint: "తిప్పడానికి లాగండి • లైవ్ థ్రస్టర్లు",
    languageLabel: "భాష",
    simulatedBadge: "సిమ్యులేటెడ్",
    normal: "సాధారణ",
    warning: "హెచ్చరిక",
    critical: "క్లిష్టమైన",
  },
  es: {
    subtitle: "Monitoreo Ambiental Marino",
    navOverview: "Resumen",
    navMap: "Mapa Misión",
    navQuality: "Calidad Agua",
    navControls: "Controles",
    navHistory: "Historial",
    navTesting: "Centro Pruebas",
    navReports: "Reportes",
    navSettings: "Ajustes",
    online: "EN LÍNEA",
    offline: "DESCONECTADO",
    estop: "PARO E.",
    resetEstop: "REINICIAR",
    operator: "Operador",
    pondMapTitle: "Mapa Geográfico del Estanque",
    missionMapLink: "Mapa Misión",
    trendTitle: "Tendencia Histórica de Calidad",
    waterTemp: "Temp. Agua",
    turbidity: "Turbidez",
    tds: "TDS",
    phLevel: "Nivel pH",
    recentRecords: "Registros Recientes de Pruebas",
    fullHistory: "Historial Completo",
    sensorHealth: "Salud de Sensores y Pruebas",
    openTestingCenter: "Abrir Centro de Pruebas",
    boatStationTitle: "ESTACIÓN DE CONTROL",
    boatStationHint: "Mantener D-Pad o WASD • Space = Paro",
    sampleBtn: "Muestra",
    throttle: "Acelerador",
    portMotor: "Motor Babor",
    starboardMotor: "Motor Estribor",
    heading: "Rumbo",
    speed: "Velocidad",
    travelled: "Distancia",
    autonomous: "Autónomo",
    start: "Iniciar",
    vesselTwinTitle: "Gemelo Digital USV 3D",
    vesselTwinHint: "Arrastra para rotar • Propulsores en vivo",
    languageLabel: "Idioma",
    simulatedBadge: "SIMULADO",
    normal: "NORMAL",
    warning: "ADVERTENCIA",
    critical: "CRÍTICO",
  },
  fr: {
    subtitle: "Surveillance Environnementale Marine",
    navOverview: "Aperçu",
    navMap: "Carte Mission",
    navQuality: "Qualité Eau",
    navControls: "Commandes",
    navHistory: "Historique",
    navTesting: "Centre Tests",
    navReports: "Rapports",
    navSettings: "Paramètres",
    online: "EN LIGNE",
    offline: "HORS LIGNE",
    estop: "ARRÊT U.",
    resetEstop: "RÉINIT.",
    operator: "Opérateur",
    pondMapTitle: "Carte Géographique du Bassin",
    missionMapLink: "Carte Mission",
    trendTitle: "Tendance Historique de Qualité",
    waterTemp: "Temp. Eau",
    turbidity: "Turbidité",
    tds: "TDS",
    phLevel: "Niveau pH",
    recentRecords: "Analyses Récentes de Qualité",
    fullHistory: "Tout l'Historique",
    sensorHealth: "État des Capteurs & Tests",
    openTestingCenter: "Ouvrir Centre de Tests",
    boatStationTitle: "POSTE DE PILOTAGE",
    boatStationHint: "Maintenir D-Pad ou WASD • Espace = Arrêt",
    sampleBtn: "Échantillon",
    throttle: "Gaz",
    portMotor: "Moteur Bâbord",
    starboardMotor: "Moteur Tribord",
    heading: "Cap",
    speed: "Vitesse",
    travelled: "Distance",
    autonomous: "Autonome",
    start: "Démarrer",
    vesselTwinTitle: "Jumeau Numérique USV 3D",
    vesselTwinHint: "Glisser pour pivoter • Propulseurs",
    languageLabel: "Langue",
    simulatedBadge: "SIMULÉ",
    normal: "NORMAL",
    warning: "ALERTE",
    critical: "CRITIQUE",
  },
  ja: {
    subtitle: "海洋環境モニタリング",
    navOverview: "概要",
    navMap: "ミッションマップ",
    navQuality: "水質データ",
    navControls: "ボート操縦",
    navHistory: "測定履歴",
    navTesting: "検査センター",
    navReports: "レポート",
    navSettings: "設定",
    online: "オンライン",
    offline: "オフライン",
    estop: "緊急停止",
    resetEstop: "解除",
    operator: "オペレーター",
    pondMapTitle: "池の地理マップ",
    missionMapLink: "ミッションマップ",
    trendTitle: "水質推移トレンド",
    waterTemp: "水温",
    turbidity: "濁度",
    tds: "TDS",
    phLevel: "pH値",
    recentRecords: "最新の水質検査記録",
    fullHistory: "すべての履歴",
    sensorHealth: "センサー状態・検査ステータス",
    openTestingCenter: "検査センターを開く",
    boatStationTitle: "ボート操縦ステーション",
    boatStationHint: "DパッドまたはWASD長押し • Space = 緊急停止",
    sampleBtn: "採水",
    throttle: "スロットル",
    portMotor: "左舷モーター",
    starboardMotor: "右舷モーター",
    heading: "方位",
    speed: "速度",
    travelled: "移動距離",
    autonomous: "自律航行",
    start: "開始",
    vesselTwinTitle: "3D USV デジタルツイン",
    vesselTwinHint: "ドラッグで回転 • リアルタイム推力",
    languageLabel: "言語",
    simulatedBadge: "シミュレーション",
    normal: "正常",
    warning: "警告",
    critical: "危険",
  },
};

interface I18nContextValue {
  lang: LanguageCode;
  setLang: (code: LanguageCode) => void;
  t: TranslationDict;
}

const I18nContext = createContext<I18nContextValue>({
  lang: "en",
  setLang: () => {},
  t: TRANSLATIONS.en,
});

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<LanguageCode>(() => {
    const saved = localStorage.getItem("aquascout_lang") as LanguageCode | null;
    return saved && TRANSLATIONS[saved] ? saved : "en";
  });

  const setLang = (code: LanguageCode) => {
    setLangState(code);
    localStorage.setItem("aquascout_lang", code);
  };

  return (
    <I18nContext.Provider value={{ lang, setLang, t: TRANSLATIONS[lang] }}>
      {children}
    </I18nContext.Provider>
  );
};

export function useI18n() {
  return useContext(I18nContext);
}
