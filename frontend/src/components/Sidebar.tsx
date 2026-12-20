import React from "react";
import { motion } from "framer-motion";
import {
  LayoutDashboard,
  Globe,
  Gamepad2,
  Droplets,
  FlaskConical,
  History,
  FileBarChart2,
  Settings,
  Anchor,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import type { NavTab } from "../types";

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  isSimulated: boolean;
}

const NAV_ITEMS: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "map", label: "Mission Map", icon: Globe },
  { id: "controls", label: "Boat Controls", icon: Gamepad2 },
  { id: "water-quality", label: "Water Quality", icon: Droplets },
  { id: "testing", label: "Testing Center", icon: FlaskConical },
  { id: "history", label: "Data History", icon: History },
  { id: "reports", label: "Reports", icon: FileBarChart2 },
  { id: "settings", label: "Settings", icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  collapsed,
  onToggleCollapse,
  isSimulated,
}) => {
  return (
    <aside
      className={`flex flex-col border-r border-white/10 bg-[#0B1B2A]/85 backdrop-blur-xl transition-all duration-200 ${
        collapsed ? "w-16" : "w-60"
      } shrink-0`}
    >
      {/* Brand */}
      <div className="flex h-16 items-center justify-between border-b border-white/10 px-3">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#25D9E8] to-[#0E7490] shadow-md shadow-[#25D9E8]/20">
            <Anchor className="h-5 w-5 text-[#07111D]" />
          </div>
          {!collapsed && (
            <div className="leading-tight">
              <div className="text-sm font-bold tracking-wider text-white">AQUASCOUT</div>
              <div className="text-[10px] font-semibold tracking-widest text-[#25D9E8]">
                3D MARINE CMD
              </div>
            </div>
          )}
        </div>
        <button
          onClick={onToggleCollapse}
          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/5 hover:text-[#25D9E8]"
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 p-2.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              title={collapsed ? item.label : undefined}
              className={`relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                active ? "text-white" : "text-slate-400 hover:bg-white/5 hover:text-slate-100"
              }`}
            >
              {active && (
                <motion.div
                  layoutId="activeNavIndicator"
                  transition={{ type: "spring", stiffness: 380, damping: 32 }}
                  className="absolute inset-0 rounded-xl border border-[#25D9E8]/35 bg-[#25D9E8]/12"
                />
              )}
              <Icon
                className={`relative z-10 h-4 w-4 shrink-0 ${
                  active ? "text-[#25D9E8]" : "text-slate-400"
                }`}
              />
              {!collapsed && <span className="relative z-10 truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      {/* Footer status */}
      {!collapsed && (
        <div className="border-t border-white/10 p-3">
          <div className="rounded-xl border border-white/10 bg-[#07111D]/70 p-2.5 text-xs">
            <div className="flex items-center justify-between text-slate-400">
              <span>Telemetry Source</span>
              <span
                className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                  isSimulated
                    ? "bg-[#F5B942]/15 text-[#F5B942] ring-1 ring-[#F5B942]/30"
                    : "bg-[#31D6A0]/15 text-[#31D6A0] ring-1 ring-[#31D6A0]/30"
                }`}
              >
                {isSimulated ? "SIMULATED" : "ESP32 LIVE"}
              </span>
            </div>
            <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
              {isSimulated
                ? "Virtual USV kinematics & simulated water sensors."
                : "Physical ESP32 telemetry & motor control link."}
            </p>
          </div>
        </div>
      )}
    </aside>
  );
};
