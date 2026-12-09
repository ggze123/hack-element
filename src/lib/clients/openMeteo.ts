import {
  bearingToThaiDirection8,
  windFromToPlumeBearingDeg,
  type WindForecastSlot,
  type WindSnapshot,
} from "@/lib/plume/plumeEngine";
import type { RegionalWindPoint, RegularWindGrid } from "@/lib/plume/windDisplay";

export interface RegionalPm25Snapshot {
  readonly aqOk: boolean;
  readonly pm25: number | null;
  readonly observedAtIso: string | null;
}

interface CacheEntry<T> {
  readonly expiresAtMs: number;
  readonly data: T;
}

const TEN_MINUTES_MS = 10 * 60 * 1000;
const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 4000;
const GRID_REQUEST_TIMEOUT_MS = 5000;
const MAX_CACHE_ENTRIES = 100;

export interface RegionalWindGridSnapshot {
  readonly ok: boolean;
  readonly points: readonly RegionalWindPoint[];
  readonly observedAtIso: string | null;
}

export interface RegularWindGridSnapshot {
  readonly ok: boolean;
  readonly grid: RegularWindGrid | null;
  readonly observedAtIso: string | null;
}

const windCache = new Map<string, CacheEntry<WindSnapshot>>();
const pm25Cache = new Map<string, CacheEntry<RegionalPm25Snapshot>>();
let windGridCache: CacheEntry<RegionalWindGridSnapshot> | null = null;
let regularWindGridCache: CacheEntry<RegularWindGridSnapshot> | null = null;

export const THAILAND_WIND_GRID_ANCHORS: ReadonlyArray<{ readonly lat: number; readonly lng: number }> = [
  { lat: 18.79, lng: 98.99 }, // Chiang Mai
  { lat: 19.91, lng: 99.83 }, // Chiang Rai
  { lat: 18.29, lng: 99.49 }, // Lampang
  { lat: 16.88, lng: 99.13 }, // Tak
  { lat: 17.41, lng: 102.79 }, // Udon Thani
  { lat: 16.43, lng: 102.83 }, // Khon Kaen
  { lat: 14.97, lng: 102.1 }, // Nakhon Ratchasima
  { lat: 15.23, lng: 104.85 }, // Ubon Ratchasima / Ubon Ratchathani
  { lat: 15.7, lng: 100.14 }, // Nakhon Sawan
  { lat: 14.02, lng: 99.53 }, // Kanchanaburi
  { lat: 13.76, lng: 100.5 }, // Bangkok
  { lat: 12.68, lng: 101.28 }, // Rayong
  { lat: 9.14, lng: 99.33 }, // Surat Thani
  { lat: 7.88, lng: 98.39 }, // Phuket
  { lat: 7.01, lng: 100.47 }, // Hat Yai / Songkhla
];

function round2(n: number): number {
  const rounded = Math.round(n * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function coordKey(lat: number, lng: number): string {
  return `${round2(lat).toFixed(2)},${round2(lng).toFixed(2)}`;
}

function setBoundedCache<T>(cache: Map<string, CacheEntry<T>>, key: string, value: CacheEntry<T>): void {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, value);
}

function normalizeOpenMeteoUtcIso(timeRaw: unknown, nowMs: number): string {
  if (typeof timeRaw !== "string" || timeRaw.trim().length === 0) {
    return new Date(nowMs).toISOString();
  }
  const s = timeRaw.trim();
  let candidate = s;
  if (/(?:Z|[+-]\d{2}:\d{2})$/i.test(s)) {
    candidate = s;
  } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) {
    candidate = `${s}:00Z`;
  } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(s)) {
    candidate = `${s}Z`;
  }
  const parsedMs = Date.parse(candidate);
  return Number.isFinite(parsedMs) ? new Date(parsedMs).toISOString() : new Date(nowMs).toISOString();
}

export function clearOpenMeteoCaches(): void {
  windCache.clear();
  pm25Cache.clear();
  pm25HistoryCache.clear();
  windGridCache = null;
  regularWindGridCache = null;
}

