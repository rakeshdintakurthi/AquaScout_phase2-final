import React from "react";
import {
  Anchor,
  Battery,
  BatteryCharging,
  Bell,
  Cpu,
  FileBarChart2,
  FlaskConical,
  Globe,
  HelpCircle,
  LogOut,
  OctagonAlert,
  Radio,
  Settings,
  ShieldAlert,
  User,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from "lucide-react";
import { LANGUAGES, useI18n, type LanguageCode } from "../i18n";
import type { NavTab, OperatingMode, TelemetryPayload, UserPublic } from "../types";

interface TopBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  telemetry: TelemetryPayload | null;
  wsConnected: boolean;
  alertCount: number;
  currentUser: UserPublic | null;
  ttsEnabled: boolean;
  onToggleTts: () => void;
  onOpenAlerts: () => void;
  onReplayOnboarding: () => void;
  onLogout: () => void;
  onEmergencyStop: () => void;
  onClearEstop: () => void;
  onToggleMode: (mode: OperatingMode) => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  telemetry,
  wsConnected,
  alertCount,
  currentUser,
  ttsEnabled,
  onToggleTts,
  onOpenAlerts,
  onReplayOnboarding,
  onLogout,
  onEmergencyStop,
  onClearEstop,
  onToggleMode,
}) => {
  const { lang, setLang, t } = useI18n();
  const mode = telemetry?.mode ?? "SIMULATION";
  const batteryPct = telemetry?.battery_percent ?? 0;
  const estopActive = telemetry?.emergency_stop_active ?? false;

  const CENTER_TABS: { id: NavTab; label: string }[] = [
    { id: "overview", label: t("navOverview") },
    { id: "map", label: t("navMap") },
    { id: "water-quality", label: t("navQuality") },
    { id: "controls", label: t("navControls") },
    { id: "history", label: t("navHistory") },
  ];

  const batteryColor =
    batteryPct > 50 ? "text-emerald-600" : batteryPct > 20 ? "text-amber-600" : "text-red-600";

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 shadow-xs">
      {/* Left: Brand with 3D Emblem */}
      <div className="flex items-center gap-2.5 shrink-0">
        <div className="btn-3d flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-b from-sky-500 to-sky-600 text-white">
          <Anchor className="h-4 w-4" />
        </div>
        <div className="leading-tight">
          <div className="text-sm font-bold tracking-wide text-slate-900">AquaScout</div>
          <div className="text-[10px] font-medium text-slate-500">{t("subtitle")}</div>
        </div>
      </div>

      {/* Center: Navigation */}
      <nav className="hidden items-center gap-1 md:flex">
        {CENTER_TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => onSelectTab(tab.id)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                active
                  ? "card-3d text-sky-700 font-semibold"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              {tab.label}
            </button>
          );
        })}

        <div className="mx-1 h-4 w-px bg-slate-200" />

        <button
          onClick={() => onSelectTab("testing")}
          title={t("navTesting")}
          className={`rounded-lg p-1.5 transition ${
            activeTab === "testing"
              ? "card-3d text-sky-700"
              : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          }`}
        >
          <FlaskConical className="h-4 w-4" />
        </button>
        <button
          onClick={() => onSelectTab("reports")}
          title={t("navReports")}
          className={`rounded-lg p-1.5 transition ${
            activeTab === "reports"
              ? "card-3d text-sky-700"
              : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          }`}
        >
          <FileBarChart2 className="h-4 w-4" />
        </button>
        <button
          onClick={() => onSelectTab("settings")}
          title={t("navSettings")}
          className={`rounded-lg p-1.5 transition ${
            activeTab === "settings"
              ? "card-3d text-sky-700"
              : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          }`}
        >
          <Settings className="h-4 w-4" />
        </button>
      </nav>

      {/* Right: Language, Status, Mode, Battery, Notifications, E-Stop, Profile */}
      <div className="flex items-center gap-1.5">
        {/* Multilingual Selector */}
        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1 text-[11px]">
          <Globe className="h-3.5 w-3.5 text-sky-600" />
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value as LanguageCode)}
            className="bg-transparent font-semibold text-slate-700 focus:outline-none"
            aria-label={t("languageLabel")}
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label} — {l.native}
              </option>
            ))}
          </select>
        </div>

        <button
          onClick={onToggleTts}
          title={t("voiceAlertsLabel")}
          aria-label={t("voiceAlertsLabel")}
          className={`rounded-lg border p-1.5 transition ${
            ttsEnabled
              ? "border-sky-200 bg-sky-50 text-sky-700"
              : "border-slate-200 bg-white text-slate-400"
          }`}
        >
          {ttsEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
        </button>

        <div
          className={`hidden items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium sm:flex ${
            wsConnected
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {wsConnected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
          <span>{wsConnected ? t("online") : t("offline")}</span>
        </div>

        <div className="recessed-3d flex items-center rounded-lg p-0.5 text-[11px]">
          <button
            onClick={() => onToggleMode("SIMULATION")}
            className={`flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
              mode === "SIMULATION"
                ? "bg-white text-amber-700 shadow-xs"
                : "text-slate-500 hover:text-slate-900"
            }`}
          >
            <Radio className="h-3 w-3" />
            SIM
          </button>
          <button
            onClick={() => onToggleMode("HARDWARE")}
            className={`flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
              mode === "HARDWARE"
                ? "bg-white text-emerald-700 shadow-xs"
                : "text-slate-500 hover:text-slate-900"
            }`}
          >
            <Cpu className="h-3 w-3" />
            HW
          </button>
        </div>

        <div className="hidden items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] lg:flex">
          {batteryPct > 85 ? (
            <BatteryCharging className={`h-3.5 w-3.5 ${batteryColor}`} />
          ) : (
            <Battery className={`h-3.5 w-3.5 ${batteryColor}`} />
          )}
          <span className={`font-mono font-semibold ${batteryColor}`}>{batteryPct}%</span>
        </div>

        <button
          onClick={onOpenAlerts}
          className="relative rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
          title={`${alertCount} alerts`}
          aria-label={t("alertsTitle")}
        >
          <Bell className="h-3.5 w-3.5" />
          {alertCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-red-600 text-[9px] font-bold text-white">
              {Math.min(9, alertCount)}
            </span>
          )}
        </button>

        <button
          onClick={onReplayOnboarding}
          title={t("replayOnboarding")}
          aria-label={t("replayOnboarding")}
          className="hidden rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 sm:block"
        >
          <HelpCircle className="h-3.5 w-3.5" />
        </button>

        {estopActive ? (
          <button
            onClick={onClearEstop}
            className="btn-3d flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-600"
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            {t("resetEstop")}
          </button>
        ) : (
          <button
            onClick={onEmergencyStop}
            className="btn-3d flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-700"
          >
            <OctagonAlert className="h-3.5 w-3.5" />
            {t("estop")}
          </button>
        )}

        {currentUser && (
          <div className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700 xl:flex">
            <User className="h-3.5 w-3.5 text-sky-600" />
            <span className="font-semibold">{currentUser.username}</span>
            <span className="rounded bg-sky-100 px-1 text-[9px] font-bold text-sky-700">
              {currentUser.role}
            </span>
            <button
              onClick={onLogout}
              title={t("signOut")}
              aria-label={t("signOut")}
              className="ml-0.5 text-slate-400 hover:text-red-600"
            >
              <LogOut className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
