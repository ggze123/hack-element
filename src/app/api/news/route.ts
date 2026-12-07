import { NextResponse } from "next/server";
import { fetchLiveFireNewsServer, type NewsApiResponse } from "@/lib/server/newsService";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(): Promise<NextResponse<NewsApiResponse>> {
  const payload = await fetchLiveFireNewsServer();
  const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY?.trim());
  const cacheControl = !payload.newsOk
    ? "no-store"
    : hasGeminiKey && payload.aiMode !== "gemini"
      ? "public, s-maxage=30, stale-while-revalidate=60"
      : "public, s-maxage=900, stale-while-revalidate=1800";

  return NextResponse.json(payload, {
    status: 200,
    headers: {
      "Cache-Control": cacheControl,
    },
  });
}
