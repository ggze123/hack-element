import { NextRequest, NextResponse } from "next/server";
import { isInsideThailandBbox } from "@/lib/geo";
import {
  reverseGeocodeServer,
  type ReverseGeocodeResponse,
} from "@/lib/server/geocodeService";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest): Promise<NextResponse<ReverseGeocodeResponse>> {
  const { searchParams } = new URL(req.url);
  const lat = Number(searchParams.get("lat"));
  const lng = Number(searchParams.get("lng"));

  if (!isInsideThailandBbox(lat, lng)) {
    return NextResponse.json(
      {
        ok: false,
        lat: Number.isFinite(lat) ? lat : 0,
        lng: Number.isFinite(lng) ? lng : 0,
        detailAddressTh: null,
        provider: "none",
        cacheHit: false,
      },
      {
        status: 400,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  const payload = await reverseGeocodeServer(lat, lng);
  const cacheControl =
    payload.ok && payload.detailAddressTh
      ? "public, s-maxage=86400, stale-while-revalidate=604800"
      : "public, s-maxage=60";

  return NextResponse.json(payload, {
    status: 200,
    headers: { "Cache-Control": cacheControl },
  });
}
