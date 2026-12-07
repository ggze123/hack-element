import type { FireType } from "@/data/playbooks";
import { isInsideThailandBbox, resolveByCode } from "@/lib/geo";
import type { GeoIndex, GeoPlace } from "@/lib/geo/types";
import { initialBearingDeg, type FirmsHotspot } from "@/lib/plume/plumeEngine";

export interface SimHotspot extends FirmsHotspot {
  readonly id: string;
  readonly labelTh?: string;
}

export type DevPresetId =
  | "downwind_high_risk"
  | "calm_near_pooling"
  | "upwind_monitor"
  | "multi_province_feed"
  | "api_outage"
  | "stale_deeplink_incident"
  | "clear_all";

export interface DevPresetDescriptor {
  readonly id: DevPresetId;
  readonly titleTh: string;
  readonly subtitleTh: string;
  readonly tone: "danger" | "caution" | "monitor" | "neutral";
}

export interface DevPresetPatch {
  readonly hotspots: SimHotspot[];
  readonly windFromDeg: number;
  readonly windSpeedKmh: number;
  readonly windOk: boolean;
  readonly firmsOk: boolean;
  readonly aqOk: boolean;
  readonly pm25Value: number;
  readonly simulateStaleLink: boolean;
  readonly activeTab?: "home" | "feed" | "verify";
  readonly incidentPlace?: GeoPlace | null;
  readonly incidentFireType?: FireType;
}

const EARTH_RADIUS_KM = 6371;
let simCounter = 0;

function nextSimId(prefix = "sim"): string {
  simCounter += 1;
  return `${prefix}-${simCounter}`;
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function round5(n: number): number {
  return Math.round(n * 1e5) / 1e5;
}

/**
 * Project a coordinate from `(latDeg, lngDeg)` along `bearingDeg` by `distanceKm`,
 * rounded to 5 decimal places and clamped inside Thailand's bounding box if needed.
 */
export function projectCoordinates(
  latDeg: number,
  lngDeg: number,
  bearingDeg: number,
  distanceKm: number
): { lat: number; lng: number } {
  const brng = toRad(normalizeDeg(bearingDeg));
  const lat1 = toRad(latDeg);
  const lng1 = toRad(lngDeg);
  const d = Math.max(0, distanceKm) / EARTH_RADIUS_KM;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(brng)
  );
  const lng2 =
    lng1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(d) * Math.cos(lat1),
      Math.cos(d) - Math.sin(lat1) * Math.sin(lat2)
    );

  const rawLat = round5(toDeg(lat2));
  const rawLng = round5(toDeg(lng2));

  if (isInsideThailandBbox(rawLat, rawLng)) {
    return { lat: rawLat, lng: rawLng };
  }

  return {
    lat: round5(Math.min(20.55, Math.max(5.55, rawLat))),
    lng: round5(Math.min(105.75, Math.max(97.25, rawLng))),
  };
}

/**
 * Compute meteorological `windFromDeg` so smoke blows directly FROM fire TOWARD home.
 */
export function computeWindFromForPlumeToward(
  fireLat: number,
  fireLng: number,
  homeLat: number,
  homeLng: number
): number {
  const fireToHome = initialBearingDeg(fireLat, fireLng, homeLat, homeLng);
  return Math.round(normalizeDeg(fireToHome + 180)) % 360;
}

/**
 * Compute meteorological `windFromDeg` so smoke blows 180 deg AWAY from home.
 */
export function computeWindFromForPlumeAway(
  fireLat: number,
  fireLng: number,
  homeLat: number,
  homeLng: number
): number {
  const fireToHome = initialBearingDeg(fireLat, fireLng, homeLat, homeLng);
  return Math.round(normalizeDeg(fireToHome)) % 360;
}

export function createSimHotspot(params: {
  id?: string;
  lat: number;
  lng: number;
  frp: number;
  confidence: "h" | "n" | "l";
  ageTier: "active_6h" | "historical_24h";
  labelTh?: string;
  nowMs?: number;
}): SimHotspot {
  const now = params.nowMs ?? Date.now();
  const offsetMs =
    params.ageTier === "active_6h" ? 15 * 60 * 1000 : 12 * 60 * 60 * 1000;

  return {
    id: params.id ?? nextSimId("sim"),
    lat: round5(params.lat),
    lng: round5(params.lng),
    frp: params.frp,
    confidence: params.confidence,
    ageTier: params.ageTier,
    acqUtcIso: new Date(now - offsetMs).toISOString(),
    labelTh: params.labelTh,
  };
}

