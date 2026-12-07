// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assertNoForbiddenEntities } from "@/lib/compliance/forbiddenGuard";
import { createExactHomePlace, getGeoIndex, resolveByCode } from "@/lib/geo";
import type { PlumeAssessment } from "@/lib/plume/plumeEngine";
import {
  buildIncidentDeepLink,
  buildLineShareText,
  buildLineShareUrl,
  copyTextWithFallback,
  parseIncidentDeepLink,
} from "@/lib/share/lineShare";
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

describe("homeStore (localStorage resilience)", () => {
  const geo = getGeoIndex();

  beforeEach(() => {
    ensureDomLocalStorage().clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("saves and reads schemaVersion=1 home state cleanly", () => {
    const bangPhli = resolveByCode("1103", geo)!;
    const saved = saveHomeState(bangPhli);
    expect(saved).toBe(true);

    const raw = JSON.parse(window.localStorage.getItem(HOME_STORAGE_KEY)!);
    expect(raw.schemaVersion).toBe(1);
    expect(raw.code).toBe("1103");

    const restored = readHomeState(geo);
    expect(restored?.amphoeCode).toBe("1103");
    expect(restored?.fullLabelTh).toBe(bangPhli.fullLabelTh);
  });

  it("auto-resets corrupted JSON, invalid schemaVersion, or unknown place code", () => {
    window.localStorage.setItem(HOME_STORAGE_KEY, "{broken-json");
    expect(readHomeState(geo)).toBeNull();
    expect(window.localStorage.getItem(HOME_STORAGE_KEY)).toBeNull();

    window.localStorage.setItem(
      HOME_STORAGE_KEY,
      JSON.stringify({ schemaVersion: 99, code: "1103" })
    );
    expect(readHomeState(geo)).toBeNull();
    expect(window.localStorage.getItem(HOME_STORAGE_KEY)).toBeNull();

    window.localStorage.setItem(
      HOME_STORAGE_KEY,
      JSON.stringify({ schemaVersion: 1, code: "nonexistent-999" })
    );
    expect(readHomeState(geo)).toBeNull();
    expect(window.localStorage.getItem(HOME_STORAGE_KEY)).toBeNull();
  });

  it("handles localStorage SecurityError gracefully without throwing", () => {
    const ls = ensureDomLocalStorage();
    vi.spyOn(ls, "getItem").mockImplementation(() => {
      throw new DOMException("Blocked in WebView", "SecurityError");
    });
    vi.spyOn(ls, "setItem").mockImplementation(() => {
      throw new DOMException("Blocked in WebView", "SecurityError");
    });

    const bangPhli = resolveByCode("1103", geo)!;
    expect(saveHomeState(bangPhli)).toBe(false);
    expect(readHomeState(geo)).toBeNull();
  });

  it("preserves exact gps/pin coordinates inside Thailand and falls back safely on invalid stored coords", () => {
    const pakNam = resolveByCode("1101", geo)!; // อ.เมืองสมุทรปราการ
    expect(createExactHomePlace(pakNam, 45.0, 120.0, "gps", 12)).toBeNull();

    const exactGps = createExactHomePlace(pakNam, 13.5991234, 100.5967891, "gps", 18.6)!;
    expect(exactGps).not.toBeNull();
    expect(exactGps.lat).toBe(13.59912);
    expect(exactGps.lng).toBe(100.59679);
    expect(exactGps.coordSource).toBe("gps");
    expect(exactGps.accuracyMeters).toBe(19);

    expect(saveHomeState(exactGps)).toBe(true);
    const restoredGps = readHomeState(geo);
    expect(restoredGps?.lat).toBe(13.59912);
    expect(restoredGps?.lng).toBe(100.59679);
    expect(restoredGps?.coordSource).toBe("gps");
    expect(restoredGps?.accuracyMeters).toBe(19);
    expect(restoredGps?.amphoeCode).toBe("1101");
    expect(restoredGps?.fullLabelTh).toBe(pakNam.fullLabelTh);

    const manualPin = createExactHomePlace(pakNam, 13.6054321, 100.6012345, "pin")!;
    expect(saveHomeState(manualPin)).toBe(true);
    const restoredPin = readHomeState(geo);
    expect(restoredPin?.lat).toBe(13.60543);
    expect(restoredPin?.lng).toBe(100.60123);
    expect(restoredPin?.coordSource).toBe("pin");
    expect(restoredPin?.accuracyMeters).toBeNull();

    // Tampered out-of-Thailand coordinates must fall back safely to catalog centroid
    window.localStorage.setItem(
      HOME_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 1,
        code: "1101",
        level: "amphoe",
        labelTh: pakNam.fullLabelTh,
        lat: 51.5074,
        lng: -0.1278,
        coordSource: "pin",
      })
    );
    const fallback = readHomeState(geo);
    expect(fallback?.lat).toBe(pakNam.lat);
    expect(fallback?.lng).toBe(pakNam.lng);
    expect(fallback?.coordSource).toBeUndefined();
  });
});

