import type { NewsItem } from "@/data/fireNewsArchive";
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

/** News the partner volunteer group posted through /submit. Empty on any failure. */
export async function fetchCommunityNews(): Promise<readonly NewsItem[]> {
  try {
    const res = await fetch("/api/community", { method: "GET" });
    if (!res.ok) return [];
    const json = (await res.json()) as { items?: unknown };
    if (!Array.isArray(json.items)) return [];
    return (json.items as NewsItem[])
      .filter((i) => i && typeof i.id === "string" && typeof i.titleTh === "string" && i.community === true)
      .map((i) => {
        if (!Array.isArray(i.imageUrls)) return i;
        const safeUrls = i.imageUrls
          .filter((u): u is string => typeof u === "string" && u.startsWith("https://"))
          .slice(0, 3);
        return safeUrls.length > 0 ? { ...i, imageUrls: safeUrls } : { ...i, imageUrls: undefined };
      });
  } catch {
    return [];
  }
}
