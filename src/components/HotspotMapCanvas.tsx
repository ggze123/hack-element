"use client";

import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Compass, Globe, Lock, Unlock } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { findNearestPlace, getGeoIndex } from "@/lib/geo";
import type { GeoPlace } from "@/lib/geo/types";
import type { SituationFeedItem } from "@/lib/feed/situationFeed";
import {
  buildHotspotSpotKey,
  filterAndPrioritizeHotspots,
  type HotspotMapFilter,
} from "@/lib/plume/hotspotMapUtils";
import type { FirmsHotspot } from "@/lib/plume/plumeEngine";

interface HotspotMapCanvasProps {
  hotspots: readonly FirmsHotspot[];
  situationItems: readonly SituationFeedItem[];
  homePlace: GeoPlace | null;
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

  const { filteredTotal, rendered } = useMemo(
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

  // Mount Leaflet map instance once per Carto key
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const map = L.map(el, {
      preferCanvas: true,
      center: [13.2, 101.2],
      zoom: 6,
      minZoom: 5,
      maxZoom: 15,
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
      maxNativeZoom: 18,
      maxZoom: 15,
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
      const marker = L.circleMarker([hs.lat, hs.lng], {
        radius: isActive ? 6 : 4.5,
        color: isActive ? "#991B1B" : "#92400E",
        fillColor: isActive ? "#DC2626" : "#D97706",
        fillOpacity: isActive ? 0.88 : 0.72,
        weight: isActive ? 1.5 : 1,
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
            onClick={zoomNearHome}
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-surface hover:bg-muted border border-border text-xs font-bold text-ink inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Compass className="w-3.5 h-3.5 text-monitor shrink-0" aria-hidden="true" />
            <span>ซูมรอบบ้าน</span>
          </button>
        )}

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
              <span>ปลดล็อกเลื่อนแผนที่</span>
            </>
          )}
        </button>
      </div>

      {/* Isolated Map Canvas with Vaul Drag Guard */}
      <div data-vaul-no-drag="" className="isolate relative z-0 rounded-xl overflow-hidden border border-border">
        <div ref={containerRef} className="w-full h-[340px] sm:h-[380px] bg-surface-muted" />
      </div>

      {/* Legend Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
            <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626] border border-[#991B1B] inline-block shrink-0" />
            ล่าสุด &le; 6 ชม.
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
            <span className="w-2.5 h-2.5 rounded-full bg-[#D97706] border border-[#92400E] inline-block shrink-0" />
            ย้อนหลัง 6–24 ชม.
          </span>
          {homePlace && (
            <span className="inline-flex items-center gap-1.5 font-medium text-ink">
              <span className="w-2.5 h-2.5 rounded-full bg-shell inline-block shrink-0" />
              ตำแหน่งบ้าน
            </span>
          )}
        </div>
        <span className="tabular-nums font-semibold">
          {filteredTotal > rendered.length
            ? `แสดง ${rendered.length} จาก ${filteredTotal} จุด`
            : `แสดง ${rendered.length} จุด`}
        </span>
      </div>
    </div>
  );
}
