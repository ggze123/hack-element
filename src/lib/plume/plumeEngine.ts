import type { FireType } from "@/data/playbooks";
import type { GeoLevel } from "@/lib/geo/types";

export const PLUME_CONFIG = {
  CALM_WIND_KMH: 5.0,
  // A subdistrict centroid sits between a named zone and a district centroid in precision:
  // the typical subdistrict spans a few kilometres, so the near-fire ring and cone widen a little.
  MIN_RADIAL_DISTANCE_KM: {
    alias: 3.0,
    tambon: 4.0,
    amphoe: 8.0,
  },
  CONE_HALF_ANGLE_DEG: {
    alias: 35,
    tambon: 40,
    amphoe: 45,
  },
  MAX_RADIUS_KM: {
    chemical_industrial: 15,
    ambiguous_precautionary: 15,
    wildfire_open_burn: 25,
  },
  FIRMS_INCIDENT_MATCH_RADIUS_KM: 10,
  HOME_WATCH_RADIUS_KM: 25,
} as const;

export const THAI_COMPASS_8 = [
  "เหนือ",
  "ตะวันออกเฉียงเหนือ",
  "ตะวันออก",
  "ตะวันออกเฉียงใต้",
  "ใต้",
  "ตะวันตกเฉียงใต้",
  "ตะวันตก",
  "ตะวันตกเฉียงเหนือ",
] as const;

export type ThaiDirection8 = (typeof THAI_COMPASS_8)[number];

export type PlumeExposureState =
  | "DOWNWIND_HIGH_RISK"
  | "CALM_OR_NEAR_RADIAL_CAUTION"
  | "UPWIND_MONITOR"
  | "OUT_OF_RANGE_MONITOR"
  | "NO_NEARBY_HOTSPOT_DETECTED"
  | "UNLOCATED_INCIDENT_WIND"
  | "DATA_UNAVAILABLE";

export interface WindForecastSlot {
  readonly offsetHours: 2 | 4 | 6;
  readonly iso: string;
  readonly windSpeedKmh: number;
  readonly windDirectionFromDeg: number;
  readonly plumeBearingDeg: number;
  readonly plumeDirectionTh: ThaiDirection8;
}

export interface WindSnapshot {
  readonly windOk: boolean;
  readonly windSpeedKmh: number | null;
  readonly windDirectionFromDeg: number | null;
  readonly observedAtIso: string | null;
  readonly forecastSlots?: readonly WindForecastSlot[];
}

export interface FirmsHotspot {
  readonly lat: number;
  readonly lng: number;
  readonly confidence: "h" | "n" | "l";
  readonly frp: number;
  readonly acqUtcIso: string;
  readonly ageTier: "active_6h" | "historical_24h";
}

export interface PlumeFirePoint {
  readonly lat: number;
  readonly lng: number;
  readonly level: GeoLevel;
  readonly amphoeCode?: string;
}

export interface PlumeHomePoint {
  readonly lat: number;
  readonly lng: number;
  readonly amphoeCode?: string;
}

export interface PlumeAssessment {
  readonly state: PlumeExposureState;
  readonly distanceKm: number | null;
  readonly fireToHomeBearingDeg: number | null;
  readonly plumeBearingDeg: number | null;
  readonly plumeDirectionTh: ThaiDirection8 | null;
  readonly windFromDeg: number | null;
  readonly windSpeedKmh: number | null;
  readonly angleDeltaDeg: number | null;
  readonly coneHalfAngleDeg: number | null;
  readonly isApproximation: boolean;
  readonly reasonTh: string;
  readonly activeHotspotCountInWatchRadius?: number;
  readonly selectedHotspot?: FirmsHotspot | null;
}

export interface FirmsCorroboration {
  readonly status:
    | "UNAVAILABLE"
    | "DETECTED_ACTIVE_HOTSPOT"
    | "NOT_DETECTED_CONFIRM_ONLY"
    | "NOT_DETECTED_WILDFIRE";
  readonly activeCount6h: number;
  readonly historicalCount24h: number;
  readonly nearestActiveKm: number | null;
  readonly latestActiveAcqIso: string | null;
}

const EARTH_RADIUS_KM = 6371;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

export function haversineDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export function initialBearingDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLambda = toRad(lng2 - lng1);
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return normalizeDeg(toDeg(Math.atan2(y, x)));
}

