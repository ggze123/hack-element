import { hasForbiddenEntity } from "@/lib/compliance/forbiddenGuard";
import { isInsideThailandBbox } from "@/lib/geo";
import { isAllowedShortMapsUrl, parseDirectLocationInput } from "@/lib/geo/parseDirectLocation";

export type GeocodeProviderName = "longdo" | "mapbox" | "photon";
export type ReverseProviderName = "longdo" | "mapbox" | "nominatim";

export interface SoiSearchCandidate {
  readonly id: string;
  readonly labelTh: string;
  readonly sublabelTh: string;
  readonly lat: number;
  readonly lng: number;
  readonly provider: GeocodeProviderName;
}

export interface GeocodeSearchResponse {
  readonly ok: boolean;
  readonly query: string;
  readonly provider: GeocodeProviderName | "cache" | "none";
  readonly cacheHit: boolean;
  readonly results: readonly SoiSearchCandidate[];
  readonly errorCode?: string;
}

export interface ReverseGeocodeResponse {
  readonly ok: boolean;
  readonly lat: number;
  readonly lng: number;
  readonly detailAddressTh: string | null;
  readonly provider: ReverseProviderName | "cache" | "none";
  readonly cacheHit: boolean;
}

export interface ShortUrlResolveResponse {
  readonly ok: boolean;
  readonly lat?: number;
  readonly lng?: number;
  readonly errorCode?: string;
}

const MAX_CACHE_ENTRIES = 500;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const LONGDO_WINDOW_MS = 60 * 1000;
const MAX_LONGDO_RPM = 55;
const MIN_NOMINATIM_INTERVAL_MS = 1100;
const LONGDO_TIMEOUT_MS = 2500;
const MAPBOX_TIMEOUT_MS = 2500;
const PHOTON_TIMEOUT_MS = 3000;
const NOMINATIM_TIMEOUT_MS = 2500;
const SHORT_URL_TIMEOUT_MS = 3500;
const MAX_SHORT_URL_HOPS = 3;

interface CacheEntry<T> {
  readonly value: T;
  readonly expiresAtMs: number;
}

const searchCache = new Map<string, CacheEntry<GeocodeSearchResponse>>();
const reverseCache = new Map<string, CacheEntry<ReverseGeocodeResponse>>();
const inflightSearch = new Map<string, Promise<GeocodeSearchResponse>>();
const inflightReverse = new Map<string, Promise<ReverseGeocodeResponse>>();

let longdoCallTimestampsMs: number[] = [];
let lastNominatimCallAtMs = 0;

export function clearGeocodeCachesForTest(): void {
  searchCache.clear();
  reverseCache.clear();
  inflightSearch.clear();
  inflightReverse.clear();
  lastNominatimCallAtMs = 0;
}

export function resetLongdoRateWindowForTest(): void {
  longdoCallTimestampsMs = [];
}

export function setLongdoHitsForTest(count: number, nowMs: number = Date.now()): void {
  longdoCallTimestampsMs = Array.from({ length: Math.max(0, count) }, () => nowMs);
}

function pruneAndCheckLongdoQuota(nowMs: number = Date.now()): boolean {
  longdoCallTimestampsMs = longdoCallTimestampsMs.filter((t) => nowMs - t < LONGDO_WINDOW_MS);
  if (longdoCallTimestampsMs.length >= MAX_LONGDO_RPM) {
    return false;
  }
  longdoCallTimestampsMs.push(nowMs);
  return true;
}

function getLru<T>(cache: Map<string, CacheEntry<T>>, key: string, nowMs: number): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAtMs <= nowMs) {
    cache.delete(key);
    return null;
  }
  // Refresh LRU order
  cache.delete(key);
  cache.set(key, entry);
  return entry.value;
}

function setLru<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T, nowMs: number): void {
  if (cache.has(key)) {
    cache.delete(key);
  }
  cache.set(key, { value, expiresAtMs: nowMs + CACHE_TTL_MS });
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
}

