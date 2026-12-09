import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearOpenMeteoCaches,
  fetchLiveWind,
  fetchRegularWindGrid,
  fetchThailandWindGrid,
  selectWindForecastSlots,
  THAILAND_WIND_GRID_ANCHORS,
} from "@/lib/clients/openMeteo";
import { assertNoForbiddenEntities } from "@/lib/compliance/forbiddenGuard";
import { buildDemoData, getDemoDefaultHome } from "@/lib/demo/demoScenarios";
import { getGeoIndex } from "@/lib/geo";
import {
  bearingToShortThaiDirection8,
  blendWindSampleWithLocalAnchor,
  describeWindStrengthTh,
  evaluateForecastShiftTowardHome,
  formatWindFromToTh,
  interpolateRegionalWind,
  projectDestinationLatLng,
  sampleRegularWindGrid,
  windFromAndSpeedMsToUV,
  windSpeedMsToBucketIndex,
  type RegularWindGrid,
} from "@/lib/plume/windDisplay";
import {
  clearWindGridServerCache,
  fetchThailandRegularWindGrid,
  WIND_GRID_SPEC,
} from "@/lib/server/windGridService";

describe("windDisplay helpers", () => {
  it("describes calm, light, moderate, strong, and unknown wind speeds in Thai", () => {
    expect(describeWindStrengthTh(null)).toEqual({ labelTh: "ไม่ทราบ", tier: "calm" });
    expect(describeWindStrengthTh(3.2)).toEqual({ labelTh: "ลมสงบ", tier: "calm" });
    expect(describeWindStrengthTh(5.0)).toEqual({ labelTh: "ลมอ่อน", tier: "light" });
    expect(describeWindStrengthTh(11.9)).toEqual({ labelTh: "ลมอ่อน", tier: "light" });
    expect(describeWindStrengthTh(12.0)).toEqual({ labelTh: "ลมปานกลาง", tier: "moderate" });
    expect(describeWindStrengthTh(24.9)).toEqual({ labelTh: "ลมปานกลาง", tier: "moderate" });
    expect(describeWindStrengthTh(25.0)).toEqual({ labelTh: "ลมแรง", tier: "strong" });
  });

  it("formats wind from/to directions and short Thai compass labels", () => {
    expect(formatWindFromToTh(180, 0)).toEqual({ fromTh: "ใต้", toTh: "เหนือ" });
    expect(formatWindFromToTh(225, 45)).toEqual({
      fromTh: "ตะวันตกเฉียงใต้",
      toTh: "ตะวันออกเฉียงเหนือ",
    });
    expect(bearingToShortThaiDirection8(0)).toBe("น");
    expect(bearingToShortThaiDirection8(90)).toBe("ตอ");
    expect(bearingToShortThaiDirection8(180)).toBe("ต");
    expect(bearingToShortThaiDirection8(270)).toBe("ตต");
  });

  it("evaluates whether a forecast slot shifts smoke toward home", () => {
    const downwindSlot = {
      offsetHours: 4 as const,
      iso: "2026-12-09T14:00:00.000Z",
      windSpeedKmh: 12,
      windDirectionFromDeg: 270,
      plumeBearingDeg: 90,
      plumeDirectionTh: "ตะวันออก" as const,
    };
    const upwindSlot = {
      ...downwindSlot,
      plumeBearingDeg: 270,
      plumeDirectionTh: "ตะวันตก" as const,
    };
    const calmSlot = {
      ...downwindSlot,
      windSpeedKmh: 3.1,
    };

    expect(evaluateForecastShiftTowardHome(downwindSlot, 100, 35)).toBe(true);
    expect(evaluateForecastShiftTowardHome(upwindSlot, 100, 35)).toBe(false);
    expect(evaluateForecastShiftTowardHome(calmSlot, 100, 35)).toBe(false);
    expect(evaluateForecastShiftTowardHome(downwindSlot, null, 35)).toBe(false);
  });

  it("interpolates regional wind with circular wrap-around (350° + 10° -> ~0°, never 180°)", () => {
    const grid = [
      { lat: 14.0, lng: 100.0, speedKmh: 10, windFromDeg: 170, plumeBearingDeg: 350 },
      { lat: 14.0, lng: 102.0, speedKmh: 10, windFromDeg: 190, plumeBearingDeg: 10 },
    ];
    const mid = interpolateRegionalWind(14.0, 101.0, grid);
    expect(mid).not.toBeNull();
    expect(mid!.plumeBearingDeg < 5 || mid!.plumeBearingDeg > 355).toBe(true);
    expect(mid!.speedKmh).toBeGreaterThan(9.5);
    expect(interpolateRegionalWind(14.0, 101.0, [])).toBeNull();

    const [destLat, destLng] = projectDestinationLatLng(13.75, 100.5, 90, 10);
    expect(destLat).toBeCloseTo(13.75, 2);
    expect(destLng).toBeGreaterThan(100.55);
  });
});

