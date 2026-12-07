import { describe, expect, it } from "vitest";
import { buildSituationFeed } from "@/lib/feed/situationFeed";
import { getGeoIndex, resolveByCode } from "@/lib/geo";
import {
  bearingToThaiDirection8,
  circularAngleDiffDeg,
  evaluateAsymmetricFirms,
  evaluateHomeAmbient,
  evaluatePlumeExposure,
  haversineDistanceKm,
  initialBearingDeg,
  PLUME_CONFIG,
  windFromToPlumeBearingDeg,
  type FirmsHotspot,
  type WindSnapshot,
} from "@/lib/plume/plumeEngine";

const OK_WIND_NORTH_FROM_0: WindSnapshot = {
  windOk: true,
  windSpeedKmh: 14,
  windDirectionFromDeg: 0, // From North (0°) -> plume blows South (180°)
  observedAtIso: "2026-12-06T08:00:00Z",
};

describe("plume spherical geometry & compass helpers", () => {
  it("computes bearing and distance cleanly across all 4 quadrants and wraps 0°/360°", () => {
    // North (from 13.0 to 13.1 lat, same lng) -> ~0°
    expect(initialBearingDeg(13.0, 100.0, 13.1, 100.0)).toBeCloseTo(0, 0);
    // East -> ~90°
    expect(initialBearingDeg(13.0, 100.0, 13.0, 100.1)).toBeCloseTo(90, 0);
    // South -> ~180°
    expect(initialBearingDeg(13.1, 100.0, 13.0, 100.0)).toBeCloseTo(180, 0);
    // West -> ~270°
    expect(initialBearingDeg(13.0, 100.1, 13.0, 100.0)).toBeCloseTo(270, 0);

    expect(haversineDistanceKm(13.0, 100.0, 13.0, 100.0)).toBe(0);
    expect(haversineDistanceKm(13.0, 100.0, 13.09, 100.0)).toBeCloseTo(10.0, 1);

    expect(windFromToPlumeBearingDeg(0)).toBe(180);
    expect(windFromToPlumeBearingDeg(180)).toBe(0);
    expect(windFromToPlumeBearingDeg(359)).toBe(179);
    expect(windFromToPlumeBearingDeg(-10)).toBe(170);

    expect(circularAngleDiffDeg(359, 1)).toBe(2);
    expect(circularAngleDiffDeg(0, 180)).toBe(180);

    expect(bearingToThaiDirection8(0)).toBe("เหนือ");
    expect(bearingToThaiDirection8(350)).toBe("เหนือ");
    expect(bearingToThaiDirection8(90)).toBe("ตะวันออก");
    expect(bearingToThaiDirection8(225)).toBe("ตะวันตกเฉียงใต้");
    expect(bearingToThaiDirection8(315)).toBe("ตะวันตกเฉียงเหนือ");
  });
});

