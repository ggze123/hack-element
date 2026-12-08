import type { FirmsHotspot } from "@/lib/plume/plumeEngine";

export interface FirmsApiResponse {
  readonly firmsOk: boolean;
  readonly cachedAtIso: string;
  readonly hotspots: readonly FirmsHotspot[];
  readonly errorCode?: string;
}

const THAILAND_FIRMS_BBOX = "97.3,5.6,105.7,20.5";
// FIRMS day range 1 = current UTC date only, which is empty during the Thai
// morning (00:00–~06:00 UTC). Fetch 2 days; parseViirsCsv keeps only <= 24h.
const FIRMS_DAY_RANGE = 2;
const SIX_HOURS_MS = 6 * 3600 * 1000;
const TWENTY_FOUR_HOURS_MS = 24 * 3600 * 1000;
const MAX_FUTURE_SKEW_MS = 15 * 60 * 1000;
const FIRMS_TIMEOUT_MS = 6000;

export const FIRMS_VIIRS_SOURCES = [
  "VIIRS_NOAA20_NRT",
  "VIIRS_NOAA21_NRT",
  "VIIRS_SNPP_NRT",
] as const;

function parseAcqTimestampMs(acqDate: string, acqTime: string): number | null {
  const dateParts = acqDate.trim().split("-");
  if (dateParts.length !== 3) return null;
  const year = Number(dateParts[0]);
  const month = Number(dateParts[1]);
  const day = Number(dateParts[2]);
  const paddedTime = acqTime.trim().padStart(4, "0");
  if (!/^\d{4}$/.test(paddedTime)) return null;
  const hour = Number(paddedTime.slice(0, 2));
  const minute = Number(paddedTime.slice(2, 4));
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }
  const utcMs = Date.UTC(year, month - 1, day, hour, minute, 0);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return utcMs;
}

function normalizeConfidence(raw: string): "h" | "n" | "l" {
  const c = raw.trim().toLowerCase();
  if (c === "h" || c === "high") return "h";
  if (c === "l" || c === "low") return "l";
  return "n";
}

export function parseViirsCsv(
  csvText: string,
  nowMs: number = Date.now()
): { ok: true; hotspots: FirmsHotspot[] } | { ok: false; hotspots: []; errorCode: string } {
  const lines = csvText
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0 || !lines[0].startsWith("latitude,longitude,")) {
    return { ok: false, hotspots: [], errorCode: "INVALID_CSV_HEADER" };
  }

  const headers = lines[0].split(",").map((h) => h.trim());
  const latIdx = headers.indexOf("latitude");
  const lngIdx = headers.indexOf("longitude");
  const dateIdx = headers.indexOf("acq_date");
  const timeIdx = headers.indexOf("acq_time");
  const confIdx = headers.indexOf("confidence");
  const frpIdx = headers.indexOf("frp");

  if (latIdx < 0 || lngIdx < 0 || dateIdx < 0 || timeIdx < 0 || confIdx < 0 || frpIdx < 0) {
    return { ok: false, hotspots: [], errorCode: "MISSING_CSV_COLUMNS" };
  }

  const hotspots: FirmsHotspot[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = lines[i].split(",");
    const lat = Number(cols[latIdx]);
    const lng = Number(cols[lngIdx]);
    const confidence = normalizeConfidence(cols[confIdx] ?? "");
    const frp = Number(cols[frpIdx]);
    const acqMs = parseAcqTimestampMs(cols[dateIdx] ?? "", cols[timeIdx] ?? "");

    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      confidence === "l" ||
      acqMs === null
    ) {
      continue;
    }

    const ageMs = nowMs - acqMs;
    if (ageMs < -MAX_FUTURE_SKEW_MS || ageMs > TWENTY_FOUR_HOURS_MS) {
      continue;
    }

    const ageTier: FirmsHotspot["ageTier"] = ageMs <= SIX_HOURS_MS ? "active_6h" : "historical_24h";
    hotspots.push({
      lat,
      lng,
      confidence,
      frp: Number.isFinite(frp) ? frp : 0,
      acqUtcIso: new Date(acqMs).toISOString(),
      ageTier,
    });
  }

  return { ok: true, hotspots };
}

