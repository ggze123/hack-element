import { findNearestPlace } from "@/lib/geo";
import type { GeoIndex, GeoPlace } from "@/lib/geo/types";
import {
  evaluatePlumeExposure,
  haversineDistanceKm,
  PLUME_CONFIG,
  type FirmsHotspot,
  type PlumeAssessment,
  type WindSnapshot,
} from "@/lib/plume/plumeEngine";

export interface SituationFeedItem {
  readonly place: GeoPlace;
  readonly activeCount6h: number;
  readonly historicalCount24h: number;
  readonly maxFrp: number;
  readonly latestAcqUtcIso: string;
  readonly isNearbyHome: boolean;
  readonly distanceKm: number | null;
  readonly exposurePreview: PlumeAssessment | null;
}

export function buildSituationFeed(params: {
  hotspots: readonly FirmsHotspot[];
  geoIndex: GeoIndex;
  home: GeoPlace | null;
  homeWind: WindSnapshot | null;
  limit?: number;
}): SituationFeedItem[] {
  const { hotspots, geoIndex, home, homeWind, limit = 30 } = params;

  const grouped = new Map<
    string,
    {
      place: GeoPlace;
      activeCount6h: number;
      historicalCount24h: number;
      maxFrp: number;
      latestAcqUtcIso: string;
      sampleHotspot: FirmsHotspot;
    }
  >();

  for (const hs of hotspots) {
    if (hs.confidence === "l") continue;
    const place = findNearestPlace(hs.lat, hs.lng, 50, geoIndex);
    if (!place) continue;

    const existing = grouped.get(place.amphoeCode);
    if (!existing) {
      grouped.set(place.amphoeCode, {
        place,
        activeCount6h: hs.ageTier === "active_6h" ? 1 : 0,
        historicalCount24h: hs.ageTier === "historical_24h" ? 1 : 0,
        maxFrp: hs.frp,
        latestAcqUtcIso: hs.acqUtcIso,
        sampleHotspot: hs,
      });
    } else {
      if (hs.ageTier === "active_6h") {
        existing.activeCount6h += 1;
        if (existing.sampleHotspot.ageTier !== "active_6h" || hs.acqUtcIso > existing.sampleHotspot.acqUtcIso) {
          existing.sampleHotspot = hs;
        }
      } else {
        existing.historicalCount24h += 1;
      }
      if (hs.frp > existing.maxFrp) existing.maxFrp = hs.frp;
      if (hs.acqUtcIso > existing.latestAcqUtcIso) existing.latestAcqUtcIso = hs.acqUtcIso;
    }
  }

  const items: SituationFeedItem[] = [];
  for (const g of grouped.values()) {
    const distanceKm = home
      ? haversineDistanceKm(g.sampleHotspot.lat, g.sampleHotspot.lng, home.lat, home.lng)
      : null;
    const isNearbyHome = distanceKm !== null && distanceKm <= PLUME_CONFIG.HOME_WATCH_RADIUS_KM;

    const exposurePreview =
      home && homeWind && homeWind.windOk
        ? evaluatePlumeExposure({
            fire: { lat: g.sampleHotspot.lat, lng: g.sampleHotspot.lng, level: "amphoe", amphoeCode: g.place.amphoeCode },
            home: { lat: home.lat, lng: home.lng, amphoeCode: home.amphoeCode },
            fireType: "wildfire_open_burn",
            wind: homeWind,
          })
        : null;

    items.push({
      place: g.place,
      activeCount6h: g.activeCount6h,
      historicalCount24h: g.historicalCount24h,
      maxFrp: g.maxFrp,
      latestAcqUtcIso: g.latestAcqUtcIso,
      isNearbyHome,
      distanceKm,
      exposurePreview,
    });
  }

  items.sort((a, b) => {
    // 1. Nearby active hotspots (<= 25 km from home) always come first
    const aNearActive = a.isNearbyHome && a.activeCount6h > 0 ? 1 : 0;
    const bNearActive = b.isNearbyHome && b.activeCount6h > 0 ? 1 : 0;
    if (bNearActive !== aNearActive) return bNearActive - aNearActive;

    if (aNearActive && bNearActive && a.distanceKm !== null && b.distanceKm !== null) {
      return a.distanceKm - b.distanceKm;
    }

    // 2. Active <= 6h groups before historical-only groups
    const aActive = a.activeCount6h > 0 ? 1 : 0;
    const bActive = b.activeCount6h > 0 ? 1 : 0;
    if (bActive !== aActive) return bActive - aActive;

    // 3. Higher active hotspot count, then fresher timestamp
    if (b.activeCount6h !== a.activeCount6h) return b.activeCount6h - a.activeCount6h;
    return b.latestAcqUtcIso.localeCompare(a.latestAcqUtcIso);
  });

  return items.slice(0, limit);
}
