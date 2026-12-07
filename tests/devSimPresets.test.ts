import { describe, expect, it } from "vitest";
import { assertNoForbiddenEntities } from "@/lib/compliance/forbiddenGuard";
import {
  buildPresetPatch,
  computeWindFromForPlumeAway,
  computeWindFromForPlumeToward,
  createSimHotspot,
  DEV_PRESETS,
  projectCoordinates,
} from "@/lib/dev/simPresets";
import { buildSituationFeed } from "@/lib/feed/situationFeed";
import { getGeoIndex, resolveByCode } from "@/lib/geo";
import {
  circularAngleDiffDeg,
  evaluateHomeAmbient,
  haversineDistanceKm,
  initialBearingDeg,
} from "@/lib/plume/plumeEngine";

describe("Dev Simulation Presets & Helpers", () => {
  const geo = getGeoIndex();
  const home = resolveByCode("1101", geo) ?? geo.amphoes[0];
  const fixedNowMs = Date.UTC(2026, 11, 6, 15, 0, 0);

  it("projectCoordinates produces accurate distance and bearing", () => {
    const target = projectCoordinates(home.lat, home.lng, 45, 5.0);
    const dist = haversineDistanceKm(home.lat, home.lng, target.lat, target.lng);
    const brng = initialBearingDeg(home.lat, home.lng, target.lat, target.lng);

    expect(Math.abs(dist - 5.0)).toBeLessThan(0.1);
    expect(circularAngleDiffDeg(brng, 45)).toBeLessThan(1.0);
  });

  it("downwind_high_risk preset evaluates to DOWNWIND_HIGH_RISK with 1 active hotspot", () => {
    const patch = buildPresetPatch("downwind_high_risk", home, geo, fixedNowMs);
    const assessment = evaluateHomeAmbient(
      { lat: home.lat, lng: home.lng, amphoeCode: home.amphoeCode },
      {
        windOk: patch.windOk,
        windSpeedKmh: patch.windSpeedKmh,
        windDirectionFromDeg: patch.windFromDeg,
        observedAtIso: new Date(fixedNowMs).toISOString(),
      },
      patch.hotspots,
      patch.firmsOk
    );

    expect(assessment.state).toBe("DOWNWIND_HIGH_RISK");
    expect(assessment.activeHotspotCountInWatchRadius).toBe(1);
  });

  it("calm_near_pooling preset evaluates to CALM_OR_NEAR_RADIAL_CAUTION", () => {
    const patch = buildPresetPatch("calm_near_pooling", home, geo, fixedNowMs);
    const assessment = evaluateHomeAmbient(
      { lat: home.lat, lng: home.lng, amphoeCode: home.amphoeCode },
      {
        windOk: patch.windOk,
        windSpeedKmh: patch.windSpeedKmh,
        windDirectionFromDeg: patch.windFromDeg,
        observedAtIso: new Date(fixedNowMs).toISOString(),
      },
      patch.hotspots,
      patch.firmsOk
    );

    expect(assessment.state).toBe("CALM_OR_NEAR_RADIAL_CAUTION");
  });

  it("upwind_monitor preset evaluates to UPWIND_MONITOR", () => {
    const patch = buildPresetPatch("upwind_monitor", home, geo, fixedNowMs);
    const assessment = evaluateHomeAmbient(
      { lat: home.lat, lng: home.lng, amphoeCode: home.amphoeCode },
      {
        windOk: patch.windOk,
        windSpeedKmh: patch.windSpeedKmh,
        windDirectionFromDeg: patch.windFromDeg,
        observedAtIso: new Date(fixedNowMs).toISOString(),
      },
      patch.hotspots,
      patch.firmsOk
    );

    expect(assessment.state).toBe("UPWIND_MONITOR");
  });

  it("api_outage preset evaluates to DATA_UNAVAILABLE", () => {
    const patch = buildPresetPatch("api_outage", home, geo, fixedNowMs);
    const assessment = evaluateHomeAmbient(
      { lat: home.lat, lng: home.lng, amphoeCode: home.amphoeCode },
      {
        windOk: patch.windOk,
        windSpeedKmh: null,
        windDirectionFromDeg: null,
        observedAtIso: null,
      },
      patch.hotspots,
      patch.firmsOk
    );

    expect(assessment.state).toBe("DATA_UNAVAILABLE");
  });

  it("multi_province_feed groups >= 4 amphoes, sorts nearby active first, and filters low confidence", () => {
    const patch = buildPresetPatch("multi_province_feed", home, geo, fixedNowMs);
    const items = buildSituationFeed({
      hotspots: patch.hotspots,
      geoIndex: geo,
      home,
      homeWind: {
        windOk: patch.windOk,
        windSpeedKmh: patch.windSpeedKmh,
        windDirectionFromDeg: patch.windFromDeg,
        observedAtIso: new Date(fixedNowMs).toISOString(),
      },
    });

    expect(items.length).toBeGreaterThanOrEqual(4);
    expect(items[0].isNearbyHome).toBe(true);
    expect(items[0].activeCount6h).toBeGreaterThan(0);

    // Ensure low-confidence simulated point (west 5 km, frp 19) is not counted in active items
    const totalCounted = items.reduce(
      (sum, item) => sum + item.activeCount6h + item.historicalCount24h,
      0
    );
    expect(totalCounted).toBe(patch.hotspots.filter((h) => h.confidence !== "l").length);
  });

  it("computeWindFromForPlumeToward and Away toggle between DOWNWIND_HIGH_RISK and UPWIND_MONITOR", () => {
    const firePos = projectCoordinates(home.lat, home.lng, 90, 5.0);
    const hs = createSimHotspot({
      lat: firePos.lat,
      lng: firePos.lng,
      frp: 80,
      confidence: "h",
      ageTier: "active_6h",
      nowMs: fixedNowMs,
    });

    const towardDeg = computeWindFromForPlumeToward(
      firePos.lat,
      firePos.lng,
      home.lat,
      home.lng
    );
    const awayDeg = computeWindFromForPlumeAway(
      firePos.lat,
      firePos.lng,
      home.lat,
      home.lng
    );

    const riskToward = evaluateHomeAmbient(
      { lat: home.lat, lng: home.lng, amphoeCode: home.amphoeCode },
      {
        windOk: true,
        windSpeedKmh: 12,
        windDirectionFromDeg: towardDeg,
        observedAtIso: new Date(fixedNowMs).toISOString(),
      },
      [hs],
      true
    );
    const riskAway = evaluateHomeAmbient(
      { lat: home.lat, lng: home.lng, amphoeCode: home.amphoeCode },
      {
        windOk: true,
        windSpeedKmh: 12,
        windDirectionFromDeg: awayDeg,
        observedAtIso: new Date(fixedNowMs).toISOString(),
      },
      [hs],
      true
    );

    expect(riskToward.state).toBe("DOWNWIND_HIGH_RISK");
    expect(riskAway.state).toBe("UPWIND_MONITOR");
  });

  it("passes forbidden entity compliance gate on all preset labels and generated hotspots", () => {
    for (const preset of DEV_PRESETS) {
      assertNoForbiddenEntities(preset.titleTh);
      assertNoForbiddenEntities(preset.subtitleTh);
      const patch = buildPresetPatch(preset.id, home, geo, fixedNowMs);
      for (const hs of patch.hotspots) {
        if (hs.labelTh) {
          assertNoForbiddenEntities(hs.labelTh);
        }
      }
    }
  });
});
