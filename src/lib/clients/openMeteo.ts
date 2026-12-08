import type { WindSnapshot } from "@/lib/plume/plumeEngine";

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
const REQUEST_TIMEOUT_MS = 4000;
const MAX_CACHE_ENTRIES = 100;

const windCache = new Map<string, CacheEntry<WindSnapshot>>();
const pm25Cache = new Map<string, CacheEntry<RegionalPm25Snapshot>>();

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
}

export async function fetchLiveWind(
  lat: number,
  lng: number,
  fetchImpl: typeof fetch = fetch
): Promise<WindSnapshot> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { windOk: false, windSpeedKmh: null, windDirectionFromDeg: null, observedAtIso: null };
  }
  const latR = round2(lat);
  const lngR = round2(lng);
  const key = coordKey(latR, lngR);
  const now = Date.now();

  const hit = windCache.get(key);
  if (hit && hit.expiresAtMs > now && hit.data.windOk) {
    return hit.data;
  }

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${latR.toFixed(2)}&longitude=${lngR.toFixed(2)}` +
    "&current=wind_speed_10m,wind_direction_10m&wind_speed_unit=kmh&timezone=GMT";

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

    const observedAtIso = normalizeOpenMeteoUtcIso(timeRaw, now);

    const snapshot: WindSnapshot = {
      windOk: true,
      windSpeedKmh: speed,
      windDirectionFromDeg: dir,
      observedAtIso,
    };

    setBoundedCache(windCache, key, {
      expiresAtMs: now + TEN_MINUTES_MS,
      data: snapshot,
    });

    return snapshot;
  } catch {
    return { windOk: false, windSpeedKmh: null, windDirectionFromDeg: null, observedAtIso: null };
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
