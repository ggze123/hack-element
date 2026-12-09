import { NextRequest, NextResponse } from "next/server";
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

  const payload = await searchSoiServer(queryParam);
  const cacheControl = payload.ok
    ? "public, s-maxage=86400, stale-while-revalidate=604800"
    : "no-store";

  return NextResponse.json(payload, {
    status: 200,
    headers: { "Cache-Control": cacheControl },
  });
}
