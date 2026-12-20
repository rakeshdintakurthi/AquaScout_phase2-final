import React, { createContext, useContext, useEffect, useState } from "react";
import i18n from "i18next";
import { initReactI18next, useTranslation } from "react-i18next";

export type LanguageCode = "en" | "hi" | "te" | "es" | "fr" | "ja";

export const LANGUAGES: { code: LanguageCode; label: string; native: string }[] = [
  { code: "en", label: "EN", native: "English" },
  { code: "hi", label: "HI", native: "हिन्दी" },
  { code: "te", label: "TE", native: "తెలుగు" },
  { code: "es", label: "ES", native: "Español" },
  { code: "fr", label: "FR", native: "Français" },
  { code: "ja", label: "JA", native: "日本語" },
];

const EN_DICT = {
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
  normal: "Normal",
  warning: "Warning",
  critical: "Critical",
  // Login & Auth (R4/R5)
  loginTitle: "AquaScout Command Sign In",
  loginSubtitle: "Role-based access for USV Operators & Administrators",
  username: "Username",
  password: "Password",
  signIn: "Sign In",
  signingIn: "Signing in...",
  signOut: "Sign Out",
  loginFailed: "Authentication failed",
  demoRolesHint: "Quick Demo Credentials:",
  // Water Quality & Calibration (R1/R2)
  wqiLabel: "Water Quality Index (WQI)",
  sensorsOnline: "Sensors Online",
  sensorsDisconnected: "Sensors Disconnected",
  simulatedWarningBanner: "SIMULATED TELEMETRY — Not certified field measurements",
  hardwareActiveBanner: "Hardware Sensors Active",
  phCalibrationTitle: "Virtual pH 4.00 / 7.00 Calibration (Simulated)",
  calibratePhBtn: "Run 2-Point Calibration",
  // Alerts & Notifications (R3/R5)
  alertsTitle: "CPCB & System Alerts",
  acknowledgeBtn: "Acknowledge",
  resolveBtn: "Resolve",
  noActiveAlerts: "No active alerts",
  voiceAlertsLabel: "Voice Alerts",
  // Reports & Comparison (R3)
  reportsTitle: "Water-Quality Mission Reports",
  exportCsv: "Export CSV",
  exportPdf: "Download PDF (<10s)",
  printPdf: "Print / PDF",
  compareSurveysTitle: "Side-by-Side Survey Comparison",
  compareBtn: "Compare",
  // Testing Center & History
  testingCenterTitle: "Water Quality Testing Center",
  startSession: "Start Test Session",
  finishSession: "Finish Session",
  collectSample: "Collect Geo-Tagged Sample",
  generateBatchBtn: "Generate Batch Samples",
  historyTitle: "Recorded Testing Sessions",
  sampleRecordsTitle: "Water-Quality Sample Records",
  // Settings
  settingsTitle: "System & Hardware Configuration",
  saveSettings: "Save Settings",
  savedMsg: "Saved!",
  replayOnboarding: "Replay Onboarding",
  auditLogsTitle: "Security Audit Logs (Admin)",
  userManagementTitle: "User Management (Admin)",
  // Onboarding (5 steps)
  stepLabel: "Step",
  prevBtn: "Back",
  nextBtn: "Next",
  finishBtn: "Get Started",
  onboardStep1Title: "Welcome to AquaScout 2.0",
  onboardStep1Body: "Operate the virtual or ESP32 USV digital twin across Powai Lake, Hussain Sagar, Kolleru Lake, or custom basins.",
  onboardStep2Title: "3D Mission Map & WQI Heatmap",
  onboardStep2Body: "Plan 4+ waypoints, inspect geo-tagged samples, view the 10+ sample WQI pollution heatmap, and inspect worst-20% hotspots.",
  onboardStep3Title: "Boat Controls & Safety",
  onboardStep3Body: "Drive continuously with WASD, D-Pad, or Joystick. Emergency Stop halts all motors immediately, and <20% battery triggers auto-return.",
  onboardStep4Title: "4-Parameter Sampling & pH Calibration",
  onboardStep4Body: "Measure Temperature, Turbidity, TDS, and pH, calibrate with pH 4.00/7.00 buffers, and monitor CPCB alerts with voice announcements.",
  onboardStep5Title: "PDF Reports & Survey Comparison",
  onboardStep5Body: "Generate ReportLab PDF survey reports in seconds, compare two surveys side-by-side, and switch between English, Telugu, and Hindi anytime.",
};