const FORECAST_OFFSETS: readonly (2 | 4 | 6)[] = [2, 4, 6];
const FORECAST_MATCH_TOLERANCE_MS = 90 * 60 * 1000;

/**
 * Picks the +2h, +4h, and +6h wind forecast entries from Open-Meteo hourly arrays.
 */
export function selectWindForecastSlots(
  times: unknown,
  speeds: unknown,
  dirs: unknown,
  nowMs: number
): WindForecastSlot[] {
  if (!Array.isArray(times) || !Array.isArray(speeds) || !Array.isArray(dirs)) {
    return [];
  }

  const parsed: Array<{ ms: number; iso: string; speed: number; dir: number }> = [];
  const len = Math.min(times.length, speeds.length, dirs.length);
  for (let i = 0; i < len; i += 1) {
    const rawTime = times[i];
    const speed = speeds[i];
    const dir = dirs[i];
    if (
      typeof rawTime !== "string" ||
      typeof speed !== "number" ||
      !Number.isFinite(speed) ||
      typeof dir !== "number" ||
      !Number.isFinite(dir)
    ) {
      continue;
    }
    const iso = normalizeOpenMeteoUtcIso(rawTime, nowMs);
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) continue;
    parsed.push({ ms, iso, speed, dir });
  }

  if (parsed.length === 0) return [];

  const slots: WindForecastSlot[] = [];
  for (const offsetHours of FORECAST_OFFSETS) {
    const targetMs = nowMs + offsetHours * 3_600_000;
    let best: { ms: number; iso: string; speed: number; dir: number } | null = null;
    let bestDiff = Infinity;
    for (const pt of parsed) {
      const diff = Math.abs(pt.ms - targetMs);
      if (diff <= FORECAST_MATCH_TOLERANCE_MS && diff < bestDiff) {
        bestDiff = diff;
        best = pt;
      }
    }
    if (!best) continue;
    const windDirectionFromDeg = ((best.dir % 360) + 360) % 360;
    const plumeBearingDeg = windFromToPlumeBearingDeg(windDirectionFromDeg);
    slots.push({
      offsetHours,
      iso: best.iso,
      windSpeedKmh: best.speed,
      windDirectionFromDeg,
      plumeBearingDeg,
      plumeDirectionTh: bearingToThaiDirection8(plumeBearingDeg),
    });
  }
  return slots;
}