describe("Open-Meteo 6h forecast & Thailand regional wind grid", () => {
  beforeEach(() => {
    clearOpenMeteoCaches();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("extracts +2h/+4h/+6h forecast slots and attaches them to fetchLiveWind", async () => {
    const nowMs = Date.UTC(2026, 11, 9, 10, 0, 0);
    const times = Array.from({ length: 8 }, (_, h) =>
      new Date(nowMs + h * 3_600_000).toISOString().slice(0, 16)
    );
    const speeds = [10, 11, 14, 15, 18, 19, 22, 20];
    const dirs = [180, 190, 200, 210, 225, 240, 270, 280];

    const directSlots = selectWindForecastSlots(times, speeds, dirs, nowMs);
    expect(directSlots.map((s) => s.offsetHours)).toEqual([2, 4, 6]);
    expect(directSlots[0].windSpeedKmh).toBe(14);
    expect(directSlots[0].windDirectionFromDeg).toBe(200);
    expect(directSlots[0].plumeBearingDeg).toBe(20);
    expect(directSlots[2].plumeBearingDeg).toBe(90);
    expect(directSlots[2].plumeDirectionTh).toBe("ตะวันออก");

    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          current: {
            time: "2026-12-09T10:00",
            wind_speed_10m: 10.5,
            wind_direction_10m: 180,
          },
          hourly: {
            time: times,
            wind_speed_10m: speeds,
            wind_direction_10m: dirs,
          },
        }),
        { status: 200 }
      )
    );

    const wind = await fetchLiveWind(13.75, 100.5, fetchMock as unknown as typeof fetch, nowMs);
    expect(wind.windOk).toBe(true);
    expect(wind.forecastSlots).toHaveLength(3);
    expect(wind.forecastSlots?.[1].windSpeedKmh).toBe(18);
  });

  it("fetches 15-point Thailand regional wind grid in 1 request, caches 15 min, and handles failure cleanly", async () => {
    const nowMs = Date.UTC(2026, 11, 9, 10, 0, 0);
    const failFetch = vi.fn(async () => new Response("error", { status: 500 }));
    const failed = await fetchThailandWindGrid(failFetch as unknown as typeof fetch, nowMs);
    expect(failed).toEqual({ ok: false, points: [], observedAtIso: null });

    const payload = THAILAND_WIND_GRID_ANCHORS.map((a, idx) => ({
      latitude: a.lat,
      longitude: a.lng,
      current: {
        time: "2026-12-09T10:00",
        wind_speed_10m: 8 + (idx % 5),
        wind_direction_10m: (idx * 25) % 360,
      },
    }));

    const okFetch = vi.fn(async () => new Response(JSON.stringify(payload), { status: 200 }));
    const grid1 = await fetchThailandWindGrid(okFetch as unknown as typeof fetch, nowMs);
    expect(grid1.ok).toBe(true);
    expect(grid1.points).toHaveLength(THAILAND_WIND_GRID_ANCHORS.length);
    expect(okFetch).toHaveBeenCalledTimes(1);

    const grid2 = await fetchThailandWindGrid(
      okFetch as unknown as typeof fetch,
      nowMs + 10 * 60 * 1000
    );
    expect(grid2.ok).toBe(true);
    expect(okFetch).toHaveBeenCalledTimes(1);
  });
});

describe("demoScenarios wind forecast & regional grid", () => {
  it("builds 6h wind forecast and regional grid for active demo scenarios, and keeps empty grid on outage", () => {
    const geo = getGeoIndex();
    const anchor = getDemoDefaultHome(geo);
    const nowMs = Date.UTC(2026, 11, 9, 10, 0, 0);

    const awayData = buildDemoData("smoke_away", anchor, geo, nowMs);
    expect(awayData.wind.windOk).toBe(true);
    expect(awayData.wind.forecastSlots).toHaveLength(3);
    expect(awayData.regionalWindGrid).toHaveLength(THAILAND_WIND_GRID_ANCHORS.length);
    assertNoForbiddenEntities(JSON.stringify(awayData));

    const outageData = buildDemoData("outage", anchor, geo, nowMs);
    expect(outageData.wind.windOk).toBe(false);
    expect(outageData.regionalWindGrid).toEqual([]);
  });
});

