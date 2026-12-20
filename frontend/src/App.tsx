import { useCallback, useEffect, useState } from "react";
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
} from "lucide-react";
import { api } from "./api";
import { useI18n } from "./i18n";
import { useBoat } from "./BoatContext";
import { TopBar } from "./components/TopBar";
import { Overview } from "./components/Overview";
import { PondMap3D } from "./components/PondMap3D";
import { BoatControls } from "./components/BoatControls";
import { WaterQuality } from "./components/WaterQuality";
import { TestingCenter } from "./components/TestingCenter";
import { DataHistory } from "./components/DataHistory";
import { Reports } from "./components/Reports";
import { SettingsView } from "./components/SettingsView";
import type {
  AppSettings,
  Mission,
  NavTab,
  OperatingMode,
  Pond,
  Reading,
  SensorPoint,
  Session,
  TelemetryPayload,
  Waypoint,
} from "./types";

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
  const { t } = useI18n();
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

  const [networkOnline, setNetworkOnline] = useState(true);
  const [ponds, setPonds] = useState<Pond[]>([]);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [waypoints, setWaypoints] = useState<Waypoint[]>([]);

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
  }, []);

  const refreshAll = useCallback(async () => {
    const [p, s, r, st] = await Promise.all([
      api.listPonds(),
      api.listSessions(),
      api.listReadings({ limit: 500 }),
      api.getSettings(),
    ]);
    setPonds(p);
    setSessions(s);
    setReadings(r);
    setSettings(st);
    const m = await api.listMissions(st.active_pond_id);
    setMissions(m);
  }, []);

  useEffect(() => {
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
    await api.selectPond(pondId);
    setSettings((prev) => ({ ...prev, active_pond_id: pondId }));
    setWaypoints([]);
    refreshMissions(pondId);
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

  const alertCount = readings.filter(
    (r) => r.status === "WARNING" || r.status === "CRITICAL"
  ).length;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-50 text-slate-900">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        telemetry={telemetry}
        wsConnected={wsConnected}
        alertCount={alertCount}
        onEmergencyStop={() => triggerEmergencyStop().catch(console.error)}
        onClearEstop={() => clearEmergencyStop().catch(console.error)}
        onToggleMode={handleToggleMode}
      />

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
                  onSaveSettings={handleSaveSettings}
                />
              )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Mobile / Tablet Bottom Navigation Bar */}
      <nav className="flex shrink-0 items-center justify-around overflow-x-auto border-t border-slate-200 bg-white px-1 py-1 md:hidden">
        {(
          [
            { id: "overview", label: t.navOverview, icon: LayoutDashboard },
            { id: "map", label: t.navMap, icon: Globe },
            { id: "controls", label: t.navControls, icon: Gamepad2 },
            { id: "water-quality", label: t.navQuality, icon: Droplets },
            { id: "testing", label: t.navTesting, icon: FlaskConical },
            { id: "history", label: t.navHistory, icon: History },
            { id: "reports", label: t.navReports, icon: FileBarChart2 },
            { id: "settings", label: t.navSettings, icon: SettingsIcon },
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
    </div>
  );
}

export default App;
