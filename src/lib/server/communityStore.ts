import { get, put } from "@vercel/blob";
import type { NewsItem } from "@/data/fireNewsArchive";

/**
 * Posts sent in by the partner group's admins, kept in the same private Vercel Blob store
 * as the news snapshot. Without a Blob token (local dev) it falls back to memory.
 */

const PATHNAME = "community/posts.json";
const MAX_ITEMS = 60;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

interface CommunityFile {
  readonly version: 1;
  readonly items: readonly NewsItem[];
}

let memoryItems: NewsItem[] = [];

function isBlobConfigured(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim() || process.env.BLOB_STORE_ID?.trim());
}

function isCommunityFile(value: unknown): value is CommunityFile {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<CommunityFile>;
  return v.version === 1 && Array.isArray(v.items);
}

function prune(items: readonly NewsItem[], nowMs: number): NewsItem[] {
  return [...items]
    .filter((item) => nowMs - item.sortTimestampMs <= MAX_AGE_MS)
    .sort((a, b) => b.sortTimestampMs - a.sortTimestampMs)
    .slice(0, MAX_ITEMS);
}

export async function readCommunityPosts(nowMs: number = Date.now()): Promise<NewsItem[]> {
  if (!isBlobConfigured()) return prune(memoryItems, nowMs);
  try {
    const result = await get(PATHNAME, { access: "private", useCache: false });
    if (!result || result.statusCode !== 200) return [];
    const parsed: unknown = JSON.parse(await new Response(result.stream).text());
    return isCommunityFile(parsed) ? prune(parsed.items, nowMs) : [];
  } catch {
    return [];
  }
}

async function writeCommunityPosts(items: readonly NewsItem[]): Promise<boolean> {
  if (!isBlobConfigured()) {
    memoryItems = [...items];
    return true;
  }
  try {
    const file: CommunityFile = { version: 1, items };
    await put(PATHNAME, JSON.stringify(file), {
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

export async function addCommunityPost(item: NewsItem, nowMs: number = Date.now()): Promise<boolean> {
  const current = await readCommunityPosts(nowMs);
  return writeCommunityPosts(prune([item, ...current.filter((i) => i.id !== item.id)], nowMs));
}

export async function removeCommunityPost(id: string, nowMs: number = Date.now()): Promise<boolean | "not_found"> {
  const current = await readCommunityPosts(nowMs);
  const next = current.filter((i) => i.id !== id);
  if (next.length === current.length) return "not_found";
  return writeCommunityPosts(next);
}