const TE_DICT: typeof EN_DICT = {
  ...EN_DICT,
  subtitle: "సముద్ర పర్యావరణ పర్యవేక్షణ",
  navOverview: "సమీక్ష",
  navMap: "మిషన్ మ్యాప్",
  navQuality: "నీటి నాణ్యత",
  navControls: "బోట్ నియంత్రణ",
  navHistory: "పరీక్ష చరిత్ర",
  navTesting: "టెస్టింగ్ సెంటర్",
  navReports: "నివేదికలు",
  navSettings: "సెట్టింగులు",
  online: "ఆన్‌లైన్",
  offline: "ఆఫ్‌లైన్",
  estop: "ఇ-స్టాప్",
  resetEstop: "రీసెట్",
  operator: "ఆపరేటర్",
  pondMapTitle: "భౌగోళిక చెరువు మ్యాప్",
  missionMapLink: "మిషన్ మ్యాప్",
  trendTitle: "చారిత్రక నీటి నాణ్యత ధోరణి",
  waterTemp: "నీటి ఉష్ణోగ్రత",
  turbidity: "మబ్బుదనం",
  tds: "టీడీఎస్ (TDS)",
  phLevel: "pH స్థాయి",
  recentRecords: "ఇటీవలి నీటి నాణ్యత పరీక్ష రికార్డులు",
  fullHistory: "పూర్తి చరిత్ర",
  sensorHealth: "సెన్సార్ ఆరోగ్యం & పరీక్ష స్థితి",
  openTestingCenter: "టెస్టింగ్ సెంటర్ తెరవండి",
  boatStationTitle: "బోట్ కంట్రోల్ స్టేషన్",
  boatStationHint: "D-Pad లేదా WASD నొక్కి ఉంచండి • Space = E-Stop",
  sampleBtn: "నమూనా",
  throttle: "థొరెటల్",
  portMotor: "ఎడమ మోటార్",
  starboardMotor: "కుడి మోటార్",
  heading: "దిశ",
  speed: "వేగం",
  travelled: "ప్రయాణించిన దూరం",
  autonomous: "స్వయంచాలక",
  start: "ప్రారంభించు",
  vesselTwinTitle: "3D USV డిజిటల్ ట్విన్",
  vesselTwinHint: "తిప్పడానికి డ్రాగ్ చేయండి • ప్రత్యక్ష దిశ & మోటార్లు",
  languageLabel: "భాష",
  simulatedBadge: "అనుకరణ (SIM)",
  normal: "సాధారణం",
  warning: "హెచ్చరిక",
  critical: "క్లిష్టమైనది",
  loginTitle: "AquaScout కమాండ్ లాగిన్",
  loginSubtitle: "USV ఆపరేటర్లు & అడ్మిన్ల కోసం సురక్షిత ప్రవేశం",
  username: "వినియోగదారు పేరు",
  password: "పాస్‌వర్డ్",
  signIn: "లాగిన్ చేయండి",
  signingIn: "లాగిన్ అవుతోంది...",
  signOut: "లాగ్ అవుట్",
  loginFailed: "లాగిన్ విఫలమైంది",
  demoRolesHint: "డెమో ఖాతాలు:",
  wqiLabel: "నీటి నాణ్యత సూచిక (WQI)",
  sensorsOnline: "సెన్సార్లు ఆన్‌లైన్‌లో ఉన్నాయి",
  sensorsDisconnected: "సెన్సార్లు డిస్‌కనెక్ట్ అయ్యాయి",
  simulatedWarningBanner: "అనుకరణ టెలిమెట్రీ — ధృవీకరించిన క్షేత్ర కొలతలు కావు",
  hardwareActiveBanner: "హార్డ్‌వేర్ సెన్సార్లు సక్రియంగా ఉన్నాయి",
  phCalibrationTitle: "వర్చువల్ pH 4.00 / 7.00 క్యాలిబ్రేషన్ (అనుకరణ)",
  calibratePhBtn: "2-పాయింట్ క్యాలిబ్రేషన్ అమలు చేయండి",
  alertsTitle: "CPCB & సిస్టమ్ హెచ్చరికలు",
  acknowledgeBtn: "నిర్ధారించు",
  resolveBtn: "పరిష్కరించు",
  noActiveAlerts: "సక్రియ హెచ్చరికలు లేవు",
  voiceAlertsLabel: "వాయిస్ హెచ్చరికలు",
  reportsTitle: "నీటి నాణ్యత మిషన్ నివేదికలు",
  exportCsv: "CSV డౌన్‌లోడ్",
  exportPdf: "PDF డౌన్‌లోడ్ (<10సె)",
  printPdf: "ప్రింట్ / PDF",
  compareSurveysTitle: "రెండు సర్వేల పోలిక",
  compareBtn: "పోల్చండి",
  testingCenterTitle: "నీటి నాణ్యత పరీక్ష కేంద్రం",
  startSession: "పరీక్ష సెషన్ ప్రారంభించు",
  finishSession: "సెషన్ ముగించు",
  collectSample: "జియో-ట్యాగ్ నమూనా సేకరించు",
  generateBatchBtn: "బ్యాచ్ నమూనాలు రూపొందించు",
  historyTitle: "నమోదైన పరీక్ష సెషన్లు",
  sampleRecordsTitle: "నీటి నాణ్యత నమూనా రికార్డులు",
  settingsTitle: "సిస్టమ్ & హార్డ్‌వేర్ కాన్ఫిగరేషన్",
  saveSettings: "సెట్టింగులు సేవ్ చేయండి",
  savedMsg: "సేవ్ అయింది!",
  replayOnboarding: "గైడ్ మళ్ళీ చూడండి",
  auditLogsTitle: "సెక్యూరిటీ ఆడిట్ లాగ్స్ (అడ్మిన్)",
  userManagementTitle: "వినియోగదారుల నిర్వహణ (అడ్మిన్)",
  stepLabel: "దశ",
  prevBtn: "వెనుకకు",
  nextBtn: "తర్వాత",
  finishBtn: "ప్రారంభించండి",
  onboardStep1Title: "AquaScout 2.0 కు స్వాగతం",
  onboardStep1Body: "పవాయి సరస్సు, హుస్సేన్ సాగర్, కొల్లేరు సరస్సు లేదా కస్టమ్ చెరువుల్లో వర్చువల్ లేదా ESP32 USV బోట్‌ను నడపండి.",
  onboardStep2Title: "3D మిషన్ మ్యాప్ & WQI హీట్‌మ్యాప్",
  onboardStep2Body: "4+ వేపాయింట్లు ప్లాన్ చేయండి, 10+ నమూనాలతో WQI హీట్‌మ్యాప్ చూడండి మరియు అత్యధిక కాలుష్య 20% హాట్‌స్పాట్‌లను గుర్తించండి.",
  onboardStep3Title: "బోట్ నియంత్రణ & భద్రత",
  onboardStep3Body: "WASD, D-Pad లేదా జాయ్‌స్టిక్‌తో నడపండి. E-STOP వెంటనే ఆపుతుంది మరియు బ్యాటరీ <20% అయితే ఆటోమేటిక్‌గా వెనక్కి వస్తుంది.",
  onboardStep4Title: "4-పారామీటర్ల నమూనాలు & pH క్యాలిబ్రేషన్",
  onboardStep4Body: "ఉష్ణోగ్రత, మబ్బుదనం, TDS, pH కొలవండి, pH 4.00/7.00 క్యాలిబ్రేషన్ చేయండి మరియు తెలుగు వాయిస్ హెచ్చరికలు వినండి.",
  onboardStep5Title: "PDF నివేదికలు & సర్వే పోలిక",
  onboardStep5Body: "సెకన్లలో PDF నివేదికలు డౌన్‌లోడ్ చేయండి, రెండు సర్వేలను పోల్చండి మరియు ఎప్పుడైనా తెలుగు, హిందీ, ఇంగ్లీష్ భాషలు మార్చుకోండి.",
};

