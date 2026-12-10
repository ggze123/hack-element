"use client";

import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Check, Lock, MapPin, Navigation2, Unlock, Wind, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLeafletWindFlowLayer, WindSpeedLegend } from "@/components/WindFlowCanvasOverlay";
import type { FireType } from "@/data/playbooks";
import type { GeoPlace } from "@/lib/geo/types";
import {
  haversineDistanceKm,
  PLUME_CONFIG,
  type FirmsHotspot,
  type PlumeAssessment,
} from "@/lib/plume/plumeEngine";
import {
  describeWindStrengthTh,
  projectDestinationLatLng,
  type LocalWindAnchor,
  type RegionalWindPoint,
  type RegularWindGrid,
} from "@/lib/plume/windDisplay";

interface PlumeMapCanvasProps {
  homePlace: GeoPlace | null;
  incidentPlace: GeoPlace | null;
  assessment: PlumeAssessment;
  hotspots: readonly FirmsHotspot[];
  fireType?: FireType;
  windLoading?: boolean;
  regionalWindGrid?: readonly RegionalWindPoint[];
  regularWindGrid?: RegularWindGrid | null;
  cartoApiKey: string;
  onTileError: () => void;
  onUpdateHomeCoords?: (lat: number, lng: number) => void;
  firePickMode?: boolean;
  onPickFirePoint?: (lat: number, lng: number) => void;
  showHistoricalHotspots?: boolean;
  autoPinEditNonce?: number;
}

function createPinIcon(fill: string, label: string, highlighted = false): L.DivIcon {
  const borderColor = highlighted ? "#FDE68A" : "#ffffff";
  const size = highlighted ? 34 : 28;
  const half = size / 2;
  const animStyle = highlighted
    ? "animation:pin-beacon 1.8s cubic-bezier(0.16,1,0.3,1) infinite;"
    : "box-shadow:0 2px 8px rgba(0,0,0,0.36);";
  return L.divIcon({
    className: "",
    iconSize: [size, size],
    iconAnchor: [half, half],
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${fill};border:3px solid ${borderColor};${animStyle}display:flex;align-items:center;justify-content:center;color:#ffffff;font-weight:700;font-size:11px;font-family:sans-serif;cursor:${highlighted ? "grab" : "pointer"};">${label}</div>`,
  });
}

