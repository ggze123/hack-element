// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { THAI_TAMBON_ROWS } from "@/data/thaiTambons";
import { hasForbiddenEntity } from "@/lib/compliance/forbiddenGuard";
import {
  buildTambonIndex,
  getGeoIndex,
  getLoadedTambons,
  isTambonCode,
  loadTambons,
  registerTambons,
  resolveByCode,
  searchPlaces,
} from "@/lib/geo";
import { evaluatePlumeExposure, PLUME_CONFIG } from "@/lib/plume/plumeEngine";
import { buildIncidentDeepLink, parseIncidentDeepLink } from "@/lib/share/lineShare";
import { HOME_STORAGE_KEY, readHomeState, saveHomeState } from "@/lib/storage/homeStore";

const geo = getGeoIndex();
const tambons = buildTambonIndex(THAI_TAMBON_ROWS, geo);

function memoryStorage(): Storage {
  if (typeof window.localStorage !== "undefined") return window.localStorage;
  const store = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key) => store.get(key) ?? null,
    key: (index) => Array.from(store.keys())[index] ?? null,
    removeItem: (key) => void store.delete(key),
    setItem: (key, value) => void store.set(key, String(value)),
  };
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true });
  return storage;
}

afterEach(() => {
  registerTambons(null);
});

describe("subdistrict data", () => {
  it("covers 7,300+ subdistricts, each inside Thailand and inside a known district", () => {
    expect(THAI_TAMBON_ROWS.length).toBeGreaterThanOrEqual(7300);
    expect(tambons.places.length).toBe(THAI_TAMBON_ROWS.length);
    const codes = new Set<string>();
    for (const place of tambons.places) {
      expect(isTambonCode(place.code)).toBe(true);
      expect(codes.has(place.code)).toBe(false);
      codes.add(place.code);
      expect(geo.byCode.get(place.amphoeCode)?.level).toBe("amphoe");
      expect(place.lat).toBeGreaterThanOrEqual(5.5);
      expect(place.lat).toBeLessThanOrEqual(20.6);
      expect(place.lng).toBeGreaterThanOrEqual(97.2);
      expect(place.lng).toBeLessThanOrEqual(105.8);
      expect(place.zip).toMatch(/^\d{5}$/);
    }
  });

  it("never carries a label the share guard would refuse", () => {
    for (const place of tambons.places) {
      expect(hasForbiddenEntity(place.fullLabelTh)).toBe(false);
    }
  });

  it("labels Bangkok subdistricts as แขวง and the rest as ต.", () => {
    expect(tambons.byCode.get("500108")?.fullLabelTh).toBe("ต.สุเทพ อ.เมืองเชียงใหม่ จ.เชียงใหม่");
    const bkk = tambons.places.find((p) => p.provinceCode === "10")!;
    expect(bkk.fullLabelTh.startsWith("แขวง")).toBe(true);
    expect(bkk.prefixTh).toBe("แขวง");
  });
});