describe("lineShare & stateless deep link", () => {
  const geo = getGeoIndex();

  it("builds and parses compact deep links across all 3 fire types, rejecting future >300s and flagging >6h stale", () => {
    const nowMs = 1765000000_000;
    const nowSec = Math.floor(nowMs / 1000);

    const chemUrl = buildIncidentDeepLink("https://thanfai.vercel.app", "chemical_industrial", "1103", nowSec);
    const wildUrl = buildIncidentDeepLink("https://thanfai.vercel.app", "wildfire_open_burn", "5007", nowSec);
    const ambUrl = buildIncidentDeepLink("https://thanfai.vercel.app", "ambiguous_precautionary", "alias:kingkaew", nowSec);

    expect(chemUrl).toContain("/?t=c&l=1103&ts=");
    expect(wildUrl).toContain("/?t=w&l=5007&ts=");
    expect(ambUrl).toContain("/?t=a&l=alias%3Akingkaew&ts=");

    const parsedChem = parseIncidentDeepLink(new URL(chemUrl).searchParams, geo, nowMs);
    expect(parsedChem?.fireType).toBe("chemical_industrial");
    expect(parsedChem?.place.amphoeCode).toBe("1103");
    expect(parsedChem?.isStale).toBe(false);

    const parsedAmb = parseIncidentDeepLink(new URL(ambUrl).searchParams, geo, nowMs);
    expect(parsedAmb?.fireType).toBe("ambiguous_precautionary");
    expect(parsedAmb?.place.code).toBe("alias:kingkaew");

    // Stale > 6h
    const staleParams = new URLSearchParams({ t: "w", l: "5007", ts: String(nowSec - 7 * 3600) });
    const parsedStale = parseIncidentDeepLink(staleParams, geo, nowMs);
    expect(parsedStale?.isStale).toBe(true);
    expect(parsedStale?.ageHours).toBeGreaterThanOrEqual(7);

    // Future > now + 300s -> rejected (null)
    const futureParams = new URLSearchParams({ t: "c", l: "1103", ts: String(nowSec + 600) });
    expect(parseIncidentDeepLink(futureParams, geo, nowMs)).toBeNull();

    // Unknown place or invalid type -> null
    expect(parseIncidentDeepLink(new URLSearchParams({ t: "x", l: "1103", ts: String(nowSec) }), geo, nowMs)).toBeNull();
    expect(parseIncidentDeepLink(new URLSearchParams({ t: "c", l: "99999", ts: String(nowSec) }), geo, nowMs)).toBeNull();
  });

  it("keeps LINE share text <= 1500 encoded bytes, includes brand ทันไฟ, passes compliance guard, and omits sender home coords", () => {
    const longestThaiPlace = resolveByCode("8001", geo)!; // อ.เมืองนครศรีธรรมราช จ.นครศรีธรรมราช
    const thaSalaPlace = resolveByCode("8008", geo)!; // อ.ท่าศาลา จ.นครศรีธรรมราช (must pass compliance)

    const assessment: PlumeAssessment = {
      state: "DOWNWIND_HIGH_RISK",
      distanceKm: 4.2,
      fireToHomeBearingDeg: 180,
      plumeBearingDeg: 180,
      plumeDirectionTh: "ใต้",
      windFromDeg: 0,
      windSpeedKmh: 14,
      angleDeltaDeg: 0,
      coneHalfAngleDeg: 45,
      isApproximation: true,
      reasonTh: "บ้านคุณอยู่ในแนวใต้ลม",
    };

    for (const place of [longestThaiPlace, thaSalaPlace]) {
      const deepLink = buildIncidentDeepLink("https://thanfai.vercel.app", "chemical_industrial", place.code, 1765000000);
      const shareText = buildLineShareText({
        fireType: "chemical_industrial",
        incidentPlace: place,
        assessment,
        deepLink,
        checkedAtIso: "2026-12-06T08:00:00Z",
      });

      assertNoForbiddenEntities(shareText);
      expect(shareText).toContain("ทันไฟ");
      expect(shareText).toContain(deepLink);
      expect(shareText).not.toContain("13.6257");

      const encodedLen = encodeURIComponent(shareText).length;
      expect(encodedLen).toBeLessThanOrEqual(1500);

      const lineUrl = buildLineShareUrl(shareText);
      expect(lineUrl.startsWith("https://line.me/R/msg/text/?")).toBe(true);
    }
  });

  it("compacts LINE share text gracefully instead of throwing when preview origin URL is extra long", () => {
    const place = resolveByCode("alias:kabin_buri_zone", geo)!;
    const longOrigin =
      "https://thanfai-git-feature-extremely-long-preview-branch-deployment-url-for-elemental-hackathon-2026-team-workspace-testing-validation-check-round-two-abcdef1234567890.vercel.app";
    const deepLink = buildIncidentDeepLink(longOrigin, "chemical_industrial", place.code, 1796612345);
    const assessment: PlumeAssessment = {
      state: "DOWNWIND_HIGH_RISK",
      distanceKm: 4.2,
      fireToHomeBearingDeg: 180,
      plumeBearingDeg: 135,
      plumeDirectionTh: "ตะวันออกเฉียงใต้",
      windFromDeg: 315,
      windSpeedKmh: 14,
      angleDeltaDeg: 0,
      coneHalfAngleDeg: 45,
      isApproximation: true,
      reasonTh: "test",
    };

    const shareText = buildLineShareText({
      fireType: "chemical_industrial",
      incidentPlace: place,
      assessment,
      deepLink,
      checkedAtIso: "2026-12-07T03:00:00Z",
    });

    assertNoForbiddenEntities(shareText);
    expect(shareText).toContain(deepLink);
    expect(encodeURIComponent(shareText).length).toBeLessThanOrEqual(1500);
  });

  it("copies text via navigator.clipboard when available and falls back when missing", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    expect(await copyTextWithFallback("ทดสอบทันไฟ")).toBe(true);
    expect(writeText).toHaveBeenCalledWith("ทดสอบทันไฟ");

    // Fallback path when navigator.clipboard is missing
    Object.defineProperty(navigator, "clipboard", {
      value: undefined,
      configurable: true,
    });
    const execCommand = vi.fn().mockReturnValue(true);
    Object.defineProperty(document, "execCommand", {
      value: execCommand,
      configurable: true,
    });
    expect(await copyTextWithFallback("ทดสอบทันไฟ 2")).toBe(true);
    expect(execCommand).toHaveBeenCalledWith("copy");
  });
});