function cleanTextBase(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, " ")
    .replace(/\p{Emoji_Presentation}|\p{Extended_Pictographic}|\uFE0F/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function sanitizeSoiLabel(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = cleanTextBase(raw);
  if (!cleaned) return null;
  if (hasForbiddenEntity(cleaned)) return null;
  return cleaned.slice(0, 100);
}

function sanitizeSublabel(raw: string | null | undefined): string {
  if (typeof raw !== "string") return "";
  const cleaned = cleanTextBase(raw);
  if (!cleaned || hasForbiddenEntity(cleaned)) return "";
  return cleaned.slice(0, 120);
}

function roundCoord4(val: number): number {
  const r = Math.round(val * 1e4) / 1e4;
  return Object.is(r, -0) ? 0 : r;
}

function roundCoord5(val: number): number {
  const r = Math.round(val * 1e5) / 1e5;
  return Object.is(r, -0) ? 0 : r;
}

function logGeocodeTelemetry(params: {
  route: "/api/geocode" | "/api/reverse";
  provider: string;
  cacheHit: boolean;
  resultCount: number;
  startedAtMs: number;
}): void {
  console.log(
    JSON.stringify({
      route: params.route,
      provider: params.provider,
      cacheHit: params.cacheHit,
      resultCount: params.resultCount,
      latencyMs: Math.max(0, Date.now() - params.startedAtMs),
    })
  );
}

async function fetchJsonWithTimeout(
  url: string,
  timeoutMs: number,
  fetchImpl: typeof fetch,
  headers?: Record<string, string>
): Promise<{ status: number; data: unknown } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: "GET",
      signal: controller.signal,
      headers,
      cache: "no-store",
    });
    if (!res.ok) {
      return { status: res.status, data: null };
    }
    const data: unknown = await res.json();
    return { status: res.status, data };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function searchWithLongdo(
  query: string,
  apiKey: string,
  fetchImpl: typeof fetch
): Promise<SoiSearchCandidate[] | null> {
  const endpoint = `https://search.longdo.com/mapsearch/json/search?keyword=${encodeURIComponent(
    query
  )}&limit=6&locale=th&key=${encodeURIComponent(apiKey)}`;
  const res = await fetchJsonWithTimeout(endpoint, LONGDO_TIMEOUT_MS, fetchImpl);
  if (!res || !res.data || typeof res.data !== "object") return null;

  const rawList = (res.data as { data?: unknown }).data;
  if (!Array.isArray(rawList)) return null;

  const results: SoiSearchCandidate[] = [];
  for (let i = 0; i < rawList.length; i++) {
    const row = rawList[i] as {
      id?: unknown;
      name?: unknown;
      address?: unknown;
      lat?: unknown;
      lon?: unknown;
    };
    const lat = Number(row?.lat);
    const lng = Number(row?.lon);
    if (!isInsideThailandBbox(lat, lng)) continue;
    const labelTh = sanitizeSoiLabel(typeof row?.name === "string" ? row.name : "");
    if (!labelTh) continue;
    const sublabelTh = sanitizeSublabel(typeof row?.address === "string" ? row.address : "");
    results.push({
      id: `longdo-${typeof row?.id === "string" || typeof row?.id === "number" ? String(row.id) : i}`,
      labelTh,
      sublabelTh,
      lat: roundCoord5(lat),
      lng: roundCoord5(lng),
      provider: "longdo",
    });
  }
  return results;
}

