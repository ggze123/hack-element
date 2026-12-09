import { windFromAndSpeedMsToUV, type RegularWindGrid } from "@/lib/plume/windDisplay";

export const WIND_GRID_SPEC = {
  lat0: 5,
  lon0: 93,
  step: 1.5,
  nLat: 13,
  nLon: 12,
} as const;

export interface WindGridApiResponse {
  readonly ok: boolean;
  readonly source: "Open-Meteo";
  readonly observedAtIso: string | null;
  readonly grid: RegularWindGrid | null;
}

const CACHE_TTL_MS = 15 * 60 * 1000;
const STALE_FALLBACK_MAX_AGE_MS = 2 * 60 * 60 * 1000;
const BATCH_TIMEOUT_MS = 6000;
const TOTAL_NODES = WIND_GRID_SPEC.nLat * WIND_GRID_SPEC.nLon; // 156
const BATCH_SIZE = TOTAL_NODES / 2; // 78

interface WindGridCacheEntry {
  readonly fetchedAtMs: number;
  readonly data: WindGridApiResponse;
}

let serverWindGridCache: WindGridCacheEntry | null = null;

export function clearWindGridServerCache(): void {
  serverWindGridCache = null;
}

function buildGridCoordinates(): Array<{ lat: number; lon: number }> {
  const coords: Array<{ lat: number; lon: number }> = [];
  for (let r = 0; r < WIND_GRID_SPEC.nLat; r += 1) {
    const lat = WIND_GRID_SPEC.lat0 + r * WIND_GRID_SPEC.step;
    for (let c = 0; c < WIND_GRID_SPEC.nLon; c += 1) {
      const lon = WIND_GRID_SPEC.lon0 + c * WIND_GRID_SPEC.step;
      coords.push({ lat, lon });
    }
  }
  return coords;
}

function normalizeUtcIso(raw: unknown, nowMs: number): string {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    return new Date(nowMs).toISOString();
  }
  const s = raw.trim();
  const candidate = /(?:Z|[+-]\d{2}:\d{2})$/i.test(s)
    ? s
    : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)
      ? `${s}:00Z`
      : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(s)
        ? `${s}Z`
        : s;
  const ms = Date.parse(candidate);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : new Date(nowMs).toISOString();
}

function round2(n: number): number {
  const rounded = Math.round(n * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

interface BatchFetchResult {
  readonly ok: boolean;
  readonly status: number | null;
  readonly entries: unknown[];
}

async function fetchWindBatch(
  coords: ReadonlyArray<{ lat: number; lon: number }>,
  fetchImpl: typeof fetch
): Promise<BatchFetchResult> {
  const lats = coords.map((p) => p.lat.toFixed(2)).join(",");
  const lons = coords.map((p) => p.lon.toFixed(2)).join(",");
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}` +
    "&current=wind_speed_10m,wind_direction_10m&wind_speed_unit=ms&timezone=GMT";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BATCH_TIMEOUT_MS);

  try {
    const res = await fetchImpl(url, { method: "GET", signal: controller.signal });
    if (!res.ok) {
      return { ok: false, status: res.status, entries: [] };
    }
    const json: unknown = await res.json();
    const entries = Array.isArray(json)
      ? json
      : json && typeof json === "object"
        ? [json]
        : [];
    return { ok: true, status: res.status, entries };
  } catch {
    return { ok: false, status: null, entries: [] };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchThailandRegularWindGrid(
  fetchImpl: typeof fetch = fetch,
  nowMs: number = Date.now()
): Promise<WindGridApiResponse & { upstreamStatus: number | null }> {
  if (
    serverWindGridCache &&
    nowMs - serverWindGridCache.fetchedAtMs < CACHE_TTL_MS &&
    serverWindGridCache.data.ok
  ) {
    return { ...serverWindGridCache.data, upstreamStatus: 200 };
  }

  const allCoords = buildGridCoordinates();
  const batch1 = allCoords.slice(0, BATCH_SIZE);
  const batch2 = allCoords.slice(BATCH_SIZE);

  const [res1, res2] = await Promise.all([
    fetchWindBatch(batch1, fetchImpl),
    fetchWindBatch(batch2, fetchImpl),
  ]);

  const upstreamStatus = res1.status ?? res2.status;

  if (
    !res1.ok ||
    !res2.ok ||
    res1.entries.length !== batch1.length ||
    res2.entries.length !== batch2.length
  ) {
    if (
      serverWindGridCache &&
      serverWindGridCache.data.ok &&
      nowMs - serverWindGridCache.fetchedAtMs < STALE_FALLBACK_MAX_AGE_MS
    ) {
      return { ...serverWindGridCache.data, upstreamStatus };
    }
    return {
      ok: false,
      source: "Open-Meteo",
      observedAtIso: null,
      grid: null,
      upstreamStatus,
    };
  }

  const combined = [...res1.entries, ...res2.entries];
  const u: number[] = new Array(TOTAL_NODES);
  const v: number[] = new Array(TOTAL_NODES);
  let observedAtIso: string | null = null;

  for (let i = 0; i < TOTAL_NODES; i += 1) {
    const entry = combined[i];
    if (!entry || typeof entry !== "object") {
      return {
        ok: false,
        source: "Open-Meteo",
        observedAtIso: null,
        grid: null,
        upstreamStatus,
      };
    }
    const obj = entry as {
      current?: {
        time?: unknown;
        wind_speed_10m?: unknown;
        wind_direction_10m?: unknown;
      };
    };
    const speedMs = obj.current?.wind_speed_10m;
    const dirFromDeg = obj.current?.wind_direction_10m;
    if (
      typeof speedMs !== "number" ||
      !Number.isFinite(speedMs) ||
      typeof dirFromDeg !== "number" ||
      !Number.isFinite(dirFromDeg)
    ) {
      return {
        ok: false,
        source: "Open-Meteo",
        observedAtIso: null,
        grid: null,
        upstreamStatus,
      };
    }

    if (!observedAtIso && typeof obj.current?.time === "string") {
      observedAtIso = normalizeUtcIso(obj.current.time, nowMs);
    }

    const uv = windFromAndSpeedMsToUV(dirFromDeg, speedMs);
    u[i] = round2(uv.u);
    v[i] = round2(uv.v);
  }

  const data: WindGridApiResponse = {
    ok: true,
    source: "Open-Meteo",
    observedAtIso: observedAtIso ?? new Date(nowMs).toISOString(),
    grid: {
      lat0: WIND_GRID_SPEC.lat0,
      lon0: WIND_GRID_SPEC.lon0,
      step: WIND_GRID_SPEC.step,
      nLat: WIND_GRID_SPEC.nLat,
      nLon: WIND_GRID_SPEC.nLon,
      u,
      v,
    },
  };

  serverWindGridCache = { fetchedAtMs: nowMs, data };
  return { ...data, upstreamStatus };
}