export const DEV_PRESETS: readonly DevPresetDescriptor[] = [
  {
    id: "downwind_high_risk",
    titleTh: "ใต้ลมความเสี่ยงสูง",
    subtitleTh: "ไฟ 4.2 กม. ทางเหนือ · ลมพัดเข้าบ้านตรง ๆ",
    tone: "danger",
  },
  {
    id: "calm_near_pooling",
    titleTh: "ลมอ่อน / ระยะใกล้",
    subtitleTh: "ไฟ 1.8 กม. · ลม 2.2 กม./ชม. ควันขังรอบทิศ",
    tone: "caution",
  },
  {
    id: "upwind_monitor",
    titleTh: "เหนือลม (คนละฝั่ง)",
    subtitleTh: "ไฟ 6 กม. ทางใต้ · ลมพัดออกห่างบ้าน",
    tone: "monitor",
  },
  {
    id: "multi_province_feed",
    titleTh: "ไฟหลายจุดทั่วไทย",
    subtitleTh: "ทดสอบเรียงลำดับฟีด ใกล้บ้าน + ย้อนหลัง + ความมั่นใจต่ำ",
    tone: "neutral",
  },
  {
    id: "api_outage",
    titleTh: "จำลอง API ล่ม",
    subtitleTh: "FIRMS + ลม + PM2.5 ขัดข้อง (ห้ามขึ้นปลอดภัย)",
    tone: "caution",
  },
  {
    id: "stale_deeplink_incident",
    titleTh: "ลิงก์เก่า > 6 ชม. (เคมี)",
    subtitleTh: "เปิดแท็บข่าว LINE พร้อมแบนเนอร์เตือนลิงก์เก่า",
    tone: "danger",
  },
] as const;

