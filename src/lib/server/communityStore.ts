import { BlobNotFoundError, BlobPreconditionFailedError, get, put } from "@vercel/blob";
import type { NewsItem } from "@/data/fireNewsArchive";

/**
 * Posts sent in by the partner group's admins, kept in the same private Vercel Blob store
 * as the news snapshot. Without a Blob token (local dev) it falls back to memory.
 */

const PATHNAME = "community/posts.json";
const MAX_ITEMS = 60;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_CAS_RETRIES = 3;

const MAX_FAILED_AUTH_ATTEMPTS = 10;
const AUTH_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const MAX_AUTH_RATE_ENTRIES = 500;

interface AuthRateLimitEntry {
  fails: number;
  resetAtMs: number;
}

const failedCommunityAuthByIp = new Map<string, AuthRateLimitEntry>();

export function resetCommunityRateLimitForTest(): void {
  failedCommunityAuthByIp.clear();
}

export function isCommunityAuthRateLimited(ip: string, nowMs: number = Date.now()): boolean {
  const entry = failedCommunityAuthByIp.get(ip);
  if (!entry) return false;
  if (nowMs >= entry.resetAtMs) {
    failedCommunityAuthByIp.delete(ip);
    return false;
  }
  return entry.fails >= MAX_FAILED_AUTH_ATTEMPTS;
}

export function recordCommunityAuthFailure(ip: string, nowMs: number = Date.now()): void {
  const existing = failedCommunityAuthByIp.get(ip);
  if (existing && nowMs < existing.resetAtMs) {
    existing.fails += 1;
    failedCommunityAuthByIp.delete(ip);
    failedCommunityAuthByIp.set(ip, existing);
    return;
  }
  if (failedCommunityAuthByIp.size >= MAX_AUTH_RATE_ENTRIES) {
    const oldestKey = failedCommunityAuthByIp.keys().next().value;
    if (oldestKey !== undefined) failedCommunityAuthByIp.delete(oldestKey);
  }
  failedCommunityAuthByIp.set(ip, { fails: 1, resetAtMs: nowMs + AUTH_RATE_LIMIT_WINDOW_MS });
}

export function clearCommunityAuthFailures(ip: string): void {
  failedCommunityAuthByIp.delete(ip);
}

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

type ReadStateResult =
  | { readonly ok: true; readonly items: NewsItem[]; readonly etag: string | null }
  | { readonly ok: false };

async function readCommunityState(nowMs: number): Promise<ReadStateResult> {
  if (!isBlobConfigured()) {
    return { ok: true, items: prune(memoryItems, nowMs), etag: null };
  }
  try {
    const result = await get(PATHNAME, { access: "private", useCache: false });
    if (result === null) {
      return { ok: true, items: [], etag: null };
    }
    if (result.statusCode !== 200) {
      return { ok: false };
    }
    const parsed: unknown = JSON.parse(await new Response(result.stream).text());
    if (!isCommunityFile(parsed)) {
      return { ok: false };
    }
    return { ok: true, items: prune(parsed.items, nowMs), etag: result.blob.etag };
  } catch (err) {
    if (err instanceof BlobNotFoundError) {
      return { ok: true, items: [], etag: null };
    }
    return { ok: false };
  }
}

export async function readCommunityPostsResult(
  nowMs: number = Date.now()
): Promise<{ readonly ok: boolean; readonly items: NewsItem[] }> {
  const state = await readCommunityState(nowMs);
  return state.ok ? { ok: true, items: state.items } : { ok: false, items: [] };
}

export async function readCommunityPosts(nowMs: number = Date.now()): Promise<NewsItem[]> {
  const state = await readCommunityState(nowMs);
  return state.ok ? state.items : [];
}

async function writeCommunityState(
  items: readonly NewsItem[],
  expectedEtag: string | null
): Promise<"ok" | "conflict" | "error"> {
  if (!isBlobConfigured()) {
    memoryItems = [...items];
    return "ok";
  }
  try {
    const file: CommunityFile = { version: 1, items };
    const body = JSON.stringify(file);
    if (expectedEtag !== null) {
      await put(PATHNAME, body, {
        access: "private",
        addRandomSuffix: false,
        contentType: "application/json",
        ifMatch: expectedEtag,
      });
    } else {
      await put(PATHNAME, body, {
        access: "private",
        addRandomSuffix: false,
        allowOverwrite: false,
        contentType: "application/json",
      });
    }
    return "ok";
  } catch (err) {
    if (
      err instanceof BlobPreconditionFailedError ||
      (expectedEtag === null &&
        err instanceof Error &&
        /already exists|precondition/i.test(err.message))
    ) {
      return "conflict";
    }
    return "error";
  }
}

export async function addCommunityPost(item: NewsItem, nowMs: number = Date.now()): Promise<boolean> {
  for (let attempt = 0; attempt < MAX_CAS_RETRIES; attempt += 1) {
    const state = await readCommunityState(nowMs);
    if (!state.ok) return false;
    const next = prune([item, ...state.items.filter((i) => i.id !== item.id)], nowMs);
    const written = await writeCommunityState(next, state.etag);
    if (written === "ok") return true;
    if (written === "error") return false;
  }
  return false;
}

export async function removeCommunityPost(id: string, nowMs: number = Date.now()): Promise<boolean | "not_found"> {
  for (let attempt = 0; attempt < MAX_CAS_RETRIES; attempt += 1) {
    const state = await readCommunityState(nowMs);
    if (!state.ok) return false;
    const next = state.items.filter((i) => i.id !== id);
    if (next.length === state.items.length) return "not_found";
    const written = await writeCommunityState(next, state.etag);
    if (written === "ok") return true;
    if (written === "error") return false;
  }
  return false;
}
