// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { computeFreshness, STALE_DATA_MS } from "@/components/DataFreshnessBanner";
import { assertNoForbiddenEntities } from "@/lib/compliance/forbiddenGuard";
import { fetchPm25History, selectRecentHourlyPoints, clearOpenMeteoCaches } from "@/lib/clients/openMeteo";
import { getGeoIndex } from "@/lib/geo";
import { pm25Band, summarizeHomeRisk } from "@/lib/plume/riskLevel";
import type { PlumeExposureState } from "@/lib/plume/plumeEngine";
import { buildStatusShareText, wrapText, type StatusCardData } from "@/lib/share/statusCard";
import {
  MAX_RECENT_PLACES,
  RECENT_PLACES_STORAGE_KEY,
  clearRecentPlaces,
  readRecentPlaces,
  rememberRecentPlace,
  splitForHighlight,
} from "@/lib/storage/recentPlaces";

function ensureDomLocalStorage(): Storage {
  if (typeof window.localStorage !== "undefined") return window.localStorage;
  const store = new Map<string, string>();
  const storageObj: Storage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key) => (store.has(key) ? store.get(key)! : null),
    key: (index) => Array.from(store.keys())[index] ?? null,
    removeItem: (key) => void store.delete(key),
    setItem: (key, value) => void store.set(key, String(value)),
  };
  Object.defineProperty(window, "localStorage", { value: storageObj, configurable: true });
  return storageObj;
}

describe("summarizeHomeRisk", () => {
  const ALL_STATES: PlumeExposureState[] = [
    "DOWNWIND_HIGH_RISK",
    "CALM_OR_NEAR_RADIAL_CAUTION",
    "UPWIND_MONITOR",
    "OUT_OF_RANGE_MONITOR",
    "NO_NEARBY_HOTSPOT_DETECTED",
    "UNLOCATED_INCIDENT_WIND",
    "DATA_UNAVAILABLE",
  ];

  it("orders the meter from no nearby hotspot up to downwind", () => {
    expect(summarizeHomeRisk("NO_NEARBY_HOTSPOT_DETECTED").level).toBe(1);
    expect(summarizeHomeRisk("OUT_OF_RANGE_MONITOR").level).toBe(1);
    expect(summarizeHomeRisk("UPWIND_MONITOR").level).toBe(2);
    expect(summarizeHomeRisk("CALM_OR_NEAR_RADIAL_CAUTION").level).toBe(3);
    expect(summarizeHomeRisk("DOWNWIND_HIGH_RISK").level).toBe(4);
    expect(summarizeHomeRisk("DOWNWIND_HIGH_RISK").tone).toBe("danger");
  });

  it("does not grade a level when wind data is missing", () => {
    const s = summarizeHomeRisk("DATA_UNAVAILABLE");
    expect(s.level).toBeNull();
    expect(s.headline).toContain("อย่าเพิ่งวางใจ");
  });

  it("does not show a low level when the satellite feed failed", () => {
    const s = summarizeHomeRisk("NO_NEARBY_HOTSPOT_DETECTED", { hotspotDataOk: false });
    expect(s.level).toBeNull();
    expect(s.tone).toBe("neutral");
    expect(s.headline).toContain("อย่าเพิ่งวางใจ");
    // A real downwind result still shows, even if the count came from an older load.
    expect(summarizeHomeRisk("DOWNWIND_HIGH_RISK", { hotspotDataOk: false }).level).toBe(4);
  });

  it("distinguishes calm wind from strong-wind proximity in CALM_OR_NEAR_RADIAL_CAUTION", () => {
    const calm = summarizeHomeRisk("CALM_OR_NEAR_RADIAL_CAUTION", { windSpeedKmh: 2.0 });
    expect(calm.headline).toContain("ลมแทบไม่พัด");

    const nearbyStrongWind = summarizeHomeRisk("CALM_OR_NEAR_RADIAL_CAUTION", { windSpeedKmh: 22.0 });
    expect(nearbyStrongWind.level).toBe(3);
    expect(nearbyStrongWind.headline).toContain("ใกล้บ้าน");
    expect(nearbyStrongWind.headline).not.toContain("ลมแทบไม่พัด");
  });

  it("never claims the area is safe", () => {
    for (const state of ALL_STATES) {
      const s = summarizeHomeRisk(state);
      expect(`${s.label} ${s.headline}`).not.toMatch(/ปลอดภัย 100|ปลอดภัยแล้ว|ไม่มีอันตราย/);
    }
  });
});

describe("pm25Band", () => {
  it("uses the Thai 37.5 standard boundaries", () => {
    expect(pm25Band(25)).toBe("good");
    expect(pm25Band(25.1)).toBe("moderate");
    expect(pm25Band(37.5)).toBe("moderate");
    expect(pm25Band(37.6)).toBe("sensitive");
    expect(pm25Band(76)).toBe("unhealthy");
  });
});

