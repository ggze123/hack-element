import {
  THAILAND_WIND_GRID_ANCHORS,
  type Pm25HistorySnapshot,
  type RegionalPm25Snapshot,
} from "@/lib/clients/openMeteo";
import { buildPresetPatch, createSimHotspot, type DevPresetId } from "@/lib/dev/simPresets";
import { getGeoIndex, resolveByCode } from "@/lib/geo";
import type { GeoIndex, GeoPlace } from "@/lib/geo/types";
import {
  bearingToThaiDirection8,
  haversineDistanceKm,
  windFromToPlumeBearingDeg,
  type FirmsHotspot,
  type WindForecastSlot,
  type WindSnapshot,
} from "@/lib/plume/plumeEngine";
import type { RegionalWindPoint } from "@/lib/plume/windDisplay";

export type DemoScenarioId =
  | "smoke_toward_home"
  | "near_calm"
  | "smoke_away"
  | "far_only"
  | "many_fires"
  | "outage";

export interface DemoScenario {
  readonly id: DemoScenarioId;
  readonly titleTh: string;
  readonly detailTh: string;
  readonly tone: "danger" | "caution" | "monitor" | "neutral";
}

export const DEMO_SCENARIOS: readonly DemoScenario[] = [
  {
    id: "smoke_toward_home",
    titleTh: "ควันกำลังมาทางบ้าน",
    detailTh: "ไฟไหม้ห่างบ้าน 4 กม. ลมพัดควันตรงมาที่บ้าน",
    tone: "danger",
  },
  {
    id: "near_calm",
    titleTh: "ไฟใกล้บ้าน ลมนิ่ง",
    detailTh: "ไฟไหม้ห่าง 2 กม. ลมแทบไม่พัด ควันลอยค้างรอบ ๆ",
    tone: "caution",
  },
  {
    id: "smoke_away",
    titleTh: "ลมพัดควันไปทางอื่น",
    detailTh: "ไฟไหม้ห่าง 6 กม. แต่ลมพัดควันออกห่างบ้าน",
    tone: "monitor",
  },
  {
    id: "far_only",
    titleTh: "ไฟไหม้อยู่ไกลบ้าน",
    detailTh: "มีสัญญาณไฟไหม้ในจังหวัดอื่น ไม่มีใกล้บ้าน",
    tone: "monitor",
  },
  {
    id: "many_fires",
    titleTh: "ไฟไหม้หลายจุด",
    detailTh: "สัญญาณใหม่และเก่าหลายจุด ทั้งใกล้บ้านและทั่วไทย",
    tone: "caution",
  },
  {
    id: "outage",
    titleTh: "ระบบดึงข้อมูลไม่ได้",
    detailTh: "ดาวเทียม ลม และฝุ่นโหลดไม่ขึ้น ดูว่าแอปเตือนอย่างไร",
    tone: "neutral",
  },
];

export const DEFAULT_DEMO_SCENARIO: DemoScenarioId = "smoke_toward_home";

export function isDemoScenarioId(value: string | null | undefined): value is DemoScenarioId {
  return DEMO_SCENARIOS.some((s) => s.id === value);
}

export function getDemoScenario(id: DemoScenarioId): DemoScenario {
  return DEMO_SCENARIOS.find((s) => s.id === id) ?? DEMO_SCENARIOS[0];
}

/** Default demo home: Mueang Chiang Mai, a district people link with burning-season smoke. */
export function getDemoDefaultHome(geo: GeoIndex = getGeoIndex()): GeoPlace {
  const place = resolveByCode("5001", geo) ?? resolveByCode("1001", geo);
  if (!place) throw new Error("Demo home district is missing from the geo index");
  return place;
}

export interface DemoData {
  readonly hotspots: readonly FirmsHotspot[];
  readonly firmsOk: boolean;
  readonly wind: WindSnapshot;
  readonly regionalWindGrid: readonly RegionalWindPoint[];
  readonly pm25: RegionalPm25Snapshot;
  readonly pm25History: Pm25HistorySnapshot;
}

const PRESET_FOR: Record<DemoScenarioId, DevPresetId> = {
  smoke_toward_home: "downwind_high_risk",
  near_calm: "calm_near_pooling",
  smoke_away: "upwind_monitor",
  far_only: "clear_all",
  many_fires: "multi_province_feed",
  outage: "api_outage",
};

/** Districts across every region, so the nationwide counts and the map have something to show. */
const NATIONWIDE_CODES = [
  "5701", "6301", "6501", "5801", "5501", "3001", "4101", "3401", "4701",
  "7101", "1901", "2101", "2001", "8401", "8001", "9001",
] as const;

const FAR_FROM_HOME_KM = 80;

function nationwideBackground(anchor: GeoPlace, geo: GeoIndex, nowMs: number): FirmsHotspot[] {
  const out: FirmsHotspot[] = [];
  NATIONWIDE_CODES.forEach((code, idx) => {
    const place = resolveByCode(code, geo);
    if (!place) return;
    if (haversineDistanceKm(anchor.lat, anchor.lng, place.lat, place.lng) < FAR_FROM_HOME_KM) return;
    out.push(
      createSimHotspot({
        lat: place.lat + ((idx % 3) - 1) * 0.06,
        lng: place.lng + ((idx % 4) - 1.5) * 0.05,
        frp: 22 + ((idx * 37) % 90),
        confidence: idx % 5 === 0 ? "n" : "h",
        ageTier: idx % 3 === 0 ? "historical_24h" : "active_6h",
        nowMs: nowMs - idx * 7 * 60 * 1000,
      })
    );
  });
  return out;
}

