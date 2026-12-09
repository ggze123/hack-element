// @vitest-environment jsdom
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getGeocodeRoute } from "@/app/api/geocode/route";
import { GET as getHealthRoute } from "@/app/api/health/route";
import { GET as getReverseRoute } from "@/app/api/reverse/route";
import { assertNoForbiddenEntities } from "@/lib/compliance/forbiddenGuard";
import {
  buildTambonIndex,
  createExactHomePlace,
  findNearestPlace,
  getGeoIndex,
  resolveByCode,
} from "@/lib/geo";
import { isAllowedShortMapsUrl, parseDirectLocationInput } from "@/lib/geo/parseDirectLocation";
import {
  clearGeocodeCachesForTest,
  parseThaiSoiQuery,
  resetLongdoRateWindowForTest,
  reverseGeocodeServer,
  searchSoiServer,
  setLongdoHitsForTest,
} from "@/lib/server/geocodeService";
import { buildStatusShareText } from "@/lib/share/statusCard";
import { HOME_STORAGE_KEY, readHomeState, saveHomeState } from "@/lib/storage/homeStore";

function ensureDomLocalStorage(): Storage {
  if (typeof window.localStorage !== "undefined") {
    return window.localStorage;
  }
  const store = new Map<string, string>();
  const storageObj: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(window, "localStorage", {
    value: storageObj,
    configurable: true,
  });
  return storageObj;
}

describe("parseDirectLocationInput & SSRF short URL validation", () => {
  it("parses raw Thailand coordinates, Google Maps URLs, outside-Thailand coords, and short URLs", () => {
    expect(parseDirectLocationInput("13.6904, 100.7501")).toEqual({
      kind: "coords",
      lat: 13.6904,
      lng: 100.7501,
      sourceLabelTh: "พิกัดที่วาง",
    });

    expect(parseDirectLocationInput("18.7883 98.9853")).toEqual({
      kind: "coords",
      lat: 18.7883,
      lng: 98.9853,
      sourceLabelTh: "พิกัดที่วาง",
    });

    // Prefer exact !3d...!4d... pin over /@... viewport center
    expect(
      parseDirectLocationInput(
        "https://www.google.com/maps/place/Test/@13.7000,100.5000,17z/data=!3m1!4b1!4m5!3m4!1s0x0:0x0!8m2!3d13.7991!4d100.6123"
      )
    ).toEqual({
      kind: "coords",
      lat: 13.7991,
      lng: 100.6123,
      sourceLabelTh: "ลิงก์ Google Maps",
    });

    expect(
      parseDirectLocationInput("https://maps.google.com/?q=13.6660,100.7280")
    ).toEqual({
      kind: "coords",
      lat: 13.666,
      lng: 100.728,
      sourceLabelTh: "ลิงก์ Google Maps",
    });

    expect(parseDirectLocationInput("35.6762, 139.6503")).toEqual({
      kind: "out_of_thailand",
    });

    expect(parseDirectLocationInput("https://maps.app.goo.gl/abc123XYZ")).toEqual({
      kind: "short_maps_url",
      url: "https://maps.app.goo.gl/abc123XYZ",
    });

    expect(isAllowedShortMapsUrl("https://maps.app.goo.gl/xyz")).toBe(true);
    expect(isAllowedShortMapsUrl("https://goo.gl/maps/xyz")).toBe(true);
    expect(isAllowedShortMapsUrl("http://maps.app.goo.gl/xyz")).toBe(false);
    expect(isAllowedShortMapsUrl("https://evil.example.com/maps")).toBe(false);
    expect(isAllowedShortMapsUrl("https://goo.gl/other/xyz")).toBe(false);
  });

  it("parses Google Maps DMS, DDM, and directional-hemisphere coordinates", () => {
    expect(parseDirectLocationInput(`13°36'51.9"N 100°38'50.1"E`)).toEqual({
      kind: "coords",
      lat: 13.61442,
      lng: 100.64725,
      sourceLabelTh: "ค่าองศา (DMS)",
    });

    expect(parseDirectLocationInput("13° 36′ 51.9″ N, 100° 38′ 50.1″ E")).toEqual({
      kind: "coords",
      lat: 13.61442,
      lng: 100.64725,
      sourceLabelTh: "ค่าองศา (DMS)",
    });

    expect(parseDirectLocationInput("N 13°36'51.9'' E 100°38'50.1''")).toEqual({
      kind: "coords",
      lat: 13.61442,
      lng: 100.64725,
      sourceLabelTh: "ค่าองศา (DMS)",
    });

    expect(parseDirectLocationInput("13°36.865'N 100°38.835'E")).toEqual({
      kind: "coords",
      lat: 13.61442,
      lng: 100.64725,
      sourceLabelTh: "ค่าองศา (DMS)",
    });

    expect(
      parseDirectLocationInput("https://www.google.com/maps/search/13.7563,+100.5018?entry=tts")
    ).toEqual({
      kind: "coords",
      lat: 13.7563,
      lng: 100.5018,
      sourceLabelTh: "ลิงก์ Google Maps",
    });

    expect(parseDirectLocationInput("https://maps.google.com/?q=loc:13.7563,100.5018")).toEqual({
      kind: "coords",
      lat: 13.7563,
      lng: 100.5018,
      sourceLabelTh: "ลิงก์ Google Maps",
    });

    expect(parseDirectLocationInput("13.61442°N, 100.64725°E")).toEqual({
      kind: "coords",
      lat: 13.61442,
      lng: 100.64725,
      sourceLabelTh: "ค่าองศา (DMS)",
    });

    expect(parseDirectLocationInput(`https://maps.google.com/?q=13°36'51.9"N+100°38'50.1"E`)).toEqual({
      kind: "coords",
      lat: 13.61442,
      lng: 100.64725,
      sourceLabelTh: "ลิงก์ Google Maps",
    });

    expect(parseDirectLocationInput(`35°40'34.3"N 139°39'01.1"E`)).toEqual({
      kind: "out_of_thailand",
    });

    expect(parseDirectLocationInput(`13°65'10"N 100°38'50"E`)).toBeNull();
    expect(parseDirectLocationInput(`13°36'51.9"N 100°38'50.1"S`)).toBeNull();
  });
});

