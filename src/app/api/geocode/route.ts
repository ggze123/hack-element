import { NextRequest, NextResponse } from "next/server";
import { isInsideThailandBbox } from "@/lib/geo";
import {
  resolveShortMapsUrlServer,
  searchSoiServer,
  type GeocodeSearchResponse,
  type ShortUrlResolveResponse,
} from "@/lib/server/geocodeService";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  req: NextRequest
): Promise<NextResponse<GeocodeSearchResponse | ShortUrlResolveResponse>> {
  const { searchParams } = new URL(req.url);
  const shortUrlParam = searchParams.get("url")?.trim();

  if (shortUrlParam) {
    const resolved = await resolveShortMapsUrlServer(shortUrlParam);
    if (!resolved.ok) {
      const status = resolved.errorCode === "DISALLOWED_URL" ? 400 : 200;
      return NextResponse.json(resolved, {
        status,
        headers: { "Cache-Control": "no-store" },
      });
    }
    return NextResponse.json(resolved, {
      status: 200,
      headers: {
        "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
      },
    });
  }

  const queryParam = searchParams.get("q")?.trim() ?? "";
  if (queryParam.length < 2) {
    return NextResponse.json(
      {
        ok: false,
        query: queryParam,
        provider: "none",
        cacheHit: false,
        results: [],
        errorCode: "QUERY_TOO_SHORT",
      },
      {
        status: 400,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  const nearLatParam = searchParams.get("nearLat");
  const nearLngParam = searchParams.get("nearLng");
  const nearLat = nearLatParam !== null ? Number(nearLatParam) : Number.NaN;
  const nearLng = nearLngParam !== null ? Number(nearLngParam) : Number.NaN;
  const near = isInsideThailandBbox(nearLat, nearLng)
    ? { lat: Math.round(nearLat * 10) / 10, lng: Math.round(nearLng * 10) / 10 }
    : undefined;

  const payload = await searchSoiServer(queryParam, near ? { near } : undefined);
  const cacheControl = payload.ok
    ? "public, s-maxage=86400, stale-while-revalidate=604800"
    : "no-store";

  return NextResponse.json(payload, {
    status: 200,
    headers: { "Cache-Control": cacheControl },
  });
}
