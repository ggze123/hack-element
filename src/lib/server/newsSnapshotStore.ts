import { get, put } from "@vercel/blob";
import type { NewsItem } from "@/data/fireNewsArchive";

/**
 * Persists the latest AI-enriched news list in a private Vercel Blob store,
 * written by the scheduled refresh job and read by /api/news.
 */

const SNAPSHOT_PATHNAME = "news/latest.json";

export interface NewsSnapshot {
  readonly version: 1;
  readonly fetchedAtIso: string;
  readonly items: readonly NewsItem[];
}

function isBlobConfigured(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim() || process.env.BLOB_STORE_ID?.trim());
}

function isNewsSnapshot(value: unknown): value is NewsSnapshot {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<NewsSnapshot>;
  return (
    v.version === 1 &&
    typeof v.fetchedAtIso === "string" &&
    !Number.isNaN(Date.parse(v.fetchedAtIso)) &&
    Array.isArray(v.items)
  );
}

export async function readNewsSnapshot(): Promise<NewsSnapshot | null> {
  if (!isBlobConfigured()) return null;
  try {
    const result = await get(SNAPSHOT_PATHNAME, { access: "private", useCache: false });
    if (!result || result.statusCode !== 200) return null;
    const text = await new Response(result.stream).text();
    const parsed: unknown = JSON.parse(text);
    return isNewsSnapshot(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function writeNewsSnapshot(snapshot: NewsSnapshot): Promise<boolean> {
  if (!isBlobConfigured()) return false;
  try {
    await put(SNAPSHOT_PATHNAME, JSON.stringify(snapshot), {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json",
    });
    return true;
  } catch {
    return false;
  }
}