export async function fetchLiveWind(
  lat: number,
  lng: number,
  fetchImpl: typeof fetch = fetch,
  nowMs: number = Date.now()
): Promise<WindSnapshot> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { windOk: false, windSpeedKmh: null, windDirectionFromDeg: null, observedAtIso: null };
  }
  const latR = round2(lat);
  const lngR = round2(lng);
  const key = coordKey(latR, lngR);

  const hit = windCache.get(key);
  if (hit && hit.expiresAtMs > nowMs && hit.data.windOk) {
    return hit.data;
  }

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${latR.toFixed(2)}&longitude=${lngR.toFixed(2)}` +
    "&current=wind_speed_10m,wind_direction_10m&hourly=wind_speed_10m,wind_direction_10m&forecast_hours=8&wind_speed_unit=kmh&timezone=GMT";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetchImpl(url, { method: "GET", signal: controller.signal });
    if (!res.ok) {
      return { windOk: false, windSpeedKmh: null, windDirectionFromDeg: null, observedAtIso: null };
    }

    const json = (await res.json()) as {
      current?: {
        time?: string;
        wind_speed_10m?: unknown;
        wind_direction_10m?: unknown;
      };
      hourly?: {
        time?: unknown;
        wind_speed_10m?: unknown;
        wind_direction_10m?: unknown;
      };
    };

    const speed = json.current?.wind_speed_10m;
    const dir = json.current?.wind_direction_10m;
    const timeRaw = json.current?.time;

    if (
      typeof speed !== "number" ||
      !Number.isFinite(speed) ||
      typeof dir !== "number" ||
      !Number.isFinite(dir)
    ) {
      return { windOk: false, windSpeedKmh: null, windDirectionFromDeg: null, observedAtIso: null };
    }

    const observedAtIso = normalizeOpenMeteoUtcIso(timeRaw, nowMs);
    const forecastSlots = selectWindForecastSlots(
      json.hourly?.time,
      json.hourly?.wind_speed_10m,
      json.hourly?.wind_direction_10m,
      nowMs
    );

    const snapshot: WindSnapshot = {
      windOk: true,
      windSpeedKmh: speed,
      windDirectionFromDeg: dir,
      observedAtIso,
      forecastSlots,
    };

    setBoundedCache(windCache, key, {
      expiresAtMs: nowMs + TEN_MINUTES_MS,
      data: snapshot,
    });

    return snapshot;
  } catch {
    return { windOk: false, windSpeedKmh: null, windDirectionFromDeg: null, observedAtIso: null };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches current wind across 15 Thailand regional anchor coordinates in a single Open-Meteo call (cached 15 min).
 */
export async function fetchThailandWindGrid(
  fetchImpl: typeof fetch = fetch,
  nowMs: number = Date.now()
): Promise<RegionalWindGridSnapshot> {
  if (windGridCache && windGridCache.expiresAtMs > nowMs && windGridCache.data.ok) {
    return windGridCache.data;
  }

  const lats = THAILAND_WIND_GRID_ANCHORS.map((p) => p.lat.toFixed(2)).join(",");
  const lngs = THAILAND_WIND_GRID_ANCHORS.map((p) => p.lng.toFixed(2)).join(",");
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lngs}` +
    "&current=wind_speed_10m,wind_direction_10m&wind_speed_unit=kmh&timezone=GMT";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GRID_REQUEST_TIMEOUT_MS);

  try {
    const res = await fetchImpl(url, { method: "GET", signal: controller.signal });
    if (!res.ok) {
      return { ok: false, points: [], observedAtIso: null };
    }

    const rawJson: unknown = await res.json();
    const items = Array.isArray(rawJson) ? rawJson : rawJson && typeof rawJson === "object" ? [rawJson] : [];
    const points: RegionalWindPoint[] = [];
    let observedAtIso: string | null = null;

    items.forEach((entry, idx) => {
      if (!entry || typeof entry !== "object") return;
      const obj = entry as {
        latitude?: unknown;
        longitude?: unknown;
        current?: {
          time?: unknown;
          wind_speed_10m?: unknown;
          wind_direction_10m?: unknown;
        };
      };
      const fallbackAnchor = THAILAND_WIND_GRID_ANCHORS[idx];
      const lat =
        typeof obj.latitude === "number" && Number.isFinite(obj.latitude)
          ? obj.latitude
          : fallbackAnchor?.lat;
      const lng =
        typeof obj.longitude === "number" && Number.isFinite(obj.longitude)
          ? obj.longitude
          : fallbackAnchor?.lng;
      const speed = obj.current?.wind_speed_10m;
      const dir = obj.current?.wind_direction_10m;

      if (
        typeof lat !== "number" ||
        typeof lng !== "number" ||
        typeof speed !== "number" ||
        !Number.isFinite(speed) ||
        typeof dir !== "number" ||
        !Number.isFinite(dir)
      ) {
        return;
      }

      if (!observedAtIso && typeof obj.current?.time === "string") {
        observedAtIso = normalizeOpenMeteoUtcIso(obj.current.time, nowMs);
      }

      const windFromDeg = ((dir % 360) + 360) % 360;
      points.push({
        lat,
        lng,
        speedKmh: speed,
        windFromDeg,
        plumeBearingDeg: windFromToPlumeBearingDeg(windFromDeg),
      });
    });

    if (points.length === 0) {
      return { ok: false, points: [], observedAtIso: null };
    }

    const snapshot: RegionalWindGridSnapshot = {
      ok: true,
      points,
      observedAtIso: observedAtIso ?? new Date(nowMs).toISOString(),
    };
    windGridCache = { expiresAtMs: nowMs + FIFTEEN_MINUTES_MS, data: snapshot };
    return snapshot;
  } catch {
    return { ok: false, points: [], observedAtIso: null };
  } finally {
    clearTimeout(timer);
  }
}