describe("selectRecentHourlyPoints", () => {
  const now = Date.parse("2026-12-08T10:30:00Z");

  it("keeps only the last 24 hours up to now, oldest first", () => {
    const times: string[] = [];
    const values: number[] = [];
    for (let h = 0; h < 48; h++) {
      const t = new Date(Date.parse("2026-12-07T00:00:00Z") + h * 3_600_000);
      times.push(t.toISOString().slice(0, 16));
      values.push(h);
    }
    const pts = selectRecentHourlyPoints(times, values, now);
    expect(pts.length).toBe(24);
    expect(pts[0].iso).toBe("2026-12-07T11:00:00.000Z");
    expect(pts[pts.length - 1].iso).toBe("2026-12-08T10:00:00.000Z");
  });

  it("drops nulls and malformed input", () => {
    expect(selectRecentHourlyPoints(["2026-12-08T09:00", "bad", "2026-12-08T10:00"], [5, 6, null], now)).toEqual([
      { iso: "2026-12-08T09:00:00.000Z", pm25: 5 },
    ]);
    expect(selectRecentHourlyPoints(null, [1], now)).toEqual([]);
  });

  it("fetchPm25History returns not-ok when the API fails", async () => {
    clearOpenMeteoCaches();
    const failing = (async () => new Response("err", { status: 500 })) as typeof fetch;
    expect(await fetchPm25History(13.6, 100.7, failing, now)).toEqual({ ok: false, points: [] });
  });

  it("fetchPm25History parses hourly arrays", async () => {
    clearOpenMeteoCaches();
    const ok = (async () =>
      new Response(
        JSON.stringify({
          hourly: { time: ["2026-12-08T08:00", "2026-12-08T09:00", "2026-12-08T10:00"], pm2_5: [10, 20, 30] },
        }),
        { status: 200 }
      )) as typeof fetch;
    const res = await fetchPm25History(13.6, 100.7, ok, now);
    expect(res.ok).toBe(true);
    expect(res.points.map((p) => p.pm25)).toEqual([10, 20, 30]);
  });
});

describe("status card", () => {
  const base: StatusCardData = {
    placeName: "บางพลี",
    level: 1,
    tone: "monitor",
    levelLabel: "ความเสี่ยงต่ำ",
    headline: "ยังไม่พบจุดความร้อนรอบบ้าน",
    pm25: 16.4,
    pm25Label: "ดี",
    nearestKm: 105.2,
    checkedAtIso: "2026-12-08T03:00:00Z",
    siteUrl: "https://thunfire.vercel.app",
  };

  it("builds share text with level, facts and link", () => {
    const text = buildStatusShareText(base);
    expect(text).toContain("บางพลี");
    expect(text).toContain("ระดับ 1/4");
    expect(text).toContain("PM2.5 16");
    expect(text).toContain("105 กม.");
    expect(text).toContain("https://thunfire.vercel.app");
    expect(() => assertNoForbiddenEntities(text)).not.toThrow();
  });

  it("omits the district when the user hides it", () => {
    const text = buildStatusShareText({ ...base, placeName: null });
    expect(text).not.toContain("บางพลี");
  });

  it("wraps text to the width budget without losing characters", () => {
    const text = "บ้านคุณอยู่ใต้ลม ควันกำลังพัดเข้าหา";
    const lines = wrapText(text, 10, (t) => t.length);
    expect(lines.every((l) => l.length <= 10 || !l.includes(" "))).toBe(true);
    expect(lines.join("").replace(/\s/g, "")).toBe(text.replace(/\s/g, ""));
  });
});

describe("recent places", () => {
  beforeEach(() => {
    ensureDomLocalStorage().clear();
  });

  it("keeps the newest first, de-duplicated and capped", () => {
    const geo = getGeoIndex();
    const codes = geo.amphoes.slice(0, MAX_RECENT_PLACES + 2).map((p) => p.code);
    for (const c of codes) rememberRecentPlace(c);
    rememberRecentPlace(codes[3]);
    const recent = readRecentPlaces(geo).map((p) => p.code);
    expect(recent.length).toBe(MAX_RECENT_PLACES);
    expect(recent[0]).toBe(codes[3]);
    expect(new Set(recent).size).toBe(recent.length);
  });

  it("ignores corrupted storage and can be cleared", () => {
    window.localStorage.setItem(RECENT_PLACES_STORAGE_KEY, "{not json");
    expect(readRecentPlaces()).toEqual([]);
    rememberRecentPlace("1103");
    clearRecentPlaces();
    expect(window.localStorage.getItem(RECENT_PLACES_STORAGE_KEY)).toBeNull();
  });

  it("splits text around the first match for highlighting", () => {
    expect(splitForHighlight("แม่ริม", "แม่ร")).toEqual([
      { text: "แม่ร", match: true },
      { text: "ิม", match: false },
    ]);
    expect(splitForHighlight("บางพลี", "")).toEqual([{ text: "บางพลี", match: false }]);
  });
});

describe("computeFreshness", () => {
  const now = 1_000_000_000_000;
  it("reports offline first, then failure, then stale data", () => {
    expect(computeFreshness({ online: false, lastLoadedAtMs: now, dataLoading: false, dataFailed: false, nowMs: now }).kind).toBe("offline");
    expect(computeFreshness({ online: true, lastLoadedAtMs: now, dataLoading: false, dataFailed: true, nowMs: now }).kind).toBe("failed");
    expect(
      computeFreshness({ online: true, lastLoadedAtMs: now - STALE_DATA_MS - 1, dataLoading: false, dataFailed: false, nowMs: now })
    ).toEqual({ kind: "stale", ageHours: 3 });
    expect(computeFreshness({ online: true, lastLoadedAtMs: now, dataLoading: true, dataFailed: true, nowMs: now }).kind).toBe("ok");
  });
});

describe("district search ranking", () => {
  it("lists districts before named zones on a partial name", async () => {
    const { searchPlaces } = await import("@/lib/geo");
    const results = searchPlaces("แม่", 8);
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((p) => p.level === "amphoe")).toBe(true);
    // An exact zone name still comes first.
    expect(searchPlaces("กิ่งแก้ว")[0]?.level).toBe("alias");
  });
});
