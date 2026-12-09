import { NextResponse } from "next/server";
import {
  fetchThailandRegularWindGrid,
  type WindGridApiResponse,
} from "@/lib/server/windGridService";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(): Promise<NextResponse<WindGridApiResponse>> {
  const startedAt = Date.now();
  const result = await fetchThailandRegularWindGrid();
  const latencyMs = Date.now() - startedAt;

  console.info(
    JSON.stringify({
      route: "/api/wind-grid",
      ok: result.ok,
      upstream_status: result.upstreamStatus,
      upstream_latency_ms: latencyMs,
      node_count: result.grid ? result.grid.nLat * result.grid.nLon : 0,
    })
  );

  const payload: WindGridApiResponse = {
    ok: result.ok,
    source: result.source,
    observedAtIso: result.observedAtIso,
    grid: result.grid,
  };

  const cacheControl = result.ok
    ? "public, s-maxage=900, stale-while-revalidate=1800"
    : "no-store";

  return NextResponse.json(payload, {
    status: 200,
    headers: {
      "Cache-Control": cacheControl,
    },
  });
}