describe("evaluatePlumeExposure", () => {
  it("handles 0° wind direction cleanly (not falsy) and flags DATA_UNAVAILABLE on missing wind", () => {
    // Fire north of home (~10 km away), wind from North (0°) -> plume blows South (180°) directly at home
    const res = evaluatePlumeExposure({
      fire: { lat: 13.1, lng: 100.5, level: "alias" },
      home: { lat: 13.0, lng: 100.5 },
      fireType: "chemical_industrial",
      wind: OK_WIND_NORTH_FROM_0,
    });
    expect(res.state).toBe("DOWNWIND_HIGH_RISK");
    expect(res.plumeBearingDeg).toBe(180);
    expect(res.plumeDirectionTh).toBe("ใต้");

    const badWind = evaluatePlumeExposure({
      fire: { lat: 13.1, lng: 100.5, level: "alias" },
      home: { lat: 13.0, lng: 100.5 },
      fireType: "chemical_industrial",
      wind: { windOk: false, windSpeedKmh: null, windDirectionFromDeg: null, observedAtIso: null },
    });
    expect(badWind.state).toBe("DATA_UNAVAILABLE");
  });

  it("forces CALM_OR_NEAR_RADIAL_CAUTION for calm wind (< 5 km/h), near radial distance (<3km alias / <8km amphoe), or same amphoe", () => {
    // Calm wind even when upwind
    const calm = evaluatePlumeExposure({
      fire: { lat: 13.0, lng: 100.5, level: "alias" },
      home: { lat: 13.08, lng: 100.5 },
      fireType: "chemical_industrial",
      wind: { windOk: true, windSpeedKmh: 3.5, windDirectionFromDeg: 0, observedAtIso: "2026-12-06T08:00:00Z" },
    });
    expect(calm.state).toBe("CALM_OR_NEAR_RADIAL_CAUTION");

    // Near alias (< 3 km) even when upwind
    const nearAlias = evaluatePlumeExposure({
      fire: { lat: 13.0, lng: 100.5, level: "alias" },
      home: { lat: 13.015, lng: 100.5 }, // ~1.67 km North of fire while plume goes South
      fireType: "chemical_industrial",
      wind: OK_WIND_NORTH_FROM_0,
    });
    expect(nearAlias.state).toBe("CALM_OR_NEAR_RADIAL_CAUTION");

    // Near amphoe (< 8 km) even when upwind
    const nearAmphoe = evaluatePlumeExposure({
      fire: { lat: 13.0, lng: 100.5, level: "amphoe", amphoeCode: "1103" },
      home: { lat: 13.045, lng: 100.5, amphoeCode: "1011" }, // ~5 km away, different amphoe
      fireType: "chemical_industrial",
      wind: OK_WIND_NORTH_FROM_0,
    });
    expect(nearAmphoe.state).toBe("CALM_OR_NEAR_RADIAL_CAUTION");

    // Same amphoe when fire.level === 'amphoe' (even if coordinates offset > 8 km)
    const sameAmphoe = evaluatePlumeExposure({
      fire: { lat: 13.0, lng: 100.5, level: "amphoe", amphoeCode: "1103" },
      home: { lat: 13.1, lng: 100.5, amphoeCode: "1103" }, // ~11.1 km North, upwind, but same amphoe
      fireType: "chemical_industrial",
      wind: OK_WIND_NORTH_FROM_0,
    });
    expect(sameAmphoe.state).toBe("CALM_OR_NEAR_RADIAL_CAUTION");
  });

  it("applies distinct cone half-angles (±35° alias vs ±45° amphoe) and OUT_OF_RANGE_MONITOR radii (15km chem / 25km wild)", () => {
    // 40° off-plume (~10 km SE-S from fire, plume going 180°): outside ±35° alias, inside ±45° amphoe
    const alias40 = evaluatePlumeExposure({
      fire: { lat: 13.1, lng: 100.5, level: "alias" },
      home: { lat: 13.03, lng: 100.56 }, // bearing ~139.5° => delta ~40.5°
      fireType: "chemical_industrial",
      wind: OK_WIND_NORTH_FROM_0,
    });
    expect(alias40.state).toBe("UPWIND_MONITOR");

    const amphoe40 = evaluatePlumeExposure({
      fire: { lat: 13.1, lng: 100.5, level: "amphoe", amphoeCode: "1103" },
      home: { lat: 13.03, lng: 100.56, amphoeCode: "1101" },
      fireType: "chemical_industrial",
      wind: OK_WIND_NORTH_FROM_0,
    });
    expect(amphoe40.state).toBe("DOWNWIND_HIGH_RISK");

    // 20 km downwind: OUT_OF_RANGE_MONITOR for chemical (max 15 km), DOWNWIND_HIGH_RISK for wildfire (max 25 km)
    const chem20 = evaluatePlumeExposure({
      fire: { lat: 13.2, lng: 100.5, level: "alias" },
      home: { lat: 13.02, lng: 100.5 }, // ~20 km South
      fireType: "chemical_industrial",
      wind: OK_WIND_NORTH_FROM_0,
    });
    expect(chem20.state).toBe("OUT_OF_RANGE_MONITOR");

    const wild20 = evaluatePlumeExposure({
      fire: { lat: 13.2, lng: 100.5, level: "alias" },
      home: { lat: 13.02, lng: 100.5 },
      fireType: "wildfire_open_burn",
      wind: OK_WIND_NORTH_FROM_0,
    });
    expect(wild20.state).toBe("DOWNWIND_HIGH_RISK");
  });
});