const REGULAR_GRID_TIMEOUT_MS = 6500;

/**
 * Fetches the pre-computed Thailand regular wind grid from `/api/wind-grid` (cached 15 min client-side).
 */
export async function fetchRegularWindGrid(
  fetchImpl: typeof fetch = fetch,
  nowMs: number = Date.now()
): Promise<RegularWindGridSnapshot> {
  if (regularWindGridCache && regularWindGridCache.expiresAtMs > nowMs && regularWindGridCache.data.ok) {
    return regularWindGridCache.data;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REGULAR_GRID_TIMEOUT_MS);

  try {
    const res = await fetchImpl("/api/wind-grid", { method: "GET", signal: controller.signal });
    if (!res.ok) {
      return { ok: false, grid: null, observedAtIso: null };
    }

    const json = (await res.json()) as {
      ok?: unknown;
      observedAtIso?: unknown;
      grid?: {
        lat0?: unknown;
        lon0?: unknown;
        step?: unknown;
        nLat?: unknown;
        nLon?: unknown;
        u?: unknown;
        v?: unknown;
      } | null;
    };

    const g = json?.grid;
    if (
      json?.ok !== true ||
      !g ||
      typeof g.lat0 !== "number" ||
      typeof g.lon0 !== "number" ||
      typeof g.step !== "number" ||
      typeof g.nLat !== "number" ||
      typeof g.nLon !== "number" ||
      g.nLat < 2 ||
      g.nLon < 2 ||
      g.step <= 0 ||
      !Array.isArray(g.u) ||
      !Array.isArray(g.v)
    ) {
      return { ok: false, grid: null, observedAtIso: null };
    }

    const expectedLen = g.nLat * g.nLon;
    if (g.u.length !== expectedLen || g.v.length !== expectedLen) {
      return { ok: false, grid: null, observedAtIso: null };
    }

    const uValid = g.u.every((val) => typeof val === "number" && Number.isFinite(val));
    const vValid = g.v.every((val) => typeof val === "number" && Number.isFinite(val));
    if (!uValid || !vValid) {
      return { ok: false, grid: null, observedAtIso: null };
    }

    const grid: RegularWindGrid = {
      lat0: g.lat0,
      lon0: g.lon0,
      step: g.step,
      nLat: g.nLat,
      nLon: g.nLon,
      u: g.u as number[],
      v: g.v as number[],
    };

    const snapshot: RegularWindGridSnapshot = {
      ok: true,
      grid,
      observedAtIso:
        typeof json.observedAtIso === "string" && json.observedAtIso.length > 0
          ? json.observedAtIso
          : new Date(nowMs).toISOString(),
    };

    regularWindGridCache = { expiresAtMs: nowMs + FIFTEEN_MINUTES_MS, data: snapshot };
    return snapshot;
  } catch {
    return { ok: false, grid: null, observedAtIso: null };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchRegionalPm25(
  lat: number,
  lng: number,
  fetchImpl: typeof fetch = fetch
): Promise<RegionalPm25Snapshot> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { aqOk: false, pm25: null, observedAtIso: null };
  }
  const latR = round2(lat);
  const lngR = round2(lng);
  const key = coordKey(latR, lngR);
  const now = Date.now();

  const hit = pm25Cache.get(key);
  if (hit && hit.expiresAtMs > now && hit.data.aqOk) {
    return hit.data;
  }

  const url =
    `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${latR.toFixed(2)}&longitude=${lngR.toFixed(2)}` +
    "&current=pm2_5&timezone=GMT";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetchImpl(url, { method: "GET", signal: controller.signal });
    if (!res.ok) {
      return { aqOk: false, pm25: null, observedAtIso: null };
    }

    const json = (await res.json()) as {
      current?: {
        time?: string;
        pm2_5?: unknown;
      };
    };

    const pm25 = json.current?.pm2_5;
    const timeRaw = json.current?.time;

    if (typeof pm25 !== "number" || !Number.isFinite(pm25)) {
      return { aqOk: false, pm25: null, observedAtIso: null };
    }

    const observedAtIso = normalizeOpenMeteoUtcIso(timeRaw, now);

    const snapshot: RegionalPm25Snapshot = {
      aqOk: true,
      pm25,
      observedAtIso,
    };

    setBoundedCache(pm25Cache, key, {
      expiresAtMs: now + TEN_MINUTES_MS,
      data: snapshot,
    });

    return snapshot;
  } catch {
    return { aqOk: false, pm25: null, observedAtIso: null };
  } finally {
    clearTimeout(timer);
  }
}

