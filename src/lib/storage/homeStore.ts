import {
  getGeoIndex,
  isInsideThailandBbox,
  isTambonCode,
  resolveByCode,
  sanitizeDetailAddressTh,
} from "@/lib/geo";
import type { GeoIndex, GeoPlace, HomeCoordSource } from "@/lib/geo/types";

export const HOME_STORAGE_KEY = "fire_plume_home_v1";

interface StoredHomeV1 {
  schemaVersion: 1;
  code: string;
  level: GeoPlace["level"];
  labelTh: string;
  /** Kept so a subdistrict home can be rebuilt before the subdistrict list has loaded. */
  nameTh?: string;
  zip?: string;
  lat: number;
  lng: number;
  coordSource?: HomeCoordSource;
  accuracyMeters?: number | null;
  detailAddressTh?: string | null;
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

/**
 * Subdistricts load on demand, so at startup a saved ตำบล code is not resolvable yet.
 * Rebuild it from what was saved plus its district instead of discarding the home.
 */
function restoreTambonHome(parsed: Partial<StoredHomeV1>, geoIndex: GeoIndex): GeoPlace | null {
  const code = parsed.code;
  if (typeof code !== "string" || !isTambonCode(code)) return null;
  const parent = geoIndex.byCode.get(code.slice(0, 4));
  if (!parent || parent.level !== "amphoe") return null;
  if (
    typeof parsed.nameTh !== "string" ||
    !parsed.nameTh ||
    typeof parsed.labelTh !== "string" ||
    !parsed.labelTh ||
    typeof parsed.lat !== "number" ||
    typeof parsed.lng !== "number" ||
    !isInsideThailandBbox(parsed.lat, parsed.lng)
  ) {
    return null;
  }
  const zip = typeof parsed.zip === "string" && /^\d{5}$/.test(parsed.zip) ? parsed.zip : parent.zip;
  return {
    ...parent,
    code,
    level: "tambon",
    nameTh: parsed.nameTh,
    prefixTh: parent.prefixTh === "เขต" ? "แขวง" : "ตำบล",
    zip,
    zips: [zip],
    lat: parsed.lat,
    lng: parsed.lng,
    fullLabelTh: parsed.labelTh,
  };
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

    const resolved = resolveByCode(parsed.code, geoIndex) ?? restoreTambonHome(parsed, geoIndex);
    if (!resolved) {
      clearCorruptedHomeState();
      return null;
    }

    if (
      (parsed.coordSource === "gps" ||
        parsed.coordSource === "pin" ||
        parsed.coordSource === "geocode") &&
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
      const cleanDetailAddress = sanitizeDetailAddressTh(parsed.detailAddressTh);

      return {
        ...resolved,
        lat: parsed.lat,
        lng: parsed.lng,
        coordSource: parsed.coordSource,
        accuracyMeters: cleanAccuracy,
        detailAddressTh: cleanDetailAddress,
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
      nameTh: place.nameTh,
      zip: place.zip,
      lat: place.lat,
      lng: place.lng,
      coordSource: place.coordSource ?? "catalog",
      accuracyMeters: place.accuracyMeters ?? null,
      detailAddressTh: sanitizeDetailAddressTh(place.detailAddressTh),
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(HOME_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}
