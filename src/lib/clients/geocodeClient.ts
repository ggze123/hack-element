import type {
  GeocodeSearchResponse,
  ReverseGeocodeResponse,
  ShortUrlResolveResponse,
  SoiSearchCandidate,
} from "@/lib/server/geocodeService";

export type { SoiSearchCandidate };

export async function searchSoiPlaces(
  query: string,
  signal?: AbortSignal,
  near?: { lat: number; lng: number }
): Promise<{ ok: boolean; results: readonly SoiSearchCandidate[]; errorCode?: string }> {
  const trimmed = query.trim();
  if (trimmed.length < 2) {
    return { ok: false, results: [], errorCode: "QUERY_TOO_SHORT" };
  }

  try {
    const params = new URLSearchParams({ q: trimmed });
    if (near && Number.isFinite(near.lat) && Number.isFinite(near.lng)) {
      params.set("nearLat", (Math.round(near.lat * 10) / 10).toFixed(1));
      params.set("nearLng", (Math.round(near.lng * 10) / 10).toFixed(1));
    }
    const res = await fetch(`/api/geocode?${params.toString()}`, {
      method: "GET",
      signal,
    });
    if (!res.ok) {
      return { ok: false, results: [], errorCode: `HTTP_${res.status}` };
    }
    const json = (await res.json()) as GeocodeSearchResponse;
    return {
      ok: Boolean(json.ok),
      results: Array.isArray(json.results) ? json.results : [],
      errorCode: json.errorCode,
    };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw err;
    }
    return { ok: false, results: [], errorCode: "NETWORK_ERROR" };
  }
}

export async function resolveShortMapsUrl(
  shortUrl: string,
  signal?: AbortSignal
): Promise<ShortUrlResolveResponse> {
  try {
    const res = await fetch(`/api/geocode?url=${encodeURIComponent(shortUrl)}`, {
      method: "GET",
      signal,
    });
    if (!res.ok) {
      return { ok: false, errorCode: `HTTP_${res.status}` };
    }
    return (await res.json()) as ShortUrlResolveResponse;
  } catch {
    return { ok: false, errorCode: "NETWORK_ERROR" };
  }
}

export async function reverseGeocodePoint(
  lat: number,
  lng: number,
  signal?: AbortSignal
): Promise<string | null> {
  try {
    const roundedLat = (Math.round(lat * 1e4) / 1e4).toFixed(4);
    const roundedLng = (Math.round(lng * 1e4) / 1e4).toFixed(4);
    const res = await fetch(`/api/reverse?lat=${roundedLat}&lng=${roundedLng}`, {
      method: "GET",
      signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as ReverseGeocodeResponse;
    return json.ok && typeof json.detailAddressTh === "string" && json.detailAddressTh.trim()
      ? json.detailAddressTh.trim()
      : null;
  } catch {
    return null;
  }
}