describe("CUJ 2 evaluateHomeAmbient & evaluateAsymmetricFirms", () => {
  it("returns NO_NEARBY_HOTSPOT_DETECTED with ambient plume direction when 0 active_6h hotspots exist within 25 km", () => {
    const staleAndLowOnly: FirmsHotspot[] = [
      { lat: 13.65, lng: 100.72, confidence: "n", frp: 12, acqUtcIso: "2026-12-06T00:00:00Z", ageTier: "historical_24h" },
      { lat: 13.65, lng: 100.72, confidence: "l", frp: 5, acqUtcIso: "2026-12-06T07:30:00Z", ageTier: "active_6h" },
    ];
    const home = { lat: 13.625, lng: 100.727, amphoeCode: "1103" };

    const res = evaluateHomeAmbient(home, OK_WIND_NORTH_FROM_0, staleAndLowOnly, true);
    expect(res.state).toBe("NO_NEARBY_HOTSPOT_DETECTED");
    expect(res.plumeBearingDeg).toBe(180);
    expect(res.plumeDirectionTh).toBe("ใต้");
    expect(res.activeHotspotCountInWatchRadius).toBe(0);
  });

  it("picks the highest-severity hotspot (DOWNWIND_HIGH_RISK over UPWIND_MONITOR) when >= 1 active_6h hotspot is in 25 km", () => {
    const home = { lat: 13.6, lng: 100.7, amphoeCode: "1103" };
    const hotspots: FirmsHotspot[] = [
      // Closer hotspot 5 km SOUTH of home -> upwind because wind blows South (180°)
      { lat: 13.555, lng: 100.7, confidence: "n", frp: 10, acqUtcIso: "2026-12-06T07:45:00Z", ageTier: "active_6h" },
      // Farther hotspot 12 km NORTH of home -> downwind (smoke blows South right at home!)
      { lat: 13.708, lng: 100.7, confidence: "h", frp: 45, acqUtcIso: "2026-12-06T07:50:00Z", ageTier: "active_6h" },
    ];

    const res = evaluateHomeAmbient(home, OK_WIND_NORTH_FROM_0, hotspots, true);
    expect(res.state).toBe("DOWNWIND_HIGH_RISK");
    expect(res.activeHotspotCountInWatchRadius).toBe(2);
    expect(res.selectedHotspot?.frp).toBe(45);
  });

  it("evaluates FIRMS asymmetrically: confirm-only for chemical fires, counts only active_6h inside 10 km", () => {
    const target = { lat: 13.666, lng: 100.728 };
    const noneDetected = evaluateAsymmetricFirms("chemical_industrial", target, [], true);
    expect(noneDetected.status).toBe("NOT_DETECTED_CONFIRM_ONLY");
    expect(noneDetected.activeCount6h).toBe(0);

    const hotspots: FirmsHotspot[] = [
      { lat: 13.67, lng: 100.73, confidence: "h", frp: 30, acqUtcIso: "2026-12-06T07:30:00Z", ageTier: "active_6h" },
      { lat: 13.68, lng: 100.73, confidence: "n", frp: 20, acqUtcIso: "2026-12-05T20:00:00Z", ageTier: "historical_24h" },
      { lat: 13.67, lng: 100.73, confidence: "l", frp: 8, acqUtcIso: "2026-12-06T07:40:00Z", ageTier: "active_6h" },
      { lat: 14.2, lng: 100.73, confidence: "h", frp: 50, acqUtcIso: "2026-12-06T07:40:00Z", ageTier: "active_6h" }, // > 10 km away
    ];

    const matched = evaluateAsymmetricFirms("chemical_industrial", target, hotspots, true);
    expect(matched.status).toBe("DETECTED_ACTIVE_HOTSPOT");
    expect(matched.activeCount6h).toBe(1);
    expect(matched.historicalCount24h).toBe(1);
    expect(PLUME_CONFIG.FIRMS_INCIDENT_MATCH_RADIUS_KM).toBe(10);
  });
});