export default function PlumeMapCanvas({
  homePlace,
  incidentPlace,
  assessment,
  hotspots,
  fireType = "wildfire_open_burn",
  windLoading = false,
  regionalWindGrid = [],
  regularWindGrid = null,
  cartoApiKey,
  onTileError,
  onUpdateHomeCoords,
  firePickMode = false,
  onPickFirePoint,
  showHistoricalHotspots = false,
  autoPinEditNonce = 0,
}: PlumeMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const lastCameraKeyRef = useRef<string>("");
  const onTileErrorRef = useRef(onTileError);
  const pinEditModeRef = useRef(false);
  const firePickModeRef = useRef(false);
  const onPickFirePointRef = useRef(onPickFirePoint);
  const unlockedBeforePinRef = useRef(false);
  const skipNextAutoCameraRef = useRef(false);
  const handledPinNonceRef = useRef(0);
  const pinSeedRef = useRef({
    hasHome: Boolean(homePlace),
    lat: homePlace?.lat ?? 13.7563,
    lng: homePlace?.lng ?? 100.5018,
    canUpdate: Boolean(onUpdateHomeCoords),
  });
  pinSeedRef.current = {
    hasHome: Boolean(homePlace),
    lat: homePlace?.lat ?? 13.7563,
    lng: homePlace?.lng ?? 100.5018,
    canUpdate: Boolean(onUpdateHomeCoords),
  };

  const [unlocked, setUnlocked] = useState(false);
  const [pinEditMode, setPinEditMode] = useState(false);
  const [draftHome, setDraftHome] = useState<{ lat: number; lng: number } | null>(null);
  const [showWindFlow, setShowWindFlow] = useState(true);
  const [mapMountSeq, setMapMountSeq] = useState(0);
  const [mapZoom, setMapZoom] = useState(12);

  const initialCenter = incidentPlace ?? homePlace;
  const initialLat = initialCenter?.lat ?? 13.7563;
  const initialLng = initialCenter?.lng ?? 100.5018;
  const windFlowIsCalm =
    assessment.windSpeedKmh !== null && assessment.windSpeedKmh < PLUME_CONFIG.CALM_WIND_KMH;

  useEffect(() => {
    onTileErrorRef.current = onTileError;
  }, [onTileError]);

  useEffect(() => {
    pinEditModeRef.current = pinEditMode;
  }, [pinEditMode]);

  useEffect(() => {
    firePickModeRef.current = firePickMode;
  }, [firePickMode]);

  useEffect(() => {
    onPickFirePointRef.current = onPickFirePoint;
  }, [onPickFirePoint]);

  useEffect(() => {
    if (!firePickMode) return;
    setPinEditMode(false);
    setDraftHome(null);
    const map = mapRef.current;
    if (!map) return;
    map.dragging.enable();
    map.scrollWheelZoom.enable();
    map.touchZoom.enable();
    setUnlocked(true);
  }, [firePickMode]);

  // Effect 1: Mount & tear down Leaflet map instance strictly once (or when API key changes)
  // Disables CSS zoom transitions so Strict Mode unmount or zoom interactions never race _leaflet_pos.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const map = L.map(el, {
      center: [initialLat, initialLng],
      zoom: 12,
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
    lastCameraKeyRef.current = "";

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

    map.on("click", (e: L.LeafletMouseEvent) => {
      if (pinEditModeRef.current) {
        setDraftHome({ lat: e.latlng.lat, lng: e.latlng.lng });
        return;
      }
      if (firePickModeRef.current && onPickFirePointRef.current) {
        onPickFirePointRef.current(e.latlng.lat, e.latlng.lng);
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
      lastCameraKeyRef.current = "";
    };
    // Initial center is only for bootstrapping the map container; Effect 2 syncs camera when target changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartoApiKey]);

  // Effect 2: Sync pins, plume cone, hotspots, and camera strictly when targets/data change
  useEffect(() => {
    const map = mapRef.current;
    const overlayGroup = overlayGroupRef.current;
    if (!map || !overlayGroup) return;

    overlayGroup.clearLayers();
    const boundsPoints: [number, number][] = [];

    const displayHomeLat = pinEditMode && draftHome ? draftHome.lat : homePlace?.lat;
    const displayHomeLng = pinEditMode && draftHome ? draftHome.lng : homePlace?.lng;

    if (typeof displayHomeLat === "number" && typeof displayHomeLng === "number") {
      if (pinEditMode) {
        const marker = L.marker([displayHomeLat, displayHomeLng], {
          icon: createPinIcon("#EA580C", "บ้าน", true),
          draggable: true,
        }).addTo(overlayGroup);
        marker.on("dragend", () => {
          const pos = marker.getLatLng();
          setDraftHome({ lat: pos.lat, lng: pos.lng });
        });
      } else {
        L.marker([displayHomeLat, displayHomeLng], {
          icon: createPinIcon("#0E2439", "บ้าน"),
        })
          .bindPopup(homePlace?.fullLabelTh ?? "บ้านคุณ")
          .addTo(overlayGroup);
      }
      boundsPoints.push([displayHomeLat, displayHomeLng]);
    }

    const originLat = incidentPlace?.lat ?? assessment.selectedHotspot?.lat;
    const originLng = incidentPlace?.lng ?? assessment.selectedHotspot?.lng;

    if (typeof originLat === "number" && typeof originLng === "number") {
      L.marker([originLat, originLng], {
        icon: createPinIcon("#B91C1C", "ไฟ"),
      })
        .bindPopup(incidentPlace?.fullLabelTh ?? "สัญญาณไฟไหม้จากดาวเทียม")
        .addTo(overlayGroup);
      boundsPoints.push([originLat, originLng]);

      if (!windLoading && assessment.state === "CALM_OR_NEAR_RADIAL_CAUTION") {
        const baseKm =
          PLUME_CONFIG.MIN_RADIAL_DISTANCE_KM[incidentPlace ? incidentPlace.level : "alias"];
        const maxKm = PLUME_CONFIG.MAX_RADIUS_KM[fireType];
        const radiusKm =
          typeof assessment.distanceKm === "number" && assessment.distanceKm > baseKm
            ? Math.min(maxKm, Math.ceil(assessment.distanceKm + 0.5))
            : baseKm;

        L.circle([originLat, originLng], {
          radius: radiusKm * 1000,
          color: "#B45309",
          fillColor: "#F59E0B",
          fillOpacity: 0.22,
          dashArray: "6 4",
          weight: 2,
        }).addTo(overlayGroup);
      } else if (
        !windLoading &&
        !windFlowIsCalm &&
        typeof assessment.plumeBearingDeg === "number" &&
        Number.isFinite(assessment.plumeBearingDeg)
      ) {
        const half = assessment.coneHalfAngleDeg ?? 35;
        const coneDistKm = PLUME_CONFIG.MAX_RADIUS_KM[fireType];
        const steps = 12;
        const poly: [number, number][] = [[originLat, originLng]];
        for (let i = 0; i <= steps; i += 1) {
          const angle = assessment.plumeBearingDeg - half + (2 * half * i) / steps;
          poly.push(projectDestinationLatLng(originLat, originLng, angle, coneDistKm));
        }
        const coneColors =
          assessment.state === "DOWNWIND_HIGH_RISK"
            ? { color: "#B91C1C", fillColor: "#EF4444" }
            : assessment.state === "UNLOCATED_INCIDENT_WIND"
              ? { color: "#B45309", fillColor: "#F59E0B" }
              : { color: "#0F766E", fillColor: "#14B8A6" };
        L.polygon(poly, {
          color: coneColors.color,
          fillColor: coneColors.fillColor,
          fillOpacity: 0.22,
          weight: 2,
        }).addTo(overlayGroup);
      }
    }

    // Filter active (or dev-mode all) hotspots and sort nearest to home/incident BEFORE slicing 80
    const focusPoint = incidentPlace ?? homePlace;
    const filteredHotspots = showHistoricalHotspots
      ? [...hotspots]
      : hotspots.filter((hs) => hs.ageTier === "active_6h" && hs.confidence !== "l");
    if (focusPoint) {
      filteredHotspots.sort((a, b) => {
        if (showHistoricalHotspots) {
          const aActive = a.ageTier === "active_6h" && a.confidence !== "l" ? 1 : 0;
          const bActive = b.ageTier === "active_6h" && b.confidence !== "l" ? 1 : 0;
          if (bActive !== aActive) return bActive - aActive;
        }
        return (
          haversineDistanceKm(focusPoint.lat, focusPoint.lng, a.lat, a.lng) -
          haversineDistanceKm(focusPoint.lat, focusPoint.lng, b.lat, b.lng)
        );
      });
    }

    for (const hs of filteredHotspots.slice(0, 80)) {
      if (hs.confidence === "l") {
        if (!showHistoricalHotspots) continue;
        L.circleMarker([hs.lat, hs.lng], {
          radius: 4.5,
          color: "#64748B",
          fillColor: "#94A3B8",
          fillOpacity: 0.45,
          weight: 1.5,
        })
          .bindPopup(`จุดจำลอง (ความมั่นใจต่ำ · ถูกกรองออก) · FRP ${hs.frp} MW`)
          .addTo(overlayGroup);
        continue;
      }

      if (hs.ageTier === "historical_24h") {
        if (!showHistoricalHotspots) continue;
        L.circleMarker([hs.lat, hs.lng], {
          radius: 5,
          color: "#D97706",
          fillColor: "#F59E0B",
          fillOpacity: 0.5,
          dashArray: "3 3",
          weight: 1.5,
        })
          .bindPopup(`สัญญาณเก่า (6–24 ชม. ก่อน) · ความร้อน ${hs.frp} MW`)
          .addTo(overlayGroup);
        continue;
      }

      const marker = L.circleMarker([hs.lat, hs.lng], {
        radius: 5,
        color: "#B91C1C",
        fillColor: "#EF4444",
        fillOpacity: 0.85,
        weight: 1.5,
      });
      if (showHistoricalHotspots) {
        marker.bindPopup(
          `สัญญาณใหม่ (ใน 6 ชม.) · ความร้อน ${hs.frp} MW · ความมั่นใจ ${hs.confidence.toUpperCase()}`
        );
      }
      marker.addTo(overlayGroup);
    }

    const cameraKey = `${homePlace?.code ?? ""}|${
      homePlace ? `${homePlace.lat.toFixed(4)},${homePlace.lng.toFixed(4)}` : ""
    }|${incidentPlace?.code ?? ""}|${
      incidentPlace ? `${incidentPlace.lat.toFixed(4)},${incidentPlace.lng.toFixed(4)}` : ""
    }|${assessment.selectedHotspot?.lat ?? ""},${
      assessment.selectedHotspot?.lng ?? ""
    }`;

    if (!pinEditMode && !firePickMode && cameraKey !== lastCameraKeyRef.current) {
      lastCameraKeyRef.current = cameraKey;
      if (skipNextAutoCameraRef.current) {
        skipNextAutoCameraRef.current = false;
      } else if (boundsPoints.length >= 2) {
        map.fitBounds(L.latLngBounds(boundsPoints), {
          padding: [36, 36],
          maxZoom: 12,
          animate: false,
        });
      } else if (boundsPoints.length === 1) {
        const singleZoom =
          homePlace?.coordSource === "gps" ||
          homePlace?.coordSource === "pin" ||
          homePlace?.coordSource === "geocode"
            ? 15
            : 12;
        map.setView(boundsPoints[0], singleZoom, { animate: false });
      }
    }
  }, [assessment, draftHome, firePickMode, fireType, homePlace, hotspots, incidentPlace, pinEditMode, showHistoricalHotspots, windFlowIsCalm, windLoading]);

  const hasSpatialGrid = Boolean(regularWindGrid) || regionalWindGrid.length > 0;

  const windFlowConfig = useMemo(() => {
    const originLat = incidentPlace?.lat ?? assessment.selectedHotspot?.lat ?? null;
    const originLng = incidentPlace?.lng ?? assessment.selectedHotspot?.lng ?? null;
    const hasBearing =
      typeof assessment.plumeBearingDeg === "number" && Number.isFinite(assessment.plumeBearingDeg);
    const hasSpeed =
      typeof assessment.windSpeedKmh === "number" && Number.isFinite(assessment.windSpeedKmh);

    const anchorLat = originLat ?? homePlace?.lat ?? null;
    const anchorLng = originLng ?? homePlace?.lng ?? null;
    const localWindAnchor: LocalWindAnchor | null =
      hasBearing && hasSpeed && anchorLat !== null && anchorLng !== null
        ? {
            lat: anchorLat,
            lng: anchorLng,
            speedKmh: assessment.windSpeedKmh!,
            plumeBearingDeg: assessment.plumeBearingDeg!,
          }
        : null;

    const uniformWind =
      !hasSpatialGrid && hasBearing && hasSpeed
        ? { speedKmh: assessment.windSpeedKmh!, plumeBearingDeg: assessment.plumeBearingDeg! }
        : null;

    const coneColor =
      assessment.state === "DOWNWIND_HIGH_RISK"
        ? "#B91C1C"
        : assessment.state === "UNLOCATED_INCIDENT_WIND"
          ? "#B45309"
          : "#0F766E";

    const plumeOverlay =
      originLat !== null && originLng !== null && hasBearing
        ? {
            originLat,
            originLng,
            plumeBearingDeg: assessment.plumeBearingDeg!,
            coneDistKm: PLUME_CONFIG.MAX_RADIUS_KM[fireType],
            color: coneColor,
          }
        : null;

    const calmCenter =
      originLat !== null && originLng !== null
        ? { lat: originLat, lng: originLng }
        : homePlace
          ? { lat: homePlace.lat, lng: homePlace.lng }
          : null;

    return { uniformWind, localWindAnchor, plumeOverlay, calmCenter };
  }, [assessment, fireType, hasSpatialGrid, homePlace, incidentPlace]);

  useLeafletWindFlowLayer({
    mapRef,
    enabled: showWindFlow && !windLoading && assessment.state !== "DATA_UNAVAILABLE",
    uniformWind: windFlowConfig.uniformWind,
    windGrid: regularWindGrid,
    regionalGrid: regionalWindGrid,
    localWindAnchor: windFlowConfig.localWindAnchor,
    plumeOverlay: windFlowConfig.plumeOverlay,
    calmCenter: windFlowConfig.calmCenter,
    isCalm: windFlowIsCalm,
    mapReadyVersion: mapMountSeq,
  });

  const windStrength = describeWindStrengthTh(assessment.windSpeedKmh);

  const setMapInteractive = (enable: boolean) => {
    const map = mapRef.current;
    if (!map) return;
    if (enable) {
      map.dragging.enable();
      map.scrollWheelZoom.enable();
      map.touchZoom.enable();
      setUnlocked(true);
    } else {
      map.dragging.disable();
      map.scrollWheelZoom.disable();
      map.touchZoom.disable();
      setUnlocked(false);
    }
  };

  const toggleInteract = () => {
    setMapInteractive(!unlocked);
  };

  useEffect(() => {
    if (!autoPinEditNonce || autoPinEditNonce === handledPinNonceRef.current) return;
    const map = mapRef.current;
    const seed = pinSeedRef.current;
    if (!map || !seed.canUpdate) return;
    handledPinNonceRef.current = autoPinEditNonce;
    setDraftHome({ lat: seed.lat, lng: seed.lng });
    setPinEditMode(true);
    map.dragging.enable();
    map.scrollWheelZoom.enable();
    map.touchZoom.enable();
    setUnlocked(true);
    if (seed.hasHome) {
      if (map.getZoom() < 17) {
        map.setView([seed.lat, seed.lng], 17, { animate: false });
      }
    } else {
      map.setView([seed.lat, seed.lng], 11, { animate: false });
    }
  }, [autoPinEditNonce, mapMountSeq]);

  const startPinEdit = () => {
    if (!onUpdateHomeCoords) return;
    const map = mapRef.current;
    const seed = homePlace
      ? { lat: homePlace.lat, lng: homePlace.lng }
      : { lat: initialLat, lng: initialLng };
    unlockedBeforePinRef.current = unlocked;
    setDraftHome(seed);
    setPinEditMode(true);
    setMapInteractive(true);
    if (map) {
      if (homePlace) {
        if (map.getZoom() < 17) {
          map.setView([seed.lat, seed.lng], 17, { animate: false });
        }
      } else {
        map.setView([seed.lat, seed.lng], 11, { animate: false });
      }
    }
  };

  const savePinEdit = () => {
    if (draftHome && onUpdateHomeCoords) {
      skipNextAutoCameraRef.current = true;
      onUpdateHomeCoords(draftHome.lat, draftHome.lng);
    }
    setPinEditMode(false);
    setDraftHome(null);
    setMapInteractive(false);
  };

  const cancelPinEdit = () => {
    setPinEditMode(false);
    setDraftHome(null);
    setMapInteractive(unlockedBeforePinRef.current);
  };

  return (
    <div className="space-y-2.5">
      {/* Crisp Compendium Control Toolbar Above Map (never crowds Voyager tiles or +/- zoom) */}
      <div className="space-y-2">
        {pinEditMode ? (
          <>
            <div className="px-3 py-2 rounded-xl bg-caution-bg border border-caution-border text-xs font-semibold text-caution">
              แตะที่บ้านของคุณบนแผนที่ หรือลากหมุด &lsquo;บ้าน&rsquo; ไปวางตรงบ้านจริง แล้วกดบันทึก
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={savePinEdit}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-primary hover:bg-primary/90 border border-primary text-xs sm:text-sm font-bold text-primary-foreground inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors duration-150"
              >
                <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>บันทึกตรงนี้เป็นบ้าน</span>
              </button>
              <button
                type="button"
                onClick={cancelPinEdit}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-surface hover:bg-muted border border-border text-xs sm:text-sm font-bold text-ink inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors duration-150"
              >
                <X className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>ยกเลิก</span>
              </button>
            </div>
          </>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {onUpdateHomeCoords && (
              <button
                type="button"
                onClick={startPinEdit}
                className="flex-1 min-w-[132px] min-h-[44px] px-3 py-2 rounded-xl bg-surface hover:bg-muted border border-border text-xs sm:text-sm font-bold text-ink inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors duration-150"
              >
                <MapPin className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                <span>{homePlace ? "ย้ายหมุดบ้าน" : "ปักหมุดบ้าน"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowWindFlow((prev) => !prev)}
              aria-pressed={showWindFlow}
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors duration-150 ${
                showWindFlow
                  ? "bg-accent border-primary/40 text-accent-foreground hover:bg-primary/15"
                  : "bg-surface hover:bg-muted border-border text-ink-muted"
              }`}
            >
              <Wind className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{showWindFlow ? "เส้นลม: เปิด" : "เส้นลม: ปิด"}</span>
            </button>
            <button
              type="button"
              onClick={toggleInteract}
              className={`flex-1 min-w-[140px] min-h-[44px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors duration-150 ${
                unlocked
                  ? "bg-accent border-primary/40 text-accent-foreground hover:bg-primary/15"
                  : "bg-surface hover:bg-muted border-border text-ink"
              }`}
            >
              {unlocked ? (
                <>
                  <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>ล็อกแผนที่</span>
                </>
              ) : (
                <>
                  <Unlock className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>แตะเพื่อเลื่อนแผนที่</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Dev Fire-Pick Hint Banner */}
      {firePickMode && !pinEditMode && (
        <div className="px-3 py-2 rounded-xl bg-caution-bg border border-caution-border text-xs font-semibold text-caution">
          โหมด Dev: แตะตำแหน่งใดก็ได้บนแผนที่เพื่อวางสัญญาณไฟไหม้จำลองทันที
        </div>
      )}

      {/* Isolated Unobstructed Voyager Map Canvas */}
      <div data-vaul-no-drag="" className="isolate relative z-0 rounded-xl overflow-hidden border border-border">
        <div
          ref={containerRef}
          className={`w-full h-[320px] bg-surface-muted ${firePickMode && !pinEditMode ? "cursor-crosshair" : ""}`}
        />
        {!windLoading && assessment.state !== "DATA_UNAVAILABLE" && (
          <div className="pointer-events-none absolute top-2.5 right-2.5 z-[1001] max-w-[calc(100%-4.5rem)] rounded-full border border-border/80 bg-surface/92 px-3 py-1.5 text-xs font-semibold text-ink shadow-sm backdrop-blur-xs flex items-center gap-1.5">
            {mapZoom < 9 && hasSpatialGrid ? (
              <>
                <Wind className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
                <span className="truncate tabular-nums">กระแสลมตามพื้นที่ (Open-Meteo)</span>
              </>
            ) : windFlowIsCalm ? (
              <span>
                {windStrength.labelTh} · ควันอาจลอยค้าง
              </span>
            ) : (
              <>
                <Navigation2
                  className="w-3.5 h-3.5 text-primary shrink-0"
                  style={{ transform: `rotate(${assessment.plumeBearingDeg ?? 0}deg)` }}
                  fill="currentColor"
                  aria-hidden="true"
                />
                <span className="truncate tabular-nums">
                  {assessment.plumeDirectionTh ? `ไปทางทิศ${assessment.plumeDirectionTh}` : windStrength.labelTh}
                  {assessment.windSpeedKmh !== null ? ` · ${assessment.windSpeedKmh.toFixed(0)} กม./ชม.` : ""}
                </span>
              </>
            )}
          </div>
        )}
      </div>

      {showWindFlow && !windLoading && assessment.state !== "DATA_UNAVAILABLE" && <WindSpeedLegend />}
    </div>
  );
}
