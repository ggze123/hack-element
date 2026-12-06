import { NextResponse } from "next/server";
import { fetchThailandFirms, type FirmsApiResponse } from "@/lib/server/firmsService";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(): Promise<NextResponse<FirmsApiResponse>> {
  const startedAt = Date.now();
  const result = await fetchThailandFirms(process.env.FIRMS_MAP_KEY);
  const latencyMs = Date.now() - startedAt;

  // Structured zero-PII log
  console.info(
    JSON.stringify({
      route: "/api/firms",
      firmsOk: result.firmsOk,
      upstream_status: result.upstreamStatus,
      upstream_latency_ms: latencyMs,
      hotspot_count: result.hotspots.length,
      errorCode: result.errorCode ?? null,
    })
  );

  const payload: FirmsApiResponse = {
    firmsOk: result.firmsOk,
    cachedAtIso: result.cachedAtIso,
    hotspots: result.hotspots,
    ...(result.errorCode ? { errorCode: result.errorCode } : {}),
  };

  // Strict Cache-Control guard: NEVER allow CDN caching of degraded/error responses
  const cacheControl = result.firmsOk
    ? "public, s-maxage=600, stale-while-revalidate=1800"
    : "no-store";

  return NextResponse.json(payload, {
    status: 200,
    headers: {
      "Cache-Control": cacheControl,
    },
  });
}