describe("geocodeService (4-layer shield: cache, coalescing, failover, compliance)", () => {
  const originalLongdo = process.env.LONGDO_MAP_API_KEY;
  const originalMapbox = process.env.MAPBOX_ACCESS_TOKEN;

  beforeEach(() => {
    clearGeocodeCachesForTest();
    resetLongdoRateWindowForTest();
    delete process.env.LONGDO_MAP_API_KEY;
    delete process.env.MAPBOX_ACCESS_TOKEN;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalLongdo === undefined) delete process.env.LONGDO_MAP_API_KEY;
    else process.env.LONGDO_MAP_API_KEY = originalLongdo;
    if (originalMapbox === undefined) delete process.env.MAPBOX_ACCESS_TOKEN;
    else process.env.MAPBOX_ACCESS_TOKEN = originalMapbox;
  });

  it("coalesces 5 concurrent searches for the same query into 1 upstream fetch and hits cache afterwards", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          data: [
            {
              id: "101",
              name: "ซอยกิ่งแก้ว 21",
              address: "ต.ราชาเทวะ อ.บางพลี จ.สมุทรปราการ",
              lat: 13.6812,
              lon: 100.7154,
            },
          ],
        }),
        { status: 200 }
      )
    );

    const calls = await Promise.all(
      Array.from({ length: 5 }, () =>
        searchSoiServer("ซอยกิ่งแก้ว   21", {
          longdoKey: "test-longdo-key",
          fetchImpl: fetchMock as unknown as typeof fetch,
        })
      )
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(calls.every((c) => c.ok && c.results[0]?.labelTh === "ซอยกิ่งแก้ว 21")).toBe(true);

    const cached = await searchSoiServer("ซอยกิ่งแก้ว 21", {
      longdoKey: "test-longdo-key",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(cached.cacheHit).toBe(true);
    expect(cached.provider).toBe("longdo");
  });

  it("fails over Longdo -> Mapbox -> Photon on 429 and when Longdo hits soft 55 req/min cap", async () => {
    // 1) Longdo HTTP 429 -> Mapbox succeeds
    const urls1: string[] = [];
    const fetch429 = vi.fn(async (url: RequestInfo | URL) => {
      const u = String(url);
      urls1.push(u);
      if (u.includes("search.longdo.com")) {
        return new Response("Rate limit", { status: 429 });
      }
      if (u.includes("api.mapbox.com")) {
        return new Response(
          JSON.stringify({
            features: [
              {
                id: "mb-1",
                text: "ซอยลาดพร้าว 101",
                place_name: "ซอยลาดพร้าว 101, คลองจั่น, บางกะปิ, กรุงเทพมหานคร",
                center: [100.6295, 13.7889],
              },
            ],
          }),
          { status: 200 }
        );
      }
      throw new Error(`Unexpected URL: ${u}`);
    });

    const resMapbox = await searchSoiServer("ลาดพร้าว 101", {
      longdoKey: "test-longdo-key",
      mapboxToken: "test-mapbox-token",
      fetchImpl: fetch429 as unknown as typeof fetch,
    });
    expect(resMapbox.ok).toBe(true);
    expect(resMapbox.provider).toBe("mapbox");
    expect(resMapbox.results[0]?.labelTh).toBe("ซอยลาดพร้าว 101");
    expect(urls1.some((u) => u.includes("search.longdo.com"))).toBe(true);
    expect(urls1.some((u) => u.includes("api.mapbox.com"))).toBe(true);

    // 2) Longdo soft guard (>= 55 req/min) skips Longdo completely, Mapbox 429 -> Photon succeeds
    clearGeocodeCachesForTest();
    setLongdoHitsForTest(55);
    const urls2: string[] = [];
    const fetchPhotonFallback = vi.fn(async (url: RequestInfo | URL) => {
      const u = String(url);
      urls2.push(u);
      if (u.includes("api.mapbox.com")) {
        return new Response("Too many requests", { status: 429 });
      }
      if (u.includes("photon.komoot.io")) {
        return new Response(
          JSON.stringify({
            features: [
              {
                geometry: { coordinates: [100.6295, 13.7889] },
                properties: {
                  osm_id: 777,
                  name: "ซอยลาดพร้าว 101 แยก 39",
                  city: "บางกะปิ",
                  state: "กรุงเทพมหานคร",
                },
              },
            ],
          }),
          { status: 200 }
        );
      }
      throw new Error(`Unexpected URL: ${u}`);
    });

    const resPhoton = await searchSoiServer("ลาดพร้าว 101 แยก 39", {
      longdoKey: "test-longdo-key",
      mapboxToken: "test-mapbox-token",
      fetchImpl: fetchPhotonFallback as unknown as typeof fetch,
    });
    expect(resPhoton.ok).toBe(true);
    expect(resPhoton.provider).toBe("photon");
    expect(resPhoton.results[0]?.labelTh).toBe("ซอยลาดพร้าว 101 แยก 39");
    expect(urls2.some((u) => u.includes("search.longdo.com"))).toBe(false);
    expect(urls2.some((u) => u.includes("photon.komoot.io"))).toBe(true);
  });

  it("drops forbidden corporate entities from geocode labels and shares 4-decimal reverse cache", async () => {
    const fetchMock = vi.fn(async (url: RequestInfo | URL) => {
      const u = String(url);
      if (u.includes("search.longdo.com")) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: "bad-corp",
                name: "โรงงาน บริษัท ตัวอย่าง จำกัด",
                address: "อ.บางพลี",
                lat: 13.68,
                lon: 100.72,
              },
              {
                id: "good-soi",
                name: "ซอยสุขุมวิท 107 (แบริ่ง)",
                address: "ต.สำโรงเหนือ อ.เมืองสมุทรปราการ",
                lat: 13.657,
                lon: 100.614,
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (u.includes("api.longdo.com/map/services/address")) {
        return new Response(
          JSON.stringify({
            road: "ซอยกิ่งแก้ว 21",
            subdistrict: "ราชาเทวะ",
          }),
          { status: 200 }
        );
      }
      return new Response("not found", { status: 404 });
    });

    const searchRes = await searchSoiServer("แบริ่ง 107", {
      longdoKey: "test-longdo-key",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(searchRes.results).toHaveLength(1);
    expect(searchRes.results[0]?.labelTh).toBe("ซอยสุขุมวิท 107 (แบริ่ง)");
    assertNoForbiddenEntities(JSON.stringify(searchRes));

    // Two coords within ~3 meters share the same 4-decimal rounded reverse cache key
    const rev1 = await reverseGeocodeServer(13.69041, 100.75011, {
      longdoKey: "test-longdo-key",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    const rev2 = await reverseGeocodeServer(13.69044, 100.75014, {
      longdoKey: "test-longdo-key",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(rev1.ok).toBe(true);
    expect(rev1.detailAddressTh).toBe("ซอยกิ่งแก้ว 21");
    expect(rev2.cacheHit).toBe(true);
    expect(rev2.detailAddressTh).toBe("ซอยกิ่งแก้ว 21");
    // Only 1 search + 1 reverse upstream call
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("route handlers enforce SSRF rules, coordinate validation, s-maxage=86400 cache, and /api/health booleans", async () => {
    const evilReq = new NextRequest("http://localhost:3000/api/geocode?url=https://evil.example.com/map");
    const evilRes = await getGeocodeRoute(evilReq);
    expect(evilRes.status).toBe(400);

    const badReverseReq = new NextRequest("http://localhost:3000/api/reverse?lat=35.6&lng=139.6");
    const badReverseRes = await getReverseRoute(badReverseReq);
    expect(badReverseRes.status).toBe(400);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            features: [
              {
                geometry: { coordinates: [100.6295, 13.7889] },
                properties: { osm_id: 12, name: "ซอยลาดพร้าว 101", state: "กรุงเทพมหานคร" },
              },
            ],
          }),
          { status: 200 }
        )
      )
    );

    const okGeoReq = new NextRequest("http://localhost:3000/api/geocode?q=%E0%B8%A5%E0%B8%B2%E0%B8%94%E0%B8%9E%E0%B8%A3%E0%B9%89%E0%B8%B2%E0%B8%A7%20101");
    const okGeoRes = await getGeocodeRoute(okGeoReq);
    expect(okGeoRes.status).toBe(200);
    expect(okGeoRes.headers.get("Cache-Control")).toBe(
      "public, s-maxage=86400, stale-while-revalidate=604800"
    );

    process.env.LONGDO_MAP_API_KEY = "super-secret-longdo-key";
    process.env.MAPBOX_ACCESS_TOKEN = "super-secret-mapbox-token";
    const healthRes = await getHealthRoute();
    const healthText = await healthRes.text();
    const healthJson = JSON.parse(healthText) as {
      ok: boolean;
      longdoKeyConfigured: boolean;
      mapboxKeyConfigured: boolean;
    };
    expect(healthJson.longdoKeyConfigured).toBe(true);
    expect(healthJson.mapboxKeyConfigured).toBe(true);
    expect(healthText).not.toContain("super-secret-longdo-key");
    expect(healthText).not.toContain("super-secret-mapbox-token");
  });

  it("excludes Mapbox postcode matches, expands colloquial Thai soi queries in 2 hops, enriches district/province, and deduplicates", async () => {
    const parsed = parseThaiSoiQuery("วัดด่านซอย 32");
    expect(parsed.baseStem).toBe("วัดด่าน");
    expect(parsed.soiNumber).toBe("32");
    expect(parsed.compactQuery).toBe("วัดด่าน 32");
    expect(parsed.semanticTokens).toEqual(["วัดด่าน"]);

    const requestedUrls: string[] = [];
    const fetchMock = vi.fn(async (url: RequestInfo | URL) => {
      const u = String(url);
      requestedUrls.push(u);

      if (u.includes("search.longdo.com")) {
        const kw = new URL(u).searchParams.get("keyword") ?? "";
        if (kw === "วัดด่าน 32") {
          return new Response(JSON.stringify({ data: [] }), { status: 200 });
        }
        if (kw === "วัดด่าน") {
          // Two duplicate road segments without province address
          return new Response(
            JSON.stringify({
              data: [
                {
                  id: "r1",
                  name: "ถนนวัดด่านสำโรง",
                  address: "",
                  lat: 13.63891,
                  lon: 100.61401,
                },
                {
                  id: "r2",
                  name: "ถนนวัดด่านสำโรง",
                  address: "",
                  lat: 13.63116,
                  lon: 100.62855,
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (kw === "ด่านสำโรง 32") {
          return new Response(
            JSON.stringify({
              data: [
                {
                  id: "soi-32",
                  name: "ด่านสำโรง 32",
                  address: "",
                  lat: 13.63838,
                  lon: 100.61957,
                },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ data: [] }), { status: 200 });
      }

      if (u.includes("api.mapbox.com")) {
        // Simulate noisy Mapbox response returning Surin postcode 32000 & irrelevant Nong Chok Soi 32
        return new Response(
          JSON.stringify({
            features: [
              {
                id: "postcode.32000",
                text: "32000",
                place_name: "32000, อำเภอเมืองสุรินทร์, จังหวัดสุรินทร์, ประเทศไทย",
                center: [103.4993, 14.8875],
              },
              {
                id: "soi.32.nongchok",
                text: "ซอย 32",
                place_name: "ซอย 32, หนองจอก, กรุงเทพมหานคร",
                center: [100.86, 13.85],
              },
            ],
          }),
          { status: 200 }
        );
      }

      if (u.includes("photon.komoot.io")) {
        return new Response(JSON.stringify({ features: [] }), { status: 200 });
      }

      throw new Error(`Unexpected URL: ${u}`);
    });

    const res = await searchSoiServer("วัดด่านซอย 32", {
      longdoKey: "test-longdo-key",
      mapboxToken: "test-mapbox-token",
      near: { lat: 13.64, lng: 100.62 },
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const mapboxCalls = requestedUrls.filter((u) => u.includes("api.mapbox.com"));
    expect(mapboxCalls.length).toBeGreaterThanOrEqual(1);
    expect(
      mapboxCalls.every((u) => u.includes("types=address,poi,neighborhood,locality,place,district"))
    ).toBe(true);

    expect(res.ok).toBe(true);
    expect(res.results.length).toBeGreaterThanOrEqual(2);
    // Irrelevant Surin postcode and Nong Chok Soi 32 must NOT appear
    expect(JSON.stringify(res.results)).not.toContain("สุรินทร์");
    expect(JSON.stringify(res.results)).not.toContain("32000");
    expect(JSON.stringify(res.results)).not.toContain("หนองจอก");

    // Exact soi 32 in Samut Prakan comes first, with enriched sublabel
    expect(res.results[0]?.labelTh).toBe("ด่านสำโรง 32");
    expect(res.results[0]?.sublabelTh).toContain("สมุทรปราการ");

    // Duplicate "ถนนวัดด่านสำโรง" in the same amphoe is deduplicated to 1 entry
    const roadMatches = res.results.filter((r) => r.labelTh === "ถนนวัดด่านสำโรง");
    expect(roadMatches).toHaveLength(1);
    assertNoForbiddenEntities(JSON.stringify(res));
  });

  it("refuses to cache empty Photon results when primary providers fail and sets no-store on /api/geocode & /api/reverse failures", async () => {
    process.env.LONGDO_MAP_API_KEY = "test-longdo-key";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: RequestInfo | URL) => {
        const u = String(url);
        if (u.includes("search.longdo.com")) {
          return new Response("Rate limit", { status: 429 });
        }
        if (u.includes("photon.komoot.io")) {
          return new Response(JSON.stringify({ features: [] }), { status: 200 });
        }
        return new Response("down", { status: 503 });
      })
    );

    const geoReq = new NextRequest("http://localhost:3000/api/geocode?q=%E0%B8%8B%E0%B8%AD%E0%B8%A2%E0%B8%97%E0%B8%94%E0%B8%AA%E0%B8%AD%E0%B8%9A99");
    const geoRes = await getGeocodeRoute(geoReq);
    expect(geoRes.headers.get("Cache-Control")).toBe("no-store");
    const geoJson = (await geoRes.json()) as { ok: boolean; errorCode?: string };
    expect(geoJson.ok).toBe(false);
    expect(geoJson.errorCode).toBe("PRIMARY_GEOCODE_DEGRADED");

    const revReq = new NextRequest("http://localhost:3000/api/reverse?lat=13.7563&lng=100.5018");
    const revRes = await getReverseRoute(revReq);
    expect(revRes.headers.get("Cache-Control")).toBe("no-store");
  });
});

describe("homeStore soi persistence, tambon lookup, and share privacy guard", () => {
  const geo = getGeoIndex();

  beforeEach(() => {
    ensureDomLocalStorage().clear();
  });

  it("resolves nearest tambon when tambons are passed, persists detailAddressTh locally, and omits it from share text", () => {
    const tambons = buildTambonIndex(
      [
        ["110306", "ราชาเทวะ", 13.681, 100.715, "10540"],
        ["110301", "บางพลีใหญ่", 13.605, 100.708, "10540"],
      ],
      geo
    );

    const nearestTambon = findNearestPlace(13.6812, 100.7154, 50, geo, tambons)!;
    expect(nearestTambon.level).toBe("tambon");
    expect(nearestTambon.nameTh).toBe("ราชาเทวะ");

    const soiHome = createExactHomePlace(
      nearestTambon,
      13.6812,
      100.7154,
      "geocode",
      null,
      "ซอยกิ่งแก้ว 21"
    )!;
    expect(soiHome.coordSource).toBe("geocode");
    expect(soiHome.detailAddressTh).toBe("ซอยกิ่งแก้ว 21");

    expect(saveHomeState(soiHome)).toBe(true);
    const rawStored = JSON.parse(window.localStorage.getItem(HOME_STORAGE_KEY)!);
    expect(rawStored.detailAddressTh).toBe("ซอยกิ่งแก้ว 21");

    const restored = readHomeState(geo)!;
    expect(restored.coordSource).toBe("geocode");
    expect(restored.detailAddressTh).toBe("ซอยกิ่งแก้ว 21");
    expect(restored.nameTh).toBe("ราชาเทวะ");

    // Privacy gate: sharing passes only placeName = restored.nameTh (district/subdistrict), never soi
    const shareText = buildStatusShareText({
      placeName: restored.nameTh,
      level: 1,
      tone: "monitor",
      levelLabel: "ปกติ",
      headline: "รอบบ้านตอนนี้ยังปกติ",
      pm25: 18,
      pm25Label: "ดี",
      nearestKm: null,
      checkedAtIso: "2026-12-09T02:00:00.000Z",
      siteUrl: "https://thunfire.vercel.app",
    });
    expect(shareText).toContain("ราชาเทวะ");
    expect(shareText).not.toContain("ซอยกิ่งแก้ว 21");
    assertNoForbiddenEntities(shareText);
  });
});
