import { isInsideThailandBbox } from "./index";

export type DirectLocationParseResult =
  | {
      readonly kind: "coords";
      readonly lat: number;
      readonly lng: number;
      readonly sourceLabelTh: string;
    }
  | {
      readonly kind: "short_maps_url";
      readonly url: string;
    }
  | {
      readonly kind: "out_of_thailand";
    }
  | null;

const RAW_COORD_PAIR_REGEX =
  /^\s*(-?\d{1,3}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;
const DMS_CORE_PATTERN = String.raw`(-?\d{1,3}(?:\.\d+)?)\s*(?:°\s*(?:(\d{1,2}(?:\.\d+)?)\s*'\s*(?:(\d{1,2}(?:\.\d+)?)\s*"?)?)?)?`;
const DMS_PART_PATTERN = String.raw`(?:([NSEW])\s*${DMS_CORE_PATTERN}|${DMS_CORE_PATTERN}(?:\s*([NSEW]))?)`;
const DMS_PAIR_REGEX = new RegExp(`^${DMS_PART_PATTERN}[,;\\s]+${DMS_PART_PATTERN}$`, "i");
const MAPS_AT_REGEX = /@(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/;
const MAPS_DATA_PIN_REGEX = /!3d(-?\d{1,3}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/;
const MAPS_PATH_COORDS_REGEX =
  /\/maps\/(?:search|place|dir)\/(-?\d{1,3}(?:\.\d+)?),\s*\+?(-?\d{1,3}(?:\.\d+)?)(?:[/?#]|$)/i;
const MAPS_QUERY_PARAM_KEYS = ["q", "query", "ll", "center", "destination", "saddr", "daddr"];

interface ParsedDmsPart {
  value: number;
  axis: "lat" | "lng" | null;
}

function parseDmsPart(
  hem: string | undefined,
  degStr: string | undefined,
  minStr: string | undefined,
  secStr: string | undefined
): ParsedDmsPart | null {
  if (!degStr) return null;
  const normalizedHem = hem?.toUpperCase() ?? null;
  if (degStr.startsWith("-") && normalizedHem) return null;

  const deg = Number(degStr);
  if (!Number.isFinite(deg)) return null;

  const hasMin = minStr !== undefined;
  const hasSec = secStr !== undefined;
  if (degStr.includes(".") && (hasMin || hasSec)) return null;

  const min = hasMin ? Number(minStr) : 0;
  const sec = hasSec ? Number(secStr) : 0;
  if (!Number.isFinite(min) || !Number.isFinite(sec)) return null;

  if (hasSec) {
    if (minStr?.includes(".") || min < 0 || min >= 60 || sec < 0 || sec >= 60) {
      return null;
    }
  } else if (hasMin) {
    if (min < 0 || min >= 60) {
      return null;
    }
  }

  let value = Math.abs(deg) + min / 60 + sec / 3600;
  if (normalizedHem === "S" || normalizedHem === "W" || degStr.startsWith("-")) {
    value = -value;
  }

  const axis: "lat" | "lng" | null =
    normalizedHem === "N" || normalizedHem === "S"
      ? "lat"
      : normalizedHem === "E" || normalizedHem === "W"
        ? "lng"
        : null;

  return { value, axis };
}

/**
 * Parses Google Maps DMS (e.g. `13°36'51.9"N 100°38'50.1"E`), DDM, and directional-hemisphere coordinates.
 */
export function parseDmsOrDirectionalCoords(raw: string): { lat: number; lng: number } | null {
  const normalized = raw
    .trim()
    .replace(/[º˚]/g, "°")
    .replace(/[′’‘]/g, "'")
    .replace(/[″”“]/g, '"')
    .replace(/''/g, '"');

  if (!normalized || !/[°NSEW]/i.test(normalized)) {
    return null;
  }

  const match = normalized.match(DMS_PAIR_REGEX);
  if (!match) return null;

  // Groups 1..4 = alt 1 (lead hem + DMS), Groups 5..8 = alt 2 (DMS + trail hem) for part 1
  const part1 = match[2]
    ? parseDmsPart(match[1], match[2], match[3], match[4])
    : parseDmsPart(match[8], match[5], match[6], match[7]);
  // Groups 9..12 = alt 1, Groups 13..16 = alt 2 for part 2
  const part2 = match[10]
    ? parseDmsPart(match[9], match[10], match[11], match[12])
    : parseDmsPart(match[16], match[13], match[14], match[15]);

  if (!part1 || !part2) return null;
  if (part1.axis !== null && part1.axis === part2.axis) return null;

  if (part1.axis === "lng" || part2.axis === "lat") {
    return { lat: part2.value, lng: part1.value };
  }
  return { lat: part1.value, lng: part2.value };
}

function isValidGlobalLatLng(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

function classifyCoords(lat: number, lng: number, sourceLabelTh: string): DirectLocationParseResult {
  if (!isValidGlobalLatLng(lat, lng)) return null;
  if (!isInsideThailandBbox(lat, lng)) {
    return { kind: "out_of_thailand" };
  }
  return {
    kind: "coords",
    lat: Math.round(lat * 1e5) / 1e5,
    lng: Math.round(lng * 1e5) / 1e5,
    sourceLabelTh,
  };
}

/**
 * Allows only official shortened Google Maps links over HTTPS to prevent SSRF.
 */
export function isAllowedShortMapsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (host === "maps.app.goo.gl") {
      return parsed.pathname.length > 1;
    }
    if (host === "goo.gl") {
      return parsed.pathname.toLowerCase().startsWith("/maps/");
    }
    return false;
  } catch {
    return false;
  }
}

function isGoogleMapsUrl(parsed: URL): boolean {
  const host = parsed.hostname.toLowerCase();
  if (host === "maps.google.com" || host === "maps.google.co.th") return true;
  if (/^(www\.)?google\.(com|co\.th)$/.test(host)) {
    return parsed.pathname.toLowerCase().startsWith("/maps");
  }
  return false;
}

/**
 * Parses pasted decimal coordinates or Google Maps URLs directly on the client (0 API calls).
 */
export function parseDirectLocationInput(raw: string): DirectLocationParseResult {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const coordMatch = trimmed.match(RAW_COORD_PAIR_REGEX);
  if (coordMatch) {
    const lat = Number(coordMatch[1]);
    const lng = Number(coordMatch[2]);
    return classifyCoords(lat, lng, "พิกัดที่วาง");
  }

  const dmsDirect = parseDmsOrDirectionalCoords(trimmed);
  if (dmsDirect) {
    return classifyCoords(dmsDirect.lat, dmsDirect.lng, "ค่าองศา (DMS)");
  }

  let candidateUrlText = trimmed;
  if (/^(?:www\.)?(?:maps\.app\.goo\.gl|goo\.gl\/maps|google\.com\/maps|maps\.google\.com)\//i.test(trimmed)) {
    candidateUrlText = `https://${trimmed}`;
  }

  let parsedUrl: URL | null = null;
  try {
    parsedUrl = new URL(candidateUrlText);
  } catch {
    // Also handle text pasted from Google Maps share sheet containing URL + label
    const embeddedUrl = trimmed.match(/https?:\/\/\S+/i)?.[0];
    if (embeddedUrl) {
      try {
        parsedUrl = new URL(embeddedUrl);
      } catch {
        parsedUrl = null;
      }
    }
  }

  if (!parsedUrl) return null;

  if (isAllowedShortMapsUrl(parsedUrl.toString())) {
    return {
      kind: "short_maps_url",
      url: parsedUrl.toString(),
    };
  }

  if (!isGoogleMapsUrl(parsedUrl)) {
    return null;
  }

  const fullStr = parsedUrl.toString();

  // Prefer !3dlat!4dlng (exact pin) over /@lat,lng (viewport center)
  const dataPinMatch = fullStr.match(MAPS_DATA_PIN_REGEX);
  if (dataPinMatch) {
    return classifyCoords(Number(dataPinMatch[1]), Number(dataPinMatch[2]), "ลิงก์ Google Maps");
  }

  for (const key of MAPS_QUERY_PARAM_KEYS) {
    const val = parsedUrl.searchParams.get(key);
    if (!val) continue;
    const cleanedVal = val.trim().replace(/^loc:\s*/i, "");
    const paramCoordMatch = cleanedVal.match(RAW_COORD_PAIR_REGEX);
    if (paramCoordMatch) {
      return classifyCoords(
        Number(paramCoordMatch[1]),
        Number(paramCoordMatch[2]),
        "ลิงก์ Google Maps"
      );
    }
    const paramDmsMatch = parseDmsOrDirectionalCoords(cleanedVal);
    if (paramDmsMatch) {
      return classifyCoords(paramDmsMatch.lat, paramDmsMatch.lng, "ลิงก์ Google Maps");
    }
  }

  let decodedPathname = parsedUrl.pathname;
  try {
    decodedPathname = decodeURIComponent(parsedUrl.pathname);
  } catch {
    decodedPathname = parsedUrl.pathname;
  }
  const pathCoordMatch = decodedPathname.match(MAPS_PATH_COORDS_REGEX);
  if (pathCoordMatch) {
    return classifyCoords(
      Number(pathCoordMatch[1]),
      Number(pathCoordMatch[2]),
      "ลิงก์ Google Maps"
    );
  }

  const atMatch = fullStr.match(MAPS_AT_REGEX);
  if (atMatch) {
    return classifyCoords(Number(atMatch[1]), Number(atMatch[2]), "ลิงก์ Google Maps");
  }

  return null;
}
