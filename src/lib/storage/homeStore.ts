import { getGeoIndex, isInsideThailandBbox, resolveByCode } from "@/lib/geo";
import type { GeoIndex, GeoPlace, HomeCoordSource } from "@/lib/geo/types";

export const HOME_STORAGE_KEY = "fire_plume_home_v1";

interface StoredHomeV1 {
  schemaVersion: 1;
  code: string;
  level: GeoPlace["level"];
  labelTh: string;
  lat: number;
  lng: number;
  coordSource?: HomeCoordSource;
  accuracyMeters?: number | null;
  updatedAt: string;
}

export function clearHomeState(): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(HOME_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota or LINE WebView SecurityError
  }
}

function clearCorruptedHomeState(): void {
  clearHomeState();
}

export function readHomeState(geoIndex: GeoIndex = getGeoIndex()): GeoPlace | null {
  try {
    if (typeof window === "undefined") {
      return null;
    }
    const raw = window.localStorage.getItem(HOME_STORAGE_KEY);
    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw) as Partial<StoredHomeV1> | null;
    if (
      !parsed ||
      parsed.schemaVersion !== 1 ||
      typeof parsed.code !== "string" ||
      !parsed.code
    ) {
      clearCorruptedHomeState();
      return null;
    }

    const resolved = resolveByCode(parsed.code, geoIndex);
    if (!resolved) {
      clearCorruptedHomeState();
      return null;
    }

    if (
      (parsed.coordSource === "gps" || parsed.coordSource === "pin") &&
      typeof parsed.lat === "number" &&
      typeof parsed.lng === "number" &&
      isInsideThailandBbox(parsed.lat, parsed.lng)
    ) {
      const cleanAccuracy =
        typeof parsed.accuracyMeters === "number" &&
        Number.isFinite(parsed.accuracyMeters) &&
        parsed.accuracyMeters >= 0
          ? Math.round(parsed.accuracyMeters)
          : null;

      return {
        ...resolved,
        lat: parsed.lat,
        lng: parsed.lng,
        coordSource: parsed.coordSource,
        accuracyMeters: cleanAccuracy,
      };
    }

    return resolved;
  } catch {
    clearCorruptedHomeState();
    return null;
  }
}

export function saveHomeState(place: GeoPlace): boolean {
  try {
    if (typeof window === "undefined") {
      return false;
    }
    const payload: StoredHomeV1 = {
      schemaVersion: 1,
      code: place.code,
      level: place.level,
      labelTh: place.fullLabelTh,
      lat: place.lat,
      lng: place.lng,
      coordSource: place.coordSource ?? "catalog",
      accuracyMeters: place.accuracyMeters ?? null,
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(HOME_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}