describe("searching subdistricts", () => {
  it("finds a subdistrict by its own name", () => {
    const results = searchPlaces("สุเทพ", 8, geo, tambons);
    expect(results[0]?.code).toBe("500108");
    expect(results[0]?.level).toBe("tambon");
    expect(searchPlaces("ต.สุเทพ", 8, geo, tambons)[0]?.code).toBe("500108");
  });

  it("narrows a common subdistrict name with the province", () => {
    const results = searchPlaces("ในเมือง ขอนแก่น", 8, geo, tambons);
    expect(results[0]?.level).toBe("tambon");
    expect(results[0]?.nameTh).toBe("ในเมือง");
    expect(results[0]?.provinceTh).toBe("ขอนแก่น");
  });

  it("still puts the district first when its name is typed, without listing every subdistrict in it", () => {
    const results = searchPlaces("บางพลี", 8, geo, tambons);
    expect(results[0]?.code).toBe("1103");
    // Subdistricts appear only when their own name matches (บางพลีใหญ่), not just their district's.
    for (const p of results.filter((r) => r.level === "tambon")) {
      expect(p.nameTh.includes("บางพลี")).toBe(true);
    }
    expect(searchPlaces("เขตบางนา", 8, geo, tambons)[0]?.code).toBe("1047");
    expect(searchPlaces("กิ่งแก้ว", 8, geo, tambons)[0]?.level).toBe("alias");
    expect(searchPlaces("แม่", 8, geo, tambons).every((p) => p.level === "amphoe")).toBe(true);
  });

  it("does not repeat a zone and the subdistrict of the same name", () => {
    const results = searchPlaces("บางปู", 8, geo, tambons);
    const keys = results.map((p) => `${p.amphoeCode}|${p.nameTh}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(results[0]?.level).toBe("alias");
  });

  it("lists subdistricts under a postal code after the district", () => {
    const results = searchPlaces("50200", 8, geo, tambons);
    expect(results[0]?.level).toBe("amphoe");
    expect(results.some((p) => p.code === "500108")).toBe(true);
  });

  it("is unchanged until the subdistrict list is loaded", () => {
    expect(getLoadedTambons()).toBeNull();
    expect(searchPlaces("สุเทพ").some((p) => p.level === "tambon")).toBe(false);
    expect(resolveByCode("500108")).toBeNull();
  });

  it("loads the subdistrict module on demand and resolves its codes", async () => {
    const loaded = await loadTambons();
    expect(loaded.places.length).toBe(THAI_TAMBON_ROWS.length);
    expect(resolveByCode("500108")?.nameTh).toBe("สุเทพ");
    expect(searchPlaces("สุเทพ")[0]?.code).toBe("500108");
  });
});

describe("subdistricts elsewhere in the app", () => {
  beforeEach(() => {
    memoryStorage().clear();
  });

  it("keeps a subdistrict home across a reload, even before the list has loaded", () => {
    const suthep = tambons.byCode.get("500108")!;
    expect(saveHomeState(suthep)).toBe(true);
    expect(JSON.parse(window.localStorage.getItem(HOME_STORAGE_KEY)!).code).toBe("500108");

    const restored = readHomeState(geo);
    expect(restored).not.toBeNull();
    expect(restored).toMatchObject({
      code: "500108",
      level: "tambon",
      nameTh: "สุเทพ",
      amphoeCode: "5001",
      fullLabelTh: suthep.fullLabelTh,
      lat: suthep.lat,
      lng: suthep.lng,
      zip: suthep.zip,
    });
  });

  it("resolves a shared link that points at a subdistrict once the list is loaded", () => {
    const nowSec = 1_800_000_000;
    const link = buildIncidentDeepLink("https://example.test", "wildfire_open_burn", "500108", nowSec);
    const params = new URL(link).searchParams;
    expect(parseIncidentDeepLink(params, geo, nowSec * 1000)).toBeNull();
    expect(parseIncidentDeepLink(params, geo, nowSec * 1000, tambons)?.place.code).toBe("500108");
    registerTambons(tambons);
    expect(parseIncidentDeepLink(params, geo, nowSec * 1000)?.place.code).toBe("500108");
  });

  it("treats a subdistrict fire point as more precise than a district centroid", () => {
    expect(PLUME_CONFIG.MIN_RADIAL_DISTANCE_KM.tambon).toBeLessThan(PLUME_CONFIG.MIN_RADIAL_DISTANCE_KM.amphoe);
    const suthep = tambons.byCode.get("500108")!;
    const result = evaluatePlumeExposure({
      fire: { lat: suthep.lat, lng: suthep.lng, level: "tambon", amphoeCode: suthep.amphoeCode },
      home: { lat: suthep.lat + 0.1, lng: suthep.lng, amphoeCode: suthep.amphoeCode },
      fireType: "wildfire_open_burn",
      wind: { windOk: true, windDirectionFromDeg: 180, windSpeedKmh: 12, observedAtIso: "2026-12-08T10:00:00Z" },
    });
    expect(result.isApproximation).toBe(false);
    expect(result.coneHalfAngleDeg).toBe(PLUME_CONFIG.CONE_HALF_ANGLE_DEG.tambon);
    // Same district, but the fire point is a subdistrict, so a direction can still be given.
    expect(result.state).toBe("DOWNWIND_HIGH_RISK");
  });
});
