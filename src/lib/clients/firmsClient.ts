import type { FirmsApiResponse } from "@/lib/server/firmsService";

const FIRMS_CLIENT_TIMEOUT_MS = 5000;

export async function fetchThailandHotspots(
  fetchImpl: typeof fetch = fetch
): Promise<FirmsApiResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FIRMS_CLIENT_TIMEOUT_MS);

  try {
    const res = await fetchImpl("/api/firms", {
      method: "GET",
      signal: controller.signal,
    });

    if (!res.ok) {
      return {
        firmsOk: false,
        cachedAtIso: new Date().toISOString(),
        hotspots: [],
        errorCode: `CLIENT_HTTP_${res.status}`,
      };
    }

    return (await res.json()) as FirmsApiResponse;
  } catch {
    return {
      firmsOk: false,
      cachedAtIso: new Date().toISOString(),
      hotspots: [],
      errorCode: "CLIENT_FETCH_FAILED",
    };
  } finally {
    clearTimeout(timer);
  }
}
