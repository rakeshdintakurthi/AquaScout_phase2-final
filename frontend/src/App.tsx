import { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Capacitor } from "@capacitor/core";
import { Network } from "@capacitor/network";
import { Geolocation } from "@capacitor/geolocation";
import { SplashScreen } from "@capacitor/splash-screen";
import { StatusBar, Style } from "@capacitor/status-bar";
import {
  LayoutDashboard,
  Globe,
  Gamepad2,
  Droplets,
  FlaskConical,
  History,
  FileBarChart2,
  Settings as SettingsIcon,
  WifiOff,
  Bell,
  CheckCircle2,
  Volume2,
  X,
} from "lucide-react";
import { api, getAuthToken, setAuthToken } from "./api";
import { useI18n } from "./i18n";
import { useBoat } from "./BoatContext";
import { getTtsEnabled, playAlertTone, setTtsEnabled, speakAnnouncement } from "./voice";
import { TopBar } from "./components/TopBar";
import { LoginModal } from "./components/LoginModal";
import { OnboardingTour } from "./components/OnboardingTour";
import { VoiceChatbot } from "./components/VoiceChatbot";
import { Overview } from "./components/Overview";
import { PondMap3D } from "./components/PondMap3D";
import { BoatControls } from "./components/BoatControls";
import { WaterQuality } from "./components/WaterQuality";
import { TestingCenter } from "./components/TestingCenter";
import { DataHistory } from "./components/DataHistory";
import { Reports } from "./components/Reports";
import { SettingsView } from "./components/SettingsView";
import type {
  AlertItem,
  AppSettings,
  Mission,
  NavTab,
  OperatingMode,
  Pond,
  Reading,
  Session,
  UserPublic,
  Waypoint,
} from "./types";

const FALLBACK_PONDS: Pond[] = [
  {
    id: "pond-powai",
    name: "Powai Lake Research Basin",
    center_lat: 19.1265,
    center_lng: 72.9052,
    zoom: 17,
    is_custom: false,
    boundary: [
      { lat: 19.1279, lng: 72.9035 },
      { lat: 19.1281, lng: 72.9062 },
      { lat: 19.1267, lng: 72.9073 },
      { lat: 19.1251, lng: 72.9068 },
      { lat: 19.1249, lng: 72.9041 },
      { lat: 19.1262, lng: 72.9031 },
    ],
  },
  {
    id: "pond-samarlakota",
    name: "Samarlakota Canal & Reservoir, AP",
    center_lat: 17.0532,
    center_lng: 82.1695,
    zoom: 16,
    is_custom: false,
    boundary: [
      { lat: 17.0558, lng: 82.1665 },
      { lat: 17.056, lng: 82.1725 },
      { lat: 17.051, lng: 82.1732 },
      { lat: 17.0502, lng: 82.1668 },
    ],
  },
  {
    id: "pond-kakinada",
    name: "Kakinada Harbor & Creek Basin, AP",
    center_lat: 16.9604,
    center_lng: 82.2565,
    zoom: 15,
    is_custom: false,
    boundary: [
      { lat: 16.966, lng: 82.2505 },
      { lat: 16.9665, lng: 82.263 },
      { lat: 16.955, lng: 82.264 },
      { lat: 16.9542, lng: 82.2512 },
    ],
  },
  {
    id: "pond-rajahmundry",
    name: "Rajahmundry Godavari River Basin, AP",
    center_lat: 17.0005,
    center_lng: 81.7715,
    zoom: 15,
    is_custom: false,
    boundary: [
      { lat: 17.007, lng: 81.765 },
      { lat: 17.0075, lng: 81.778 },
      { lat: 16.9945, lng: 81.779 },
      { lat: 16.9938, lng: 81.7655 },
    ],
  },
];

const DEFAULT_SETTINGS: AppSettings = {
  mode: "SIMULATION",
  active_pond_id: "pond-powai",
  thresholds: {
    temp_warning_high: 30,
    temp_critical_high: 35,
    temp_warning_low: 10,
    turbidity_warning: 15,
    turbidity_critical: 35,
    tds_warning: 400,
    tds_critical: 700,
  },
  hardware: {
    esp32_ws_url: "ws://192.168.4.1:81",
    mqtt_broker: "mqtt://localhost:1883",
    mqtt_topic_prefix: "aquascout/boat1",
    failsafe_timeout_sec: 5,
    turbidity_calibrated: false,
    temp_offset: 0,
    tds_offset: 0,
    satellite_provider: "esri",
    satellite_api_key: "",
  },
};

