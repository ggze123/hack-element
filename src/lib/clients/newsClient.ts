import type { NewsApiResponse } from "@/lib/server/newsService";

export async function fetchLiveFireNews(): Promise<NewsApiResponse> {
  try {
    const res = await fetch("/api/news", { method: "GET" });
    if (!res.ok) {
      return {
        newsOk: false,
        fetchedAtIso: new Date().toISOString(),
        items: [],
        errorCode: `HTTP_${res.status}`,
      };
    }
    const json = (await res.json()) as Partial<NewsApiResponse>;
    return {
      newsOk: Boolean(json.newsOk),
      fetchedAtIso: typeof json.fetchedAtIso === "string" ? json.fetchedAtIso : new Date().toISOString(),
      items: Array.isArray(json.items) ? json.items : [],
      ...(json.aiMode === "gemini" ||
      json.aiMode === "gemini_cached" ||
      json.aiMode === "rss_only"
        ? { aiMode: json.aiMode }
        : {}),
      ...(typeof json.errorCode === "string" ? { errorCode: json.errorCode } : {}),
    };
  } catch {
    return {
      newsOk: false,
      fetchedAtIso: new Date().toISOString(),
      items: [],
      errorCode: "CLIENT_FETCH_FAILED",
    };
  }
}