/** 24 hourly points that drift toward the current value, with a gentle repeatable wobble. */
function buildPm25History(current: number, nowMs: number): Pm25HistorySnapshot {
  const hourMs = 60 * 60 * 1000;
  const endHour = Math.floor(nowMs / hourMs) * hourMs;
  const start = Math.max(8, current * 0.45);
  const points = Array.from({ length: 24 }, (_, i) => {
    const t = i / 23;
    const base = start + (current - start) * t * t;
    const wobble = Math.sin(i * 1.7) * Math.min(6, current * 0.08);
    return {
      iso: new Date(endHour - (23 - i) * hourMs).toISOString(),
      pm25: Math.max(1, Math.round((base + wobble) * 10) / 10),
    };
  });
  points[points.length - 1] = { ...points[points.length - 1], pm25: current };
  return { ok: true, points };
}

function buildDemoWindForecast(
  scenarioId: DemoScenarioId,
  baseFromDeg: number,
  baseSpeedKmh: number,
  nowMs: number
): WindForecastSlot[] {
  const offsets: readonly (2 | 4 | 6)[] = [2, 4, 6];
  const hourMs = 60 * 60 * 1000;
  return offsets.map((offsetHours, idx) => {
    // In smoke_away, rotate wind gradually toward the home bearing at +4h and +6h to showcase shift alerts
    const degDelta =
      scenarioId === "smoke_away"
        ? idx === 0
          ? 70
          : idx === 1
            ? 155
            : 178
        : scenarioId === "near_calm"
          ? idx * 25
          : (idx + 1) * 12;
    const windDirectionFromDeg = ((baseFromDeg + degDelta) % 360 + 360) % 360;
    const speedDelta = scenarioId === "near_calm" ? idx * 1.4 : idx * 1.2 - 0.6;
    const windSpeedKmh = Math.max(1.5, Math.round((baseSpeedKmh + speedDelta) * 10) / 10);
    const plumeBearingDeg = windFromToPlumeBearingDeg(windDirectionFromDeg);
    return {
      offsetHours,
      iso: new Date(nowMs + offsetHours * hourMs).toISOString(),
      windSpeedKmh,
      windDirectionFromDeg,
      plumeBearingDeg,
      plumeDirectionTh: bearingToThaiDirection8(plumeBearingDeg),
    };
  });
}

function buildDemoRegionalWindGrid(baseFromDeg: number, baseSpeedKmh: number): RegionalWindPoint[] {
  return THAILAND_WIND_GRID_ANCHORS.map((pt, idx) => {
    const waveDeg = ((idx * 17) % 44) - 22;
    const windFromDeg = ((baseFromDeg + waveDeg) % 360 + 360) % 360;
    const speedKmh = Math.max(4, Math.round((baseSpeedKmh + ((idx % 5) - 2) * 1.8) * 10) / 10);
    return {
      lat: pt.lat,
      lng: pt.lng,
      speedKmh,
      windFromDeg,
      plumeBearingDeg: windFromToPlumeBearingDeg(windFromDeg),
    };
  });
}

/**
 * Builds the simulated feeds for one demo scenario, placed around `anchor` (the demo home),
 * so every scenario reads the same wherever the visitor sets their home.
 */
export function buildDemoData(
  scenarioId: DemoScenarioId,
  anchor: GeoPlace,
  geo: GeoIndex,
  nowMs: number
): DemoData {
  const patch = buildPresetPatch(PRESET_FOR[scenarioId], anchor, geo, nowMs);
  const observedAtIso = new Date(nowMs - 10 * 60 * 1000).toISOString();

  const background = patch.firmsOk ? nationwideBackground(anchor, geo, nowMs) : [];
  const hotspots: FirmsHotspot[] = [...patch.hotspots, ...background];

  const wind: WindSnapshot = patch.windOk
    ? {
        windOk: true,
        windSpeedKmh: patch.windSpeedKmh,
        windDirectionFromDeg: patch.windFromDeg,
        observedAtIso,
        forecastSlots: buildDemoWindForecast(scenarioId, patch.windFromDeg, patch.windSpeedKmh, nowMs),
      }
    : { windOk: false, windSpeedKmh: null, windDirectionFromDeg: null, observedAtIso: null };

  const regionalWindGrid = patch.windOk
    ? buildDemoRegionalWindGrid(patch.windFromDeg, Math.max(8, patch.windSpeedKmh))
    : [];

  return {
    hotspots,
    firmsOk: patch.firmsOk,
    wind,
    regionalWindGrid,
    pm25: {
      aqOk: patch.aqOk,
      pm25: patch.aqOk ? patch.pm25Value : null,
      observedAtIso: patch.aqOk ? observedAtIso : null,
    },
    pm25History: patch.aqOk ? buildPm25History(patch.pm25Value, nowMs) : { ok: false, points: [] },
  };
}