describe("buildSituationFeed (Hybrid Hotspot Situation Feed)", () => {
  it("groups nationwide hotspots by nearest allowlist Amphoe, prioritizes <=25 km nearby groups, and attaches wind preview", () => {
    const geo = getGeoIndex();
    const home = resolveByCode("1103")!; // Bang Phli (~13.6257, 100.7271)
    const hotspots: FirmsHotspot[] = [
      // 2 active hotspots near Bang Phli (north of centroid -> downwind under OK_WIND_NORTH_FROM_0)
      { lat: 13.71, lng: 100.73, confidence: "h", frp: 28, acqUtcIso: "2026-12-06T07:50:00Z", ageTier: "active_6h" },
      { lat: 13.70, lng: 100.72, confidence: "n", frp: 15, acqUtcIso: "2026-12-06T07:30:00Z", ageTier: "active_6h" },
      // 3 active hotspots in Mae Rim, Chiang Mai (~18.94, 98.88)
      { lat: 18.94, lng: 98.88, confidence: "h", frp: 40, acqUtcIso: "2026-12-06T07:55:00Z", ageTier: "active_6h" },
      { lat: 18.95, lng: 98.89, confidence: "n", frp: 18, acqUtcIso: "2026-12-06T07:40:00Z", ageTier: "active_6h" },
      { lat: 18.93, lng: 98.87, confidence: "h", frp: 22, acqUtcIso: "2026-12-06T07:20:00Z", ageTier: "active_6h" },
      // Low confidence (must be ignored)
      { lat: 13.63, lng: 100.73, confidence: "l", frp: 4, acqUtcIso: "2026-12-06T07:59:00Z", ageTier: "active_6h" },
      // Historical >6h only group in Rayong (Ban Khai)
      { lat: 12.84, lng: 101.34, confidence: "n", frp: 11, acqUtcIso: "2026-12-05T18:00:00Z", ageTier: "historical_24h" },
    ];

    const feed = buildSituationFeed({ hotspots, geoIndex: geo, home, homeWind: OK_WIND_NORTH_FROM_0 });
    expect(feed.length).toBeGreaterThanOrEqual(2);

    // Nearby <=25 km group comes first even though Chiang Mai has more hotspots (3 vs 2)
    expect(feed[0].distanceKm).not.toBeNull();
    expect(feed[0].distanceKm!).toBeLessThanOrEqual(PLUME_CONFIG.HOME_WATCH_RADIUS_KM);
    expect(feed[0].activeCount6h).toBe(2);
    expect(feed[0].exposurePreview).not.toBeNull();

    // Mae Rim appears next with 3 active hotspots
    const maeRimItem = feed.find((item) => item.place.amphoeCode === "5007");
    expect(maeRimItem).toBeDefined();
    expect(maeRimItem!.activeCount6h).toBe(3);
    expect(maeRimItem!.maxFrp).toBe(40);
  });

  it("does not mark historical-only (6-24h) groups as nearby/DOWNWIND_HIGH_RISK, picks highest-severity active hotspot, and exposes sampleHotspot for Tab 3", () => {
    const geo = getGeoIndex();
    const bangPhli = resolveByCode("1103", geo)!;

    // 1. Historical-only hotspot 10 km North of home -> must NOT preview DOWNWIND_HIGH_RISK or isNearbyHome
    const histOnly: FirmsHotspot[] = [
      { lat: 13.73, lng: 100.7271, confidence: "h", frp: 45, acqUtcIso: "2026-12-05T12:00:00Z", ageTier: "historical_24h" },
    ];
    const histFeed = buildSituationFeed({ hotspots: histOnly, geoIndex: geo, home: bangPhli, homeWind: OK_WIND_NORTH_FROM_0 });
    expect(histFeed.length).toBe(1);
    expect(histFeed[0].activeCount6h).toBe(0);
    expect(histFeed[0].isNearbyHome).toBe(false);
    expect(histFeed[0].exposurePreview).toBeNull();

    // 2. Two active hotspots in Mae Chaem (5003): one 5 km North (DOWNWIND), one 28 km South & 1 min newer (OUT_OF_RANGE)
    const userNearMaeChaem = { ...resolveByCode("5003", geo)!, lat: 18.6, lng: 98.3 };
    const twoActive: FirmsHotspot[] = [
      { lat: 18.645, lng: 98.3, confidence: "h", frp: 80, acqUtcIso: "2026-12-06T07:00:00Z", ageTier: "active_6h" },
      { lat: 18.34, lng: 98.3, confidence: "n", frp: 20, acqUtcIso: "2026-12-06T07:01:00Z", ageTier: "active_6h" },
    ];
    const feed2 = buildSituationFeed({ hotspots: twoActive, geoIndex: geo, home: userNearMaeChaem, homeWind: OK_WIND_NORTH_FROM_0 });
    expect(feed2[0].isNearbyHome).toBe(true);
    expect(feed2[0].exposurePreview?.state).toBe("DOWNWIND_HIGH_RISK");
    expect(feed2[0].sampleHotspot.lat).toBeCloseTo(18.645, 3);

    // 3. Hotspot 17.6 km south of Mae Chaem centroid: clicking item uses sampleHotspot so Tab 3 FIRMS detects it!
    const farBorder: FirmsHotspot[] = [
      { lat: 18.45, lng: 98.3062, confidence: "h", frp: 90, acqUtcIso: "2026-12-06T07:30:00Z", ageTier: "active_6h" },
    ];
    const feed3 = buildSituationFeed({ hotspots: farBorder, geoIndex: geo, home: bangPhli, homeWind: OK_WIND_NORTH_FROM_0 });
    const tab3Firms = evaluateAsymmetricFirms(
      "wildfire_open_burn",
      { lat: feed3[0].sampleHotspot.lat, lng: feed3[0].sampleHotspot.lng },
      farBorder,
      true
    );
    expect(tab3Firms.status).toBe("DETECTED_ACTIVE_HOTSPOT");
    expect(tab3Firms.activeCount6h).toBe(1);
  });
});
