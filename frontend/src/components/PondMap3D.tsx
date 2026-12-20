import React, { useEffect, useMemo, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import type { StyleSpecification } from "maplibre-gl";
import { motion, AnimatePresence } from "framer-motion";
import {
  MapPin,
  Trash2,
  ArrowUp,
  ArrowDown,
  Play,
  Save,
  Pentagon,
  X,
  Check,
  AlertTriangle,
  Navigation,
  FolderOpen,
  Thermometer,
  Droplets,
  Waves,
  Search,
  Layers,
  Compass,
  Maximize2,
  Minimize2,
  RotateCcw,
  Flame,
  Edit3,
  Clock,
  Pause,
  XOctagon,
  Home,
} from "lucide-react";
import { api, distanceMeters, isPointInPolygon } from "../api";
import { createBoat3DLayer } from "./Boat3DLayer";
import { JoystickControl } from "./JoystickControl";
import { useBoat } from "../BoatContext";
import {
  computeDisturbanceScore,
  computeWqiScore,
  getWorst20PercentIds,
  DISTURBANCE_COLORS,
  type DisturbanceSeverity,
} from "../disturbance";
import type {
  AppSettings,
  LatLng,
  Mission,
  Pond,
  QualityStatus,
  Reading,
  TelemetryPayload,
  Waypoint,
} from "../types";

interface PondMap3DProps {
  ponds: Pond[];
  activePond: Pond | null;
  telemetry: TelemetryPayload | null;
  readings: Reading[];
  waypoints: Waypoint[];
  setWaypoints: React.Dispatch<React.SetStateAction<Waypoint[]>>;
  missions: Mission[];
  settings: AppSettings;
  onSelectPond: (pondId: string) => void;
  onRefreshPonds: () => void;
  onRefreshMissions: () => void;
  onStartMission: () => void;
  onTestAtLocation?: () => Promise<Reading | null>;
  sendWsCommand?: (payload: Record<string, unknown>) => void;
  compact?: boolean;
}

const QUALITY_COLORS: Record<QualityStatus, string> = {
  NORMAL: "#31D6A0",
  WARNING: "#F5B942",
  CRITICAL: "#FF5364",
};

function getBasemapTiles(
  basemap: "satellite" | "street",
  provider?: string,
  apiKey?: string
): { tiles: string[]; attribution: string } {
  if (basemap === "street") {
    return {
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      attribution: "&copy; OpenStreetMap contributors",
    };
  }
  if (provider === "maptiler" && apiKey) {
    return {
      tiles: [`https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.jpg?key=${apiKey}`],
      attribution: "&copy; MapTiler &copy; OpenStreetMap",
    };
  }
  if (provider === "mapbox" && apiKey) {
    return {
      tiles: [
        `https://api.mapbox.com/v4/mapbox.satellite/{z}/{x}/{y}@2x.jpg90?access_token=${apiKey}`,
      ],
      attribution: "&copy; Mapbox &copy; Maxar",
    };
  }
  return {
    tiles: [
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    ],
    attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics",
  };
}

function buildMapStyle(
  basemap: "satellite" | "street",
  provider?: string,
  apiKey?: string
): StyleSpecification {
  const { tiles, attribution } = getBasemapTiles(basemap, provider, apiKey);
  return {
    version: 8,
    sources: {
      basemap: {
        type: "raster",
        tiles,
        tileSize: 256,
        maxzoom: 19,
        attribution,
      },
      "terrain-dem": {
        type: "raster-dem",
        tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
        encoding: "terrarium",
        tileSize: 256,
        maxzoom: 15,
      },
    },
    layers: [
      {
        id: "basemap-layer",
        type: "raster",
        source: "basemap",
        paint:
          basemap === "satellite"
            ? {
                "raster-brightness-min": 0.08,
                "raster-contrast": 0.14,
                "raster-saturation": 0.16,
              }
            : {},
      },
    ],
  };
}

export const PondMap3D: React.FC<PondMap3DProps> = ({
  ponds,
  activePond,
  telemetry,
  readings,
  waypoints,
  setWaypoints,
  missions,
  settings,
  onSelectPond,
  onRefreshPonds,
  onRefreshMissions,
  onStartMission,
  onTestAtLocation,
  sendWsCommand,
  compact = false,
}) => {
  const { liveBoatRef } = useBoat();
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const mapLoadedRef = useRef(false);

  const wpMarkersRef = useRef<maplibregl.Marker[]>([]);
  const readingMarkersRef = useRef<maplibregl.Marker[]>([]);
  const boundaryEditMarkersRef = useRef<maplibregl.Marker[]>([]);
  const homeMarkerRef = useRef<maplibregl.Marker | null>(null);
  const boatMarkerRef = useRef<maplibregl.Marker | null>(null);
  const boatElRef = useRef<HTMLDivElement | null>(null);

  // View & layer controls
  type CameraMode = "satellite" | "3d" | "follow" | "chase" | "free";
  const [basemap, setBasemap] = useState<"satellite" | "street">("satellite");
  const [cameraMode, setCameraMode] = useState<CameraMode>("follow");
  const [tilesLoading, setTilesLoading] = useState(true);
  const [tileFallbackNotice, setTileFallbackNotice] = useState<string | null>(null);
  const [is3D, setIs3D] = useState(true);
  const [webgl3DOk, setWebgl3DOk] = useState(true);
  const [terrainEnabled, setTerrainEnabled] = useState(true);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [showTrail, setShowTrail] = useState(true);
  const [showWaypoints, setShowWaypoints] = useState(true);
  const [showSensors, setShowSensors] = useState(true);
  const [followBoat, setFollowBoat] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Filters (Disturbance Severity + Time + Metric)
  const [severityFilter, setSeverityFilter] = useState<"ALL" | DisturbanceSeverity>("ALL");
  const [timeFilter, setTimeFilter] = useState<"ALL" | "1H" | "24H">("ALL");
  const [metricFocus, setMetricFocus] = useState<"ALL" | "TEMP" | "TURBIDITY" | "TDS">("ALL");

  // Interactions
  const [hoveredReading, setHoveredReading] = useState<{
    reading: Reading;
    x: number;
    y: number;
  } | null>(null);
  const [selectedReading, setSelectedReading] = useState<Reading | null>(null);
  const [boundaryWarning, setBoundaryWarning] = useState<string | null>(null);

  // Pond search / custom coords
  const [searchQuery, setSearchQuery] = useState("");
  const [coordInput, setCoordInput] = useState("");
  const [searching, setSearching] = useState(false);

  // Draw / Edit boundary
  const [drawingBoundary, setDrawingBoundary] = useState(false);
  const [editingBoundary, setEditingBoundary] = useState(false);
  const [draftPoints, setDraftPoints] = useState<LatLng[]>([]);
  const [newPondName, setNewPondName] = useState("");

  // Save mission
  const [missionName, setMissionName] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Refs for click handler
  const drawingRef = useRef(drawingBoundary);
  drawingRef.current = drawingBoundary;
  const editingRef = useRef(editingBoundary);
  editingRef.current = editingBoundary;
  const activePondRef = useRef(activePond);
  activePondRef.current = activePond;
  const followBoatRef = useRef(followBoat);
  followBoatRef.current = followBoat;
  const cameraModeRef = useRef<CameraMode>(cameraMode);
  cameraModeRef.current = cameraMode;
  const smoothBoatRef = useRef<{ lng: number; lat: number; heading: number; init: boolean }>({
    lng: activePond?.center_lng ?? 72.9052,
    lat: activePond?.center_lat ?? 19.1265,
    heading: 0,
    init: false,
  });

  const scoredReadings = useMemo(() => {
    const now = Date.now();
    return readings
      .filter((r) => {
        if (activePond && r.pond_id !== activePond.id) return false;
        if (timeFilter === "1H" && now - new Date(r.timestamp).getTime() > 3600_000) return false;
        if (timeFilter === "24H" && now - new Date(r.timestamp).getTime() > 86400_000) return false;
        if (metricFocus === "TEMP" && r.temperature < settings.thresholds.temp_warning_high)
          return false;
        if (metricFocus === "TURBIDITY" && r.turbidity < settings.thresholds.turbidity_warning)
          return false;
        if (metricFocus === "TDS" && r.tds < settings.thresholds.tds_warning) return false;
        return true;
      })
      .map((r) => ({
        reading: r,
        disturbance: computeDisturbanceScore(r, settings.thresholds, readings),
      }))
      .filter((item) => severityFilter === "ALL" || item.disturbance.severity === severityFilter);
  }, [readings, activePond, timeFilter, severityFilter, metricFocus, settings.thresholds]);

  const filteredReadings = useMemo(() => scoredReadings.map((s) => s.reading), [scoredReadings]);

  const worst20Ids = useMemo(
    () => getWorst20PercentIds(scoredReadings.map((s) => s.reading)),
    [scoredReadings]
  );

  const topHotspot = useMemo(() => {
    if (scoredReadings.length === 0) return null;
    return [...scoredReadings].sort((a, b) => computeWqiScore(b.reading) - computeWqiScore(a.reading))[0];
  }, [scoredReadings]);

  const routeDistanceM = useMemo(() => {
    if (waypoints.length < 2) return 0;
    let total = 0;
    for (let i = 0; i < waypoints.length - 1; i++) {
      total += distanceMeters(
        waypoints[i].lat,
        waypoints[i].lng,
        waypoints[i + 1].lat,
        waypoints[i + 1].lng
      );
    }
    return total;
  }, [waypoints]);

  const estSpeedMps = Math.max(0.5, ((telemetry?.speed_setting ?? 60) / 100) * 3.2);
  const estDurationSec = Math.round(routeDistanceM / estSpeedMps);

  // Sync GeoJSON sources & 3D boat layer onto map
  const syncMapSources = (map: maplibregl.Map) => {
    if (!map.isStyleLoaded()) return;

    // 0. Terrain Hillshade for 3D shoreline & hill relief
    if (!map.getLayer("terrain-hillshade")) {
      map.addLayer({
        id: "terrain-hillshade",
        type: "hillshade",
        source: "terrain-dem",
        paint: {
          "hillshade-exaggeration": 0.45,
          "hillshade-shadow-color": "#0f172a",
          "hillshade-highlight-color": "#fffbeb",
        },
      });
    }

    // 1. Pond Boundary Source
    const pond = activePondRef.current;
    const boundaryPts = drawingRef.current || editingRef.current ? draftPoints : pond?.boundary || [];
    const polyCoords =
      boundaryPts.length >= 3
        ? [[...boundaryPts.map((p) => [p.lng, p.lat]), [boundaryPts[0].lng, boundaryPts[0].lat]]]
        : [];

    const boundaryData: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features:
        polyCoords.length > 0
          ? [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: polyCoords } }]
          : [],
    };

    if (!map.getSource("pond-boundary")) {
      map.addSource("pond-boundary", { type: "geojson", data: boundaryData });
      map.addLayer({
        id: "pond-boundary-fill",
        type: "fill",
        source: "pond-boundary",
        paint: { "fill-color": "#25D9E8", "fill-opacity": 0.08 },
      });
      map.addLayer({
        id: "pond-boundary-line",
        type: "line",
        source: "pond-boundary",
        paint: {
          "line-color": drawingRef.current || editingRef.current ? "#F5B942" : "#25D9E8",
          "line-width": 2,
          "line-opacity": 0.75,
        },
      });
    } else {
      (map.getSource("pond-boundary") as maplibregl.GeoJSONSource).setData(boundaryData);
      map.setPaintProperty(
        "pond-boundary-line",
        "line-color",
        drawingRef.current || editingRef.current ? "#F5B942" : "#25D9E8"
      );
    }

    // 2. Boat Trail Source
    const trailCoords =
      showTrail && telemetry?.trail && telemetry.trail.length > 1
        ? telemetry.trail.map((p) => [p.lng, p.lat])
        : [];
    const trailData: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features:
        trailCoords.length > 1
          ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: trailCoords } }]
          : [],
    };
    if (!map.getSource("boat-trail")) {
      map.addSource("boat-trail", { type: "geojson", data: trailData });
      map.addLayer({
        id: "boat-trail-line",
        type: "line",
        source: "boat-trail",
        paint: { "line-color": "#25D9E8", "line-width": 3, "line-opacity": 0.85 },
      });
    } else {
      (map.getSource("boat-trail") as maplibregl.GeoJSONSource).setData(trailData);
    }

    // 3. Mission Route (Completed / Active / Remaining)
    const activeWps =
      telemetry?.mission_active && telemetry.waypoints.length > 0 ? telemetry.waypoints : waypoints;
    const curIdx = telemetry?.mission_active ? telemetry.current_waypoint_index : 0;

    const completedCoords =
      showWaypoints && activeWps.length > 1 && curIdx > 0
        ? activeWps.slice(0, Math.min(curIdx + 1, activeWps.length)).map((w) => [w.lng, w.lat])
        : [];
    const activeLegCoords =
      showWaypoints &&
      telemetry?.mission_active &&
      telemetry.latitude !== null &&
      telemetry.longitude !== null &&
      curIdx < activeWps.length
        ? [
            [telemetry.longitude, telemetry.latitude],
            [activeWps[curIdx].lng, activeWps[curIdx].lat],
          ]
        : [];
    const remainingCoords =
      showWaypoints && activeWps.length > 1
        ? activeWps.slice(Math.max(0, curIdx)).map((w) => [w.lng, w.lat])
        : [];

    const routeFeatures: GeoJSON.Feature[] = [];
    if (completedCoords.length > 1) {
      routeFeatures.push({
        type: "Feature",
        properties: { leg: "completed" },
        geometry: { type: "LineString", coordinates: completedCoords },
      });
    }
    if (activeLegCoords.length > 1) {
      routeFeatures.push({
        type: "Feature",
        properties: { leg: "active" },
        geometry: { type: "LineString", coordinates: activeLegCoords },
      });
    }
    if (remainingCoords.length > 1) {
      routeFeatures.push({
        type: "Feature",
        properties: { leg: "remaining" },
        geometry: { type: "LineString", coordinates: remainingCoords },
      });
    }

    const routeData: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: routeFeatures };
    if (!map.getSource("mission-route")) {
      map.addSource("mission-route", { type: "geojson", data: routeData });
      map.addLayer({
        id: "mission-route-completed",
        type: "line",
        source: "mission-route",
        filter: ["==", ["get", "leg"], "completed"],
        paint: { "line-color": "#31D6A0", "line-width": 3.5 },
      });
      map.addLayer({
        id: "mission-route-active",
        type: "line",
        source: "mission-route",
        filter: ["==", ["get", "leg"], "active"],
        paint: { "line-color": "#25D9E8", "line-width": 3.5 },
      });
      map.addLayer({
        id: "mission-route-remaining",
        type: "line",
        source: "mission-route",
        filter: ["==", ["get", "leg"], "remaining"],
        paint: { "line-color": "#7dd3fc", "line-width": 2.5, "line-dasharray": [2, 2] },
      });
    } else {
      (map.getSource("mission-route") as maplibregl.GeoJSONSource).setData(routeData);
    }

    // 4. WQI-Based Pollution Heatmap & Danger Zones (Green -> Yellow -> Orange -> Red -> Dark Red)
    const activeDangerSource =
      scoredReadings.length > 0
        ? scoredReadings.map(({ reading: r }) => ({
            lng: r.longitude,
            lat: r.latitude,
            wqi: computeWqiScore(r),
            label: r.id,
          }))
        : showHeatmap && pond?.boundary && pond.boundary.length >= 3
        ? (() => {
            // Deterministic spatial preview zones inside the active river/pond when 0 DB samples exist yet
            const lats = pond.boundary.map((p) => p.lat);
            const lngs = pond.boundary.map((p) => p.lng);
            const minLat = Math.min(...lats);
            const maxLat = Math.max(...lats);
            const minLng = Math.min(...lngs);
            const maxLng = Math.max(...lngs);
            const pts: Array<{ lng: number; lat: number; wqi: number; label: string }> = [];
            for (let i = 0; i < 12; i++) {
              const fx = ((i * 37) % 100) / 100;
              const fy = ((i * 61 + 17) % 100) / 100;
              const candLat = minLat + (maxLat - minLat) * (0.18 + 0.64 * fy);
              const candLng = minLng + (maxLng - minLng) * (0.18 + 0.64 * fx);
              if (isPointInPolygon(candLat, candLng, pond.boundary)) {
                const wqi = i % 4 === 0 ? 86 : i % 3 === 0 ? 64 : i % 2 === 0 ? 42 : 22;
                pts.push({ lng: candLng, lat: candLat, wqi, label: `ZONE-${i + 1}` });
              }
            }
            return pts;
          })()
        : [];

    const heatFeatures: GeoJSON.Feature[] = showHeatmap
      ? activeDangerSource.map((pt) => ({
          type: "Feature",
          properties: {
            weight: Math.max(0.25, Math.min(1.0, pt.wqi / 100)),
            wqi: pt.wqi,
          },
          geometry: { type: "Point", coordinates: [pt.lng, pt.lat] },
        }))
      : [];

    const heatData: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: heatFeatures };
    if (!map.getSource("wq-heatmap")) {
      map.addSource("wq-heatmap", { type: "geojson", data: heatData });
      map.addLayer({
        id: "wq-danger-zones",
        type: "circle",
        source: "wq-heatmap",
        paint: {
          "circle-radius": 24,
          "circle-blur": 0.65,
          "circle-opacity": 0.68,
          "circle-color": [
            "interpolate",
            ["linear"],
            ["get", "wqi"],
            0,
            "#22c55e",
            30,
            "#eab308",
            55,
            "#f97316",
            75,
            "#ef4444",
            95,
            "#991b1b",
          ],
        },
      });
      map.addLayer({
        id: "wq-heatmap-layer",
        type: "heatmap",
        source: "wq-heatmap",
        paint: {
          "heatmap-weight": ["get", "weight"],
          "heatmap-intensity": 2.2,
          "heatmap-radius": 52,
          "heatmap-opacity": 0.85,
          "heatmap-color": [
            "interpolate",
            ["linear"],
            ["heatmap-density"],
            0,
            "rgba(34, 197, 94, 0)",
            0.12,
            "#22c55e",
            0.3,
            "#eab308",
            0.52,
            "#f97316",
            0.75,
            "#ef4444",
            0.95,
            "#991b1b",
          ],
        },
      });
    } else {
      (map.getSource("wq-heatmap") as maplibregl.GeoJSONSource).setData(heatData);
    }

    // 5. 3D Boat Custom Layer (reading 60fps liveBoatRef directly)
    if (!map.getLayer("aquascout-3d-boat")) {
      map.addLayer(createBoat3DLayer(liveBoatRef, setWebgl3DOk));
    }
  };

  // Initialize MapLibre GL Map
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: buildMapStyle(
        basemap,
        settings.hardware.satellite_provider,
        settings.hardware.satellite_api_key
      ),
      center: [activePond?.center_lng ?? 72.9052, activePond?.center_lat ?? 19.1265],
      zoom: activePond?.zoom ?? 17,
      pitch: is3D ? 52 : 0,
      bearing: is3D ? -18 : 0,
      maxPitch: 75,
    });

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-left");

    map.on("load", () => {
      mapLoadedRef.current = true;
      setTilesLoading(false);
      try {
        map.setSky({
          "sky-color": "#7dd3fc",
          "horizon-color": "#e0f2fe",
          "fog-color": "#e2e8f0",
          "sky-horizon-blend": 0.65,
          "horizon-fog-blend": 0.5,
          "fog-ground-blend": 0.35,
          "atmosphere-blend": 0.85,
        });
      } catch {
        // ignore if unsupported
      }
      if (terrainEnabled && is3D) {
        map.setTerrain({ source: "terrain-dem", exaggeration: 1.8 });
      }
      const st = liveBoatRef.current;
      map.jumpTo({
        center: [st.lng, st.lat],
        zoom: 16.6,
        pitch: is3D ? 48 : 0,
        bearing: is3D ? -18 : 0,
      });
      syncMapSources(map);
    });

    map.on("dataloading", () => setTilesLoading(true));
    map.on("idle", () => setTilesLoading(false));
    map.on("rotate", () => {
      const rotEl = boatElRef.current?.querySelector("[data-boat-rot]") as HTMLElement | null;
      if (rotEl) {
        rotEl.style.transform = `rotate(${liveBoatRef.current.heading - map.getBearing()}deg)`;
      }
    });
    map.on("error", (ev) => {
      const msg = String((ev as { error?: { message?: string } })?.error?.message || "");
      if (msg.toLowerCase().includes("tile") || msg.toLowerCase().includes("fetch")) {
        setBasemap((prev) => {
          if (prev === "satellite") {
            setTileFallbackNotice("Satellite tiles unavailable — switched to OpenStreetMap fallback.");
            return "street";
          }
          return prev;
        });
      }
    });

    map.on("style.load", () => {
      if (terrainEnabled && is3D) {
        map.setTerrain({ source: "terrain-dem", exaggeration: 1.5 });
      }
      syncMapSources(map);
    });

    map.on("click", (e: maplibregl.MapMouseEvent) => {
      const pt: LatLng = {
        lat: Number(e.lngLat.lat.toFixed(6)),
        lng: Number(e.lngLat.lng.toFixed(6)),
      };
      if (drawingRef.current) {
        setDraftPoints((prev) => [...prev, pt]);
        return;
      }
      if (editingRef.current) return;

      const pond = activePondRef.current;
      if (pond && pond.boundary.length >= 3 && !isPointInPolygon(pt.lat, pt.lng, pond.boundary)) {
        setBoundaryWarning(
          `Outside pond boundary: (${pt.lat.toFixed(5)}, ${pt.lng.toFixed(5)})`
        );
        setTimeout(() => setBoundaryWarning(null), 3200);
        return;
      }
      setBoundaryWarning(null);
      setWaypoints((prev) => [
        ...prev,
        {
          id: `wp-${Date.now()}`,
          lat: pt.lat,
          lng: pt.lng,
          label: `WP-${prev.length + 1}`,
          order: prev.length,
        },
      ]);
    });

    mapRef.current = map;

    // 60fps delta-time smooth boat marker & follow-camera interpolation loop
    let animFrameId = 0;
    let lastFrameMs = performance.now();
    const tickSmoothBoat = (nowMs: number) => {
      animFrameId = requestAnimationFrame(tickSmoothBoat);
      const dtSec = Math.min(0.1, (nowMs - lastFrameMs) / 1000);
      lastFrameMs = nowMs;

      const target = liveBoatRef.current;
      if (!target.visible || !boatMarkerRef.current) return;

      const sm = smoothBoatRef.current;
      if (!sm.init) {
        sm.lng = target.lng;
        sm.lat = target.lat;
        sm.heading = target.heading;
        sm.init = true;
      } else {
        const alpha = Math.min(1, 1 - Math.exp(-14 * dtSec));
        sm.lng += (target.lng - sm.lng) * alpha;
        sm.lat += (target.lat - sm.lat) * alpha;
        const diff = ((target.heading - sm.heading + 540) % 360) - 180;
        sm.heading = (sm.heading + diff * alpha + 360) % 360;
      }

      boatMarkerRef.current.setLngLat([sm.lng, sm.lat]);
      const rotEl = boatElRef.current?.querySelector("[data-boat-rot]") as HTMLElement | null;
      if (rotEl) {
        rotEl.style.transform = `rotate(${sm.heading - map.getBearing()}deg)`;
      }
      if (cameraModeRef.current === "chase" && mapLoadedRef.current) {
        map.setCenter([sm.lng, sm.lat]);
        map.setBearing(sm.heading);
      } else if (followBoatRef.current && mapLoadedRef.current && target.speedMps > 0.05) {
        map.setCenter([sm.lng, sm.lat]);
      }
    };
    animFrameId = requestAnimationFrame(tickSmoothBoat);

    return () => {
      cancelAnimationFrame(animFrameId);
      boatMarkerRef.current?.remove();
      boatMarkerRef.current = null;
      boatElRef.current = null;
      homeMarkerRef.current?.remove();
      homeMarkerRef.current = null;
      wpMarkersRef.current.forEach((m) => m.remove());
      wpMarkersRef.current = [];
      readingMarkersRef.current.forEach((m) => m.remove());
      readingMarkersRef.current = [];
      boundaryEditMarkersRef.current.forEach((m) => m.remove());
      boundaryEditMarkersRef.current = [];
      map.remove();
      mapRef.current = null;
      mapLoadedRef.current = false;
    };
  }, []);

  const applyCameraMode = (mode: CameraMode) => {
    setCameraMode(mode);
    const map = mapRef.current;
    if (!map) return;

    if (mode === "satellite") {
      setIs3D(false);
      setFollowBoat(false);
      map.easeTo({ pitch: 0, bearing: 0, duration: 600 });
    } else if (mode === "3d") {
      setIs3D(true);
      setFollowBoat(false);
      map.easeTo({ pitch: 58, bearing: -22, duration: 650 });
    } else if (mode === "follow") {
      setIs3D(true);
      setFollowBoat(true);
      const st = liveBoatRef.current;
      map.easeTo({
        center: [st.lng, st.lat],
        pitch: 52,
        zoom: Math.max(16.2, map.getZoom()),
        duration: 600,
      });
    } else if (mode === "chase") {
      setIs3D(true);
      setFollowBoat(true);
      const st = liveBoatRef.current;
      map.easeTo({
        center: [st.lng, st.lat],
        bearing: st.heading,
        pitch: 66,
        zoom: 17.6,
        duration: 650,
      });
    } else if (mode === "free") {
      setFollowBoat(false);
    }
  };

  // Switch basemap style (Satellite / Street)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    map.setStyle(
      buildMapStyle(
        basemap,
        settings.hardware.satellite_provider,
        settings.hardware.satellite_api_key
      )
    );
  }, [basemap, settings.hardware.satellite_provider, settings.hardware.satellite_api_key]);

  // Toggle 3D pitch & terrain
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    map.easeTo({
      pitch: is3D ? 52 : 0,
      bearing: is3D ? -18 : 0,
      duration: 600,
    });
    if (terrainEnabled && is3D) {
      map.setTerrain({ source: "terrain-dem", exaggeration: 1.5 });
    } else {
      map.setTerrain(null);
    }
  }, [is3D, terrainEnabled]);

  // Fly / fit to active pond shoreline & render HOME marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !activePond) return;

    if (homeMarkerRef.current) {
      homeMarkerRef.current.remove();
      homeMarkerRef.current = null;
    }
    const homeEl = document.createElement("div");
    homeEl.className =
      "flex h-6 w-6 items-center justify-center rounded-md border border-[#31D6A0] bg-[#07111D]/90 text-[10px] font-bold text-[#31D6A0] shadow";
    homeEl.textContent = "H";
    homeEl.title = "HOME / Launch Position";
    homeMarkerRef.current = new maplibregl.Marker({ element: homeEl })
      .setLngLat([activePond.center_lng, activePond.center_lat])
      .addTo(map);

    if (activePond.boundary.length >= 3) {
      const bounds = new maplibregl.LngLatBounds();
      activePond.boundary.forEach((p) => bounds.extend([p.lng, p.lat]));
      map.fitBounds(bounds, {
        padding: 56,
        maxZoom: 16.0,
        pitch: is3D ? 48 : 0,
        bearing: is3D ? -18 : 0,
        duration: 900,
      });
    } else {
      map.flyTo({
        center: [activePond.center_lng, activePond.center_lat],
        zoom: 15.5,
        pitch: is3D ? 48 : 0,
        duration: 900,
      });
    }
  }, [activePond?.id]);

  // Update SVG boat marker / label (position & heading driven at 60fps by tickSmoothBoat)
  useEffect(() => {
    const map = mapRef.current;
    if (telemetry && telemetry.latitude !== null && telemetry.longitude !== null) {
      if (map) {
        const speedStr = `${(telemetry.speed_mps ?? 0).toFixed(1)} m/s`;
        if (!boatMarkerRef.current) {
          const el = document.createElement("div");
          el.style.pointerEvents = "none";
          el.style.zIndex = "30";
          el.style.display = "flex";
          el.style.flexDirection = "column";
          el.style.alignItems = "center";
          el.innerHTML = `
            <div data-boat-rot style="width:48px;height:48px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 4px 10px rgba(0,0,0,0.85));">
              <svg width="46" height="46" viewBox="0 0 44 44" fill="none">
                <path d="M22 1 L27 9 H17 L22 1 Z" fill="#22d3ee" stroke="#082f49" stroke-width="1.2"/>
                <rect x="11" y="12" width="6" height="24" rx="3" fill="#ffffff" stroke="#0f172a" stroke-width="1.6"/>
                <rect x="27" y="12" width="6" height="24" rx="3" fill="#ffffff" stroke="#0f172a" stroke-width="1.6"/>
                <path d="M16 15 L22 9 L28 15 V32 H16 V15 Z" fill="#0ea5e9" stroke="#0f172a" stroke-width="1.6"/>
                <circle cx="22" cy="22" r="3.4" fill="#22c55e" stroke="#0f172a" stroke-width="1.2"/>
              </svg>
            </div>
            <div data-boat-label style="margin-top:2px;padding:1px 6px;border-radius:4px;background:rgba(255,255,255,0.94);border:1px solid #0284c7;color:#0f172a;font-size:9px;font-weight:700;letter-spacing:0.04em;white-space:nowrap;box-shadow:0 2px 6px rgba(15,23,42,0.22);">
              AQUASCOUT USV • <span data-boat-speed style="color:#0284c7;font-family:monospace;">${speedStr}</span>
            </div>
          `;
          boatElRef.current = el;
          boatMarkerRef.current = new maplibregl.Marker({
            element: el,
            anchor: "center",
          })
            .setLngLat([telemetry.longitude, telemetry.latitude])
            .addTo(map);
        } else {
          const speedEl = boatElRef.current?.querySelector("[data-boat-speed]");
          if (speedEl) speedEl.textContent = speedStr;
        }
      }
    } else {
      if (boatMarkerRef.current) {
        boatMarkerRef.current.remove();
        boatMarkerRef.current = null;
      }
    }
    map?.triggerRepaint();
  }, [
    telemetry?.latitude,
    telemetry?.longitude,
    telemetry?.heading,
    telemetry?.speed_mps,
    followBoat,
    compact,
  ]);

  // Sync GeoJSON layers on data changes
  useEffect(() => {
    const map = mapRef.current;
    if (map && mapLoadedRef.current) {
      syncMapSources(map);
    }
  });

  // Draggable Waypoint Markers
  useEffect(() => {
    const map = mapRef.current;
    wpMarkersRef.current.forEach((m) => m.remove());
    wpMarkersRef.current = [];
    if (!map || !showWaypoints) return;

    waypoints.forEach((wp, idx) => {
      const el = document.createElement("div");
      el.className =
        "flex h-6 w-6 cursor-grab items-center justify-center rounded-full border-2 border-white bg-[#25D9E8] text-[11px] font-bold text-[#07111D] shadow-lg";
      el.textContent = String(idx + 1);
      el.title = `${wp.label || `WP-${idx + 1}`} (Drag to move)`;

      const marker = new maplibregl.Marker({ element: el, draggable: !compact })
        .setLngLat([wp.lng, wp.lat])
        .addTo(map);

      marker.on("dragend", () => {
        const lngLat = marker.getLngLat();
        const pond = activePondRef.current;
        if (
          pond &&
          pond.boundary.length >= 3 &&
          !isPointInPolygon(lngLat.lat, lngLat.lng, pond.boundary)
        ) {
          marker.setLngLat([wp.lng, wp.lat]);
          setBoundaryWarning("Cannot move waypoint outside the pond boundary.");
          setTimeout(() => setBoundaryWarning(null), 3000);
          return;
        }
        setWaypoints((prev) =>
          prev.map((item) =>
            item.id === wp.id
              ? { ...item, lat: Number(lngLat.lat.toFixed(6)), lng: Number(lngLat.lng.toFixed(6)) }
              : item
          )
        );
      });

      wpMarkersRef.current.push(marker);
    });
  }, [waypoints, showWaypoints, compact]);

  // Water-Quality Reading Markers with Hover Floating Card + Click Panel
  useEffect(() => {
    const map = mapRef.current;
    readingMarkersRef.current.forEach((m) => m.remove());
    readingMarkersRef.current = [];
    if (!map || !showSensors) return;

    scoredReadings.forEach(({ reading: r, disturbance }) => {
      const color = DISTURBANCE_COLORS[disturbance.severity] || QUALITY_COLORS[r.status] || "#22c55e";
      const el = document.createElement("div");
      el.style.width = "14px";
      el.style.height = "14px";
      el.style.borderRadius = "9999px";
      el.style.backgroundColor = color;
      el.style.border = "2px solid #07111D";
      el.style.boxShadow = `0 0 10px ${color}80`;
      el.style.cursor = "pointer";

      el.addEventListener("mouseenter", (evt) => {
        const rect = mapContainerRef.current?.getBoundingClientRect();
        setHoveredReading({
          reading: r,
          x: rect ? evt.clientX - rect.left : 24,
          y: rect ? evt.clientY - rect.top : 24,
        });
      });
      el.addEventListener("mouseleave", () => setHoveredReading(null));
      el.addEventListener("click", (evt) => {
        evt.stopPropagation();
        setSelectedReading(r);
      });

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([r.longitude, r.latitude])
        .addTo(map);
      readingMarkersRef.current.push(marker);
    });
  }, [scoredReadings, showSensors]);

  // Draggable Boundary Vertex Markers when Editing/Drawing
  useEffect(() => {
    const map = mapRef.current;
    boundaryEditMarkersRef.current.forEach((m) => m.remove());
    boundaryEditMarkersRef.current = [];
    if (!map || (!drawingBoundary && !editingBoundary)) return;

    draftPoints.forEach((pt, idx) => {
      const el = document.createElement("div");
      el.className =
        "h-3.5 w-3.5 cursor-move rounded-full border-2 border-[#07111D] bg-[#F5B942] shadow";
      const marker = new maplibregl.Marker({ element: el, draggable: true })
        .setLngLat([pt.lng, pt.lat])
        .addTo(map);

      marker.on("dragend", () => {
        const ll = marker.getLngLat();
        setDraftPoints((prev) =>
          prev.map((p, i) =>
            i === idx
              ? { lat: Number(ll.lat.toFixed(6)), lng: Number(ll.lng.toFixed(6)) }
              : p
          )
        );
      });
      boundaryEditMarkersRef.current.push(marker);
    });
  }, [draftPoints, drawingBoundary, editingBoundary]);

  const handleSearchPond = async () => {
    if (!searchQuery.trim()) return;
    const local = ponds.find((p) =>
      p.name.toLowerCase().includes(searchQuery.trim().toLowerCase())
    );
    if (local) {
      onSelectPond(local.id);
      return;
    }
    setSearching(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
          searchQuery.trim()
        )}`
      );
      const data = (await res.json()) as Array<{ lat: string; lon: string; display_name: string }>;
      if (data.length > 0 && mapRef.current) {
        const lat = Number(data[0].lat);
        const lng = Number(data[0].lon);
        mapRef.current.flyTo({ center: [lng, lat], zoom: 16.5, pitch: is3D ? 52 : 0 });
        setStatusMsg(`Located: ${data[0].display_name.split(",")[0]}`);
        setTimeout(() => setStatusMsg(null), 3500);
      } else {
        setBoundaryWarning("Location not found. Try entering Latitude, Longitude directly.");
        setTimeout(() => setBoundaryWarning(null), 3000);
      }
    } catch {
      setBoundaryWarning("Geocoding unavailable offline. Use Lat, Lng coordinates.");
      setTimeout(() => setBoundaryWarning(null), 3000);
    } finally {
      setSearching(false);
    }
  };

  const handleJumpCoords = () => {
    const parts = coordInput.split(",").map((s) => Number(s.trim()));
    if (parts.length === 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
      mapRef.current?.flyTo({
        center: [parts[1], parts[0]],
        zoom: 17,
        pitch: is3D ? 52 : 0,
      });
    }
  };

  const handleSaveBoundary = async () => {
    if (draftPoints.length < 3) return;
    const avgLat = draftPoints.reduce((s, p) => s + p.lat, 0) / draftPoints.length;
    const avgLng = draftPoints.reduce((s, p) => s + p.lng, 0) / draftPoints.length;

    if (editingBoundary && activePond) {
      await api.updatePond(activePond.id, {
        name: newPondName.trim() || activePond.name,
        center_lat: avgLat,
        center_lng: avgLng,
        zoom: activePond.zoom,
        boundary: draftPoints,
        is_custom: activePond.is_custom,
      });
      setEditingBoundary(false);
      setDraftPoints([]);
      await onRefreshPonds();
    } else if (drawingBoundary && newPondName.trim()) {
      const created = await api.createPond({
        name: newPondName.trim(),
        center_lat: avgLat,
        center_lng: avgLng,
        zoom: 17,
        boundary: draftPoints,
        is_custom: true,
      });
      setDrawingBoundary(false);
      setDraftPoints([]);
      setNewPondName("");
      await onRefreshPonds();
      onSelectPond(created.id);
    }
  };

  const toggleFullscreen = () => {
    if (!wrapperRef.current) return;
    if (!document.fullscreenElement) {
      wrapperRef.current.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  const resetCamera = () => {
    if (!mapRef.current) return;
    const st = liveBoatRef.current;
    mapRef.current.flyTo({
      center: [st.lng, st.lat],
      zoom: 16.6,
      pitch: is3D ? 48 : 0,
      bearing: is3D ? -18 : 0,
      duration: 600,
    });
  };

  const moveWaypoint = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= waypoints.length) return;
    const copy = [...waypoints];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setWaypoints(copy.map((w, i) => ({ ...w, order: i })));
  };

  const handleSaveMission = async () => {
    if (!activePond || waypoints.length === 0 || !missionName.trim()) return;
    await api.createMission({ name: missionName.trim(), pond_id: activePond.id, waypoints });
    setMissionName("");
    setStatusMsg("Mission saved.");
    setTimeout(() => setStatusMsg(null), 2500);
    onRefreshMissions();
  };

  const mapViewport = (
    <div
      ref={wrapperRef}
      className="relative flex h-full w-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
    >
      {/* Top Floating Search & Layer Bar */}
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={activePond?.id ?? ""}
              onChange={(e) => onSelectPond(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-sky-500 focus:outline-none"
            >
              {ponds.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} {p.is_custom ? "(Saved)" : "(Demo)"}
                </option>
              ))}
            </select>

            <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 px-2 py-1">
              <Search className="h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search pond or lake..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSearchPond()}
                className="w-32 bg-transparent px-1.5 text-xs text-slate-800 focus:outline-none"
              />
              <button
                onClick={handleSearchPond}
                disabled={searching}
                className="text-[11px] font-semibold text-sky-600 hover:underline"
              >
                Go
              </button>
            </div>

            <div className="hidden items-center rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 xl:flex">
              <input
                type="text"
                placeholder="Lat, Lng"
                value={coordInput}
                onChange={(e) => setCoordInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleJumpCoords()}
                className="w-28 bg-transparent font-mono text-[11px] text-slate-800 focus:outline-none"
              />
              <button
                onClick={handleJumpCoords}
                className="text-[11px] font-semibold text-sky-600 hover:underline"
              >
                Jump
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {!drawingBoundary && !editingBoundary ? (
              <>
                <button
                  onClick={() => {
                    setDrawingBoundary(true);
                    setDraftPoints([]);
                  }}
                  className="flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-100"
                >
                  <Pentagon className="h-3.5 w-3.5" />
                  New Boundary
                </button>
                {activePond && (
                  <button
                    onClick={() => {
                      setEditingBoundary(true);
                      setNewPondName(activePond.name);
                      setDraftPoints(activePond.boundary);
                    }}
                    className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit
                  </button>
                )}
              </>
            ) : (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  placeholder="Pond name..."
                  value={newPondName}
                  onChange={(e) => setNewPondName(e.target.value)}
                  className="w-32 rounded-lg border border-amber-400 bg-white px-2 py-1 text-xs text-slate-800 focus:outline-none"
                />
                <button
                  onClick={handleSaveBoundary}
                  disabled={draftPoints.length < 3}
                  className="flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white disabled:opacity-40"
                >
                  <Check className="h-3.5 w-3.5" />
                  Save ({draftPoints.length})
                </button>
                <button
                  onClick={() => {
                    setDrawingBoundary(false);
                    setEditingBoundary(false);
                    setDraftPoints([]);
                  }}
                  className="rounded-lg bg-slate-200 px-2 py-1 text-xs text-slate-700"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Map Canvas */}
      <div className="relative flex-1">
        <div ref={mapContainerRef} className="h-full min-h-[380px] w-full" />

        {/* Top-Right 5-Mode Camera & Layer Controls */}
        <div className="absolute right-3 top-3 z-20 flex flex-col items-end gap-1.5">
          <div className="glass-panel flex flex-wrap items-center gap-1 rounded-xl p-1 text-[10px] font-semibold">
            {(
              [
                { id: "satellite", label: "Satellite" },
                { id: "3d", label: "3D View" },
                { id: "follow", label: "Follow" },
                { id: "chase", label: "Chase" },
                { id: "free", label: "Free" },
              ] as const
            ).map((cm) => (
              <button
                key={cm.id}
                onClick={() => applyCameraMode(cm.id)}
                className={`rounded-lg px-2 py-1 transition ${
                  cameraMode === cm.id
                    ? "bg-sky-600 text-white shadow-xs"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                {cm.label}
              </button>
            ))}
            <button
              onClick={() => setBasemap((b) => (b === "satellite" ? "street" : "satellite"))}
              className="flex items-center gap-1 rounded-lg px-2 py-1 text-slate-700 hover:bg-slate-100"
              title="Toggle Satellite / Street Basemap"
            >
              <Layers className="h-3.5 w-3.5 text-sky-600" />
              {basemap === "satellite" ? "Sat" : "Map"}
            </button>
            <button
              onClick={() => setTerrainEnabled((v) => !v)}
              className={`rounded-lg px-2 py-1 ${
                terrainEnabled ? "bg-emerald-100 text-emerald-700 font-semibold" : "text-slate-500 hover:bg-slate-100"
              }`}
              title="Toggle 3D Terrain DEM"
            >
              DEM
            </button>
            <button
              onClick={resetCamera}
              className="rounded-lg p-1 text-slate-600 hover:bg-slate-100"
              title="Reset Camera"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={toggleFullscreen}
              className="rounded-lg p-1 text-slate-600 hover:bg-slate-100"
              title="Fullscreen"
            >
              {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
          </div>

          <div className="glass-panel flex flex-wrap items-center justify-end gap-1 rounded-xl p-1 text-[11px]">
            <button
              onClick={() => {
                const next = !followBoat;
                setFollowBoat(next);
                if (next && mapRef.current) {
                  const st = liveBoatRef.current;
                  mapRef.current.easeTo({ center: [st.lng, st.lat], duration: 450 });
                }
              }}
              className={`flex items-center gap-1 rounded-lg px-2 py-1 font-semibold ${
                followBoat ? "bg-emerald-100 text-emerald-700" : "text-slate-600 hover:bg-slate-100"
              }`}
              title="Auto-follow boat movement"
            >
              <Compass className="h-3 w-3" />
              {followBoat ? "Following" : "Follow Boat"}
            </button>
            <button
              onClick={() => setShowHeatmap((v) => !v)}
              className={`flex items-center gap-1 rounded-lg px-2 py-1 ${
                showHeatmap ? "bg-red-100 text-red-700 font-semibold" : "text-slate-600 hover:bg-slate-100"
              }`}
              title="Show WQI danger zones (Yellow / Orange / Red)"
            >
              <Flame className="h-3 w-3" />
              Heatmap
            </button>
            {onTestAtLocation && (
              <button
                onClick={async () => {
                  const res = await onTestAtLocation();
                  if (res) setSelectedReading(res);
                }}
                className="flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white hover:bg-emerald-700"
                title="Test Temp, TDS, Turbidity, pH & WQI at current boat location"
              >
                Test Water
              </button>
            )}
            <button
              onClick={() => {
                const next = !showTrail;
                setShowTrail(next);
                setStatusMsg(next ? "Boat trail overlay ON" : "Boat trail overlay OFF");
                setTimeout(() => setStatusMsg(null), 2000);
              }}
              className={`rounded-lg px-2 py-1 ${
                showTrail ? "bg-sky-100 text-sky-700 font-semibold" : "text-slate-500 hover:bg-slate-100"
              }`}
              title="Toggle boat movement trail"
            >
              Trail
            </button>
            <button
              onClick={() => {
                const next = !showWaypoints;
                setShowWaypoints(next);
                setStatusMsg(
                  next
                    ? waypoints.length > 0
                      ? `Showing ${waypoints.length} waypoints`
                      : "Waypoints ON — click inside river/pond to add"
                    : "Waypoints hidden"
                );
                setTimeout(() => setStatusMsg(null), 2500);
              }}
              className={`rounded-lg px-2 py-1 ${
                showWaypoints ? "bg-sky-100 text-sky-700 font-semibold" : "text-slate-500 hover:bg-slate-100"
              }`}
              title="Toggle mission waypoints & route"
            >
              WPs ({waypoints.length})
            </button>
            <button
              onClick={() => {
                const next = !showSensors;
                setShowSensors(next);
                setStatusMsg(next ? `Showing ${scoredReadings.length} water test markers` : "Test markers hidden");
                setTimeout(() => setStatusMsg(null), 2000);
              }}
              className={`rounded-lg px-2 py-1 ${
                showSensors ? "bg-emerald-100 text-emerald-700 font-semibold" : "text-slate-500 hover:bg-slate-100"
              }`}
              title="Toggle water-quality test sample markers"
            >
              Tests ({scoredReadings.length})
            </button>
          </div>
        </div>

        {/* Tile Loading Indicator */}
        {tilesLoading && (
          <div className="glass-panel-subtle absolute left-14 top-3 z-20 flex items-center gap-2 rounded-xl px-3 py-1.5 text-[11px] font-medium text-sky-700">
            <span className="h-2 w-2 animate-ping rounded-full bg-sky-600" />
            Loading map tiles...
          </div>
        )}

        {/* Fallback Notice */}
        {tileFallbackNotice && (
          <div className="glass-panel-subtle absolute left-14 top-12 z-20 flex items-center gap-2 rounded-xl border border-amber-300 px-3 py-1.5 text-[11px] font-medium text-amber-700">
            <AlertTriangle className="h-3.5 w-3.5" />
            {tileFallbackNotice}
          </div>
        )}

        {/* Compact Map Legend */}
        <div className="glass-panel-subtle absolute bottom-12 left-3 z-20 flex flex-wrap items-center gap-2.5 rounded-lg px-2.5 py-1 text-[10px] font-medium text-slate-700">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-sky-500" /> USV
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-500" /> Normal
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-500" /> Warning
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-red-500" /> Critical
          </span>
        </div>

        {showHeatmap && (
          <div className="absolute bottom-12 left-3 z-20 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white/95 px-2.5 py-1.5 text-[10px] font-semibold text-slate-700 shadow-sm">
            <span className="font-bold text-red-700">River Danger Heatmap:</span>
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />Normal</span>
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-yellow-500" />Mild</span>
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-orange-500" />Moderate</span>
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-red-600" />Danger / Alert</span>
            {scoredReadings.length === 0 && (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] text-amber-800">
                SIM PREVIEW
              </span>
            )}
          </div>
        )}

        {/* Floating Coordinate & Pond HUD */}
        <div className="glass-panel-subtle absolute bottom-3 left-3 z-20 flex flex-wrap items-center gap-3 rounded-xl px-3 py-1.5 text-[11px] text-slate-700">
          {telemetry?.latitude !== null && telemetry?.longitude !== null && telemetry ? (
            <span className="font-mono text-slate-900">
              <span className="font-semibold text-sky-700">GPS:</span> {telemetry.latitude.toFixed(6)},{" "}
              {telemetry.longitude.toFixed(6)} •{" "}
              <span className="font-semibold text-emerald-700">{(telemetry.heading ?? 0).toFixed(0)}°</span> •{" "}
              {(telemetry.speed_mps ?? 0).toFixed(2)} m/s
            </span>
          ) : (
            <span className="text-amber-700">No GPS Lock</span>
          )}
          {activePond && !activePond.is_custom && (
            <span className="border-l border-slate-300 pl-3 text-slate-500">
              Demo: <strong className="text-sky-700">{activePond.name}</strong>
            </span>
          )}
        </div>

        {/* Boundary / Hardware Warnings */}
        <AnimatePresence>
          {boundaryWarning && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="absolute left-1/2 top-3 z-30 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-[#FF5364]/50 bg-[#0B1B2A]/95 px-3.5 py-2 text-xs font-medium text-[#FF5364] shadow-xl"
            >
              <AlertTriangle className="h-4 w-4" />
              {boundaryWarning}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Hover Floating Glassmorphic Card */}
        {hoveredReading && (
          <div
            className="glass-panel pointer-events-none absolute z-30 w-64 rounded-xl p-3 text-xs"
            style={{
              left: Math.min(hoveredReading.x + 14, 420),
              top: Math.max(12, hoveredReading.y - 40),
            }}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
              <span className="text-[10px] font-bold tracking-wider text-[#25D9E8]">
                AQUASCOUT WATER TEST
              </span>
              <span
                className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                style={{
                  backgroundColor: `${QUALITY_COLORS[hoveredReading.reading.status]}25`,
                  color: QUALITY_COLORS[hoveredReading.reading.status],
                }}
              >
                {hoveredReading.reading.status}
              </span>
            </div>
            <div className="mt-2 space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-400">Sample ID:</span>
                <span className="font-mono font-semibold text-white">
                  {hoveredReading.reading.id}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Temperature:</span>
                <span className="font-mono text-[#25D9E8]">
                  {hoveredReading.reading.temperature.toFixed(1)} °C
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Turbidity:</span>
                <span className="font-mono text-[#F5B942]">
                  {hoveredReading.reading.turbidity.toFixed(1)} NTU
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">TDS:</span>
                <span className="font-mono text-[#31D6A0]">
                  {hoveredReading.reading.tds.toFixed(0)} ppm
                </span>
              </div>
              <div className="flex justify-between pt-1 text-[10px] text-slate-400">
                <span>Location:</span>
                <span className="font-mono">
                  {hoveredReading.reading.latitude.toFixed(5)},{" "}
                  {hoveredReading.reading.longitude.toFixed(5)}
                </span>
              </div>
              <div className="text-[10px] text-slate-500">
                {new Date(hoveredReading.reading.timestamp).toLocaleString()}
              </div>
            </div>
          </div>
        )}

        {/* Bottom-Right Interactive Joystick on Mission Map */}
        {!compact && sendWsCommand && (
          <div className="absolute bottom-3 right-3 z-20">
            <JoystickControl
              disabled={telemetry?.emergency_stop_active}
              onThrust={(left, right) =>
                sendWsCommand({ command: "THRUST", left, right })
              }
              onStop={() => sendWsCommand({ command: "STOP" })}
            />
          </div>
        )}

        {/* Clicked Marker Detail Side Panel */}
        <AnimatePresence>
          {selectedReading && (
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
              className="glass-panel absolute bottom-3 right-3 top-24 z-30 w-72 overflow-y-auto rounded-2xl p-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: QUALITY_COLORS[selectedReading.status] }}
                  />
                  <span className="font-mono text-xs font-bold text-white">
                    {selectedReading.id}
                  </span>
                </div>
                <button
                  onClick={() => setSelectedReading(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {selectedReading.is_simulated && (
                <div className="mt-2 rounded-lg bg-[#F5B942]/15 px-2.5 py-1 text-[10px] font-semibold text-[#F5B942]">
                  SIMULATED MEASUREMENT
                </div>
              )}

              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl border border-white/10 bg-[#07111D]/80 p-2">
                  <Thermometer className="mx-auto h-3.5 w-3.5 text-[#25D9E8]" />
                  <div className="mt-1 font-mono text-xs font-bold text-white">
                    {selectedReading.temperature.toFixed(1)}°C
                  </div>
                  <div className="text-[10px] text-slate-500">Temp</div>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#07111D]/80 p-2">
                  <Waves className="mx-auto h-3.5 w-3.5 text-[#F5B942]" />
                  <div className="mt-1 font-mono text-xs font-bold text-white">
                    {selectedReading.turbidity.toFixed(1)}
                  </div>
                  <div className="text-[10px] text-slate-500">NTU</div>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#07111D]/80 p-2">
                  <Droplets className="mx-auto h-3.5 w-3.5 text-[#31D6A0]" />
                  <div className="mt-1 font-mono text-xs font-bold text-white">
                    {selectedReading.tds.toFixed(0)}
                  </div>
                  <div className="text-[10px] text-slate-500">ppm</div>
                </div>
              </div>

              <div className="mt-3 space-y-1.5 text-xs text-slate-300">
                <div className="flex justify-between">
                  <span className="text-slate-400">Disturbance Score:</span>
                  <span
                    className="font-mono font-bold"
                    style={{
                      color: computeDisturbanceScore(
                        selectedReading,
                        settings.thresholds,
                        readings
                      ).color,
                    }}
                  >
                    {
                      computeDisturbanceScore(selectedReading, settings.thresholds, readings)
                        .score
                    }
                    /100 (
                    {
                      computeDisturbanceScore(selectedReading, settings.thresholds, readings)
                        .severity
                    }
                    )
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Classification:</span>
                  <span className="font-bold" style={{ color: QUALITY_COLORS[selectedReading.status] }}>
                    {selectedReading.status}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Coordinates:</span>
                  <span className="font-mono text-[11px]">
                    {selectedReading.latitude.toFixed(5)}, {selectedReading.longitude.toFixed(5)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Sensor Status:</span>
                  <span>{selectedReading.turbidity_calibrated ? "Calibrated" : "Raw / Sim"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Session / Mission:</span>
                  <span className="font-mono text-[#25D9E8]">
                    {selectedReading.session_id || "Direct"}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500">
                  {new Date(selectedReading.timestamp).toLocaleString()}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );

  if (compact) {
    return mapViewport;
  }

  return (
    <div className="grid h-full grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="min-h-[540px] lg:col-span-8">{mapViewport}</div>

      {/* Right Mission Planning & Marker Filter Panel */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-4">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Navigation className="h-4 w-4 text-sky-600" />
            3D Mission Planner
          </h3>
          {waypoints.length > 0 && (
            <button
              onClick={() => setWaypoints([])}
              className="text-xs font-medium text-red-600 hover:underline"
            >
              Clear
            </button>
          )}
        </div>

        {/* Route Preview Stats */}
        <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-center text-xs">
          <div>
            <div className="text-[10px] text-slate-500">Waypoints</div>
            <div className="font-mono font-bold text-slate-900">{waypoints.length}</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">Route Dist</div>
            <div className="font-mono font-bold text-sky-700">{routeDistanceM.toFixed(0)} m</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">Est. Time</div>
            <div className="flex items-center justify-center gap-1 font-mono font-bold text-emerald-700">
              <Clock className="h-3 w-3" />
              {estDurationSec}s
            </div>
          </div>
        </div>

        {statusMsg && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-700">
            {statusMsg}
          </div>
        )}

        {/* Waypoints List */}
        <div className="flex-1 space-y-1.5 overflow-y-auto pr-1" style={{ maxHeight: 220 }}>
          {waypoints.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-xs text-slate-500">
              Click inside the pond on the 3D satellite map to place waypoints. Drag markers to adjust.
            </div>
          ) : (
            waypoints.map((wp, idx) => {
              const prevLat = idx === 0 ? (activePond?.center_lat ?? wp.lat) : waypoints[idx - 1].lat;
              const prevLng = idx === 0 ? (activePond?.center_lng ?? wp.lng) : waypoints[idx - 1].lng;
              const segDist = distanceMeters(prevLat, prevLng, wp.lat, wp.lng);
              const segEta = Math.round(segDist / estSpeedMps);
              return (
              <div
                key={wp.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2"
              >
                <div className="flex items-center gap-2 overflow-hidden">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sky-600 text-[10px] font-bold text-white">
                    {idx + 1}
                  </span>
                  <div className="truncate">
                    <input
                      value={wp.label || `WP-${idx + 1}`}
                      onChange={(e) => {
                        const val = e.target.value;
                        setWaypoints((prev) =>
                          prev.map((item) => (item.id === wp.id ? { ...item, label: val } : item))
                        );
                      }}
                      className="w-24 bg-transparent text-xs font-semibold text-slate-900 focus:border-b focus:border-sky-500 focus:outline-none"
                    />
                    <div className="font-mono text-[10px] text-slate-500">
                      {wp.lat.toFixed(5)}, {wp.lng.toFixed(5)} • {segDist.toFixed(0)}m (~{segEta}s)
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => moveWaypoint(idx, -1)}
                    disabled={idx === 0}
                    className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => moveWaypoint(idx, 1)}
                    disabled={idx === waypoints.length - 1}
                    className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => setWaypoints((prev) => prev.filter((w) => w.id !== wp.id))}
                    className="rounded p-1 text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
            })
          )}
        </div>

        {/* Mission Execution Controls */}
        <div className="space-y-2 border-t border-slate-200 pt-3">
          <div className="flex gap-2">
            <button
              onClick={onStartMission}
              disabled={waypoints.length === 0 || telemetry?.mission_active}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-40"
            >
              <Play className="h-3.5 w-3.5" />
              Start
            </button>
            <button
              onClick={() =>
                telemetry?.mission_paused ? api.resumeMission() : api.pauseMission()
              }
              disabled={!telemetry?.mission_active}
              className="flex items-center gap-1 rounded-xl bg-amber-100 px-3 py-2 text-xs font-semibold text-amber-800 disabled:opacity-40"
            >
              <Pause className="h-3.5 w-3.5" />
              {telemetry?.mission_paused ? "Resume" : "Pause"}
            </button>
            <button
              onClick={() => api.abortMission()}
              disabled={!telemetry?.mission_active}
              className="flex items-center gap-1 rounded-xl bg-red-100 px-3 py-2 text-xs font-semibold text-red-700 disabled:opacity-40"
            >
              <XOctagon className="h-3.5 w-3.5" />
              Abort
            </button>
            <button
              onClick={() => api.returnHome()}
              disabled={telemetry?.emergency_stop_active}
              className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              title="Return to Home"
            >
              <Home className="h-3.5 w-3.5 text-emerald-600" />
            </button>
          </div>

          <div className="flex gap-1.5">
            <input
              type="text"
              placeholder="Save mission name..."
              value={missionName}
              onChange={(e) => setMissionName(e.target.value)}
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
            />
            <button
              onClick={handleSaveMission}
              disabled={waypoints.length === 0 || !missionName.trim()}
              className="flex items-center gap-1 rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-700 disabled:opacity-40"
            >
              <Save className="h-3.5 w-3.5" />
              Save
            </button>
          </div>
        </div>

        {/* Water Disturbance Filters & Highest Hotspot */}
        <div className="space-y-1.5 border-t border-slate-200 pt-3">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
            <span>Disturbance & Heatmap Filters</span>
            {topHotspot && (
              <span
                className="rounded px-1.5 py-0.5 font-mono text-[10px] text-white"
                style={{ backgroundColor: topHotspot.disturbance.color }}
              >
                Worst 20%: {worst20Ids.size} • Peak WQI {computeWqiScore(topHotspot.reading).toFixed(1)}
              </span>
            )}
          </div>
          {showHeatmap && scoredReadings.length < 10 && (
            <div className="rounded bg-amber-50 px-2 py-1 text-[10px] font-medium text-amber-800 ring-1 ring-amber-200">
              {scoredReadings.length}/10 samples (≥10 recommended for full WQI heatmap)
            </div>
          )}
          <div className="grid grid-cols-3 gap-1.5">
            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value as any)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1 text-[10px] text-slate-800"
            >
              <option value="ALL">All Levels</option>
              <option value="NORMAL">Normal</option>
              <option value="MILD">Mild</option>
              <option value="MODERATE">Moderate</option>
              <option value="HIGH">High</option>
              <option value="CRITICAL">Critical</option>
            </select>
            <select
              value={timeFilter}
              onChange={(e) => setTimeFilter(e.target.value as any)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1 text-[10px] text-slate-800"
            >
              <option value="ALL">All Time</option>
              <option value="1H">Last 1h</option>
              <option value="24H">Last 24h</option>
            </select>
            <select
              value={metricFocus}
              onChange={(e) => setMetricFocus(e.target.value as any)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1 text-[10px] text-slate-800"
            >
              <option value="ALL">All Metrics</option>
              <option value="TEMP">High Temp</option>
              <option value="TURBIDITY">High Turb</option>
              <option value="TDS">High TDS</option>
            </select>
          </div>
        </div>

        {/* Saved Missions */}
        {missions.length > 0 && (
          <div className="border-t border-slate-200 pt-2">
            <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
              <FolderOpen className="h-3.5 w-3.5 text-sky-600" />
              Saved Missions
            </div>
            <div className="max-h-24 space-y-1 overflow-y-auto">
              {missions.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1 text-xs"
                >
                  <button
                    onClick={() => setWaypoints(m.waypoints)}
                    className="truncate text-left font-medium text-sky-700 hover:underline"
                  >
                    {m.name} ({m.waypoints.length})
                  </button>
                  <button
                    onClick={async () => {
                      await api.deleteMission(m.id);
                      onRefreshMissions();
                    }}
                    className="text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