async function searchWithMapbox(
  query: string,
  accessToken: string,
  fetchImpl: typeof fetch
): Promise<SoiSearchCandidate[] | null> {
  const endpoint = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(
    query
  )}.json?country=th&language=th&limit=6&access_token=${encodeURIComponent(accessToken)}`;
  const res = await fetchJsonWithTimeout(endpoint, MAPBOX_TIMEOUT_MS, fetchImpl);
  if (!res || !res.data || typeof res.data !== "object") return null;

  const features = (res.data as { features?: unknown }).features;
  if (!Array.isArray(features)) return null;

  const results: SoiSearchCandidate[] = [];
  for (let i = 0; i < features.length; i++) {
    const feat = features[i] as {
      id?: unknown;
      text?: unknown;
      place_name?: unknown;
      center?: unknown;
    };
    if (!Array.isArray(feat?.center) || feat.center.length < 2) continue;
    const lng = Number(feat.center[0]);
    const lat = Number(feat.center[1]);
    if (!isInsideThailandBbox(lat, lng)) continue;
    const rawPrimary = typeof feat?.text === "string" ? feat.text : "";
    const rawFull = typeof feat?.place_name === "string" ? feat.place_name : "";
    const labelTh = sanitizeSoiLabel(rawPrimary || rawFull);
    if (!labelTh) continue;
    const sublabelTh = sanitizeSublabel(rawFull !== labelTh ? rawFull : "");
    results.push({
      id: `mapbox-${typeof feat?.id === "string" ? feat.id : i}`,
      labelTh,
      sublabelTh,
      lat: roundCoord5(lat),
      lng: roundCoord5(lng),
      provider: "mapbox",
    });
  }
  return results;
}

async function searchWithPhoton(
  query: string,
  fetchImpl: typeof fetch
): Promise<SoiSearchCandidate[] | null> {
  const endpoint = `https://photon.komoot.io/api/?q=${encodeURIComponent(
    query
  )}&limit=6&bbox=97.2,5.5,105.8,20.6`;
  const res = await fetchJsonWithTimeout(endpoint, PHOTON_TIMEOUT_MS, fetchImpl, {
    Accept: "application/json",
  });
  if (!res || !res.data || typeof res.data !== "object") return null;

  const features = (res.data as { features?: unknown }).features;
  if (!Array.isArray(features)) return null;

  const results: SoiSearchCandidate[] = [];
  for (let i = 0; i < features.length; i++) {
    const feat = features[i] as {
      geometry?: { coordinates?: unknown };
      properties?: {
        osm_id?: unknown;
        name?: unknown;
        street?: unknown;
        district?: unknown;
        locality?: unknown;
        city?: unknown;
        state?: unknown;
      };
    };
    const coords = feat?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) continue;
    const lng = Number(coords[0]);
    const lat = Number(coords[1]);
    if (!isInsideThailandBbox(lat, lng)) continue;

    const p = feat?.properties;
    const primaryRaw =
      typeof p?.name === "string" && p.name.trim()
        ? p.name
        : typeof p?.street === "string"
          ? p.street
          : "";
    const labelTh = sanitizeSoiLabel(primaryRaw);
    if (!labelTh) continue;

    const subParts = [p?.street, p?.locality ?? p?.district, p?.city, p?.state]
      .filter((v): v is string => typeof v === "string" && v.trim().length > 0 && v.trim() !== labelTh)
      .slice(0, 3);
    const sublabelTh = sanitizeSublabel(subParts.join(" · "));

    results.push({
      id: `photon-${typeof p?.osm_id === "number" || typeof p?.osm_id === "string" ? String(p.osm_id) : i}`,
      labelTh,
      sublabelTh,
      lat: roundCoord5(lat),
      lng: roundCoord5(lng),
      provider: "photon",
    });
  }
  return results;
}

export async function searchSoiServer(
  rawQuery: string,
  options?: {
    fetchImpl?: typeof fetch;
    longdoKey?: string;
    mapboxToken?: string;
  }
): Promise<GeocodeSearchResponse> {
  const startedAtMs = Date.now();
  const normalizedQuery = rawQuery.replace(/\s+/g, " ").trim().slice(0, 120);
  if (normalizedQuery.length < 2) {
    return {
      ok: false,
      query: normalizedQuery,
      provider: "none",
      cacheHit: false,
      results: [],
      errorCode: "QUERY_TOO_SHORT",
    };
  }

  const cacheKey = normalizedQuery.toLowerCase();
  const cached = getLru(searchCache, cacheKey, startedAtMs);
  if (cached) {
    const cachedResponse: GeocodeSearchResponse = {
      ...cached,
      cacheHit: true,
    };
    logGeocodeTelemetry({
      route: "/api/geocode",
      provider: "cache",
      cacheHit: true,
      resultCount: cachedResponse.results.length,
      startedAtMs,
    });
    return cachedResponse;
  }

  const existingInflight = inflightSearch.get(cacheKey);
  if (existingInflight) {
    return existingInflight;
  }

  const fetchImpl = options?.fetchImpl ?? fetch;
  const longdoKey = (options?.longdoKey ?? process.env.LONGDO_MAP_API_KEY)?.trim() ?? "";
  const mapboxToken = (options?.mapboxToken ?? process.env.MAPBOX_ACCESS_TOKEN)?.trim() ?? "";

  const workPromise = (async (): Promise<GeocodeSearchResponse> => {
    let provider: GeocodeProviderName | "none" = "none";
    let results: SoiSearchCandidate[] = [];
    let anyProviderSucceeded = false;

    if (longdoKey && pruneAndCheckLongdoQuota(Date.now())) {
      const longdoResults = await searchWithLongdo(normalizedQuery, longdoKey, fetchImpl);
      if (longdoResults !== null) {
        anyProviderSucceeded = true;
        provider = "longdo";
        results = longdoResults;
      }
    }

    if (results.length === 0 && mapboxToken) {
      const mapboxResults = await searchWithMapbox(normalizedQuery, mapboxToken, fetchImpl);
      if (mapboxResults !== null) {
        anyProviderSucceeded = true;
        provider = "mapbox";
        results = mapboxResults;
      }
    }

    if (results.length === 0) {
      const photonResults = await searchWithPhoton(normalizedQuery, fetchImpl);
      if (photonResults !== null) {
        anyProviderSucceeded = true;
        provider = "photon";
        results = photonResults;
      }
    }

    const payload: GeocodeSearchResponse = {
      ok: anyProviderSucceeded,
      query: normalizedQuery,
      provider,
      cacheHit: false,
      results: results.slice(0, 6),
      ...(anyProviderSucceeded ? {} : { errorCode: "UPSTREAM_GEOCODE_UNAVAILABLE" }),
    };

    if (anyProviderSucceeded) {
      setLru(searchCache, cacheKey, payload, Date.now());
    }

    logGeocodeTelemetry({
      route: "/api/geocode",
      provider,
      cacheHit: false,
      resultCount: payload.results.length,
      startedAtMs,
    });

    return payload;
  })();

  inflightSearch.set(cacheKey, workPromise);
  try {
    return await workPromise;
  } finally {
    inflightSearch.delete(cacheKey);
  }
}

async function reverseWithLongdo(
  lat: number,
  lng: number,
  apiKey: string,
  fetchImpl: typeof fetch
): Promise<string | null> {
  const endpoint = `https://api.longdo.com/map/services/address?lon=${lng}&lat=${lat}&locale=th&noelevation=1&key=${encodeURIComponent(
    apiKey
  )}`;
  const res = await fetchJsonWithTimeout(endpoint, LONGDO_TIMEOUT_MS, fetchImpl);
  if (!res || !res.data || typeof res.data !== "object") return null;

  const d = res.data as {
    road?: unknown;
    aoi?: unknown;
    subdistrict?: unknown;
  };
  const road = typeof d.road === "string" ? d.road.trim() : "";
  const aoi = typeof d.aoi === "string" ? d.aoi.trim() : "";
  const subdistrict = typeof d.subdistrict === "string" ? d.subdistrict.trim() : "";

  const candidate = road || aoi || subdistrict;
  return sanitizeSoiLabel(candidate);
}

async function reverseWithMapbox(
  lat: number,
  lng: number,
  accessToken: string,
  fetchImpl: typeof fetch
): Promise<string | null> {
  const endpoint = `https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json?country=th&language=th&types=address,street,neighborhood,poi&limit=1&access_token=${encodeURIComponent(
    accessToken
  )}`;
  const res = await fetchJsonWithTimeout(endpoint, MAPBOX_TIMEOUT_MS, fetchImpl);
  if (!res || !res.data || typeof res.data !== "object") return null;

  const features = (res.data as { features?: unknown }).features;
  if (!Array.isArray(features) || features.length === 0) return null;
  const feat = features[0] as { text?: unknown };
  return sanitizeSoiLabel(typeof feat?.text === "string" ? feat.text : "");
}

async function reverseWithNominatim(
  lat: number,
  lng: number,
  fetchImpl: typeof fetch
): Promise<string | null> {
  const nowMs = Date.now();
  if (nowMs - lastNominatimCallAtMs < MIN_NOMINATIM_INTERVAL_MS) {
    return null;
  }
  lastNominatimCallAtMs = nowMs;

  const endpoint = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=th&zoom=17`;
  const res = await fetchJsonWithTimeout(endpoint, NOMINATIM_TIMEOUT_MS, fetchImpl, {
    "User-Agent": "thunfire/1.0 (https://thunfire.vercel.app)",
    Accept: "application/json",
  });
  if (!res || !res.data || typeof res.data !== "object") return null;

  const addr = (res.data as { address?: unknown }).address as
    | {
        road?: unknown;
        neighbourhood?: unknown;
        suburb?: unknown;
        quarter?: unknown;
      }
    | undefined;
  const candidate =
    (typeof addr?.road === "string" && addr.road.trim()) ||
    (typeof addr?.neighbourhood === "string" && addr.neighbourhood.trim()) ||
    (typeof addr?.quarter === "string" && addr.quarter.trim()) ||
    (typeof addr?.suburb === "string" && addr.suburb.trim()) ||
    "";
  return sanitizeSoiLabel(candidate);
}

