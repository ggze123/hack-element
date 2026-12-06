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

const windCache = new Map<string, CacheEntry<WindSnapshot>>();
const pm25Cache = new Map<string, CacheEntry<RegionalPm25Snapshot>>();

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function coordKey(lat: number, lng: number): string {
  return `${round2(lat).toFixed(2)},${round2(lng).toFixed(2)}`;
}

export function clearOpenMeteoCaches(): void {
  windCache.clear();
  pm25Cache.clear();
}

export async function fetchLiveWind(
  lat: number,
  lng: number,
  fetchImpl: typeof fetch = fetch
): Promise<WindSnapshot> {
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

    const observedAtIso =
      typeof timeRaw === "string" && timeRaw.length > 0
        ? timeRaw.endsWith("Z")
          ? timeRaw
          : `${timeRaw}:00Z`
        : new Date(now).toISOString();

    const snapshot: WindSnapshot = {
      windOk: true,
      windSpeedKmh: speed,
      windDirectionFromDeg: dir,
      observedAtIso,
    };

    windCache.set(key, {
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

    const observedAtIso =
      typeof timeRaw === "string" && timeRaw.length > 0
        ? timeRaw.endsWith("Z")
          ? timeRaw
          : `${timeRaw}:00Z`
        : new Date(now).toISOString();

    const snapshot: RegionalPm25Snapshot = {
      aqOk: true,
      pm25,
      observedAtIso,
    };

    pm25Cache.set(key, {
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
