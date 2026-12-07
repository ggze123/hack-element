import { findNearestPlace } from "@/lib/geo";
import type { GeoIndex, GeoPlace } from "@/lib/geo/types";
import {
  evaluatePlumeExposure,
  haversineDistanceKm,
  PLUME_CONFIG,
  SEVERITY_RANK,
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
  readonly sampleHotspot: FirmsHotspot;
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
      activeHotspots: FirmsHotspot[];
      historicalHotspots: FirmsHotspot[];
      maxFrp: number;
      latestAcqUtcIso: string;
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
        activeHotspots: hs.ageTier === "active_6h" ? [hs] : [],
        historicalHotspots: hs.ageTier === "historical_24h" ? [hs] : [],
        maxFrp: hs.frp,
        latestAcqUtcIso: hs.acqUtcIso,
      });
    } else {
      if (hs.ageTier === "active_6h") {
        existing.activeHotspots.push(hs);
      } else {
        existing.historicalHotspots.push(hs);
      }
      if (hs.frp > existing.maxFrp) existing.maxFrp = hs.frp;
      if (hs.acqUtcIso > existing.latestAcqUtcIso) existing.latestAcqUtcIso = hs.acqUtcIso;
    }
  }

  const items: SituationFeedItem[] = [];
  for (const g of grouped.values()) {
    const activeCount6h = g.activeHotspots.length;
    const historicalCount24h = g.historicalHotspots.length;

    let sampleHotspot: FirmsHotspot;
    let distanceKm: number | null = null;
    let exposurePreview: PlumeAssessment | null = null;
    let isNearbyHome = false;

    if (activeCount6h > 0) {
      if (home && homeWind?.windOk) {
        let bestHs = g.activeHotspots[0];
        let bestAssessment: PlumeAssessment | null = null;

        for (const hs of g.activeHotspots) {
          const assessment = evaluatePlumeExposure({
            fire: { lat: hs.lat, lng: hs.lng, level: "alias" },
            home: { lat: home.lat, lng: home.lng, amphoeCode: home.amphoeCode },
            fireType: "wildfire_open_burn",
            wind: homeWind,
          });
          if (!bestAssessment) {
            bestHs = hs;
            bestAssessment = assessment;
            continue;
          }
          const currRank = SEVERITY_RANK[assessment.state];
          const bestRank = SEVERITY_RANK[bestAssessment.state];
          const currDist = assessment.distanceKm ?? Infinity;
          const bestDist = bestAssessment.distanceKm ?? Infinity;
          if (
            currRank > bestRank ||
            (currRank === bestRank && currDist < bestDist) ||
            (currRank === bestRank &&
              currDist === bestDist &&
              hs.acqUtcIso > bestHs.acqUtcIso)
          ) {
            bestHs = hs;
            bestAssessment = assessment;
          }
        }
        sampleHotspot = bestHs;
        exposurePreview = bestAssessment;
        distanceKm = bestAssessment?.distanceKm ?? null;
      } else if (home) {
        let bestHs = g.activeHotspots[0];
        let bestDist = haversineDistanceKm(bestHs.lat, bestHs.lng, home.lat, home.lng);
        for (const hs of g.activeHotspots.slice(1)) {
          const dist = haversineDistanceKm(hs.lat, hs.lng, home.lat, home.lng);
          if (dist < bestDist || (dist === bestDist && hs.acqUtcIso > bestHs.acqUtcIso)) {
            bestHs = hs;
            bestDist = dist;
          }
        }
        sampleHotspot = bestHs;
        distanceKm = bestDist;
      } else {
        let bestHs = g.activeHotspots[0];
        for (const hs of g.activeHotspots.slice(1)) {
          if (
            hs.acqUtcIso > bestHs.acqUtcIso ||
            (hs.acqUtcIso === bestHs.acqUtcIso && hs.frp > bestHs.frp)
          ) {
            bestHs = hs;
          }
        }
        sampleHotspot = bestHs;
      }
      isNearbyHome = distanceKm !== null && distanceKm <= PLUME_CONFIG.HOME_WATCH_RADIUS_KM;
    } else {
      // Historical-only group (6-24h old): never flag as active nearby threat or DOWNWIND_HIGH_RISK
      if (home) {
        let bestHs = g.historicalHotspots[0];
        let bestDist = haversineDistanceKm(bestHs.lat, bestHs.lng, home.lat, home.lng);
        for (const hs of g.historicalHotspots.slice(1)) {
          const dist = haversineDistanceKm(hs.lat, hs.lng, home.lat, home.lng);
          if (dist < bestDist || (dist === bestDist && hs.acqUtcIso > bestHs.acqUtcIso)) {
            bestHs = hs;
            bestDist = dist;
          }
        }
        sampleHotspot = bestHs;
        distanceKm = bestDist;
      } else {
        let bestHs = g.historicalHotspots[0];
        for (const hs of g.historicalHotspots.slice(1)) {
          if (hs.acqUtcIso > bestHs.acqUtcIso) bestHs = hs;
        }
        sampleHotspot = bestHs;
      }
    }

    items.push({
      place: g.place,
      activeCount6h,
      historicalCount24h,
      maxFrp: g.maxFrp,
      latestAcqUtcIso: g.latestAcqUtcIso,
      isNearbyHome,
      distanceKm,
      exposurePreview,
      sampleHotspot,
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
