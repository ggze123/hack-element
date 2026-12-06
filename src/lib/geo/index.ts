import { THAI_GEO_DATA } from "@/data/thaiGeo";
import type { GeoIndex, GeoPlace, HomeCoordSource } from "./types";

const EARTH_RADIUS_KM = 6371;
const THAILAND_BBOX = {
  minLat: 5.5,
  maxLat: 20.6,
  minLng: 97.2,
  maxLng: 105.8,
} as const;

export function isInsideThailandBbox(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= THAILAND_BBOX.minLat &&
    lat <= THAILAND_BBOX.maxLat &&
    lng >= THAILAND_BBOX.minLng &&
    lng <= THAILAND_BBOX.maxLng
  );
}

export function createExactHomePlace(
  basePlace: GeoPlace,
  lat: number,
  lng: number,
  coordSource: Exclude<HomeCoordSource, "catalog">,
  accuracyMeters: number | null = null
): GeoPlace | null {
  if (!isInsideThailandBbox(lat, lng)) {
    return null;
  }
  const roundedLat = Math.round(lat * 1e5) / 1e5;
  const roundedLng = Math.round(lng * 1e5) / 1e5;
  const cleanAccuracy =
    typeof accuracyMeters === "number" && Number.isFinite(accuracyMeters) && accuracyMeters >= 0
      ? Math.round(accuracyMeters)
      : null;

  return {
    ...basePlace,
    lat: roundedLat,
    lng: roundedLng,
    coordSource,
    accuracyMeters: cleanAccuracy,
  };
}

let cachedGeoIndex: GeoIndex | null = null;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function quickDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export function normalizeThaiAdminPrefix(text: string): string {
  return text
    .replace(/แขวง|เขต|ตำบล|อำเภอ|จังหวัด|กิ่งอำเภอ/g, " ")
    .replace(/(?:^|[\s,(])(?:ต|อ|จ)\.\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function formatFullLabel(prefixTh: string, nameTh: string, provinceTh: string): string {
  if (prefixTh === "เขต") {
    return `เขต${nameTh} ${provinceTh}`;
  }
  return `อ.${nameTh} จ.${provinceTh}`;
}

export function getGeoIndex(): GeoIndex {
  if (cachedGeoIndex) {
    return cachedGeoIndex;
  }

  const provinces = THAI_GEO_DATA.provinces;
  const byCode = new Map<string, GeoPlace>();
  const amphoesByProvinceCode = new Map<string, GeoPlace[]>();
  const amphoes: GeoPlace[] = [];
  const aliases: GeoPlace[] = [];

  for (const [code, nameTh, provIdx, isKhet, zipsStr, lat, lng] of THAI_GEO_DATA.amphoes) {
    const [provinceCode, provinceTh] = provinces[provIdx];
    const prefixTh = isKhet === 1 ? "เขต" : "อำเภอ";
    const zips = zipsStr.split("|").filter(Boolean);
    const place: GeoPlace = {
      code,
      level: "amphoe",
      nameTh,
      amphoeCode: code,
      provinceCode,
      provinceTh,
      prefixTh,
      zip: zips[0] ?? "00000",
      zips,
      lat,
      lng,
      fullLabelTh: formatFullLabel(prefixTh, nameTh, provinceTh),
    };
    amphoes.push(place);
    byCode.set(code, place);

    const list = amphoesByProvinceCode.get(provinceCode);
    if (list) {
      list.push(place);
    } else {
      amphoesByProvinceCode.set(provinceCode, [place]);
    }
  }

  for (const [code, nameTh, amphoeCode, lat, lng] of THAI_GEO_DATA.aliases) {
    const parent = byCode.get(amphoeCode);
    if (!parent) continue;
    const place: GeoPlace = {
      code,
      level: "alias",
      nameTh,
      amphoeCode,
      provinceCode: parent.provinceCode,
      provinceTh: parent.provinceTh,
      prefixTh: "โซน",
      zip: parent.zip,
      zips: parent.zips,
      lat,
      lng,
      fullLabelTh: `${nameTh} (${parent.fullLabelTh})`,
    };
    aliases.push(place);
    byCode.set(code, place);
  }

  const places: GeoPlace[] = [...aliases, ...amphoes];
  const provinceNames = provinces.map(([, name]) => name);

  cachedGeoIndex = {
    places,
    amphoes,
    aliases,
    byCode,
    amphoesByProvinceCode,
    provinceNames,
  };
  return cachedGeoIndex;
}

export function resolveByCode(code: string, geoIndex: GeoIndex = getGeoIndex()): GeoPlace | null {
  return geoIndex.byCode.get(code) ?? null;
}

export function searchPlaces(
  query: string,
  limit = 8,
  geoIndex: GeoIndex = getGeoIndex()
): GeoPlace[] {
  const trimmed = query.trim();
  if (!trimmed) {
    return [];
  }

  const isZipQuery = /^\d{3,5}$/.test(trimmed);
  const normalized = normalizeThaiAdminPrefix(trimmed).toLowerCase();
  if (!normalized && !isZipQuery) {
    return [];
  }

  const tokens = normalized.split(/\s+/).filter(Boolean);
  const scored: { place: GeoPlace; score: number }[] = [];

  for (const place of geoIndex.places) {
    let score = 0;

    if (isZipQuery) {
      if (place.zips.some((z) => z === trimmed)) {
        score = place.level === "amphoe" ? 120 : 100;
      } else if (place.zips.some((z) => z.startsWith(trimmed))) {
        score = place.level === "amphoe" ? 80 : 60;
      }
    } else {
      const nameLower = place.nameTh.toLowerCase();
      const provLower = place.provinceTh.toLowerCase();
      const labelLower = place.fullLabelTh.toLowerCase();

      if (nameLower === normalized) {
        score = place.level === "alias" ? 140 : 130;
      } else if (nameLower.startsWith(normalized)) {
        score = place.level === "alias" ? 115 : 110;
      } else if (tokens.every((tok) => labelLower.includes(tok) || nameLower.includes(tok) || provLower.includes(tok))) {
        score = tokens.some((tok) => nameLower.startsWith(tok)) ? 95 : 75;
      }
    }

    if (score > 0) {
      scored.push({ place, score });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.place.fullLabelTh.localeCompare(b.place.fullLabelTh, "th");
  });

  return scored.slice(0, limit).map((item) => item.place);
}

export function findNearestPlace(
  lat: number,
  lng: number,
  maxDistanceKm = 50,
  geoIndex: GeoIndex = getGeoIndex()
): GeoPlace | null {
  if (!isInsideThailandBbox(lat, lng)) {
    return null;
  }

  let best: GeoPlace | null = null;
  let bestDist = Infinity;

  for (const amphoe of geoIndex.amphoes) {
    const dist = quickDistanceKm(lat, lng, amphoe.lat, amphoe.lng);
    if (dist < bestDist) {
      bestDist = dist;
      best = amphoe;
    }
  }

  if (!best || bestDist > maxDistanceKm) {
    return null;
  }

  return best;
}
