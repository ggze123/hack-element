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
const MAPS_AT_REGEX = /@(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/;
const MAPS_DATA_PIN_REGEX = /!3d(-?\d{1,3}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/;
const MAPS_QUERY_PARAM_KEYS = ["q", "query", "ll", "center", "destination", "saddr", "daddr"];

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
    const paramCoordMatch = val.trim().match(RAW_COORD_PAIR_REGEX);
    if (paramCoordMatch) {
      return classifyCoords(
        Number(paramCoordMatch[1]),
        Number(paramCoordMatch[2]),
        "ลิงก์ Google Maps"
      );
    }
  }

  const atMatch = fullStr.match(MAPS_AT_REGEX);
  if (atMatch) {
    return classifyCoords(Number(atMatch[1]), Number(atMatch[2]), "ลิงก์ Google Maps");
  }

  return null;
}
