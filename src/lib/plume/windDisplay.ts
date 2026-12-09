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

export interface RegularWindGrid {
  readonly lat0: number;
  readonly lon0: number;
  readonly step: number;
  readonly nLat: number;
  readonly nLon: number;
  /** Eastward wind component in m/s (length = nLat * nLon, row-major: latIdx * nLon + lonIdx) */
  readonly u: readonly number[];
  /** Northward wind component in m/s (length = nLat * nLon, row-major: latIdx * nLon + lonIdx) */
  readonly v: readonly number[];
}

export interface WindVectorSample {
  readonly u: number;
  readonly v: number;
  readonly speedMs: number;
  readonly speedKmh: number;
  readonly plumeBearingDeg: number;
}

export interface LocalWindAnchor {
  readonly lat: number;
  readonly lng: number;
  readonly speedKmh: number;
  readonly plumeBearingDeg: number;
}

export interface WindSpeedBucket {
  readonly maxMs: number;
  readonly color: string;
  readonly labelKmh: string;
}

export const WIND_SPEED_BUCKETS: readonly WindSpeedBucket[] = [
  { maxMs: 2, color: "#E3F2FD", labelKmh: "<7" },
  { maxMs: 4, color: "#4FC3F7", labelKmh: "7–14" },
  { maxMs: 6, color: "#FFEE58", labelKmh: "14–22" },
  { maxMs: 9, color: "#FFA726", labelKmh: "22–32" },
  { maxMs: Infinity, color: "#F4511E", labelKmh: "32+" },
] as const;

export function windSpeedMsToBucketIndex(speedMs: number): number {
  if (!Number.isFinite(speedMs) || speedMs < 2) return 0;
  if (speedMs < 4) return 1;
  if (speedMs < 6) return 2;
  if (speedMs < 9) return 3;
  return 4;
}

export function windFromAndSpeedMsToUV(
  windFromDeg: number,
  speedMs: number
): { u: number; v: number } {
  const plumeRad = ((((windFromDeg + 180) % 360) + 360) % 360) * (Math.PI / 180);
  return {
    u: speedMs * Math.sin(plumeRad),
    v: speedMs * Math.cos(plumeRad),
  };
}

export function sampleRegularWindGrid(
  lat: number,
  lng: number,
  grid: RegularWindGrid
): WindVectorSample | null {
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    grid.nLat < 2 ||
    grid.nLon < 2 ||
    grid.step <= 0
  ) {
    return null;
  }
  const expectedLen = grid.nLat * grid.nLon;
  if (grid.u.length !== expectedLen || grid.v.length !== expectedLen) {
    return null;
  }

  const fx = (lng - grid.lon0) / grid.step;
  const fy = (lat - grid.lat0) / grid.step;
  if (fx < 0 || fy < 0 || fx > grid.nLon - 1 || fy > grid.nLat - 1) {
    return null;
  }

  const x0 = Math.min(Math.floor(fx), grid.nLon - 2);
  const y0 = Math.min(Math.floor(fy), grid.nLat - 2);
  const tx = fx - x0;
  const ty = fy - y0;

  const i00 = y0 * grid.nLon + x0;
  const i10 = i00 + 1;
  const i01 = i00 + grid.nLon;
  const i11 = i01 + 1;

  const u00 = grid.u[i00];
  const u10 = grid.u[i10];
  const u01 = grid.u[i01];
  const u11 = grid.u[i11];
  const v00 = grid.v[i00];
  const v10 = grid.v[i10];
  const v01 = grid.v[i01];
  const v11 = grid.v[i11];

  if (
    !Number.isFinite(u00) ||
    !Number.isFinite(u10) ||
    !Number.isFinite(u01) ||
    !Number.isFinite(u11) ||
    !Number.isFinite(v00) ||
    !Number.isFinite(v10) ||
    !Number.isFinite(v01) ||
    !Number.isFinite(v11)
  ) {
    return null;
  }

  const w00 = (1 - tx) * (1 - ty);
  const w10 = tx * (1 - ty);
  const w01 = (1 - tx) * ty;
  const w11 = tx * ty;

  const u = u00 * w00 + u10 * w10 + u01 * w01 + u11 * w11;
  const v = v00 * w00 + v10 * w10 + v01 * w01 + v11 * w11;
  const speedMs = Math.hypot(u, v);
  const speedKmh = speedMs * 3.6;
  const plumeBearingDeg = ((Math.atan2(u, v) * 180) / Math.PI + 360) % 360;

  return { u, v, speedMs, speedKmh, plumeBearingDeg };
}

export function blendWindSampleWithLocalAnchor(
  lat: number,
  lng: number,
  regional: WindVectorSample,
  anchor: LocalWindAnchor | null,
  sigmaKm = 25
): WindVectorSample {
  if (!anchor || sigmaKm <= 0) {
    return regional;
  }
  const dLatKm = (lat - anchor.lat) * 111.32;
  const dLngKm = (lng - anchor.lng) * 111.32 * Math.cos((anchor.lat * Math.PI) / 180);
  const d2 = dLatKm * dLatKm + dLngKm * dLngKm;
  const cutoff = sigmaKm * 4;
  if (d2 > cutoff * cutoff) {
    return regional;
  }

  const w = Math.exp(-d2 / (2 * sigmaKm * sigmaKm));
  const anchorSpeedMs = anchor.speedKmh / 3.6;
  const rad = (anchor.plumeBearingDeg * Math.PI) / 180;
  const uA = anchorSpeedMs * Math.sin(rad);
  const vA = anchorSpeedMs * Math.cos(rad);

  const u = regional.u * (1 - w) + uA * w;
  const v = regional.v * (1 - w) + vA * w;
  const speedMs = Math.hypot(u, v);
  const speedKmh = speedMs * 3.6;
  const plumeBearingDeg = ((Math.atan2(u, v) * 180) / Math.PI + 360) % 360;

  return { u, v, speedMs, speedKmh, plumeBearingDeg };
}