const HI_DICT: typeof EN_DICT = {
  ...EN_DICT,
  subtitle: "समुद्री पर्यावरण निगरानी",
  navOverview: "अवलोकन",
  navMap: "मिशन मैप",
  navQuality: "जल गुणवत्ता",
  navControls: "बोट नियंत्रण",
  navHistory: "परीक्षण इतिहास",
  navTesting: "परीक्षण केंद्र",
  navReports: "रिपोर्ट",
  navSettings: "सेटिंग्स",
  online: "ऑनलाइन",
  offline: "ऑफ़लाइन",
  estop: "ई-स्टॉप",
  resetEstop: "रीसेट",
  operator: "ऑपरेटर",
  pondMapTitle: "भौगोलिक तालाब मानचित्र",
  missionMapLink: "मिशन मैप",
  trendTitle: "ऐतिहासिक जल गुणवत्ता प्रवृत्ति",
  waterTemp: "जल तापमान",
  turbidity: "मैलापन",
  tds: "टीडीएस (TDS)",
  phLevel: "pH स्तर",
  recentRecords: "हाल के जल गुणवत्ता परीक्षण रिकॉर्ड",
  fullHistory: "पूरा इतिहास",
  sensorHealth: "सेंसर स्वास्थ्य और परीक्षण स्थिति",
  openTestingCenter: "परीक्षण केंद्र खोलें",
  boatStationTitle: "बोट नियंत्रण स्टेशन",
  boatStationHint: "D-Pad या WASD दबाए रखें • Space = E-Stop",
  sampleBtn: "नमूना",
  throttle: "थ्रॉटल",
  portMotor: "बायां मोटर",
  starboardMotor: "दायां मोटर",
  heading: "दिशा",
  speed: "गति",
  travelled: "तय दूरी",
  autonomous: "स्वायत्त",
  start: "शुरू करें",
  vesselTwinTitle: "3D USV डिजिटल ट्विन",
  vesselTwinHint: "घुमाने के लिए खींचें • लाइव दिशा व थ्रस्टर",
  languageLabel: "भाषा",
  simulatedBadge: "सिम्युलेटेड",
  normal: "सामान्य",
  warning: "चेतावनी",
  critical: "गंभीर",
  loginTitle: "AquaScout कमांड लॉगिन",
  loginSubtitle: "USV ऑपरेटर और एडमिन के लिए सुरक्षित लॉगिन",
  username: "उपयोगकर्ता नाम",
  password: "पासवर्ड",
  signIn: "साइन इन करें",
  signingIn: "साइन इन हो रहा है...",
  signOut: "साइन आउट",
  loginFailed: "प्रमाणीकरण विफल",
  demoRolesHint: "डेमो लॉगिन:",
  wqiLabel: "जल गुणवत्ता सूचकांक (WQI)",
  sensorsOnline: "सेंसर ऑनलाइन",
  sensorsDisconnected: "सेंसर डिस्कनेक्ट",
  simulatedWarningBanner: "सिम्युलेटेड टेलीमेट्री — प्रमाणित फील्ड माप नहीं",
  hardwareActiveBanner: "हार्डवेयर सेंसर सक्रिय",
  phCalibrationTitle: "वर्चुअल pH 4.00 / 7.00 कैलिब्रेशन (सिम्युलेटेड)",
  calibratePhBtn: "2-पॉइंट कैलिब्रेशन चलाएं",
  alertsTitle: "CPCB और सिस्टम अलर्ट",
  acknowledgeBtn: "स्वीकार करें",
  resolveBtn: "हल करें",
  noActiveAlerts: "कोई सक्रिय अलर्ट नहीं",
  voiceAlertsLabel: "वॉइस अलर्ट",
  reportsTitle: "जल गुणवत्ता मिशन रिपोर्ट",
  exportCsv: "CSV निर्यात",
  exportPdf: "PDF डाउनलोड (<10s)",
  printPdf: "प्रिंट / PDF",
  compareSurveysTitle: "दो सर्वेक्षणों की तुलना",
  compareBtn: "तुलना करें",
  testingCenterTitle: "जल गुणवत्ता परीक्षण केंद्र",
  startSession: "परीक्षण सत्र शुरू करें",
  finishSession: "सत्र समाप्त करें",
  collectSample: "जियो-टैग नमूना लें",
  generateBatchBtn: "बैच नमूने बनाएं",
  historyTitle: "रिकॉर्ड किए गए परीक्षण सत्र",
  sampleRecordsTitle: "जल गुणवत्ता नमूना रिकॉर्ड",
  settingsTitle: "सिस्टम और हार्डवेयर कॉन्फ़िगरेशन",
  saveSettings: "सेटिंग्स सहेजें",
  savedMsg: "सहेजा गया!",
  replayOnboarding: "ऑनबोर्डिंग फिर देखें",
  auditLogsTitle: "सुरक्षा ऑडिट लॉग (एडमिन)",
  userManagementTitle: "उपयोगकर्ता प्रबंधन (एडमिन)",
  stepLabel: "चरण",
  prevBtn: "पिछला",
  nextBtn: "अगला",
  finishBtn: "शुरू करें",
  onboardStep1Title: "AquaScout 2.0 में आपका स्वागत है",
  onboardStep1Body: "पवई झील, हुसैन सागर, कोल्लेरू झील या कस्टम जल निकाय पर वर्चुअल या ESP32 USV संचालित करें।",
  onboardStep2Title: "3D मिशन मैप और WQI हीटमैप",
  onboardStep2Body: "4+ वेपॉइंट सेट करें, 10+ नमूनों से WQI प्रदूषण हीटमैप देखें और सबसे प्रदूषित 20% हॉटस्पॉट पहचानें।",
  onboardStep3Title: "बोट नियंत्रण और सुरक्षा",
  onboardStep3Body: "WASD, D-Pad या जॉयस्टिक से चलाएं। E-STOP तुरंत रोकता है और <20% बैटरी पर ऑटो-रिटर्न सक्रिय होता है।",
  onboardStep4Title: "4-पैरामीटर सैंपलिंग और pH कैलिब्रेशन",
  onboardStep4Body: "तापमान, मैलापन, TDS और pH मापें, pH 4.00/7.00 बफर से कैलिब्रेट करें और हिंदी वॉइस अलर्ट सुनें।",
  onboardStep5Title: "PDF रिपोर्ट और सर्वे तुलना",
  onboardStep5Body: "सेकंडों में PDF रिपोर्ट डाउनलोड करें, दो सर्वेक्षणों की तुलना करें और अंग्रेजी, तेलुगु व हिंदी में स्विच करें।",
};