export function buildPresetPatch(
  presetId: DevPresetId,
  home: GeoPlace,
  geo: GeoIndex,
  nowMs: number = Date.now()
): DevPresetPatch {
  switch (presetId) {
    case "downwind_high_risk": {
      const firePos = projectCoordinates(home.lat, home.lng, 0, 4.2);
      return {
        hotspots: [
          createSimHotspot({
            lat: firePos.lat,
            lng: firePos.lng,
            frp: 88,
            confidence: "h",
            ageTier: "active_6h",
            labelTh: "จุดไฟจำลอง (เหนือบ้าน 4.2 กม.)",
            nowMs,
          }),
        ],
        windFromDeg: computeWindFromForPlumeToward(
          firePos.lat,
          firePos.lng,
          home.lat,
          home.lng
        ),
        windSpeedKmh: 14.5,
        windOk: true,
        firmsOk: true,
        aqOk: true,
        pm25Value: 96.4,
        simulateStaleLink: false,
        activeTab: "home",
      };
    }

    case "calm_near_pooling": {
      const firePos = projectCoordinates(home.lat, home.lng, 45, 1.8);
      return {
        hotspots: [
          createSimHotspot({
            lat: firePos.lat,
            lng: firePos.lng,
            frp: 62,
            confidence: "h",
            ageTier: "active_6h",
            labelTh: "จุดไฟจำลอง (ระยะใกล้ 1.8 กม.)",
            nowMs,
          }),
        ],
        windFromDeg: 45,
        windSpeedKmh: 2.2,
        windOk: true,
        firmsOk: true,
        aqOk: true,
        pm25Value: 74.0,
        simulateStaleLink: false,
        activeTab: "home",
      };
    }

    case "upwind_monitor": {
      const firePos = projectCoordinates(home.lat, home.lng, 180, 6.0);
      return {
        hotspots: [
          createSimHotspot({
            lat: firePos.lat,
            lng: firePos.lng,
            frp: 54,
            confidence: "h",
            ageTier: "active_6h",
            labelTh: "จุดไฟจำลอง (ใต้บ้าน 6 กม.)",
            nowMs,
          }),
        ],
        windFromDeg: computeWindFromForPlumeAway(
          firePos.lat,
          firePos.lng,
          home.lat,
          home.lng
        ),
        windSpeedKmh: 12.0,
        windOk: true,
        firmsOk: true,
        aqOk: true,
        pm25Value: 38.5,
        simulateStaleLink: false,
        activeTab: "home",
      };
    }

    case "multi_province_feed": {
      const nw = projectCoordinates(home.lat, home.lng, 315, 4.5);
      const east = projectCoordinates(home.lat, home.lng, 90, 14.0);
      const southHist = projectCoordinates(home.lat, home.lng, 180, 8.0);
      const westLow = projectCoordinates(home.lat, home.lng, 270, 5.0);

      const hotspots: SimHotspot[] = [
        createSimHotspot({
          lat: nw.lat,
          lng: nw.lng,
          frp: 94,
          confidence: "h",
          ageTier: "active_6h",
          labelTh: "ใกล้บ้าน 4.5 กม. (ล่าสุด)",
          nowMs,
        }),
        createSimHotspot({
          lat: east.lat,
          lng: east.lng,
          frp: 58,
          confidence: "n",
          ageTier: "active_6h",
          labelTh: "ใกล้บ้าน 14 กม. (ล่าสุด)",
          nowMs,
        }),
        createSimHotspot({
          lat: southHist.lat,
          lng: southHist.lng,
          frp: 41,
          confidence: "n",
          ageTier: "historical_24h",
          labelTh: "ย้อนหลัง 12 ชม.",
          nowMs,
        }),
        createSimHotspot({
          lat: westLow.lat,
          lng: westLow.lng,
          frp: 19,
          confidence: "l",
          ageTier: "active_6h",
          labelTh: "ความมั่นใจต่ำ (ต้องถูกกรอง)",
          nowMs,
        }),
      ];

      for (const [idx, code] of (["5007", "alias:map_ta_phut", "1401"] as const).entries()) {
        const place = resolveByCode(code, geo);
        if (place) {
          hotspots.push(
            createSimHotspot({
              lat: place.lat,
              lng: place.lng,
              frp: 72 + idx * 18,
              confidence: "h",
              ageTier: "active_6h",
              labelTh: place.fullLabelTh,
              nowMs: nowMs - idx * 5 * 60 * 1000,
            })
          );
        }
      }

      return {
        hotspots,
        windFromDeg: 315,
        windSpeedKmh: 11.0,
        windOk: true,
        firmsOk: true,
        aqOk: true,
        pm25Value: 64.0,
        simulateStaleLink: false,
        activeTab: "feed",
      };
    }

    case "api_outage":
      return {
        hotspots: [],
        windFromDeg: 180,
        windSpeedKmh: 8.5,
        windOk: false,
        firmsOk: false,
        aqOk: false,
        pm25Value: 32.0,
        simulateStaleLink: false,
        activeTab: "home",
      };

    case "stale_deeplink_incident": {
      const incident =
        resolveByCode("1103", geo) ??
        resolveByCode("1047", geo) ??
        home;
      const firePos =
        incident.amphoeCode === home.amphoeCode
          ? projectCoordinates(home.lat, home.lng, 90, 5.0)
          : { lat: incident.lat, lng: incident.lng };

      return {
        hotspots: [
          createSimHotspot({
            lat: firePos.lat,
            lng: firePos.lng,
            frp: 112,
            confidence: "h",
            ageTier: "active_6h",
            labelTh: incident.fullLabelTh,
            nowMs,
          }),
        ],
        windFromDeg: computeWindFromForPlumeToward(
          firePos.lat,
          firePos.lng,
          home.lat,
          home.lng
        ),
        windSpeedKmh: 13.0,
        windOk: true,
        firmsOk: true,
        aqOk: true,
        pm25Value: 88.0,
        simulateStaleLink: true,
        activeTab: "verify",
        incidentPlace: incident,
        incidentFireType: "chemical_industrial",
      };
    }

    case "clear_all":
    default:
      return {
        hotspots: [],
        windFromDeg: 180,
        windSpeedKmh: 8.5,
        windOk: true,
        firmsOk: true,
        aqOk: true,
        pm25Value: 28.0,
        simulateStaleLink: false,
        activeTab: "home",
        incidentPlace: null,
      };
  }
}
