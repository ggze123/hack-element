"use client";

import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Compass, Globe, Lock, Navigation2, Unlock, Wind } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLeafletWindFlowLayer, WindSpeedLegend } from "@/components/WindFlowCanvasOverlay";
import { findNearestPlace, getGeoIndex } from "@/lib/geo";
import type { GeoPlace } from "@/lib/geo/types";
import type { SituationFeedItem } from "@/lib/feed/situationFeed";
import {
  buildHotspotSpotKey,
  filterAndPrioritizeHotspots,
  type HotspotMapFilter,
} from "@/lib/plume/hotspotMapUtils";
import {
  bearingToThaiDirection8,
  PLUME_CONFIG,
  windFromToPlumeBearingDeg,
  type FirmsHotspot,
  type WindSnapshot,
} from "@/lib/plume/plumeEngine";
import type { LocalWindAnchor, RegionalWindPoint, RegularWindGrid } from "@/lib/plume/windDisplay";

interface HotspotMapCanvasProps {
  hotspots: readonly FirmsHotspot[];
  situationItems: readonly SituationFeedItem[];
  homePlace: GeoPlace | null;
  homeWind?: WindSnapshot | null;
  regionalWindGrid?: readonly RegionalWindPoint[];
  regularWindGrid?: RegularWindGrid | null;
  timeFilter: HotspotMapFilter;
  selectedSpotKey: string | null;
  onSelectHotspot: (
    hotspot: FirmsHotspot,
    place: GeoPlace | null,
    groupItem: SituationFeedItem | null,
    spotKey: string
  ) => void;
  cartoApiKey: string;
  onTileError: () => void;
}

const THAILAND_BOUNDS: L.LatLngBoundsExpression = [
  [5.6, 97.3],
  [20.5, 105.7],
];

function createHomePinIcon(): L.DivIcon {
  return L.divIcon({
    className: "",
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `<div style="width:28px;height:28px;border-radius:9999px;background:#1C2026;border:3px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.36);display:flex;align-items:center;justify-content:center;color:#ffffff;font-weight:700;font-size:11px;font-family:sans-serif;">บ้าน</div>`,
  });
}