const LANG_KEY = "aquascout_lang";

function getInitialLang(): LanguageCode {
  const saved = localStorage.getItem(LANG_KEY);
  if (saved && ["en", "hi", "te", "es", "fr", "ja"].includes(saved)) {
    return saved as LanguageCode;
  }
  return "en";
}

if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    resources: {
      en: { translation: EN_DICT },
      te: { translation: TE_DICT },
      hi: { translation: HI_DICT },
      es: { translation: EN_DICT },
      fr: { translation: EN_DICT },
      ja: { translation: EN_DICT },
    },
    lng: getInitialLang(),
    fallbackLng: "en",
    interpolation: { escapeValue: false },
  });
}

export type TranslationKey = keyof typeof EN_DICT;

interface I18nContextValue {
  lang: LanguageCode;
  setLang: (code: LanguageCode) => void;
  t: (key: TranslationKey) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t: i18nT } = useTranslation();
  const [lang, setLangState] = useState<LanguageCode>(getInitialLang);

  const setLang = (code: LanguageCode) => {
    setLangState(code);
    localStorage.setItem(LANG_KEY, code);
    i18n.changeLanguage(code);
  };

  useEffect(() => {
    if (i18n.language !== lang) {
      i18n.changeLanguage(lang);
    }
  }, [lang]);

  const t = (key: TranslationKey): string => i18nT(key);

  return <I18nContext.Provider value={{ lang, setLang, t }}>{children}</I18nContext.Provider>;
};

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside I18nProvider");
  return ctx;
}
