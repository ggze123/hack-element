export type GeoLevel = "amphoe" | "alias" | "tambon";
export type HomeCoordSource = "catalog" | "gps" | "pin" | "geocode";

/**
 * Compact tuple representation emitted by scripts/build-thai-geo.mjs
 * so all 77 provinces, 928 amphoes, and curated public zones stay < 45 KB gzipped.
 */
export interface ThaiGeoBundle {
  readonly provinces: readonly (readonly [code: string, nameTh: string])[];
  readonly amphoes: readonly (readonly [
    code: string,
    nameTh: string,
    provIdx: number,
    isKhet: 0 | 1,
    zips: string,
    lat: number,
    lng: number,
  ])[];
  readonly aliases: readonly (readonly [
    code: string,
    nameTh: string,
    amphoeCode: string,
    lat: number,
    lng: number,
  ])[];
}

/** One subdistrict as emitted into src/data/thaiTambons.ts; amphoe code = first four digits of code. */
export type ThaiTambonRow = readonly [code: string, nameTh: string, lat: number, lng: number, zip: string];

export interface GeoPlace {
  readonly code: string;
  readonly level: GeoLevel;
  readonly nameTh: string;
  readonly amphoeCode: string;
  readonly provinceCode: string;
  readonly provinceTh: string;
  readonly prefixTh: string;
  readonly zip: string;
  readonly zips: readonly string[];
  readonly lat: number;
  readonly lng: number;
  readonly fullLabelTh: string;
  readonly coordSource?: HomeCoordSource;
  readonly accuracyMeters?: number | null;
  /** Soi/street-level label kept locally on this device only (never shared externally). */
  readonly detailAddressTh?: string | null;
}

export interface GeoIndex {
  readonly places: readonly GeoPlace[];
  readonly amphoes: readonly GeoPlace[];
  readonly aliases: readonly GeoPlace[];
  readonly byCode: ReadonlyMap<string, GeoPlace>;
  readonly amphoesByProvinceCode: ReadonlyMap<string, readonly GeoPlace[]>;
  readonly provinceNames: readonly string[];
}