export interface Pm25HourPoint {
  readonly iso: string;
  readonly pm25: number;
}

export interface Pm25HistorySnapshot {
  readonly ok: boolean;
  readonly points: readonly Pm25HourPoint[];
}

const pm25HistoryCache = new Map<string, CacheEntry<Pm25HistorySnapshot>>();

/**
 * Zips Open-Meteo hourly arrays (GMT times without offset) and keeps the points from the
 * last `hours` hours up to `nowMs`, oldest first. Invalid times or values are dropped.
 */
export function selectRecentHourlyPoints(
  times: unknown,
  values: unknown,
  nowMs: number,
  hours = 24
): Pm25HourPoint[] {
  if (!Array.isArray(times) || !Array.isArray(values)) return [];
  const windowStartMs = nowMs - hours * 60 * 60 * 1000;
  const points: { ms: number; point: Pm25HourPoint }[] = [];
  const count = Math.min(times.length, values.length);
  for (let i = 0; i < count; i++) {
    const rawTime = times[i];
    const value = values[i];
    if (typeof rawTime !== "string" || typeof value !== "number" || !Number.isFinite(value)) continue;
    const s = rawTime.trim();
    const candidate = /(?:Z|[+-]\d{2}:\d{2})$/i.test(s)
      ? s
      : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)
        ? `${s}:00Z`
        : `${s}Z`;
    const ms = Date.parse(candidate);
    if (!Number.isFinite(ms) || ms > nowMs || ms <= windowStartMs) continue;
    points.push({ ms, point: { iso: new Date(ms).toISOString(), pm25: value } });
  }
  points.sort((a, b) => a.ms - b.ms);
  return points.map((p) => p.point);
}

/** Hourly modelled PM2.5 for the last 24 hours around a coordinate (cached 10 minutes). */
export async function fetchPm25History(
  lat: number,
  lng: number,
  fetchImpl: typeof fetch = fetch,
  nowMs: number = Date.now()
): Promise<Pm25HistorySnapshot> {
  const empty: Pm25HistorySnapshot = { ok: false, points: [] };
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return empty;
  const latR = round2(lat);
  const lngR = round2(lng);
  const key = coordKey(latR, lngR);

  const hit = pm25HistoryCache.get(key);
  if (hit && hit.expiresAtMs > nowMs && hit.data.ok) {
    return hit.data;
  }

  const url =
    `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${latR.toFixed(2)}&longitude=${lngR.toFixed(2)}` +
    "&hourly=pm2_5&past_days=1&forecast_days=1&timezone=GMT";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetchImpl(url, { method: "GET", signal: controller.signal });
    if (!res.ok) return empty;
    const json = (await res.json()) as { hourly?: { time?: unknown; pm2_5?: unknown } };
    const points = selectRecentHourlyPoints(json.hourly?.time, json.hourly?.pm2_5, nowMs);
    if (points.length < 2) return empty;
    const snapshot: Pm25HistorySnapshot = { ok: true, points };
    setBoundedCache(pm25HistoryCache, key, { expiresAtMs: nowMs + TEN_MINUTES_MS, data: snapshot });
    return snapshot;
  } catch {
    return empty;
  } finally {
    clearTimeout(timer);
  }
}