describe("Regular wind grid math, blending, and /api/wind-grid pipeline", () => {
  beforeEach(() => {
    clearOpenMeteoCaches();
    clearWindGridServerCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("converts meteorological windFromDeg + speedMs to (u, v) and maps speed buckets", () => {
    // Wind FROM North (0°) blows South -> v < 0
    const fromN = windFromAndSpeedMsToUV(0, 5);
    expect(fromN.u).toBeCloseTo(0, 5);
    expect(fromN.v).toBeCloseTo(-5, 5);

    // Wind FROM East (90°) blows West -> u < 0
    const fromE = windFromAndSpeedMsToUV(90, 5);
    expect(fromE.u).toBeCloseTo(-5, 5);
    expect(fromE.v).toBeCloseTo(0, 5);

    // Wind FROM South (180°) blows North -> v > 0
    const fromS = windFromAndSpeedMsToUV(180, 5);
    expect(fromS.u).toBeCloseTo(0, 5);
    expect(fromS.v).toBeCloseTo(5, 5);

    // Wind FROM West (270°) blows East -> u > 0
    const fromW = windFromAndSpeedMsToUV(270, 5);
    expect(fromW.u).toBeCloseTo(5, 5);
    expect(fromW.v).toBeCloseTo(0, 5);

    expect(windSpeedMsToBucketIndex(0)).toBe(0);
    expect(windSpeedMsToBucketIndex(1.9)).toBe(0);
    expect(windSpeedMsToBucketIndex(2.0)).toBe(1);
    expect(windSpeedMsToBucketIndex(4.0)).toBe(2);
    expect(windSpeedMsToBucketIndex(6.0)).toBe(3);
    expect(windSpeedMsToBucketIndex(9.0)).toBe(4);
    expect(windSpeedMsToBucketIndex(12.0)).toBe(4);
  });

  it("bilinearly samples RegularWindGrid and rejects out-of-bounds or invalid arrays", () => {
    // 2x2 grid: (10,100) -> u=0,v=4 ; (10,102) -> u=4,v=4 ; (12,100) -> u=0,v=0 ; (12,102) -> u=4,v=0
    const grid: RegularWindGrid = {
      lat0: 10,
      lon0: 100,
      step: 2,
      nLat: 2,
      nLon: 2,
      u: [0, 4, 0, 4],
      v: [4, 4, 0, 0],
    };

    const atOrigin = sampleRegularWindGrid(10, 100, grid);
    expect(atOrigin).not.toBeNull();
    expect(atOrigin!.u).toBeCloseTo(0, 5);
    expect(atOrigin!.v).toBeCloseTo(4, 5);
    expect(atOrigin!.plumeBearingDeg).toBeCloseTo(0, 4);

    const mid = sampleRegularWindGrid(11, 101, grid);
    expect(mid).not.toBeNull();
    expect(mid!.u).toBeCloseTo(2, 5);
    expect(mid!.v).toBeCloseTo(2, 5);
    expect(mid!.plumeBearingDeg).toBeCloseTo(45, 4);
    expect(mid!.speedKmh).toBeCloseTo(Math.hypot(2, 2) * 3.6, 4);

    expect(sampleRegularWindGrid(9.5, 101, grid)).toBeNull();
    expect(sampleRegularWindGrid(11, 103, grid)).toBeNull();
    expect(
      sampleRegularWindGrid(11, 101, {
        ...grid,
        u: [0, Number.NaN, 0, 4],
      })
    ).toBeNull();
    expect(
      sampleRegularWindGrid(11, 101, {
        ...grid,
        u: [0, 4],
      })
    ).toBeNull();
  });

  it("blends regional sample with local anchor only near the anchor (0 km -> local, 25 km -> mix, 150 km -> pure regional)", () => {
    const regional = {
      u: 5,
      v: 0,
      speedMs: 5,
      speedKmh: 18,
      plumeBearingDeg: 90, // Eastward
    };
    const anchor = {
      lat: 13.75,
      lng: 100.5,
      speedKmh: 18, // 5 m/s
      plumeBearingDeg: 0, // Northward
    };

    const atHome = blendWindSampleWithLocalAnchor(13.75, 100.5, regional, anchor, 25);
    expect(atHome.u).toBeCloseTo(0, 3);
    expect(atHome.v).toBeCloseTo(5, 3);
    expect(atHome.plumeBearingDeg < 1 || atHome.plumeBearingDeg > 359).toBe(true);

    // ~25 km North (~0.2245 deg lat)
    const at25km = blendWindSampleWithLocalAnchor(13.75 + 25 / 111.32, 100.5, regional, anchor, 25);
    expect(at25km.u).toBeGreaterThan(1);
    expect(at25km.v).toBeGreaterThan(1);
    expect(at25km.plumeBearingDeg).toBeGreaterThan(20);
    expect(at25km.plumeBearingDeg).toBeLessThan(70);

    // ~150 km away (> 4 * sigma) -> purely regional
    const far = blendWindSampleWithLocalAnchor(15.1, 100.5, regional, anchor, 25);
    expect(far).toEqual(regional);
  });

  it("fetches 156-node Thailand regular wind grid in 2 batches, caches 15 min, and handles failure cleanly", async () => {
    const nowMs = Date.UTC(2026, 11, 9, 12, 0, 0);
    const failFetch = vi.fn(async () => new Response("error", { status: 502 }));
    const failed = await fetchThailandRegularWindGrid(failFetch as unknown as typeof fetch, nowMs);
    expect(failed.ok).toBe(false);
    expect(failed.grid).toBeNull();

    const totalNodes = WIND_GRID_SPEC.nLat * WIND_GRID_SPEC.nLon;
    expect(totalNodes).toBe(156);

    const okFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      const latParam = new URL(url).searchParams.get("latitude") ?? "";
      const batchCount = latParam.split(",").filter(Boolean).length;
      const body = Array.from({ length: batchCount }, (_, i) => ({
        current: {
          time: "2026-12-09T12:00",
          wind_speed_10m: 4 + (i % 4),
          wind_direction_10m: (i * 15) % 360,
        },
      }));
      return new Response(JSON.stringify(body), { status: 200 });
    });

    const first = await fetchThailandRegularWindGrid(okFetch as unknown as typeof fetch, nowMs);
    expect(first.ok).toBe(true);
    expect(first.grid).not.toBeNull();
    expect(first.grid!.u).toHaveLength(156);
    expect(first.grid!.v).toHaveLength(156);
    expect(okFetch).toHaveBeenCalledTimes(2);

    const cached = await fetchThailandRegularWindGrid(
      okFetch as unknown as typeof fetch,
      nowMs + 10 * 60 * 1000
    );
    expect(cached.ok).toBe(true);
    expect(okFetch).toHaveBeenCalledTimes(2);
  });

  it("fetches and caches /api/wind-grid on the client and handles failures gracefully", async () => {
    const nowMs = Date.UTC(2026, 11, 9, 12, 0, 0);
    const failFetch = vi.fn(async () => new Response("err", { status: 500 }));
    const failed = await fetchRegularWindGrid(failFetch as unknown as typeof fetch, nowMs);
    expect(failed).toEqual({ ok: false, grid: null, observedAtIso: null });

    const sampleGrid: RegularWindGrid = {
      lat0: 5,
      lon0: 93,
      step: 1.5,
      nLat: 2,
      nLon: 2,
      u: [1, 2, 3, 4],
      v: [-1, -2, -3, -4],
    };
    const okFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ok: true,
          source: "Open-Meteo",
          observedAtIso: "2026-12-09T12:00:00.000Z",
          grid: sampleGrid,
        }),
        { status: 200 }
      )
    );

    const res1 = await fetchRegularWindGrid(okFetch as unknown as typeof fetch, nowMs);
    expect(res1.ok).toBe(true);
    expect(res1.grid).toEqual(sampleGrid);
    expect(okFetch).toHaveBeenCalledTimes(1);

    const res2 = await fetchRegularWindGrid(
      okFetch as unknown as typeof fetch,
      nowMs + 10 * 60 * 1000
    );
    expect(res2.ok).toBe(true);
    expect(okFetch).toHaveBeenCalledTimes(1);
  });
});