export function windFromToPlumeBearingDeg(windFromDeg: number): number {
  return normalizeDeg(windFromDeg + 180);
}

export function circularAngleDiffDeg(a: number, b: number): number {
  const diff = Math.abs(normalizeDeg(a) - normalizeDeg(b));
  return Math.min(diff, 360 - diff);
}

export function bearingToThaiDirection8(deg: number): ThaiDirection8 {
  const idx = Math.round(normalizeDeg(deg) / 45) % 8;
  return THAI_COMPASS_8[idx];
}

function hasValidWind(wind: WindSnapshot): wind is {
  windOk: true;
  windSpeedKmh: number;
  windDirectionFromDeg: number;
  observedAtIso: string | null;
} {
  return (
    wind.windOk &&
    typeof wind.windSpeedKmh === "number" &&
    Number.isFinite(wind.windSpeedKmh) &&
    typeof wind.windDirectionFromDeg === "number" &&
    Number.isFinite(wind.windDirectionFromDeg)
  );
}

export function evaluatePlumeExposure(input: {
  fire: PlumeFirePoint;
  home: PlumeHomePoint;
  fireType: FireType;
  wind: WindSnapshot;
}): PlumeAssessment {
  const { fire, home, fireType, wind } = input;
  const isApproximation = fire.level === "amphoe";

  if (!hasValidWind(wind)) {
    return {
      state: "DATA_UNAVAILABLE",
      distanceKm: null,
      fireToHomeBearingDeg: null,
      plumeBearingDeg: null,
      plumeDirectionTh: null,
      windFromDeg: null,
      windSpeedKmh: null,
      angleDeltaDeg: null,
      coneHalfAngleDeg: null,
      isApproximation,
      reasonTh: "โหลดข้อมูลลมไม่สำเร็จ จึงยังบอกไม่ได้ว่าควันจะลอยไปทางไหน อย่าเพิ่งวางใจ",
    };
  }

  const distanceKm = haversineDistanceKm(fire.lat, fire.lng, home.lat, home.lng);
  const fireToHomeBearingDeg = initialBearingDeg(fire.lat, fire.lng, home.lat, home.lng);
  const plumeBearingDeg = windFromToPlumeBearingDeg(wind.windDirectionFromDeg);
  const plumeDirectionTh = bearingToThaiDirection8(plumeBearingDeg);
  const angleDeltaDeg = circularAngleDiffDeg(plumeBearingDeg, fireToHomeBearingDeg);
  const coneHalfAngleDeg = PLUME_CONFIG.CONE_HALF_ANGLE_DEG[fire.level];
  const minRadialKm = PLUME_CONFIG.MIN_RADIAL_DISTANCE_KM[fire.level];
  const maxRadiusKm = PLUME_CONFIG.MAX_RADIUS_KM[fireType];

  if (distanceKm > maxRadiusKm) {
    return {
      state: "OUT_OF_RANGE_MONITOR",
      distanceKm,
      fireToHomeBearingDeg,
      plumeBearingDeg,
      plumeDirectionTh,
      windFromDeg: normalizeDeg(wind.windDirectionFromDeg),
      windSpeedKmh: wind.windSpeedKmh,
      angleDeltaDeg,
      coneHalfAngleDeg,
      isApproximation,
      reasonTh: `ที่เกิดไฟไหม้อยู่ห่างบ้านราว ${distanceKm.toFixed(1)} กม. ซึ่งไกลกว่า ${maxRadiusKm} กม. แต่ถ้าลมแรงขึ้น ควันก็มาถึงได้ ติดตามไว้`,
    };
  }

  const sameAmphoeUncertain =
    fire.level === "amphoe" &&
    Boolean(fire.amphoeCode && home.amphoeCode && fire.amphoeCode === home.amphoeCode);

  if (wind.windSpeedKmh < PLUME_CONFIG.CALM_WIND_KMH || distanceKm < minRadialKm || sameAmphoeUncertain) {
    const reasonTh =
      wind.windSpeedKmh < PLUME_CONFIG.CALM_WIND_KMH
        ? `ลมแทบไม่พัด (${wind.windSpeedKmh.toFixed(1)} กม./ชม.) ควันจะลอยค้างอยู่รอบ ๆ ได้ทุกทิศ ปิดประตูหน้าต่างไว้ก่อน`
        : sameAmphoeUncertain
          ? "ไฟไหม้กับบ้านคุณอยู่ในอำเภอเดียวกัน จึงบอกทิศแน่ชัดไม่ได้ ควันอาจมาได้ทุกทาง ให้ระวังไว้ก่อน"
          : `ไฟไหม้อยู่ใกล้บ้านมาก (ราว ${distanceKm.toFixed(1)} กม.) ควันอาจกระจายมาได้ทุกทาง แม้ลมจะพัดไปทางอื่น`;

    return {
      state: "CALM_OR_NEAR_RADIAL_CAUTION",
      distanceKm,
      fireToHomeBearingDeg,
      plumeBearingDeg,
      plumeDirectionTh,
      windFromDeg: normalizeDeg(wind.windDirectionFromDeg),
      windSpeedKmh: wind.windSpeedKmh,
      angleDeltaDeg,
      coneHalfAngleDeg,
      isApproximation,
      reasonTh,
    };
  }

  if (angleDeltaDeg <= coneHalfAngleDeg) {
    return {
      state: "DOWNWIND_HIGH_RISK",
      distanceKm,
      fireToHomeBearingDeg,
      plumeBearingDeg,
      plumeDirectionTh,
      windFromDeg: normalizeDeg(wind.windDirectionFromDeg),
      windSpeedKmh: wind.windSpeedKmh,
      angleDeltaDeg,
      coneHalfAngleDeg,
      isApproximation,
      reasonTh: `ลมพัดควันไปทางทิศ${plumeDirectionTh} ซึ่งเป็นทางที่บ้านคุณอยู่ (ไฟไหม้ห่างราว ${distanceKm.toFixed(1)} กม.) ปิดประตูหน้าต่างและเตรียมหน้ากากไว้`,
    };
  }

  return {
    state: "UPWIND_MONITOR",
    distanceKm,
    fireToHomeBearingDeg,
    plumeBearingDeg,
    plumeDirectionTh,
    windFromDeg: normalizeDeg(wind.windDirectionFromDeg),
    windSpeedKmh: wind.windSpeedKmh,
    angleDeltaDeg,
    coneHalfAngleDeg,
    isApproximation,
    reasonTh: `ตอนนี้ลมพัดควันไปทางทิศ${plumeDirectionTh} ออกห่างจากบ้านคุณ แต่ลมเปลี่ยนทิศได้ แวะมาเช็กอีกครั้งเป็นระยะ`,
  };
}

