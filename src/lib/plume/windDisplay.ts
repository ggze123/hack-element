import {
  bearingToThaiDirection8,
  circularAngleDiffDeg,
  PLUME_CONFIG,
  type ThaiDirection8,
  type WindForecastSlot,
} from "@/lib/plume/plumeEngine";

export type WindStrengthTier = "calm" | "light" | "moderate" | "strong";

export interface WindStrengthDescription {
  readonly labelTh: string;
  readonly tier: WindStrengthTier;
}

export function describeWindStrengthTh(speedKmh: number | null): WindStrengthDescription {
  if (speedKmh === null || !Number.isFinite(speedKmh)) {
    return { labelTh: "ไม่ทราบ", tier: "calm" };
  }
  if (speedKmh < PLUME_CONFIG.CALM_WIND_KMH) {
    return { labelTh: "ลมสงบ", tier: "calm" };
  }
  if (speedKmh < 12) {
    return { labelTh: "ลมอ่อน", tier: "light" };
  }
  if (speedKmh < 25) {
    return { labelTh: "ลมปานกลาง", tier: "moderate" };
  }
  return { labelTh: "ลมแรง", tier: "strong" };
}

export const THAI_COMPASS_SHORT_8 = [
  "น",
  "ตอ.น",
  "ตอ",
  "ตอ.ต",
  "ต",
  "ตต.ต",
  "ตต",
  "ตต.น",
] as const;

export function bearingToShortThaiDirection8(deg: number): string {
  const normalized = ((deg % 360) + 360) % 360;
  const idx = Math.round(normalized / 45) % 8;
  return THAI_COMPASS_SHORT_8[idx];
}

export function formatWindFromToTh(
  windFromDeg: number | null,
  plumeBearingDeg: number | null
): { fromTh: ThaiDirection8 | null; toTh: ThaiDirection8 | null } {
  const fromTh =
    typeof windFromDeg === "number" && Number.isFinite(windFromDeg)
      ? bearingToThaiDirection8(windFromDeg)
      : null;
  const toTh =
    typeof plumeBearingDeg === "number" && Number.isFinite(plumeBearingDeg)
      ? bearingToThaiDirection8(plumeBearingDeg)
      : null;
  return { fromTh, toTh };
}

export function evaluateForecastShiftTowardHome(
  slot: WindForecastSlot,
  fireToHomeBearingDeg: number | null,
  coneHalfAngleDeg: number | null
): boolean {
  if (typeof fireToHomeBearingDeg !== "number" || !Number.isFinite(fireToHomeBearingDeg)) {
    return false;
  }
  if (!Number.isFinite(slot.windSpeedKmh) || slot.windSpeedKmh < PLUME_CONFIG.CALM_WIND_KMH) {
    return false;
  }
  const halfAngle =
    typeof coneHalfAngleDeg === "number" && Number.isFinite(coneHalfAngleDeg)
      ? coneHalfAngleDeg
      : 35;
  return circularAngleDiffDeg(slot.plumeBearingDeg, fireToHomeBearingDeg) <= halfAngle;
}

export interface RegionalWindPoint {
  readonly lat: number;
  readonly lng: number;
  readonly speedKmh: number;
  readonly windFromDeg: number;
  readonly plumeBearingDeg: number;
}

/**
 * Inverse-distance weighted vector interpolation of wind speed and plume bearing
 * so angles near 350° and 10° wrap smoothly without averaging to 180°.
 */
export function interpolateRegionalWind(
  lat: number,
  lng: number,
  grid: readonly RegionalWindPoint[]
): { speedKmh: number; plumeBearingDeg: number } | null {
  if (grid.length === 0) return null;

  let sumW = 0;
  let sumVx = 0;
  let sumVy = 0;

  for (const pt of grid) {
    const dLat = lat - pt.lat;
    const dLng = lng - pt.lng;
    const d2 = dLat * dLat + dLng * dLng;
    const w = 1 / (d2 + 0.08);
    const rad = (pt.plumeBearingDeg * Math.PI) / 180;
    sumW += w;
    sumVx += w * pt.speedKmh * Math.sin(rad);
    sumVy += w * pt.speedKmh * Math.cos(rad);
  }

  if (sumW <= 0) return null;
  const meanVx = sumVx / sumW;
  const meanVy = sumVy / sumW;
  const speedKmh = Math.hypot(meanVx, meanVy);
  const plumeBearingDeg = ((Math.atan2(meanVx, meanVy) * 180) / Math.PI + 360) % 360;
  return { speedKmh, plumeBearingDeg };
}

export function projectDestinationLatLng(
  latDeg: number,
  lngDeg: number,
  bearingDeg: number,
  distanceKm: number
): [number, number] {
  const R = 6371;
  const brng = (bearingDeg * Math.PI) / 180;
  const lat1 = (latDeg * Math.PI) / 180;
  const lng1 = (lngDeg * Math.PI) / 180;
  const d = distanceKm / R;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(brng)
  );
  const lng2 =
    lng1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(d) * Math.cos(lat1),
      Math.cos(d) - Math.sin(lat1) * Math.sin(lat2)
    );

  return [(lat2 * 180) / Math.PI, (lng2 * 180) / Math.PI];
}