export function App() {
  const { t, lang } = useI18n();
  const {
    telemetry,
    wsConnected,
    sensorHistory,
    sendWsCommand,
    triggerEmergencyStop,
    clearEmergencyStop,
    setSimBoundary,
    reconnectWs,
  } = useBoat();
  const [activeTab, setActiveTab] = useState<NavTab>("overview");
  const [currentUser, setCurrentUser] = useState<UserPublic | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [ttsEnabled, setTtsState] = useState<boolean>(() => getTtsEnabled());
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [alertFilter, setAlertFilter] = useState<"ALL" | "CRITICAL" | "WARNING">("ALL");
  const [activeBannerAlert, setActiveBannerAlert] = useState<AlertItem | null>(null);
  const seenAlertIdsRef = useRef<Set<string> | null>(null);
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(
    () => localStorage.getItem("aquascout_onboarded") !== "1"
  );

  const [networkOnline, setNetworkOnline] = useState(true);
  const [ponds, setPonds] = useState<Pond[]>(FALLBACK_PONDS);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [waypoints, setWaypoints] = useState<Waypoint[]>([]);

  const refreshAlerts = useCallback(async () => {
    try {
      const list = await api.listAlerts();
      if (seenAlertIdsRef.current === null) {
        seenAlertIdsRef.current = new Set(list.map((a) => a.id));
      } else {
        const newestUnresolved = list.find(
          (a) => !a.resolved && !seenAlertIdsRef.current!.has(a.id)
        );
        list.forEach((a) => seenAlertIdsRef.current!.add(a.id));
        if (newestUnresolved) {
          setActiveBannerAlert(newestUnresolved);
          playAlertTone(newestUnresolved.severity, ttsEnabled);
          const msg = newestUnresolved.messages?.[lang] || newestUnresolved.description;
          speakAnnouncement(msg, lang, ttsEnabled);
        }
      }
      setAlerts(list);
    } catch {
      // ignore if offline
    }
  }, [lang, ttsEnabled]);

  useEffect(() => {
    if (!currentUser) return;
    const timer = window.setInterval(() => {
      refreshAlerts();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [currentUser, refreshAlerts]);

  const refreshPonds = useCallback(async () => {
    const data = await api.listPonds();
    setPonds(data);
  }, []);

  const refreshMissions = useCallback(async (pondId?: string) => {
    const data = await api.listMissions(pondId);
    setMissions(data);
  }, []);

  const refreshSessions = useCallback(async () => {
    const data = await api.listSessions();
    setSessions(data);
  }, []);

  const refreshReadings = useCallback(async () => {
    const data = await api.listReadings({ limit: 500 });
    setReadings(data);
    refreshAlerts();
  }, [refreshAlerts]);

  const refreshAll = useCallback(async () => {
    const [p, s, r, st, al] = await Promise.all([
      api.listPonds(),
      api.listSessions(),
      api.listReadings({ limit: 500 }),
      api.getSettings(),
      api.listAlerts().catch(() => [] as AlertItem[]),
    ]);
    setPonds(p);
    setSessions(s);
    setReadings(r);
    setSettings(st);
    setAlerts(al);
    const m = await api.listMissions(st.active_pond_id);
    setMissions(m);
  }, []);

  useEffect(() => {
    const tok = getAuthToken();
    if (!tok) {
      setAuthChecked(true);
    } else {
      api
        .me()
        .then((u) => setCurrentUser(u))
        .catch(() => setAuthToken(null))
        .finally(() => setAuthChecked(true));
    }
    refreshAll().catch(console.error);
  }, [refreshAll]);

  // Capacitor native initialization: StatusBar, SplashScreen, Network listener, GPS permission
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    StatusBar.setStyle({ style: Style.Light }).catch(() => {});
    SplashScreen.hide().catch(() => {});
    Geolocation.requestPermissions().catch(() => {});

    Network.getStatus()
      .then((s) => setNetworkOnline(s.connected))
      .catch(() => {});
    const listenerPromise = Network.addListener("networkStatusChange", (s) => {
      setNetworkOnline(s.connected);
    });
    return () => {
      listenerPromise.then((h) => h.remove()).catch(() => {});
    };
  }, []);

  const activePond = ponds.find((p) => p.id === settings.active_pond_id) || ponds[0] || null;

  useEffect(() => {
    if (activePond) {
      setSimBoundary(activePond.boundary, activePond.center_lat, activePond.center_lng);
    }
  }, [activePond, setSimBoundary]);

  const handleSelectPond = async (pondId: string) => {
    setSettings((prev) => ({ ...prev, active_pond_id: pondId }));
    setWaypoints([]);
    try {
      await api.selectPond(pondId);
      refreshMissions(pondId);
    } catch {
      // Offline mode: local pond selection still works via activePond
    }
  };

  const handleToggleMode = async (mode: OperatingMode) => {
    if (mode === "HARDWARE" && settings.mode !== "HARDWARE") {
      const ok = window.confirm(
        "Enable HARDWARE mode? Physical ESP32 motor commands will be enabled when connected."
      );
      if (!ok) return;
    }
    const updated = await api.updateSettings({ ...settings, mode });
    setSettings(updated);
  };

  const handleSaveSettings = async (newSettings: AppSettings) => {
    const updated = await api.updateSettings(newSettings);
    setSettings(updated);
    reconnectWs();
    refreshAll().catch(() => {});
  };

  const handleStartMissionFromMap = async () => {
    if (!activePond || waypoints.length === 0) return;
    await api.startMission(activePond.id, waypoints, 65);
    setActiveTab("controls");
  };

  const handleToggleTts = () => {
    const next = !ttsEnabled;
    setTtsState(next);
    setTtsEnabled(next);
    if (next) {
      speakAnnouncement(t("voiceAlertsLabel"), lang, true);
    }
  };

  const handleLogout = () => {
    setAuthToken(null);
    setCurrentUser(null);
  };

  const unresolvedAlerts = alerts.filter((a) => !a.resolved);
  const alertCount = unresolvedAlerts.length;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-50 text-slate-900">
      {authChecked && !currentUser && (
        <LoginModal
          onSuccess={(u) => {
            setCurrentUser(u);
            refreshAll().catch(() => {});
          }}
        />
      )}

      <OnboardingTour
        open={onboardingOpen && !!currentUser}
        onClose={() => {
          localStorage.setItem("aquascout_onboarded", "1");
          setOnboardingOpen(false);
        }}
      />

      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        telemetry={telemetry}
        wsConnected={wsConnected}
        alertCount={alertCount}
        currentUser={currentUser}
        ttsEnabled={ttsEnabled}
        onToggleTts={handleToggleTts}
        onOpenAlerts={() => {
          refreshAlerts();
          setAlertsOpen(true);
        }}
        onReplayOnboarding={() => setOnboardingOpen(true)}
        onLogout={handleLogout}
        onEmergencyStop={() => {
          speakAnnouncement(t("estop"), lang, ttsEnabled);
          triggerEmergencyStop().catch(console.error);
        }}
        onClearEstop={() => clearEmergencyStop().catch(console.error)}
        onToggleMode={handleToggleMode}
      />

      {activeBannerAlert && (
        <div
          role="alert"
          className="fixed right-4 top-16 z-50 w-96 max-w-[calc(100vw-2rem)] rounded-xl border-2 border-red-300 bg-red-600 p-3.5 text-white shadow-2xl"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 shrink-0 animate-bounce" />
              <span className="text-xs font-extrabold uppercase tracking-wide">
                {activeBannerAlert.severity} ALERT • {activeBannerAlert.alert_type}
              </span>
            </div>
            <button
              onClick={() => setActiveBannerAlert(null)}
              aria-label="Dismiss alert"
              className="rounded p-0.5 text-red-100 hover:bg-red-700 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-1.5 text-xs font-medium leading-snug text-white">
            {activeBannerAlert.messages?.[lang] || activeBannerAlert.description}
          </p>
          <div className="mt-2.5 flex items-center justify-between text-[11px]">
            <span className="font-mono text-red-100">
              {activeBannerAlert.sample_id || activeBannerAlert.id}
            </span>
            <button
              onClick={() => {
                setActiveBannerAlert(null);
                setAlertsOpen(true);
              }}
              className="rounded-md bg-white px-2.5 py-1 font-bold text-red-700 hover:bg-red-50"
            >
              View Alerts
            </button>
          </div>
        </div>
      )}

      {alertsOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs">
          <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-amber-600" />
                <h2 className="text-sm font-bold text-slate-900">{t("alertsTitle")} ({alerts.length})</h2>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => {
                    const top = alerts.find((a) => !a.resolved) || alerts[0];
                    const sev = top?.severity || "WARNING";
                    if (top) setActiveBannerAlert(top);
                    playAlertTone(sev, true);
                    if (top) {
                      speakAnnouncement(top.messages?.[lang] || top.description, lang, true);
                    }
                  }}
                  className="flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100"
                  title="Test alert sound & voice"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  Sound
                </button>
                <button
                  onClick={() => setAlertsOpen(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex gap-1.5 border-b border-slate-100 px-4 py-2 text-xs">
              {(["ALL", "CRITICAL", "WARNING"] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setAlertFilter(f)}
                  className={`rounded-md px-2.5 py-1 font-semibold ${
                    alertFilter === f ? "bg-sky-600 text-white" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto p-4">
              {alerts
                .filter((a) => alertFilter === "ALL" || a.severity === alertFilter)
                .map((a) => {
                  const localized = a.messages?.[lang] || a.description;
                  return (
                    <div
                      key={a.id}
                      className={`rounded-xl border p-3 text-xs ${
                        a.severity === "CRITICAL"
                          ? "border-red-200 bg-red-50/70"
                          : "border-amber-200 bg-amber-50/70"
                      }`}
                    >
                      <div className="flex items-center justify-between font-bold">
                        <span className={a.severity === "CRITICAL" ? "text-red-700" : "text-amber-700"}>
                          {a.severity} • {a.alert_type}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500">{a.id}</span>
                      </div>
                      <p className="mt-1 text-slate-800">{localized}</p>
                      <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500">
                        <span>{new Date(a.timestamp).toLocaleString()}</span>
                        {a.sample_id && <span className="font-mono">{a.sample_id}</span>}
                      </div>
                      <div className="mt-2 flex gap-2">
                        <button
                          onClick={() => {
                            playAlertTone(a.severity, true);
                            speakAnnouncement(localized, lang, true);
                          }}
                          className="inline-flex items-center gap-1 rounded bg-white px-2 py-1 text-[11px] font-semibold text-sky-700 ring-1 ring-sky-200 hover:bg-sky-50"
                          title="Play alert sound & voice"
                        >
                          <Volume2 className="h-3 w-3" />
                        </button>
                        {!a.acknowledged && (
                          <button
                            onClick={async () => {
                              await api.acknowledgeAlert(a.id);
                              refreshAlerts();
                            }}
                            className="rounded bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
                          >
                            {t("acknowledgeBtn")}
                          </button>
                        )}
                        {!a.resolved ? (
                          <button
                            onClick={async () => {
                              await api.resolveAlert(a.id);
                              refreshAlerts();
                            }}
                            className="rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                          >
                            {t("resolveBtn")}
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" /> Resolved
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              {alerts.length === 0 && (
                <div className="py-10 text-center text-xs text-slate-400">{t("noActiveAlerts")}</div>
              )}
            </div>
          </div>
        </div>
      )}

      {!networkOnline && (
        <div className="flex items-center justify-center gap-2 border-b border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700">
          <WifiOff className="h-3.5 w-3.5" />
          Device offline — check Wi-Fi or cellular connection.
        </div>
      )}

      <main className="flex-1 overflow-y-auto p-3 pb-16 md:p-4 md:pb-4">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
            className="h-full"
          >
            {activeTab === "overview" && (
              <Overview
                telemetry={telemetry}
                activePond={activePond}
                ponds={ponds}
                readings={readings}
                sessions={sessions}
                sensorHistory={sensorHistory}
                waypoints={waypoints}
                setWaypoints={setWaypoints}
                settings={settings}
                onSelectTab={setActiveTab}
                onSelectPond={handleSelectPond}
              />
            )}

              {activeTab === "map" && (
                <PondMap3D
                  ponds={ponds}
                  activePond={activePond}
                  telemetry={telemetry}
                  readings={readings}
                  waypoints={waypoints}
                  setWaypoints={setWaypoints}
                  missions={missions}
                  settings={settings}
                  onSelectPond={handleSelectPond}
                  onRefreshPonds={refreshPonds}
                  onRefreshMissions={() => refreshMissions(activePond?.id)}
                  onStartMission={handleStartMissionFromMap}
                  onTestAtLocation={async () => {
                    if (!activePond) return null;
                    const saved = await api.collectReading({
                      pond_id: activePond.id,
                      latitude: telemetry?.latitude ?? undefined,
                      longitude: telemetry?.longitude ?? undefined,
                    });
                    await refreshReadings();
                    return saved;
                  }}
                  sendWsCommand={sendWsCommand}
                />
              )}

              {activeTab === "controls" && (
                <BoatControls
                  telemetry={telemetry}
                  ponds={ponds}
                  activePond={activePond}
                  readings={readings}
                  waypoints={waypoints}
                  setWaypoints={setWaypoints}
                  settings={settings}
                  onSelectPond={handleSelectPond}
                  onRefreshReadings={refreshReadings}
                  sendWsCommand={sendWsCommand}
                />
              )}

              {activeTab === "water-quality" && (
                <WaterQuality
                  telemetry={telemetry}
                  sensorHistory={sensorHistory}
                  readings={readings}
                  thresholds={settings.thresholds}
                />
              )}

              {activeTab === "testing" && (
                <TestingCenter
                  activePond={activePond}
                  telemetry={telemetry}
                  waypoints={waypoints}
                  sessions={sessions}
                  readings={readings}
                  onRefreshSessions={refreshSessions}
                  onRefreshReadings={refreshReadings}
                  onGoToMap={() => setActiveTab("map")}
                />
              )}

              {activeTab === "history" && (
                <DataHistory
                  sessions={sessions}
                  readings={readings}
                  ponds={ponds}
                  onRefreshSessions={refreshSessions}
                  onRefreshReadings={refreshReadings}
                />
              )}

              {activeTab === "reports" && (
                <Reports sessions={sessions} readings={readings} ponds={ponds} />
              )}

              {activeTab === "settings" && (
                <SettingsView
                  settings={settings}
                  telemetry={telemetry}
                  currentUser={currentUser}
                  onSaveSettings={handleSaveSettings}
                  onReplayOnboarding={() => setOnboardingOpen(true)}
                  onRefreshAll={refreshAll}
                />
              )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Mobile / Tablet Bottom Navigation Bar */}
      <nav className="flex shrink-0 items-center justify-around overflow-x-auto border-t border-slate-200 bg-white px-1 py-1 md:hidden">
        {(
          [
            { id: "overview", label: t("navOverview"), icon: LayoutDashboard },
            { id: "map", label: t("navMap"), icon: Globe },
            { id: "controls", label: t("navControls"), icon: Gamepad2 },
            { id: "water-quality", label: t("navQuality"), icon: Droplets },
            { id: "testing", label: t("navTesting"), icon: FlaskConical },
            { id: "history", label: t("navHistory"), icon: History },
            { id: "reports", label: t("navReports"), icon: FileBarChart2 },
            { id: "settings", label: t("navSettings"), icon: SettingsIcon },
          ] as { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[]
        ).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`flex min-w-[54px] flex-col items-center justify-center rounded-lg px-2 py-1 text-[10px] font-medium ${
                active ? "bg-sky-50 text-sky-700" : "text-slate-500"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="mt-0.5">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {currentUser && (
        <VoiceChatbot
          telemetry={telemetry}
          activePond={activePond}
          readings={readings}
          alerts={alerts}
          activeTab={activeTab}
          ttsEnabled={ttsEnabled}
          onRefreshReadings={refreshReadings}
          onRefreshAlerts={refreshAlerts}
        />
      )}
    </div>
  );
}

export default App;