export const SEVERITY_RANK: Readonly<Record<PlumeExposureState, number>> = {
  DOWNWIND_HIGH_RISK: 5,
  CALM_OR_NEAR_RADIAL_CAUTION: 4,
  UPWIND_MONITOR: 3,
  OUT_OF_RANGE_MONITOR: 2,
  UNLOCATED_INCIDENT_WIND: 1,
  NO_NEARBY_HOTSPOT_DETECTED: 1,
  DATA_UNAVAILABLE: 0,
};

export function evaluateHomeAmbient(
  home: PlumeHomePoint,
  wind: WindSnapshot,
  hotspots: readonly FirmsHotspot[],
  firmsOk: boolean
): PlumeAssessment {
  if (!hasValidWind(wind)) {
    return evaluatePlumeExposure({
      fire: { lat: home.lat, lng: home.lng, level: "alias" },
      home,
      fireType: "wildfire_open_burn",
      wind,
    });
  }

  const plumeBearingDeg = windFromToPlumeBearingDeg(wind.windDirectionFromDeg);
  const plumeDirectionTh = bearingToThaiDirection8(plumeBearingDeg);

  if (!firmsOk) {
    return {
      state: "NO_NEARBY_HOTSPOT_DETECTED",
      distanceKm: null,
      fireToHomeBearingDeg: null,
      plumeBearingDeg,
      plumeDirectionTh,
      windFromDeg: normalizeDeg(wind.windDirectionFromDeg),
      windSpeedKmh: wind.windSpeedKmh,
      angleDeltaDeg: null,
      coneHalfAngleDeg: null,
      isApproximation: false,
      reasonTh: `ตอนนี้ลมพัดไปทางทิศ${plumeDirectionTh} (${wind.windSpeedKmh.toFixed(1)} กม./ชม.) แต่ยังโหลดข้อมูลสัญญาณไฟไหม้จากดาวเทียมไม่ได้ ติดตามข่าว หรือโทรถามสายด่วน 1784 ร่วมด้วย`,
      activeHotspotCountInWatchRadius: 0,
      selectedHotspot: null,
    };
  }

  const nearbyActive = hotspots.filter((hs) => {
    if (hs.confidence === "l" || hs.ageTier !== "active_6h") return false;
    return haversineDistanceKm(hs.lat, hs.lng, home.lat, home.lng) <= PLUME_CONFIG.HOME_WATCH_RADIUS_KM;
  });

  if (nearbyActive.length === 0) {
    return {
      state: "NO_NEARBY_HOTSPOT_DETECTED",
      distanceKm: null,
      fireToHomeBearingDeg: null,
      plumeBearingDeg,
      plumeDirectionTh,
      windFromDeg: normalizeDeg(wind.windDirectionFromDeg),
      windSpeedKmh: wind.windSpeedKmh,
      angleDeltaDeg: null,
      coneHalfAngleDeg: null,
      isApproximation: false,
      reasonTh: `ใน 6 ชม. ที่ผ่านมา ดาวเทียมยังไม่พบสัญญาณไฟไหม้ในระยะ ${PLUME_CONFIG.HOME_WATCH_RADIUS_KM} กม. รอบบ้าน แต่ดาวเทียมมองไม่เห็นทุกจุด ถ้าเห็นควันหรือได้กลิ่นไหม้ อย่าเพิ่งวางใจ`,
      activeHotspotCountInWatchRadius: 0,
      selectedHotspot: null,
    };
  }

  let bestAssessment: PlumeAssessment | null = null;
  let bestHotspot: FirmsHotspot | null = null;

  for (const hs of nearbyActive) {
    const assessment = evaluatePlumeExposure({
      fire: { lat: hs.lat, lng: hs.lng, level: "alias" },
      home,
      fireType: "wildfire_open_burn",
      wind,
    });

    if (!bestAssessment) {
      bestAssessment = assessment;
      bestHotspot = hs;
      continue;
    }

    const currRank = SEVERITY_RANK[assessment.state];
    const bestRank = SEVERITY_RANK[bestAssessment.state];
    const currDist = assessment.distanceKm ?? Infinity;
    const bestDist = bestAssessment.distanceKm ?? Infinity;

    if (currRank > bestRank || (currRank === bestRank && currDist < bestDist)) {
      bestAssessment = assessment;
      bestHotspot = hs;
    }
  }

  return {
    ...bestAssessment!,
    activeHotspotCountInWatchRadius: nearbyActive.length,
    selectedHotspot: bestHotspot,
  };
}

