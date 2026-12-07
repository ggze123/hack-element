import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getFirmsRoute } from "@/app/api/firms/route";
import { GET as getHealthRoute } from "@/app/api/health/route";
import { fetchThailandHotspots } from "@/lib/clients/firmsClient";
import {
  clearOpenMeteoCaches,
  fetchLiveWind,
  fetchRegionalPm25,
} from "@/lib/clients/openMeteo";
import { fetchThailandFirms, parseViirsCsv } from "@/lib/server/firmsService";

describe("parseViirsCsv & fetchThailandFirms", () => {
  it("parses valid VIIRS CSV, pads short acq_time with Date.UTC rollover, filters confidence='l', and tags ageTier", () => {
    const nowMs = Date.UTC(2026, 11, 6, 3, 0, 0); // 2026-12-06T03:00:00Z
    const csv = [
      "latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,instrument,confidence,version,bright_ti5,frp,daynight",
      // 2h15m ago (active_6h), short acq_time "45" -> 00:45Z
      "13.6660,100.7280,340.1,0.4,0.4,2026-12-06,45,N,VIIRS,h,2.0NRT,295.0,28.5,N",
      // 8h30m ago (historical_24h), acq_time "1830" -> 2026-12-05T18:30:00Z
      "18.9410,98.8780,320.0,0.4,0.4,2026-12-05,1830,N,VIIRS,n,2.0NRT,290.0,15.2,D",
      // Low confidence -> must be dropped
      "14.0000,100.5000,300.0,0.4,0.4,2026-12-06,200,N,VIIRS,l,2.0NRT,280.0,4.1,D",
    ].join("\n");

    const parsed = parseViirsCsv(csv, nowMs);
    expect(parsed.ok).toBe(true);
    expect(parsed.hotspots.length).toBe(2);

    expect(parsed.hotspots[0]).toMatchObject({
      lat: 13.666,
      lng: 100.728,
      confidence: "h",
      frp: 28.5,
      acqUtcIso: "2026-12-06T00:45:00.000Z",
      ageTier: "active_6h",
    });

    expect(parsed.hotspots[1]).toMatchObject({
      confidence: "n",
      acqUtcIso: "2026-12-05T18:30:00.000Z",
      ageTier: "historical_24h",
    });
  });

  it("rejects HTTP 200 'Invalid MAP_KEY.' payload cleanly", async () => {
    const parsedErr = parseViirsCsv("Invalid MAP_KEY.");
    expect(parsedErr.ok).toBe(false);
    if (!parsedErr.ok) {
      expect(parsedErr.errorCode).toBe("INVALID_CSV_HEADER");
    }

    const mockFetch = vi.fn(async () => new Response("Invalid MAP_KEY.", { status: 200 }));
    const res = await fetchThailandFirms("BAD_KEY", mockFetch as unknown as typeof fetch);
    expect(res.firmsOk).toBe(false);
    expect(res.hotspots).toEqual([]);
    expect(res.errorCode).toBe("INVALID_CSV_HEADER");
  });

  it("aggregates multiple VIIRS feeds, deduplicates overlapping detections, and tolerates partial feed failure", async () => {
    const nowMs = Date.UTC(2026, 11, 6, 3, 0, 0);
    const header =
      "latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,instrument,confidence,version,bright_ti5,frp,daynight";

    const mockFetch = vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url.includes("VIIRS_NOAA20_NRT")) {
        return new Response(
          [
            header,
            // Duplicate spot at lower FRP/nominal confidence
            "13.6661,100.7281,330.0,0.4,0.4,2026-12-06,45,N20,VIIRS,n,2.0NRT,290.0,18.0,N",
            // Distinct spot
            "18.9410,98.8780,325.0,0.4,0.4,2026-12-06,130,N20,VIIRS,n,2.0NRT,289.0,12.4,D",
          ].join("\n"),
          { status: 200 }
        );
      }
      if (url.includes("VIIRS_NOAA21_NRT")) {
        return new Response(
          [
            header,
            // Same rounded cell & timestamp with higher FRP -> must win dedup
            "13.6664,100.7284,342.0,0.4,0.4,2026-12-06,45,N21,VIIRS,h,2.0NRT,295.0,29.5,N",
          ].join("\n"),
          { status: 200 }
        );
      }
      // Simulate SNPP failure while NOAA20 & NOAA21 succeed
      throw new Error("SNPP upstream timeout");
    });

    const res = await fetchThailandFirms("VALID_KEY", mockFetch as unknown as typeof fetch, nowMs);
    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(res.firmsOk).toBe(true);
    expect(res.hotspots.length).toBe(2);
    // Sorted newest first (01:30Z before 00:45Z)
    expect(res.hotspots[0].lat).toBe(18.941);
    expect(res.hotspots[1]).toMatchObject({
      confidence: "h",
      frp: 29.5,
      acqUtcIso: "2026-12-06T00:45:00.000Z",
    });
  });

  it("rejects impossible calendar dates (Date.UTC overflow) and far-future timestamps (>15m)", () => {
    const nowMs = Date.UTC(2026, 11, 6, 3, 0, 0);
    const csv = [
      "latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,instrument,confidence,version,bright_ti5,frp,daynight",
      "13.6660,100.7280,340.1,0.4,0.4,2026-02-31,1200,N,VIIRS,h,2.0NRT,295.0,28.5,N",
      "13.6660,100.7280,340.1,0.4,0.4,2026-99-99,1200,N,VIIRS,h,2.0NRT,295.0,28.5,N",
      "13.6660,100.7280,340.1,0.4,0.4,2026-12-06,0400,N,VIIRS,h,2.0NRT,295.0,28.5,N", // +1h future (>15m skew)
      "13.6660,100.7280,340.1,0.4,0.4,2026-12-06,0245,N,VIIRS,h,2.0NRT,295.0,28.5,N", // valid 15m ago
    ].join("\n");

    const parsed = parseViirsCsv(csv, nowMs);
    expect(parsed.ok).toBe(true);
    expect(parsed.hotspots.length).toBe(1);
    expect(parsed.hotspots[0].acqUtcIso).toBe("2026-12-06T02:45:00.000Z");
  });
});

