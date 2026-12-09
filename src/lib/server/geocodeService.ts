import { hasForbiddenEntity } from "@/lib/compliance/forbiddenGuard";
import { findNearestPlace, getGeoIndex, isInsideThailandBbox } from "@/lib/geo";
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

const THAI_GENERIC_STREET_WORDS = new Set([
  "ซอย",
  "ซ.",
  "ซ",
  "ถนน",
  "ถ.",
  "ถ",
  "แยก",
  "หมู่บ้าน",
  "ม.",
  "คอนโด",
  "soi",
  "rd",
  "road",
]);

export interface ParsedThaiSoiQuery {
  readonly original: string;
  readonly cleanedQuery: string;
  readonly compactQuery: string;
  readonly baseStem: string;
  readonly soiNumber: string | null;
  readonly numbers: readonly string[];
  readonly semanticTokens: readonly string[];
}

export function parseThaiSoiQuery(raw: string): ParsedThaiSoiQuery {
  const original = raw.replace(/\s+/g, " ").trim().slice(0, 120);
  const spaced = original
    .replace(/(หมู่บ้าน|คอนโด|ถนน|ซอย|แยก|ถ\.|ซ\.)/gi, " $1 ")
    .replace(/(\d+(?:\/\d+)?)/g, " $1 ")
    .replace(/\s+/g, " ")
    .trim();

  const rawTokens = spaced.split(" ").filter(Boolean);
  const numbers: string[] = [];
  const semanticTokens: string[] = [];

  for (const tok of rawTokens) {
    if (/^\d+(?:\/\d+)?$/.test(tok)) {
      numbers.push(tok);
      continue;
    }
    if (THAI_GENERIC_STREET_WORDS.has(tok.toLowerCase())) {
      continue;
    }
    if (tok.length >= 2) {
      semanticTokens.push(tok);
    }
  }

  const baseStem = semanticTokens.join(" ");
  const soiNumber = numbers[0] ?? null;
  const compactParts = [...semanticTokens, ...numbers];
  const compactQuery = compactParts.length > 0 ? compactParts.join(" ") : original;

  return {
    original,
    cleanedQuery: spaced || original,
    compactQuery,
    baseStem,
    soiNumber,
    numbers,
    semanticTokens,
  };
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsNumberBoundary(text: string, numStr: string): boolean {
  const rx = new RegExp(`(?:^|\\D)${escapeRegExp(numStr)}(?:\\D|$)`);
  return rx.test(text);
}

function haversineApproxKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function enrichAndFilterCandidates(
  candidates: readonly SoiSearchCandidate[],
  requiredTokens: readonly string[],
  preferredNumber: string | null,
  near?: { lat: number; lng: number }
): { items: SoiSearchCandidate[]; hasNumberMatch: boolean } {
  const geo = getGeoIndex();
  const scored: Array<{ candidate: SoiSearchCandidate; score: number; matchedNum: boolean }> = [];

  for (const cand of candidates) {
    if (requiredTokens.length > 0 && /^\d{4,5}$/.test(cand.labelTh.trim())) {
      continue;
    }

    const nearest = findNearestPlace(cand.lat, cand.lng, 50, geo);
    let sublabelTh = cand.sublabelTh;
    if (nearest) {
      if (!sublabelTh) {
        sublabelTh = nearest.fullLabelTh;
      } else if (!sublabelTh.includes(nearest.provinceTh)) {
        sublabelTh = sanitizeSublabel(`${sublabelTh} · ${nearest.fullLabelTh}`);
      }
    }

    const combinedText = `${cand.labelTh} ${sublabelTh}`;
    const haystackCompact = combinedText.toLowerCase().replace(/\s+/g, "");

    let matchedTokenCount = 0;
    for (const tok of requiredTokens) {
      if (haystackCompact.includes(tok.toLowerCase())) {
        matchedTokenCount++;
      }
    }
    if (requiredTokens.length > 0 && matchedTokenCount === 0) {
      continue;
    }

    const matchedNum = preferredNumber !== null && containsNumberBoundary(combinedText, preferredNumber);
    let score = 0;
    if (requiredTokens.length > 0) {
      score += matchedTokenCount === requiredTokens.length ? 100 : 40 * matchedTokenCount;
      // Prefer matches in the label itself over only in the sublabel
      const labelCompact = cand.labelTh.toLowerCase().replace(/\s+/g, "");
      if (requiredTokens.some((tok) => labelCompact.includes(tok.toLowerCase()))) {
        score += 30;
      }
    }
    if (matchedNum) {
      score += 80;
    }
    if (near) {
      const distKm = haversineApproxKm(near.lat, near.lng, cand.lat, cand.lng);
      score -= Math.min(25, distKm * 0.25);
    }

    scored.push({
      candidate: sublabelTh === cand.sublabelTh ? cand : { ...cand, sublabelTh },
      score,
      matchedNum,
    });
  }

  scored.sort((a, b) => b.score - a.score);

  const deduped: SoiSearchCandidate[] = [];
  const seen = new Set<string>();
  let hasNumberMatch = false;

  for (const entry of scored) {
    const amphoeCode = findNearestPlace(entry.candidate.lat, entry.candidate.lng, 50, geo)?.amphoeCode ?? "";
    const normLabel = entry.candidate.labelTh.toLowerCase().replace(/\s+/g, "");
    const dedupKey = `${normLabel}|${amphoeCode}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    if (entry.matchedNum) hasNumberMatch = true;
    deduped.push(entry.candidate);
  }

  return { items: deduped, hasNumberMatch };
}

function deriveRoadAliasesFromStemResults(
  stemCandidates: readonly SoiSearchCandidate[],
  baseStem: string
): string[] {
  const aliases: string[] = [];
  const seen = new Set<string>([baseStem.toLowerCase()]);

  const pushAlias = (rawAlias: string) => {
    const clean = rawAlias.replace(/\s+/g, " ").trim();
    if (clean.length < 3) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    aliases.push(clean);
  };

  for (const item of stemCandidates.slice(0, 4)) {
    const stripped = item.labelTh
      .replace(/\([^)]*\)/g, " ")
      .replace(/^(?:ถนน|ถ\.|ซอย|ซ\.|คลอง|แยก)\s*/i, "")
      .replace(/\s+\d+(?:\/\d+)?(?:\s.*)?$/, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!stripped) continue;

    // Colloquial Thai roads named "วัดX" often drop "วัด" in numbered sois (e.g. ถนนวัดด่านสำโรง -> ด่านสำโรง 32)
    if (stripped.startsWith("วัด") && stripped.length > 4) {
      pushAlias(stripped.slice(3));
    }
    pushAlias(stripped);
    if (aliases.length >= 2) break;
  }

  return aliases.slice(0, 2);
}

async function searchWithLongdo(
  query: string,
  apiKey: string,
  fetchImpl: typeof fetch,
  near?: { lat: number; lng: number }
): Promise<SoiSearchCandidate[] | null> {
  const nearParams = near ? `&lat=${near.lat}&lon=${near.lng}` : "";
  const endpoint = `https://search.longdo.com/mapsearch/json/search?keyword=${encodeURIComponent(
    query
  )}&limit=6&locale=th${nearParams}&key=${encodeURIComponent(apiKey)}`;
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
  fetchImpl: typeof fetch,
  near?: { lat: number; lng: number }
): Promise<SoiSearchCandidate[] | null> {
  const proximityParam = near ? `&proximity=${near.lng},${near.lat}` : "";
  const endpoint = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(
    query
  )}.json?country=th&language=th&types=address,poi,neighborhood,locality,place,district&limit=6${proximityParam}&access_token=${encodeURIComponent(
    accessToken
  )}`;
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
  fetchImpl: typeof fetch,
  near?: { lat: number; lng: number }
): Promise<SoiSearchCandidate[] | null> {
  const nearParams = near ? `&lat=${near.lat}&lon=${near.lng}` : "";
  const endpoint = `https://photon.komoot.io/api/?q=${encodeURIComponent(
    query
  )}&limit=6&bbox=97.2,5.5,105.8,20.6${nearParams}`;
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

async function runSearchChainWithRelevance(params: {
  query: string;
  requiredTokens: readonly string[];
  preferredNumber: string | null;
  longdoKey: string;
  mapboxToken: string;
  fetchImpl: typeof fetch;
  near?: { lat: number; lng: number };
}): Promise<{
  anyProviderSucceeded: boolean;
  primaryDegraded: boolean;
  provider: GeocodeProviderName | "none";
  items: SoiSearchCandidate[];
  hasNumberMatch: boolean;
}> {
  const { query, requiredTokens, preferredNumber, longdoKey, mapboxToken, fetchImpl, near } = params;
  let anyProviderSucceeded = false;
  let primaryDegraded = false;
  let fallbackProvider: GeocodeProviderName | "none" = "none";
  let fallbackItems: SoiSearchCandidate[] = [];

  const evaluate = (
    raw: SoiSearchCandidate[] | null,
    prov: GeocodeProviderName,
    isPrimary: boolean
  ) => {
    if (raw === null) {
      if (isPrimary) primaryDegraded = true;
      return null;
    }
    anyProviderSucceeded = true;
    const filtered = enrichAndFilterCandidates(raw, requiredTokens, preferredNumber, near);
    if (preferredNumber && !filtered.hasNumberMatch) {
      if (fallbackItems.length === 0 && filtered.items.length > 0) {
        fallbackItems = filtered.items;
        fallbackProvider = prov;
      }
      return null;
    }
    if (filtered.items.length === 0) return null;
    return { prov, filtered };
  };

  if (longdoKey) {
    if (!pruneAndCheckLongdoQuota(Date.now())) {
      primaryDegraded = true;
    } else {
      const hit = evaluate(
        await searchWithLongdo(query, longdoKey, fetchImpl, near),
        "longdo",
        true
      );
      if (hit) {
        return {
          anyProviderSucceeded: true,
          primaryDegraded,
          provider: hit.prov,
          items: hit.filtered.items,
          hasNumberMatch: hit.filtered.hasNumberMatch,
        };
      }
    }
  }

  if (mapboxToken) {
    const hit = evaluate(
      await searchWithMapbox(query, mapboxToken, fetchImpl, near),
      "mapbox",
      true
    );
    if (hit) {
      return {
        anyProviderSucceeded: true,
        primaryDegraded,
        provider: hit.prov,
        items: hit.filtered.items,
        hasNumberMatch: hit.filtered.hasNumberMatch,
      };
    }
  }

  const hit = evaluate(await searchWithPhoton(query, fetchImpl, near), "photon", false);
  if (hit) {
    return {
      anyProviderSucceeded: true,
      primaryDegraded,
      provider: hit.prov,
      items: hit.filtered.items,
      hasNumberMatch: hit.filtered.hasNumberMatch,
    };
  }

  return {
    anyProviderSucceeded,
    primaryDegraded,
    provider: fallbackProvider,
    items: fallbackItems,
    hasNumberMatch: false,
  };
}

export async function searchSoiServer(
  rawQuery: string,
  options?: {
    fetchImpl?: typeof fetch;
    longdoKey?: string;
    mapboxToken?: string;
    near?: { lat: number; lng: number };
  }
): Promise<GeocodeSearchResponse> {
  const startedAtMs = Date.now();
  const parsedQuery = parseThaiSoiQuery(rawQuery);
  const normalizedQuery = parsedQuery.original;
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

  const validNear =
    options?.near && isInsideThailandBbox(options.near.lat, options.near.lng)
      ? {
          lat: Math.round(options.near.lat * 10) / 10,
          lng: Math.round(options.near.lng * 10) / 10,
        }
      : undefined;

  const nearKey = validNear ? `${validNear.lat.toFixed(1)},${validNear.lng.toFixed(1)}` : "any";
  const cacheKey = `${normalizedQuery.toLowerCase()}|${nearKey}`;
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
    const pass1Query = parsedQuery.soiNumber ? parsedQuery.compactQuery : normalizedQuery;
    const pass1 = await runSearchChainWithRelevance({
      query: pass1Query,
      requiredTokens: parsedQuery.semanticTokens,
      preferredNumber: parsedQuery.soiNumber,
      longdoKey,
      mapboxToken,
      fetchImpl,
      near: validNear,
    });

    let anyProviderSucceeded = pass1.anyProviderSucceeded;
    let anyPrimaryDegraded = pass1.primaryDegraded;
    let provider: GeocodeProviderName | "none" = pass1.provider;
    let results: SoiSearchCandidate[] = pass1.items;

    // Pass 2: 2-hop colloquial Thai soi expansion (e.g. วัดด่านซอย 32 -> วัดด่าน -> ถนนวัดด่านสำโรง -> ด่านสำโรง 32)
    if (
      parsedQuery.soiNumber &&
      !pass1.hasNumberMatch &&
      parsedQuery.baseStem.length >= 2
    ) {
      const stemRun = await runSearchChainWithRelevance({
        query: parsedQuery.baseStem,
        requiredTokens: parsedQuery.semanticTokens,
        preferredNumber: null,
        longdoKey,
        mapboxToken,
        fetchImpl,
        near: validNear,
      });
      if (stemRun.anyProviderSucceeded) anyProviderSucceeded = true;
      if (stemRun.primaryDegraded) anyPrimaryDegraded = true;

      const aliases = deriveRoadAliasesFromStemResults(stemRun.items, parsedQuery.baseStem);
      let exactSoiFound: SoiSearchCandidate[] = [];
      let exactProvider: GeocodeProviderName | "none" = "none";

      for (const alias of aliases) {
        const aliasTokens = alias.split(" ").filter((t) => t.length >= 2);
        const hop2 = await runSearchChainWithRelevance({
          query: `${alias} ${parsedQuery.soiNumber}`,
          requiredTokens: aliasTokens,
          preferredNumber: parsedQuery.soiNumber,
          longdoKey,
          mapboxToken,
          fetchImpl,
          near: validNear,
        });
        if (hop2.anyProviderSucceeded) anyProviderSucceeded = true;
        if (hop2.primaryDegraded) anyPrimaryDegraded = true;
        if (hop2.hasNumberMatch && hop2.items.length > 0) {
          exactSoiFound = hop2.items;
          exactProvider = hop2.provider;
          break;
        }
      }

      if (exactSoiFound.length > 0) {
        provider = exactProvider;
        const combined = [...exactSoiFound, ...stemRun.items.slice(0, 2)];
        results = enrichAndFilterCandidates(
          combined,
          [],
          parsedQuery.soiNumber,
          validNear
        ).items;
      } else if (results.length === 0 && stemRun.items.length > 0) {
        provider = stemRun.provider;
        results = stemRun.items;
      }
    }

    const degradedEmpty = results.length === 0 && anyPrimaryDegraded;
    const isOk = anyProviderSucceeded && !degradedEmpty;

    const payload: GeocodeSearchResponse = {
      ok: isOk,
      query: normalizedQuery,
      provider,
      cacheHit: false,
      results: results.slice(0, 6),
      ...(!anyProviderSucceeded
        ? { errorCode: "UPSTREAM_GEOCODE_UNAVAILABLE" }
        : degradedEmpty
          ? { errorCode: "PRIMARY_GEOCODE_DEGRADED" }
          : {}),
    };

    if (isOk) {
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