export async function reverseGeocodeServer(
  lat: number,
  lng: number,
  options?: {
    fetchImpl?: typeof fetch;
    longdoKey?: string;
    mapboxToken?: string;
  }
): Promise<ReverseGeocodeResponse> {
  const startedAtMs = Date.now();
  if (!isInsideThailandBbox(lat, lng)) {
    return {
      ok: false,
      lat,
      lng,
      detailAddressTh: null,
      provider: "none",
      cacheHit: false,
    };
  }

  const rLat = roundCoord4(lat);
  const rLng = roundCoord4(lng);
  const cacheKey = `${rLat.toFixed(4)},${rLng.toFixed(4)}`;

  const cached = getLru(reverseCache, cacheKey, startedAtMs);
  if (cached) {
    const cachedResp: ReverseGeocodeResponse = {
      ...cached,
      cacheHit: true,
    };
    logGeocodeTelemetry({
      route: "/api/reverse",
      provider: "cache",
      cacheHit: true,
      resultCount: cachedResp.detailAddressTh ? 1 : 0,
      startedAtMs,
    });
    return cachedResp;
  }

  const existingInflight = inflightReverse.get(cacheKey);
  if (existingInflight) {
    return existingInflight;
  }

  const fetchImpl = options?.fetchImpl ?? fetch;
  const longdoKey = (options?.longdoKey ?? process.env.LONGDO_MAP_API_KEY)?.trim() ?? "";
  const mapboxToken = (options?.mapboxToken ?? process.env.MAPBOX_ACCESS_TOKEN)?.trim() ?? "";

  const workPromise = (async (): Promise<ReverseGeocodeResponse> => {
    let provider: ReverseProviderName | "none" = "none";
    let detailAddressTh: string | null = null;

    if (longdoKey && pruneAndCheckLongdoQuota(Date.now())) {
      const label = await reverseWithLongdo(rLat, rLng, longdoKey, fetchImpl);
      if (label) {
        provider = "longdo";
        detailAddressTh = label;
      }
    }

    if (!detailAddressTh && mapboxToken) {
      const label = await reverseWithMapbox(rLat, rLng, mapboxToken, fetchImpl);
      if (label) {
        provider = "mapbox";
        detailAddressTh = label;
      }
    }

    if (!detailAddressTh) {
      const label = await reverseWithNominatim(rLat, rLng, fetchImpl);
      if (label) {
        provider = "nominatim";
        detailAddressTh = label;
      }
    }

    const payload: ReverseGeocodeResponse = {
      ok: Boolean(detailAddressTh),
      lat: rLat,
      lng: rLng,
      detailAddressTh,
      provider,
      cacheHit: false,
    };

    if (payload.ok) {
      setLru(reverseCache, cacheKey, payload, Date.now());
    }

    logGeocodeTelemetry({
      route: "/api/reverse",
      provider,
      cacheHit: false,
      resultCount: detailAddressTh ? 1 : 0,
      startedAtMs,
    });

    return payload;
  })();

  inflightReverse.set(cacheKey, workPromise);
  try {
    return await workPromise;
  } finally {
    inflightReverse.delete(cacheKey);
  }
}