describe("Route handlers: /api/firms & /api/health", () => {
  const origEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...origEnv };
  });

  afterEach(() => {
    process.env = origEnv;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("GET /api/firms returns s-maxage=600 ONLY when firmsOk===true, and no-store on missing key or upstream failure", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.UTC(2026, 11, 6, 3, 0, 0));

    delete process.env.FIRMS_MAP_KEY;
    const missingKeyRes = await getFirmsRoute();
    expect(missingKeyRes.status).toBe(200);
    expect(missingKeyRes.headers.get("Cache-Control")).toBe("no-store");
    const missingBody = await missingKeyRes.json();
    expect(missingBody.firmsOk).toBe(false);
    expect(missingBody.errorCode).toBe("MISSING_API_KEY");

    process.env.FIRMS_MAP_KEY = "TEST_KEY";
    const okCsv = [
      "latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,instrument,confidence,version,bright_ti5,frp,daynight",
      "13.6660,100.7280,340.1,0.4,0.4,2026-12-06,45,N,VIIRS,h,2.0NRT,295.0,28.5,N",
    ].join("\n");
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => new Response(okCsv, { status: 200 }));

    const okRes = await getFirmsRoute();
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("Cache-Control")).toBe("public, s-maxage=600, stale-while-revalidate=1800");
    const okBody = await okRes.json();
    expect(okBody.firmsOk).toBe(true);
    expect(okBody.hotspots.length).toBe(1);

    fetchSpy.mockImplementation(async () => {
      throw new Error("timeout");
    });
    const failRes = await getFirmsRoute();
    expect(failRes.status).toBe(200);
    expect(failRes.headers.get("Cache-Control")).toBe("no-store");
    const failBody = await failRes.json();
    expect(failBody.firmsOk).toBe(false);
  });

  it("GET /api/health reports boolean env status with Cache-Control: no-store without leaking secrets", async () => {
    process.env.FIRMS_MAP_KEY = "secret-firms-key";
    process.env.GEMINI_API_KEY = "secret-gemini-key";
    delete process.env.NEXT_PUBLIC_CARTO_API_KEY;

    const res = await getHealthRoute();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = await res.json();
    expect(body).toMatchObject({
      ok: true,
      firmsKeyConfigured: true,
      cartoKeyConfigured: false,
      geminiKeyConfigured: true,
    });
    expect(JSON.stringify(body)).not.toContain("secret-firms-key");
    expect(JSON.stringify(body)).not.toContain("secret-gemini-key");
  });
});

