"use client";

import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Check, Lock, MapPin, Unlock, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { GeoPlace } from "@/lib/geo/types";
import type { FirmsHotspot, PlumeAssessment } from "@/lib/plume/plumeEngine";

interface PlumeMapCanvasProps {
  homePlace: GeoPlace | null;
  incidentPlace: GeoPlace | null;
  assessment: PlumeAssessment;
  hotspots: readonly FirmsHotspot[];
  cartoApiKey: string;
  onTileError: () => void;
  onUpdateHomeCoords?: (lat: number, lng: number) => void;
}

function projectDestination(
  latDeg: number,
  lngDeg: number,
  bearingDeg: number,
  distanceKm: number
): [number, number] {
  const R = 6371;
  const brng = (bearingDeg * Math.PI) / 180;
  const lat1 = (latDeg * Math.PI) / 180;
  const lng1 = (lngDeg * Math.PI) / 180;
  const d = distanceKm / R;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(brng)
  );
  const lng2 =
    lng1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(d) * Math.cos(lat1),
      Math.cos(d) - Math.sin(lat1) * Math.sin(lat2)
    );

  return [(lat2 * 180) / Math.PI, (lng2 * 180) / Math.PI];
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
  cartoApiKey,
  onTileError,
  onUpdateHomeCoords,
}: PlumeMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const lastCameraKeyRef = useRef<string>("");
  const onTileErrorRef = useRef(onTileError);
  const pinEditModeRef = useRef(false);
  const unlockedBeforePinRef = useRef(false);
  const skipNextAutoCameraRef = useRef(false);

  const [unlocked, setUnlocked] = useState(false);
  const [pinEditMode, setPinEditMode] = useState(false);
  const [draftHome, setDraftHome] = useState<{ lat: number; lng: number } | null>(null);

  const initialCenter = incidentPlace ?? homePlace;
  const initialLat = initialCenter?.lat ?? 13.7563;
  const initialLng = initialCenter?.lng ?? 100.5018;

  useEffect(() => {
    onTileErrorRef.current = onTileError;
  }, [onTileError]);

  useEffect(() => {
    pinEditModeRef.current = pinEditMode;
  }, [pinEditMode]);

  // Effect 1: Mount & tear down Leaflet map instance strictly once (or when API key changes)
  // Disables CSS zoom transitions so Strict Mode unmount or zoom interactions never race _leaflet_pos.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const map = L.map(el, {
      center: [initialLat, initialLng],
      zoom: 12,
      minZoom: 5,
      maxZoom: 17,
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
      maxNativeZoom: 18,
      maxZoom: 17,
      attribution: "&copy; OpenStreetMap contributors &copy; CARTO",
    });

    L.control.scale({ imperial: false, position: "bottomleft" }).addTo(map);

    let hasLoadedTile = false;
    let consecutiveErrors = 0;
    let isTearingDown = false;

    tiles.on("tileload", () => {
      hasLoadedTile = true;
      consecutiveErrors = 0;
    });

    tiles.on("tileerror", () => {
      if (isTearingDown || hasLoadedTile) return;
      consecutiveErrors += 1;
      if (consecutiveErrors >= 4) {
        onTileErrorRef.current();
      }
    });

    map.on("click", (e: L.LeafletMouseEvent) => {
      if (!pinEditModeRef.current) return;
      setDraftHome({ lat: e.latlng.lat, lng: e.latlng.lng });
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
          .bindPopup(homePlace?.fullLabelTh ?? "ตำแหน่งบ้าน")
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
        .bindPopup(incidentPlace?.fullLabelTh ?? "จุดความร้อนดาวเทียม")
        .addTo(overlayGroup);
      boundsPoints.push([originLat, originLng]);

      if (assessment.state === "CALM_OR_NEAR_RADIAL_CAUTION") {
        L.circle([originLat, originLng], {
          radius: 4000,
          color: "#B45309",
          fillColor: "#F59E0B",
          fillOpacity: 0.22,
          dashArray: "6 4",
          weight: 2,
        }).addTo(overlayGroup);
      } else if (
        typeof assessment.plumeBearingDeg === "number" &&
        Number.isFinite(assessment.plumeBearingDeg)
      ) {
        const half = assessment.coneHalfAngleDeg ?? 35;
        const coneDistKm = 15;
        const steps = 12;
        const poly: [number, number][] = [[originLat, originLng]];
        for (let i = 0; i <= steps; i += 1) {
          const angle = assessment.plumeBearingDeg - half + (2 * half * i) / steps;
          poly.push(projectDestination(originLat, originLng, angle, coneDistKm));
        }
        L.polygon(poly, {
          color: assessment.state === "DOWNWIND_HIGH_RISK" ? "#B91C1C" : "#0F766E",
          fillColor: assessment.state === "DOWNWIND_HIGH_RISK" ? "#EF4444" : "#14B8A6",
          fillOpacity: 0.22,
          weight: 2,
        }).addTo(overlayGroup);
      }
    }

    // Plot active NASA hotspots in view
    for (const hs of hotspots.slice(0, 80)) {
      if (hs.ageTier !== "active_6h") continue;
      L.circleMarker([hs.lat, hs.lng], {
        radius: 5,
        color: "#B91C1C",
        fillColor: "#EF4444",
        fillOpacity: 0.85,
        weight: 1.5,
      }).addTo(overlayGroup);
    }

    const cameraKey = `${homePlace?.code ?? ""}|${
      homePlace ? `${homePlace.lat.toFixed(4)},${homePlace.lng.toFixed(4)}` : ""
    }|${incidentPlace?.code ?? ""}|${assessment.selectedHotspot?.lat ?? ""},${
      assessment.selectedHotspot?.lng ?? ""
    }`;

    if (!pinEditMode && cameraKey !== lastCameraKeyRef.current) {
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
          homePlace?.coordSource === "gps" || homePlace?.coordSource === "pin" ? 14 : 12;
        map.setView(boundsPoints[0], singleZoom, { animate: false });
      }
    }
  }, [assessment, draftHome, homePlace, hotspots, incidentPlace, pinEditMode]);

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

  const startPinEdit = () => {
    if (!homePlace || !onUpdateHomeCoords) return;
    const map = mapRef.current;
    unlockedBeforePinRef.current = unlocked;
    setDraftHome({ lat: homePlace.lat, lng: homePlace.lng });
    setPinEditMode(true);
    setMapInteractive(true);
    if (map && map.getZoom() < 14) {
      map.setView([homePlace.lat, homePlace.lng], 14, { animate: false });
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
      {/* Crisp Ember Glass Control Toolbar Above Map (never crowds Voyager tiles or +/- zoom) */}
      <div className="space-y-2">
        {pinEditMode ? (
          <>
            <div className="px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-400/35 text-xs font-semibold text-amber-200">
              แตะจุดบ้านบนแผนที่หรือลากหมุด &lsquo;บ้าน&rsquo; ไปตรงตำแหน่งจริง แล้วกดบันทึก
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={savePinEdit}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 border border-orange-500 text-xs sm:text-sm font-bold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all duration-150 active:scale-[0.97]"
              >
                <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>บันทึกจุดบ้านนี้</span>
              </button>
              <button
                type="button"
                onClick={cancelPinEdit}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-white/8 hover:bg-white/14 border border-white/15 text-xs sm:text-sm font-bold text-ink inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all duration-150 active:scale-[0.97]"
              >
                <X className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>ยกเลิก</span>
              </button>
            </div>
          </>
        ) : (
          <div
            className={`grid gap-2 ${
              homePlace && onUpdateHomeCoords ? "grid-cols-2" : "grid-cols-1"
            }`}
          >
            {homePlace && onUpdateHomeCoords && (
              <button
                type="button"
                onClick={startPinEdit}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-white/8 hover:bg-white/14 border border-white/15 text-xs sm:text-sm font-bold text-ink inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all duration-150 active:scale-[0.97]"
              >
                <MapPin className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                <span>ย้ายหมุดบ้าน</span>
              </button>
            )}
            <button
              type="button"
              onClick={toggleInteract}
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all duration-150 active:scale-[0.97] ${
                unlocked
                  ? "bg-orange-600/20 border-orange-400/50 text-amber-200 hover:bg-orange-600/30"
                  : "bg-white/8 hover:bg-white/14 border-white/15 text-ink"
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
                  <span>ปลดล็อกเลื่อนแผนที่</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Isolated Unobstructed Voyager Map Canvas */}
      <div className="isolate relative z-0 rounded-xl overflow-hidden border border-white/20">
        <div ref={containerRef} className="w-full h-[320px] bg-[#F4F2EC]" />
      </div>
    </div>
  );
}
