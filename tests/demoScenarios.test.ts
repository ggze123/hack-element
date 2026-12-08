import { describe, expect, it } from "vitest";
import { buildDemoData, DEMO_SCENARIOS, getDemoDefaultHome } from "@/lib/demo/demoScenarios";
import { buildStatusShareText } from "@/lib/share/statusCard";
import { getGeoIndex } from "@/lib/geo";
import { evaluateHomeAmbient } from "@/lib/plume/plumeEngine";

const geo = getGeoIndex();
const home = getDemoDefaultHome(geo);
const now = Date.parse("2026-03-10T05:00:00Z");

function stateFor(id: (typeof DEMO_SCENARIOS)[number]["id"]) {
  const d = buildDemoData(id, home, geo, now);
  return evaluateHomeAmbient({ lat: home.lat, lng: home.lng, amphoeCode: home.amphoeCode }, d.wind, d.hotspots, d.firmsOk).state;
}

describe("demo scenarios", () => {
  it("builds data for every scenario with 24 hours of PM2.5 when air data is up", () => {
    for (const s of DEMO_SCENARIOS) {
      const d = buildDemoData(s.id, home, geo, now);
      if (d.pm25.aqOk) expect(d.pm25History.points).toHaveLength(24);
    }
  });

  it("puts smoke toward home only in the smoke-toward-home scenario", () => {
    expect(stateFor("smoke_toward_home")).not.toBe(stateFor("smoke_away"));
    expect(stateFor("outage")).toBe("DATA_UNAVAILABLE");
  });

  it("labels shared text from the demo as simulated", () => {
    const text = buildStatusShareText({
      placeName: null, level: 3, tone: "danger", levelLabel: "x", headline: "y",
      pm25: null, pm25Label: null, nearestKm: null, checkedAtIso: new Date(now).toISOString(),
      siteUrl: "https://example.test", isDemo: true,
    });
    expect(text.split("\n")[0]).toContain("ข้อมูลจำลอง");
  });
});
