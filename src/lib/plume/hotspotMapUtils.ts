import type { GeoPlace } from "@/lib/geo/types";
import { haversineDistanceKm, type FirmsHotspot } from "@/lib/plume/plumeEngine";

export type HotspotMapFilter = "all_24h" | "active_6h" | "near_home_50km";

export function buildHotspotSpotKey(hs: FirmsHotspot): string {
  return `${hs.lat.toFixed(4)}|${hs.lng.toFixed(4)}|${hs.acqUtcIso}`;
}

export function filterAndPrioritizeHotspots(
  hotspots: readonly FirmsHotspot[],
  timeFilter: HotspotMapFilter,
  homePlace: GeoPlace | null,
  maxRender = 450
): { filteredTotal: number; rendered: FirmsHotspot[] } {
  const valid = hotspots.filter((hs) => {
    if (hs.confidence === "l") return false;
    if (timeFilter === "active_6h") return hs.ageTier === "active_6h";
    if (timeFilter === "near_home_50km") {
      if (!homePlace) return false;
      return haversineDistanceKm(homePlace.lat, homePlace.lng, hs.lat, hs.lng) <= 50;
    }
    return true;
  });

  const prioritized = [...valid].sort((a, b) => {
    const aActive = a.ageTier === "active_6h" ? 1 : 0;
    const bActive = b.ageTier === "active_6h" ? 1 : 0;
    if (bActive !== aActive) return bActive - aActive;

    if (homePlace) {
      const aDist = haversineDistanceKm(homePlace.lat, homePlace.lng, a.lat, a.lng);
      const bDist = haversineDistanceKm(homePlace.lat, homePlace.lng, b.lat, b.lng);
      const aNear = aDist <= 50 ? 1 : 0;
      const bNear = bDist <= 50 ? 1 : 0;
      if (bNear !== aNear) return bNear - aNear;
    }

    if (b.frp !== a.frp) return b.frp - a.frp;
    return b.acqUtcIso.localeCompare(a.acqUtcIso);
  });

  const sliced = prioritized.slice(0, maxRender);
  // Draw historical_24h underneath and active_6h on top so active red markers remain clear
  sliced.sort((a, b) => {
    const aActive = a.ageTier === "active_6h" ? 1 : 0;
    const bActive = b.ageTier === "active_6h" ? 1 : 0;
    return aActive - bActive;
  });

  return { filteredTotal: valid.length, rendered: sliced };
}
