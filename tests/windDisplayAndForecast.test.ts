import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearOpenMeteoCaches,
  fetchLiveWind,
  fetchThailandWindGrid,
  selectWindForecastSlots,
  THAILAND_WIND_GRID_ANCHORS,
} from "@/lib/clients/openMeteo";
import { assertNoForbiddenEntities } from "@/lib/compliance/forbiddenGuard";
import { buildDemoData, getDemoDefaultHome } from "@/lib/demo/demoScenarios";
import { getGeoIndex } from "@/lib/geo";
import {
  bearingToShortThaiDirection8,
  describeWindStrengthTh,
  evaluateForecastShiftTowardHome,
  formatWindFromToTh,
  interpolateRegionalWind,
  projectDestinationLatLng,
} from "@/lib/plume/windDisplay";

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