function isAllowedRedirectTarget(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    return /(?:^|\.)(?:google\.com|google\.co\.th|goo\.gl|maps\.app\.goo\.gl)$/i.test(
      parsed.hostname
    );
  } catch {
    return false;
  }
}

export async function resolveShortMapsUrlServer(
  rawUrl: string,
  options?: { fetchImpl?: typeof fetch }
): Promise<ShortUrlResolveResponse> {
  if (!isAllowedShortMapsUrl(rawUrl)) {
    return { ok: false, errorCode: "DISALLOWED_URL" };
  }

  const fetchImpl = options?.fetchImpl ?? fetch;
  let currentUrl = rawUrl.trim();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SHORT_URL_TIMEOUT_MS);

  try {
    for (let hop = 0; hop < MAX_SHORT_URL_HOPS; hop++) {
      const parsedCurrent = parseDirectLocationInput(currentUrl);
      if (parsedCurrent?.kind === "coords") {
        return { ok: true, lat: parsedCurrent.lat, lng: parsedCurrent.lng };
      }
      if (parsedCurrent?.kind === "out_of_thailand") {
        return { ok: false, errorCode: "OUT_OF_THAILAND" };
      }

      const res = await fetchImpl(currentUrl, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
      });

      const locationHeader = res.headers.get("location");
      if (!locationHeader) {
        return { ok: false, errorCode: "COORDS_NOT_FOUND" };
      }

      const nextUrl = new URL(locationHeader, currentUrl).toString();
      const parsedNext = parseDirectLocationInput(nextUrl);
      if (parsedNext?.kind === "coords") {
        return { ok: true, lat: parsedNext.lat, lng: parsedNext.lng };
      }
      if (parsedNext?.kind === "out_of_thailand") {
        return { ok: false, errorCode: "OUT_OF_THAILAND" };
      }
      if (!isAllowedRedirectTarget(nextUrl)) {
        return { ok: false, errorCode: "DISALLOWED_REDIRECT" };
      }
      currentUrl = nextUrl;
    }
    return { ok: false, errorCode: "COORDS_NOT_FOUND" };
  } catch {
    return { ok: false, errorCode: "SHORT_URL_RESOLVE_FAILED" };
  } finally {
    clearTimeout(timer);
  }
}