function pickBetterHotspot(existing: FirmsHotspot, candidate: FirmsHotspot): FirmsHotspot {
  if (candidate.frp > existing.frp) return candidate;
  if (candidate.frp < existing.frp) return existing;
  if (candidate.confidence === "h" && existing.confidence !== "h") return candidate;
  return existing;
}

export async function fetchThailandFirms(
  mapKey: string | undefined = process.env.FIRMS_MAP_KEY,
  fetchImpl: typeof fetch = fetch,
  nowMs: number = Date.now()
): Promise<FirmsApiResponse & { upstreamStatus: number }> {
  const cachedAtIso = new Date(nowMs).toISOString();
  const trimmedKey = mapKey?.trim();
  if (!trimmedKey) {
    return {
      firmsOk: false,
      cachedAtIso,
      hotspots: [],
      errorCode: "MISSING_API_KEY",
      upstreamStatus: 0,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FIRMS_TIMEOUT_MS);

  try {
    const settled = await Promise.allSettled(
      FIRMS_VIIRS_SOURCES.map(async (source) => {
        const url = `https://firms.modaps.eosdis.nasa.gov/api/area/csv/${encodeURIComponent(
          trimmedKey
        )}/${source}/${THAILAND_FIRMS_BBOX}/${FIRMS_DAY_RANGE}`;

        const res = await fetchImpl(url, {
          method: "GET",
          signal: controller.signal,
          cache: "no-store",
        });

        if (!res.ok) {
          return {
            ok: false as const,
            errorCode: `UPSTREAM_HTTP_${res.status}`,
            upstreamStatus: res.status,
          };
        }

        const csvText = await res.text();
        const parsed = parseViirsCsv(csvText, nowMs);
        if (!parsed.ok) {
          return {
            ok: false as const,
            errorCode: parsed.errorCode,
            upstreamStatus: res.status,
          };
        }

        return {
          ok: true as const,
          hotspots: parsed.hotspots,
          upstreamStatus: res.status,
        };
      })
    );

    let okCount = 0;
    let sawInvalidHeader = false;
    let firstErrorCode = "UPSTREAM_FETCH_FAILED";
    let hasRecordedError = false;
    let lastStatus = 0;

    const deduped = new Map<string, FirmsHotspot>();

    for (const entry of settled) {
      if (entry.status === "rejected") {
        continue;
      }
      const val = entry.value;
      lastStatus = val.upstreamStatus;
      if (!val.ok) {
        if (val.errorCode === "INVALID_CSV_HEADER") {
          sawInvalidHeader = true;
        }
        if (!hasRecordedError) {
          firstErrorCode = val.errorCode;
          hasRecordedError = true;
        }
        continue;
      }

      okCount += 1;
      for (const hs of val.hotspots) {
        const key = `${hs.lat.toFixed(3)}|${hs.lng.toFixed(3)}|${hs.acqUtcIso}`;
        const existing = deduped.get(key);
        deduped.set(key, existing ? pickBetterHotspot(existing, hs) : hs);
      }
    }

    if (okCount === 0) {
      return {
        firmsOk: false,
        cachedAtIso,
        hotspots: [],
        errorCode: sawInvalidHeader ? "INVALID_CSV_HEADER" : firstErrorCode,
        upstreamStatus: lastStatus,
      };
    }

    const merged = Array.from(deduped.values()).sort((a, b) => {
      const timeCmp = b.acqUtcIso.localeCompare(a.acqUtcIso);
      if (timeCmp !== 0) return timeCmp;
      return b.frp - a.frp;
    });

    return {
      firmsOk: true,
      cachedAtIso,
      hotspots: merged,
      upstreamStatus: 200,
    };
  } finally {
    clearTimeout(timer);
  }
}