export default function HotspotMapCanvas({
  hotspots,
  situationItems,
  homePlace,
  homeWind = null,
  regionalWindGrid = [],
  regularWindGrid = null,
  timeFilter,
  selectedSpotKey,
  onSelectHotspot,
  cartoApiKey,
  onTileError,
}: HotspotMapCanvasProps) {
  const geo = useMemo(() => getGeoIndex(), []);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const onTileErrorRef = useRef(onTileError);
  const onSelectHotspotRef = useRef(onSelectHotspot);
  const prevFilterRef = useRef<HotspotMapFilter>(timeFilter);

  const [unlocked, setUnlocked] = useState(false);
  const [showWindFlow, setShowWindFlow] = useState(true);
  const [mapMountSeq, setMapMountSeq] = useState(0);
  const [mapZoom, setMapZoom] = useState(6);

  useEffect(() => {
    onTileErrorRef.current = onTileError;
  }, [onTileError]);

  useEffect(() => {
    onSelectHotspotRef.current = onSelectHotspot;
  }, [onSelectHotspot]);

  const situationByAmphoe = useMemo(() => {
    const map = new Map<string, SituationFeedItem>();
    for (const item of situationItems) {
      map.set(item.place.amphoeCode, item);
    }
    return map;
  }, [situationItems]);

  const { rendered } = useMemo(
    () => filterAndPrioritizeHotspots(hotspots, timeFilter, homePlace, 450),
    [homePlace, hotspots, timeFilter]
  );

  const fitThailand = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    map.fitBounds(THAILAND_BOUNDS, { padding: [12, 12], animate: false });
  }, []);

  const zoomNearHome = useCallback(() => {
    const map = mapRef.current;
    if (!map || !homePlace) return;
    map.setView([homePlace.lat, homePlace.lng], 10, { animate: false });
  }, [homePlace]);

  const toggleHomeStreetZoom = useCallback(() => {
    const map = mapRef.current;
    if (!map || !homePlace) return;
    const targetZoom = map.getZoom() < 15 ? 16 : 11;
    map.setView([homePlace.lat, homePlace.lng], targetZoom, { animate: false });
  }, [homePlace]);

  // Mount Leaflet map instance once per Carto key
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const map = L.map(el, {
      preferCanvas: true,
      center: [13.2, 101.2],
      zoom: 6,
      minZoom: 5,
      maxZoom: 19,
      dragging: false,
      scrollWheelZoom: false,
      touchZoom: false,
      zoomAnimation: false,
      fadeAnimation: false,
    });
    mapRef.current = map;

    const overlayGroup = L.layerGroup().addTo(map);
    overlayGroupRef.current = overlayGroup;

    map.fitBounds(THAILAND_BOUNDS, { padding: [12, 12], animate: false });

    const tileUrl = `https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(
      cartoApiKey
    )}`;
    const tiles = L.tileLayer(tileUrl, {
      subdomains: "abcd",
      maxNativeZoom: 19,
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap contributors &copy; CARTO",
    });

    L.control.scale({ imperial: false, position: "bottomleft" }).addTo(map);

    let consecutiveErrors = 0;
    let isTearingDown = false;

    tiles.on("tileload", () => {
      consecutiveErrors = 0;
    });

    tiles.on("tileerror", () => {
      if (isTearingDown) return;
      consecutiveErrors += 1;
      if (consecutiveErrors >= 6) {
        onTileErrorRef.current();
      }
    });

    tiles.addTo(map);
    setMapZoom(map.getZoom());
    map.on("zoomend", () => {
      setMapZoom(map.getZoom());
    });
    setMapMountSeq((seq) => seq + 1);

    return () => {
      isTearingDown = true;
      tiles.off();
      map.stop();
      map.off();
      map.remove();
      mapRef.current = null;
      overlayGroupRef.current = null;
    };
  }, [cartoApiKey]);

  // Auto-focus camera when filter switches to/from near_home_50km
  useEffect(() => {
    const prev = prevFilterRef.current;
    prevFilterRef.current = timeFilter;
    if (timeFilter === "near_home_50km" && homePlace) {
      zoomNearHome();
    } else if (prev === "near_home_50km" && timeFilter !== "near_home_50km") {
      fitThailand();
    }
  }, [fitThailand, homePlace, timeFilter, zoomNearHome]);

  // Render hotspot dots, home pin, 50km ring, and active selection halo
  useEffect(() => {
    const map = mapRef.current;
    const overlayGroup = overlayGroupRef.current;
    if (!map || !overlayGroup) return;

    overlayGroup.clearLayers();

    if (homePlace && timeFilter === "near_home_50km") {
      L.circle([homePlace.lat, homePlace.lng], {
        radius: 50000,
        color: "#0F766E",
        fillColor: "#0F766E",
        fillOpacity: 0.05,
        dashArray: "6 4",
        weight: 1.5,
      }).addTo(overlayGroup);
    }

    let selectedTarget: FirmsHotspot | null = null;

    for (const hs of rendered) {
      const spotKey = buildHotspotSpotKey(hs);
      const isSelected = selectedSpotKey === spotKey;
      if (isSelected) {
        selectedTarget = hs;
      }

      const isActive = hs.ageTier === "active_6h";
      // New signals: solid red dot. Older signals: hollow amber ring, so they read as
      // "seen earlier" rather than an ongoing incident, even without relying on colour.
      const marker = L.circleMarker([hs.lat, hs.lng], {
        radius: isActive ? 6.5 : 4.5,
        color: isActive ? "#FFFFFF" : "#F59E0B",
        fillColor: isActive ? "#DC2626" : "#F59E0B",
        fillOpacity: isActive ? 0.95 : 0.12,
        weight: isActive ? 1.5 : 1.75,
      });

      marker.on("click", () => {
        const nearest = findNearestPlace(hs.lat, hs.lng, 50, geo);
        const groupItem = nearest ? (situationByAmphoe.get(nearest.amphoeCode) ?? null) : null;
        onSelectHotspotRef.current(hs, nearest, groupItem, spotKey);
      });

      marker.addTo(overlayGroup);
    }

    if (selectedTarget) {
      L.circleMarker([selectedTarget.lat, selectedTarget.lng], {
        radius: 11,
        color: "#1C2026",
        fillColor: "#1C2026",
        fillOpacity: 0.15,
        weight: 2.5,
        interactive: false,
      }).addTo(overlayGroup);
    }

    if (homePlace) {
      L.marker([homePlace.lat, homePlace.lng], {
        icon: createHomePinIcon(),
      })
        .bindPopup(homePlace.fullLabelTh)
        .addTo(overlayGroup);
    }
  }, [geo, homePlace, rendered, selectedSpotKey, situationByAmphoe, timeFilter]);

  const windLayerState = useMemo(() => {
    const hasHomeWind =
      Boolean(homeWind?.windOk) &&
      typeof homeWind?.windSpeedKmh === "number" &&
      Number.isFinite(homeWind.windSpeedKmh) &&
      typeof homeWind?.windDirectionFromDeg === "number" &&
      Number.isFinite(homeWind.windDirectionFromDeg);

    const hasSpatialGrid = Boolean(regularWindGrid) || regionalWindGrid.length > 0;
    const speedKmh = hasHomeWind && homeWind ? homeWind.windSpeedKmh! : null;
    const plumeBearingDeg =
      hasHomeWind && homeWind ? windFromToPlumeBearingDeg(homeWind.windDirectionFromDeg!) : null;
    const isLocalCalm = speedKmh !== null && speedKmh < PLUME_CONFIG.CALM_WIND_KMH;
    const isNearHomeView = timeFilter === "near_home_50km" && mapZoom >= 9;

    const localWindAnchor: LocalWindAnchor | null =
      hasHomeWind && homePlace && speedKmh !== null && plumeBearingDeg !== null
        ? { lat: homePlace.lat, lng: homePlace.lng, speedKmh, plumeBearingDeg }
        : null;

    const fallbackUniform =
      !hasSpatialGrid && hasHomeWind && timeFilter === "near_home_50km" && speedKmh !== null && plumeBearingDeg !== null
        ? { speedKmh, plumeBearingDeg }
        : null;

    let badgeBearing: number | null = null;
    let badgeText: string | null = null;
    if (hasHomeWind && speedKmh !== null && plumeBearingDeg !== null && (isNearHomeView || !hasSpatialGrid)) {
      if (isLocalCalm) {
        badgeText = "ลมรอบบ้านสงบ · ควันอาจลอยค้าง";
      } else {
        const dirTh = bearingToThaiDirection8(plumeBearingDeg);
        badgeBearing = plumeBearingDeg;
        badgeText = `ลมรอบบ้าน: ไปทางทิศ${dirTh} · ${speedKmh.toFixed(0)} กม./ชม.`;
      }
    } else if (hasSpatialGrid) {
      badgeText = "กระแสลมตามพื้นที่ (Open-Meteo)";
    }

    return {
      enabled: showWindFlow && (hasSpatialGrid || (hasHomeWind && timeFilter === "near_home_50km")),
      isCalm: Boolean(isLocalCalm && (isNearHomeView || !hasSpatialGrid)),
      uniformWind: fallbackUniform,
      windGrid: regularWindGrid,
      regionalGrid: regionalWindGrid,
      localWindAnchor,
      calmCenter: homePlace ? { lat: homePlace.lat, lng: homePlace.lng } : null,
      badgeBearing,
      badgeText,
    };
  }, [homePlace, homeWind, mapZoom, regionalWindGrid, regularWindGrid, showWindFlow, timeFilter]);

  useLeafletWindFlowLayer({
    mapRef,
    enabled: windLayerState.enabled,
    uniformWind: windLayerState.uniformWind,
    windGrid: windLayerState.windGrid,
    regionalGrid: windLayerState.regionalGrid,
    localWindAnchor: windLayerState.localWindAnchor,
    calmCenter: windLayerState.calmCenter,
    isCalm: windLayerState.isCalm,
    mapReadyVersion: mapMountSeq,
  });

  const toggleInteract = () => {
    const map = mapRef.current;
    if (!map) return;
    if (unlocked) {
      map.dragging.disable();
      map.scrollWheelZoom.disable();
      map.touchZoom.disable();
      setUnlocked(false);
    } else {
      map.dragging.enable();
      map.scrollWheelZoom.enable();
      map.touchZoom.enable();
      setUnlocked(true);
    }
  };

  return (
    <div className="space-y-2.5">
      {/* Legend: what each mark means, shown before the map so nobody reads a dot as a confirmed fire */}
      <section
        aria-label="วิธีอ่านแผนที่"
        className="rounded-xl border border-border bg-ground p-3 space-y-2.5"
      >
        <h4 className="text-sm font-bold text-ink">วิธีอ่านแผนที่</h4>
        <ul className="grid gap-2 sm:grid-cols-3 text-xs text-ink-muted">
          <li className="flex items-start gap-2">
            <span
              aria-hidden="true"
              className="mt-0.5 w-3.5 h-3.5 rounded-full bg-[#DC2626] ring-[1.5px] ring-white shrink-0"
            />
            <span>
              <strong className="block text-ink">สัญญาณใหม่</strong>
              ดาวเทียมจับความร้อนได้ใน 6 ชม. ที่ผ่านมา
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span
              aria-hidden="true"
              className="mt-0.5 w-3.5 h-3.5 rounded-full border-2 border-[#F59E0B] bg-[#F59E0B]/15 shrink-0"
            />
            <span>
              <strong className="block text-ink">สัญญาณเก่า</strong>
              จับได้เมื่อ 6–24 ชม. ก่อน ตอนนี้อาจดับแล้ว
            </span>
          </li>
          {homePlace && (
            <li className="flex items-start gap-2">
              <span
                aria-hidden="true"
                className="mt-0.5 w-3.5 h-3.5 rounded-full bg-[#1C2026] ring-2 ring-white shrink-0"
              />
              <span>
                <strong className="block text-ink">บ้านคุณ</strong>
                ตำแหน่งที่คุณเลือกไว้
              </span>
            </li>
          )}
        </ul>
        <p className="text-xs leading-relaxed text-ink-muted border-t border-border pt-2">
          แต่ละจุดคือ <strong className="text-ink">ความร้อนผิดปกติ</strong> ที่ดาวเทียมจับได้
          ยังไม่ใช่เหตุไฟไหม้ที่ยืนยันแล้ว อาจเป็นการเผาในไร่ ไฟป่า หรือไฟไหม้อาคาร
          ถ้าต้องการยืนยัน ดูประกาศจากหน่วยงานรัฐด้านล่าง
        </p>
      </section>

      {/* Light Compendium Camera & Lock Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={fitThailand}
          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-surface hover:bg-muted border border-border text-xs font-bold text-ink inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <Globe className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
          <span>ทั้งประเทศไทย</span>
        </button>

        {homePlace && (
          <button
            type="button"
            onClick={toggleHomeStreetZoom}
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-surface hover:bg-muted border border-border text-xs font-bold text-ink inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Compass className="w-3.5 h-3.5 text-monitor shrink-0" aria-hidden="true" />
            <span>ซูมรอบบ้าน</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setShowWindFlow((prev) => !prev)}
          aria-pressed={showWindFlow}
          className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
            showWindFlow
              ? "bg-accent border-primary/40 text-accent-foreground hover:bg-primary/15"
              : "bg-surface hover:bg-muted border-border text-ink-muted"
          }`}
        >
          <Wind className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{showWindFlow ? "เส้นลม: เปิด" : "เส้นลม: ปิด"}</span>
        </button>

        <button
          type="button"
          onClick={toggleInteract}
          className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ml-auto ${
            unlocked
              ? "bg-accent border-primary/40 text-accent-foreground hover:bg-primary/15"
              : "bg-surface hover:bg-muted border-border text-ink"
          }`}
        >
          {unlocked ? (
            <>
              <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>ล็อกแผนที่</span>
            </>
          ) : (
            <>
              <Unlock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>แตะเพื่อเลื่อนแผนที่</span>
            </>
          )}
        </button>
      </div>

      {/* Isolated Map Canvas with Vaul Drag Guard */}
      <div data-vaul-no-drag="" className="isolate relative z-0 rounded-xl overflow-hidden border border-border">
        <div ref={containerRef} className="w-full h-[340px] sm:h-[380px] bg-surface-muted" />
        {windLayerState.badgeText && (
          <div className="pointer-events-none absolute top-2.5 right-2.5 z-[1001] max-w-[calc(100%-4.5rem)] rounded-full border border-border/80 bg-surface/92 px-3 py-1.5 text-xs font-semibold text-ink shadow-sm backdrop-blur-xs flex items-center gap-1.5">
            {windLayerState.badgeBearing !== null ? (
              <Navigation2
                className="w-3.5 h-3.5 text-primary shrink-0"
                style={{ transform: `rotate(${windLayerState.badgeBearing}deg)` }}
                fill="currentColor"
                aria-hidden="true"
              />
            ) : (
              <Wind className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
            )}
            <span className="truncate tabular-nums">{windLayerState.badgeText}</span>
          </div>
        )}
      </div>

      {windLayerState.enabled && <WindSpeedLegend />}
    </div>
  );
}
