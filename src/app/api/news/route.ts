import { NextResponse } from "next/server";
import { fetchLiveFireNewsServer, type NewsApiResponse } from "@/lib/server/newsService";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(): Promise<NextResponse<NewsApiResponse>> {
  const payload = await fetchLiveFireNewsServer();
  const cacheControl = payload.newsOk
    ? "public, s-maxage=900, stale-while-revalidate=1800"
    : "no-store";

  return NextResponse.json(payload, {
    status: 200,
    headers: {
      "Cache-Control": cacheControl,
    },
  });
}