describe("Browser API clients (openMeteo & firmsClient)", () => {
  beforeEach(() => {
    clearOpenMeteoCaches();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rounds coordinates to 2dp BEFORE URL construction, handles 0° North wind, caches success, and NEVER caches failures", async () => {
    const requestedUrls: string[] = [];
    const fetchMock = vi
      .fn()
      // 1st call fails
      .mockRejectedValueOnce(new Error("network down"))
      // 2nd call succeeds with 0° North wind
      .mockImplementationOnce(async (url: string) => {
        requestedUrls.push(url);
        return new Response(
          JSON.stringify({
            current: {
              time: "2026-12-06T08:00",
              wind_speed_10m: 11.2,
              wind_direction_10m: 0,
            },
          }),
          { status: 200 }
        );
      });

    // 1st call: failure must NOT be cached
    const failed = await fetchLiveWind(13.666123, 100.728456, fetchMock as unknown as typeof fetch);
    expect(failed.windOk).toBe(false);

    // 2nd call: retries and succeeds
    const succeeded = await fetchLiveWind(13.666123, 100.728456, fetchMock as unknown as typeof fetch);
    expect(succeeded.windOk).toBe(true);
    expect(succeeded.windDirectionFromDeg).toBe(0);
    expect(succeeded.windSpeedKmh).toBe(11.2);
    expect(requestedUrls[0]).toContain("latitude=13.67");
    expect(requestedUrls[0]).toContain("longitude=100.73");
    expect(requestedUrls[0]).toContain("timezone=GMT");

    // 3rd call (same rounded coords): served from 10m in-memory cache (no extra fetch)
    const cached = await fetchLiveWind(13.669, 100.729, fetchMock as unknown as typeof fetch);
    expect(cached.windOk).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("isolates fetchRegionalPm25 failures from wind path and supports firmsClient fallback", async () => {
    const badAqFetch = vi.fn().mockResolvedValue(new Response("error", { status: 503 }));
    const aq = await fetchRegionalPm25(13.67, 100.73, badAqFetch as unknown as typeof fetch);
    expect(aq.aqOk).toBe(false);
    expect(aq.pm25).toBeNull();

    const okAqFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ current: { pm2_5: 27.4, time: "2026-12-06T08:00" } }), {
        status: 200,
      })
    );
    const aqOk = await fetchRegionalPm25(13.67, 100.73, okAqFetch as unknown as typeof fetch);
    expect(aqOk.aqOk).toBe(true);
    expect(aqOk.pm25).toBe(27.4);

    const badFirmsFetch = vi.fn().mockRejectedValue(new Error("abort"));
    const firmsRes = await fetchThailandHotspots(badFirmsFetch as unknown as typeof fetch);
    expect(firmsRes.firmsOk).toBe(false);
    expect(firmsRes.hotspots).toEqual([]);
  });

  it("handles Open-Meteo timestamps with seconds cleanly and rejects non-finite coordinates without calling fetch", async () => {
    const fetchWithSec = vi.fn(async () =>
      new Response(
        JSON.stringify({
          current: {
            time: "2026-12-07T03:15:00",
            wind_speed_10m: 9.5,
            wind_direction_10m: 90,
            pm2_5: 18.2,
          },
        }),
        { status: 200 }
      )
    );
    const wind = await fetchLiveWind(13.67, 100.73, fetchWithSec as unknown as typeof fetch);
    expect(wind.windOk).toBe(true);
    expect(wind.observedAtIso).toBe("2026-12-07T03:15:00.000Z");
    expect(Number.isNaN(Date.parse(wind.observedAtIso!))).toBe(false);

    const pm = await fetchRegionalPm25(13.67, 100.73, fetchWithSec as unknown as typeof fetch);
    expect(pm.aqOk).toBe(true);
    expect(pm.observedAtIso).toBe("2026-12-07T03:15:00.000Z");

    const shouldNotCall = vi.fn();
    const badWind = await fetchLiveWind(Number.NaN, 100.73, shouldNotCall as unknown as typeof fetch);
    const badPm = await fetchRegionalPm25(13.67, Number.POSITIVE_INFINITY, shouldNotCall as unknown as typeof fetch);
    expect(badWind.windOk).toBe(false);
    expect(badPm.aqOk).toBe(false);
    expect(shouldNotCall).not.toHaveBeenCalled();
  });
});