export function evaluateAsymmetricFirms(
  fireType: FireType,
  targetCoords: { lat: number; lng: number },
  hotspots: readonly FirmsHotspot[],
  firmsOk: boolean
): FirmsCorroboration {
  if (!firmsOk) {
    return {
      status: "UNAVAILABLE",
      activeCount6h: 0,
      historicalCount24h: 0,
      nearestActiveKm: null,
      latestActiveAcqIso: null,
    };
  }

  const inRadius = hotspots.filter((hs) => {
    if (hs.confidence === "l") return false;
    return (
      haversineDistanceKm(targetCoords.lat, targetCoords.lng, hs.lat, hs.lng) <=
      PLUME_CONFIG.FIRMS_INCIDENT_MATCH_RADIUS_KM
    );
  });

  const active6h = inRadius.filter((hs) => hs.ageTier === "active_6h");
  const historical24h = inRadius.filter((hs) => hs.ageTier === "historical_24h");

  if (active6h.length > 0) {
    let nearestKm = Infinity;
    let latestIso = active6h[0].acqUtcIso;
    for (const hs of active6h) {
      const dist = haversineDistanceKm(targetCoords.lat, targetCoords.lng, hs.lat, hs.lng);
      if (dist < nearestKm) nearestKm = dist;
      if (hs.acqUtcIso > latestIso) latestIso = hs.acqUtcIso;
    }

    return {
      status: "DETECTED_ACTIVE_HOTSPOT",
      activeCount6h: active6h.length,
      historicalCount24h: historical24h.length,
      nearestActiveKm: nearestKm,
      latestActiveAcqIso: latestIso,
    };
  }

  return {
    status: fireType === "wildfire_open_burn" ? "NOT_DETECTED_WILDFIRE" : "NOT_DETECTED_CONFIRM_ONLY",
    activeCount6h: 0,
    historicalCount24h: historical24h.length,
    nearestActiveKm: null,
    latestActiveAcqIso: null,
  };
}
