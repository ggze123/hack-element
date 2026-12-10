import { createHash } from "node:crypto";
import type { NewsCategory, NewsItem } from "@/data/fireNewsArchive";
import type { FireType } from "@/data/playbooks";
import {
  COMMUNITY_GROUP,
  COMMUNITY_MAX_IMAGES,
  type CommunityImageRef,
} from "@/lib/community/communityPost";
import { deleteCommunityImages } from "@/lib/server/communityImageStore";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/server/supabaseAdmin";

const TABLE_NAME = "community_posts";
const LOCKOUT_TABLE = "community_auth_lockouts";
const MAX_ITEMS = 60;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export const MAX_FAILED_AUTH_ATTEMPTS = 3;
export const AUTH_LOCKOUT_MS = 15 * 60 * 1000;
const MAX_AUTH_RATE_ENTRIES = 500;

interface AuthRateLimitEntry {
  fails: number;
  lockedUntilMs: number | null;
  resetAtMs: number;
}

export interface CommunityAuthLockoutState {
  readonly locked: boolean;
  readonly fails: number;
  readonly remainingAttempts: number;
  readonly lockedUntilMs: number | null;
  readonly retryAfterSec: number;
}

const failedCommunityAuthByIp = new Map<string, AuthRateLimitEntry>();

function hashLockoutIp(ip: string): string {
  return createHash("sha256").update(`community-auth:${ip}`, "utf8").digest("hex");
}

function isLockoutEntryExpired(entry: AuthRateLimitEntry, nowMs: number): boolean {
  if (entry.lockedUntilMs !== null) {
    return nowMs >= entry.lockedUntilMs;
  }
  return nowMs >= entry.resetAtMs;
}

function buildLockoutState(
  entry: AuthRateLimitEntry | null,
  nowMs: number
): CommunityAuthLockoutState {
  if (!entry || isLockoutEntryExpired(entry, nowMs)) {
    return {
      locked: false,
      fails: 0,
      remainingAttempts: MAX_FAILED_AUTH_ATTEMPTS,
      lockedUntilMs: null,
      retryAfterSec: 0,
    };
  }
  if (entry.lockedUntilMs !== null && nowMs < entry.lockedUntilMs) {
    return {
      locked: true,
      fails: entry.fails,
      remainingAttempts: 0,
      lockedUntilMs: entry.lockedUntilMs,
      retryAfterSec: Math.max(1, Math.ceil((entry.lockedUntilMs - nowMs) / 1000)),
    };
  }
  return {
    locked: false,
    fails: entry.fails,
    remainingAttempts: Math.max(0, MAX_FAILED_AUTH_ATTEMPTS - entry.fails),
    lockedUntilMs: null,
    retryAfterSec: 0,
  };
}

function setMemoryLockoutEntry(ipHash: string, entry: AuthRateLimitEntry): void {
  failedCommunityAuthByIp.delete(ipHash);
  if (failedCommunityAuthByIp.size >= MAX_AUTH_RATE_ENTRIES) {
    const oldestKey = failedCommunityAuthByIp.keys().next().value;
    if (oldestKey !== undefined) failedCommunityAuthByIp.delete(oldestKey);
  }
  failedCommunityAuthByIp.set(ipHash, entry);
}

export function resetCommunityRateLimitForTest(): void {
  failedCommunityAuthByIp.clear();
}

export function isCommunityAuthRateLimited(ip: string, nowMs: number = Date.now()): boolean {
  const ipHash = hashLockoutIp(ip);
  const entry = failedCommunityAuthByIp.get(ipHash) ?? null;
  const state = buildLockoutState(entry, nowMs);
  if (!state.locked && state.fails === 0) {
    failedCommunityAuthByIp.delete(ipHash);
  }
  return state.locked;
}

export function recordCommunityAuthFailure(ip: string, nowMs: number = Date.now()): void {
  const ipHash = hashLockoutIp(ip);
  const existing = failedCommunityAuthByIp.get(ipHash) ?? null;
  const active = existing && !isLockoutEntryExpired(existing, nowMs) ? existing : null;
  const nextFails = (active?.fails ?? 0) + 1;
  const lockedUntilMs =
    nextFails >= MAX_FAILED_AUTH_ATTEMPTS ? nowMs + AUTH_LOCKOUT_MS : active?.lockedUntilMs ?? null;
  const resetAtMs =
    lockedUntilMs ?? active?.resetAtMs ?? nowMs + AUTH_LOCKOUT_MS;
  setMemoryLockoutEntry(ipHash, { fails: nextFails, lockedUntilMs, resetAtMs });
}

export function clearCommunityAuthFailures(ip: string): void {
  failedCommunityAuthByIp.delete(hashLockoutIp(ip));
}

async function readStoredLockoutEntry(
  ipHash: string,
  nowMs: number
): Promise<AuthRateLimitEntry | null> {
  if (!isSupabaseConfigured()) {
    const mem = failedCommunityAuthByIp.get(ipHash) ?? null;
    if (mem && isLockoutEntryExpired(mem, nowMs)) {
      failedCommunityAuthByIp.delete(ipHash);
      return null;
    }
    return mem;
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return failedCommunityAuthByIp.get(ipHash) ?? null;
  }
  try {
    const { data, error } = await supabase
      .from(LOCKOUT_TABLE)
      .select("fails, locked_until_ms, window_reset_at_ms")
      .eq("ip_hash", ipHash)
      .maybeSingle();
    if (error) {
      return failedCommunityAuthByIp.get(ipHash) ?? null;
    }
    if (!data) {
      failedCommunityAuthByIp.delete(ipHash);
      return null;
    }
    const row = data as {
      fails?: unknown;
      locked_until_ms?: unknown;
      window_reset_at_ms?: unknown;
    };
    const entry: AuthRateLimitEntry = {
      fails: Number(row.fails) || 0,
      lockedUntilMs:
        row.locked_until_ms !== null && row.locked_until_ms !== undefined
          ? Number(row.locked_until_ms)
          : null,
      resetAtMs: Number(row.window_reset_at_ms) || 0,
    };
    if (isLockoutEntryExpired(entry, nowMs)) {
      failedCommunityAuthByIp.delete(ipHash);
      await supabase.from(LOCKOUT_TABLE).delete().eq("ip_hash", ipHash);
      return null;
    }
    setMemoryLockoutEntry(ipHash, entry);
    return entry;
  } catch {
    return failedCommunityAuthByIp.get(ipHash) ?? null;
  }
}

export async function getCommunityAuthLockout(
  ip: string,
  nowMs: number = Date.now()
): Promise<CommunityAuthLockoutState> {
  const entry = await readStoredLockoutEntry(hashLockoutIp(ip), nowMs);
  return buildLockoutState(entry, nowMs);
}

export async function recordCommunityAuthFailurePersistent(
  ip: string,
  nowMs: number = Date.now()
): Promise<CommunityAuthLockoutState> {
  const ipHash = hashLockoutIp(ip);
  const active = await readStoredLockoutEntry(ipHash, nowMs);
  if (active && active.lockedUntilMs !== null && nowMs < active.lockedUntilMs) {
    return buildLockoutState(active, nowMs);
  }
  const nextFails = (active?.fails ?? 0) + 1;
  const lockedUntilMs = nextFails >= MAX_FAILED_AUTH_ATTEMPTS ? nowMs + AUTH_LOCKOUT_MS : null;
  const resetAtMs = lockedUntilMs ?? active?.resetAtMs ?? nowMs + AUTH_LOCKOUT_MS;
  const nextEntry: AuthRateLimitEntry = {
    fails: nextFails,
    lockedUntilMs,
    resetAtMs,
  };
  setMemoryLockoutEntry(ipHash, nextEntry);

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      try {
        await supabase.from(LOCKOUT_TABLE).upsert(
          {
            ip_hash: ipHash,
            fails: nextFails,
            locked_until_ms: lockedUntilMs,
            window_reset_at_ms: resetAtMs,
            updated_at: new Date(nowMs).toISOString(),
          },
          { onConflict: "ip_hash" }
        );
      } catch {
        // Keep in-memory entry active if database write fails transiently.
      }
    }
  }
  return buildLockoutState(nextEntry, nowMs);
}

export async function clearCommunityAuthFailuresPersistent(ip: string): Promise<void> {
  const ipHash = hashLockoutIp(ip);
  failedCommunityAuthByIp.delete(ipHash);
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      try {
        await supabase.from(LOCKOUT_TABLE).delete().eq("ip_hash", ipHash);
      } catch {
        // Best-effort cleanup.
      }
    }
  }
}

export type CommunitySourceKind = "manual" | "apify" | "facebook_webhook";
export type CommunityStatus = "pending" | "approved" | "rejected";

export interface CommunityDraft {
  readonly id: string;
  readonly externalId: string | null;
  readonly sourceKind: CommunitySourceKind;
  readonly draftText: string;
  readonly titleTh: string;
  readonly summaryTh: string;
  readonly placeLabelTh: string;
  readonly geoCode: string | null;
  readonly category: NewsCategory;
  readonly fireType: FireType;
  readonly sourceUrl: string | null;
  readonly displayDateTh: string;
  readonly yearBe: number;
  readonly sortTimestampMs: number;
  readonly images: readonly CommunityImageRef[];
  readonly aiEnriched: boolean;
  readonly complianceFlagged: boolean;
  readonly flagReasonTh: string | null;
}

export interface AdminCommunityPost {
  readonly item: NewsItem;
  readonly sourceKind: CommunitySourceKind;
  readonly images: readonly CommunityImageRef[];
}

export interface NewPendingDraft {
  readonly id: string;
  readonly externalId: string;
  readonly sourceKind: CommunitySourceKind;
  readonly category: NewsCategory;
  readonly fireType: FireType;
  readonly titleTh: string;
  readonly summaryTh: string;
  readonly detailParagraphsTh: readonly string[];
  readonly safetyLessonTh: string;
  readonly displayDateTh: string;
  readonly yearBe: number;
  readonly sortTimestampMs: number;
  readonly placeLabelTh: string;
  readonly geoCode: string | null;
  readonly sourceNameTh: string;
  readonly sourceUrl: string | null;
  readonly images: readonly CommunityImageRef[];
  readonly draftText: string;
  readonly aiEnriched: boolean;
  readonly complianceFlagged: boolean;
  readonly flagReasonTh: string | null;
}

interface CommunityPostRow {
  id: string;
  external_id: string | null;
  status: CommunityStatus;
  source_kind: CommunitySourceKind;
  era: "live" | "archive";
  category: NewsCategory;
  fire_type: FireType;
  title_th: string;
  summary_th: string;
  detail_paragraphs_th: unknown;
  safety_lesson_th: string;
  display_date_th: string;
  year_be: number;
  sort_timestamp_ms: number | string;
  place_label_th: string;
  geo_code: string | null;
  source_name_th: string;
  source_url: string | null;
  images: unknown;
  draft_text: string | null;
  ai_enriched: boolean | null;
  compliance_flagged: boolean | null;
  flag_reason_th: string | null;
  updated_at?: string;
}

const memoryRows = new Map<string, CommunityPostRow>();

export function resetCommunityStoreForTest(): void {
  memoryRows.clear();
}

function parseImagesColumn(raw: unknown): CommunityImageRef[] {
  if (!Array.isArray(raw)) return [];
  const out: CommunityImageRef[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as { url?: unknown; path?: unknown };
    if (typeof obj.url === "string" && typeof obj.path === "string" && obj.url.startsWith("https://")) {
      out.push({ url: obj.url, path: obj.path });
    }
    if (out.length >= COMMUNITY_MAX_IMAGES) break;
  }
  return out;
}

function parseParagraphsColumn(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((p): p is string => typeof p === "string");
}

function rowToNewsItem(row: CommunityPostRow): NewsItem {
  const images = parseImagesColumn(row.images);
  const sortTimestampMs = Number(row.sort_timestamp_ms);
  return {
    id: row.id,
    era: row.era === "archive" ? "archive" : "live",
    category: row.category === "dust" ? "dust" : "fire",
    fireType: row.fire_type,
    titleTh: row.title_th,
    summaryTh: row.summary_th,
    detailParagraphsTh: parseParagraphsColumn(row.detail_paragraphs_th),
    safetyLessonTh: row.safety_lesson_th,
    displayDateTh: row.display_date_th,
    yearBe: Number(row.year_be),
    sortTimestampMs: Number.isFinite(sortTimestampMs) ? sortTimestampMs : 0,
    placeLabelTh: row.place_label_th,
    geoCode: row.geo_code ?? null,
    sourceNameTh: row.source_name_th || COMMUNITY_GROUP.nameTh,
    sourceUrl: row.source_url ?? null,
    community: true,
    ...(row.ai_enriched ? { aiEnriched: true } : {}),
    ...(images.length > 0 ? { imageUrls: images.map((img) => img.url) } : {}),
  };
}

function rowToDraft(row: CommunityPostRow): CommunityDraft {
  const sortTimestampMs = Number(row.sort_timestamp_ms);
  const paragraphs = parseParagraphsColumn(row.detail_paragraphs_th);
  return {
    id: row.id,
    externalId: row.external_id ?? null,
    sourceKind: row.source_kind,
    draftText: row.draft_text ?? paragraphs.join("\n\n") ?? row.summary_th,
    titleTh: row.title_th,
    summaryTh: row.summary_th,
    placeLabelTh: row.place_label_th,
    geoCode: row.geo_code ?? null,
    category: row.category === "dust" ? "dust" : "fire",
    fireType: row.fire_type,
    sourceUrl: row.source_url ?? null,
    displayDateTh: row.display_date_th,
    yearBe: Number(row.year_be),
    sortTimestampMs: Number.isFinite(sortTimestampMs) ? sortTimestampMs : 0,
    images: parseImagesColumn(row.images),
    aiEnriched: Boolean(row.ai_enriched),
    complianceFlagged: Boolean(row.compliance_flagged),
    flagReasonTh: row.flag_reason_th ?? null,
  };
}

function itemToRow(
  item: NewsItem,
  status: CommunityStatus,
  sourceKind: CommunitySourceKind,
  externalId: string | null,
  images: readonly CommunityImageRef[],
  nowMs: number
): CommunityPostRow {
  return {
    id: item.id,
    external_id: externalId,
    status,
    source_kind: sourceKind,
    era: item.era,
    category: item.category,
    fire_type: item.fireType,
    title_th: item.titleTh,
    summary_th: item.summaryTh,
    detail_paragraphs_th: [...item.detailParagraphsTh],
    safety_lesson_th: item.safetyLessonTh,
    display_date_th: item.displayDateTh,
    year_be: item.yearBe,
    sort_timestamp_ms: item.sortTimestampMs,
    place_label_th: item.placeLabelTh,
    geo_code: item.geoCode,
    source_name_th: item.sourceNameTh,
    source_url: item.sourceUrl,
    images: [...images],
    draft_text: null,
    ai_enriched: Boolean(item.aiEnriched),
    compliance_flagged: false,
    flag_reason_th: null,
    updated_at: new Date(nowMs).toISOString(),
  };
}

export async function readCommunityPostsResult(
  nowMs: number = Date.now()
): Promise<{ readonly ok: boolean; readonly items: NewsItem[] }> {
  const cutoffMs = nowMs - MAX_AGE_MS;
  if (!isSupabaseConfigured()) {
    const items = [...memoryRows.values()]
      .filter((row) => row.status === "approved" && Number(row.sort_timestamp_ms) >= cutoffMs)
      .sort((a, b) => Number(b.sort_timestamp_ms) - Number(a.sort_timestamp_ms))
      .slice(0, MAX_ITEMS)
      .map(rowToNewsItem);
    return { ok: true, items };
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, items: [] };
  try {
    const { data, error } = await supabase
      .from(TABLE_NAME)
      .select("*")
      .eq("status", "approved")
      .gte("sort_timestamp_ms", cutoffMs)
      .order("sort_timestamp_ms", { ascending: false })
      .limit(MAX_ITEMS);
    if (error || !Array.isArray(data)) {
      return { ok: false, items: [] };
    }
    return {
      ok: true,
      items: (data as CommunityPostRow[]).map(rowToNewsItem),
    };
  } catch {
    return { ok: false, items: [] };
  }
}

export async function readCommunityPosts(nowMs: number = Date.now()): Promise<NewsItem[]> {
  const res = await readCommunityPostsResult(nowMs);
  return res.ok ? res.items : [];
}

export async function addCommunityPost(
  item: NewsItem,
  nowMs: number = Date.now(),
  meta?: {
    sourceKind?: CommunitySourceKind;
    externalId?: string | null;
    images?: readonly CommunityImageRef[];
  }
): Promise<boolean> {
  const sourceKind =
    meta?.sourceKind ?? (item.id.startsWith("community-fb-") ? "facebook_webhook" : "manual");
  const externalId =
    meta?.externalId ??
    (sourceKind === "facebook_webhook" ? `fb:${item.id.replace(/^community-fb-/, "")}` : null);
  const images = meta?.images ?? [];
  const row = itemToRow(item, "approved", sourceKind, externalId, images, nowMs);

  if (!isSupabaseConfigured()) {
    memoryRows.set(row.id, row);
    return true;
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  try {
    const { error } = await supabase.from(TABLE_NAME).upsert(row, { onConflict: "id" });
    return !error;
  } catch {
    return false;
  }
}

export async function removeCommunityPost(
  id: string,
  // Retained for backward compatibility with callers passing a reference timestamp.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _nowMs?: number
): Promise<boolean | "not_found"> {
  if (!isSupabaseConfigured()) {
    const existing = memoryRows.get(id);
    if (!existing) return "not_found";
    memoryRows.delete(id);
    const paths = parseImagesColumn(existing.images).map((img) => img.path);
    await deleteCommunityImages(paths);
    return true;
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  try {
    const { data, error: readErr } = await supabase
      .from(TABLE_NAME)
      .select("id, images")
      .eq("id", id)
      .maybeSingle();
    if (readErr) return false;
    if (!data) return "not_found";

    const { error: delErr } = await supabase.from(TABLE_NAME).delete().eq("id", id);
    if (delErr) return false;

    const paths = parseImagesColumn((data as { images?: unknown }).images).map((img) => img.path);
    await deleteCommunityImages(paths);
    return true;
  } catch {
    return false;
  }
}

export async function readAdminCommunityState(nowMs: number = Date.now()): Promise<{
  readonly ok: boolean;
  readonly pending: CommunityDraft[];
  readonly approved: AdminCommunityPost[];
}> {
  const cutoffMs = nowMs - MAX_AGE_MS;
  if (!isSupabaseConfigured()) {
    const all = [...memoryRows.values()];
    const pending = all
      .filter((r) => r.status === "pending")
      .sort((a, b) => Number(b.sort_timestamp_ms) - Number(a.sort_timestamp_ms))
      .map(rowToDraft);
    const approved = all
      .filter((r) => r.status === "approved" && Number(r.sort_timestamp_ms) >= cutoffMs)
      .sort((a, b) => Number(b.sort_timestamp_ms) - Number(a.sort_timestamp_ms))
      .slice(0, MAX_ITEMS)
      .map((r) => ({
        item: rowToNewsItem(r),
        sourceKind: r.source_kind,
        images: parseImagesColumn(r.images),
      }));
    return { ok: true, pending, approved };
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, pending: [], approved: [] };

  try {
    const [pendingRes, approvedRes] = await Promise.all([
      supabase
        .from(TABLE_NAME)
        .select("*")
        .eq("status", "pending")
        .order("sort_timestamp_ms", { ascending: false })
        .limit(MAX_ITEMS),
      supabase
        .from(TABLE_NAME)
        .select("*")
        .eq("status", "approved")
        .gte("sort_timestamp_ms", cutoffMs)
        .order("sort_timestamp_ms", { ascending: false })
        .limit(MAX_ITEMS),
    ]);

    if (pendingRes.error || approvedRes.error) {
      return { ok: false, pending: [], approved: [] };
    }

    return {
      ok: true,
      pending: ((pendingRes.data ?? []) as CommunityPostRow[]).map(rowToDraft),
      approved: ((approvedRes.data ?? []) as CommunityPostRow[]).map((r) => ({
        item: rowToNewsItem(r),
        sourceKind: r.source_kind,
        images: parseImagesColumn(r.images),
      })),
    };
  } catch {
    return { ok: false, pending: [], approved: [] };
  }
}

export async function readCommunityDraftById(id: string): Promise<CommunityDraft | null> {
  if (!isSupabaseConfigured()) {
    const row = memoryRows.get(id);
    if (!row || row.status !== "pending") return null;
    return rowToDraft(row);
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from(TABLE_NAME)
      .select("*")
      .eq("id", id)
      .eq("status", "pending")
      .maybeSingle();
    if (error || !data) return null;
    return rowToDraft(data as CommunityPostRow);
  } catch {
    return null;
  }
}

export async function findExistingExternalIds(
  externalIds: readonly string[]
): Promise<Set<string> | null> {
  const uniqueIds = [...new Set(externalIds.filter(Boolean))];
  if (uniqueIds.length === 0) return new Set();

  if (!isSupabaseConfigured()) {
    const found = new Set<string>();
    const wanted = new Set(uniqueIds);
    for (const row of memoryRows.values()) {
      if (row.external_id && wanted.has(row.external_id)) {
        found.add(row.external_id);
      }
    }
    return found;
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from(TABLE_NAME)
      .select("external_id")
      .in("external_id", uniqueIds);
    if (error || !Array.isArray(data)) return null;
    const found = new Set<string>();
    for (const row of data as Array<{ external_id?: unknown }>) {
      if (typeof row.external_id === "string") found.add(row.external_id);
    }
    return found;
  } catch {
    return null;
  }
}

export async function insertPendingDrafts(
  drafts: readonly NewPendingDraft[],
  nowMs: number = Date.now()
): Promise<number | null> {
  if (drafts.length === 0) return 0;

  const isoNow = new Date(nowMs).toISOString();
  const rows: CommunityPostRow[] = drafts.map((d) => ({
    id: d.id,
    external_id: d.externalId,
    status: "pending",
    source_kind: d.sourceKind,
    era: "live",
    category: d.category,
    fire_type: d.fireType,
    title_th: d.titleTh,
    summary_th: d.summaryTh,
    detail_paragraphs_th: [...d.detailParagraphsTh],
    safety_lesson_th: d.safetyLessonTh,
    display_date_th: d.displayDateTh,
    year_be: d.yearBe,
    sort_timestamp_ms: d.sortTimestampMs,
    place_label_th: d.placeLabelTh,
    geo_code: d.geoCode,
    source_name_th: d.sourceNameTh,
    source_url: d.sourceUrl,
    images: [...d.images],
    draft_text: d.draftText,
    ai_enriched: d.aiEnriched,
    compliance_flagged: d.complianceFlagged,
    flag_reason_th: d.flagReasonTh,
    updated_at: isoNow,
  }));

  if (!isSupabaseConfigured()) {
    const existingExternal = new Set<string>();
    for (const r of memoryRows.values()) {
      if (r.external_id) existingExternal.add(r.external_id);
    }
    let inserted = 0;
    for (const row of rows) {
      if (row.external_id && existingExternal.has(row.external_id)) continue;
      if (memoryRows.has(row.id)) continue;
      if (row.external_id) existingExternal.add(row.external_id);
      memoryRows.set(row.id, row);
      inserted += 1;
    }
    return inserted;
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from(TABLE_NAME)
      .upsert(rows, { onConflict: "external_id", ignoreDuplicates: true })
      .select("id");
    if (error || !Array.isArray(data)) return null;
    return data.length;
  } catch {
    return null;
  }
}

export async function approveCommunityDraft(
  id: string,
  item: NewsItem,
  images: readonly CommunityImageRef[],
  nowMs: number = Date.now()
): Promise<"ok" | "not_found" | "error"> {
  const nextPaths = new Set(images.map((img) => img.path));
  const isoNow = new Date(nowMs).toISOString();

  if (!isSupabaseConfigured()) {
    const existing = memoryRows.get(id);
    if (!existing || existing.status !== "pending") return "not_found";
    const removedPaths = parseImagesColumn(existing.images)
      .map((img) => img.path)
      .filter((p) => !nextPaths.has(p));
    memoryRows.set(id, {
      ...existing,
      status: "approved",
      category: item.category,
      fire_type: item.fireType,
      title_th: item.titleTh,
      summary_th: item.summaryTh,
      detail_paragraphs_th: [...item.detailParagraphsTh],
      safety_lesson_th: item.safetyLessonTh,
      display_date_th: item.displayDateTh,
      year_be: item.yearBe,
      sort_timestamp_ms: item.sortTimestampMs,
      place_label_th: item.placeLabelTh,
      geo_code: item.geoCode,
      source_name_th: item.sourceNameTh,
      source_url: item.sourceUrl,
      images: [...images],
      draft_text: null,
      ai_enriched: Boolean(item.aiEnriched),
      compliance_flagged: false,
      flag_reason_th: null,
      updated_at: isoNow,
    });
    await deleteCommunityImages(removedPaths);
    return "ok";
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) return "error";
  try {
    const { data, error: readErr } = await supabase
      .from(TABLE_NAME)
      .select("id, status, images")
      .eq("id", id)
      .maybeSingle();
    if (readErr) return "error";
    if (!data || (data as { status?: string }).status !== "pending") return "not_found";

    const removedPaths = parseImagesColumn((data as { images?: unknown }).images)
      .map((img) => img.path)
      .filter((p) => !nextPaths.has(p));

    const { data: updated, error: updateErr } = await supabase
      .from(TABLE_NAME)
      .update({
        status: "approved",
        category: item.category,
        fire_type: item.fireType,
        title_th: item.titleTh,
        summary_th: item.summaryTh,
        detail_paragraphs_th: [...item.detailParagraphsTh],
        safety_lesson_th: item.safetyLessonTh,
        display_date_th: item.displayDateTh,
        year_be: item.yearBe,
        sort_timestamp_ms: item.sortTimestampMs,
        place_label_th: item.placeLabelTh,
        geo_code: item.geoCode,
        source_name_th: item.sourceNameTh,
        source_url: item.sourceUrl,
        images: [...images],
        draft_text: null,
        ai_enriched: Boolean(item.aiEnriched),
        compliance_flagged: false,
        flag_reason_th: null,
        updated_at: isoNow,
      })
      .eq("id", id)
      .eq("status", "pending")
      .select("id");

    if (updateErr) return "error";
    if (!updated || updated.length === 0) return "not_found";

    await deleteCommunityImages(removedPaths);
    return "ok";
  } catch {
    return "error";
  }
}

export async function rejectCommunityDraft(
  id: string,
  nowMs: number = Date.now()
): Promise<"ok" | "not_found" | "error"> {
  const isoNow = new Date(nowMs).toISOString();

  if (!isSupabaseConfigured()) {
    const existing = memoryRows.get(id);
    if (!existing || existing.status !== "pending") return "not_found";
    const oldPaths = parseImagesColumn(existing.images).map((img) => img.path);
    memoryRows.set(id, {
      ...existing,
      status: "rejected",
      images: [],
      draft_text: null,
      compliance_flagged: false,
      flag_reason_th: null,
      updated_at: isoNow,
    });
    await deleteCommunityImages(oldPaths);
    return "ok";
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) return "error";
  try {
    const { data, error: readErr } = await supabase
      .from(TABLE_NAME)
      .select("id, status, images")
      .eq("id", id)
      .maybeSingle();
    if (readErr) return "error";
    if (!data || (data as { status?: string }).status !== "pending") return "not_found";

    const oldPaths = parseImagesColumn((data as { images?: unknown }).images).map((img) => img.path);

    const { data: updated, error: updateErr } = await supabase
      .from(TABLE_NAME)
      .update({
        status: "rejected",
        images: [],
        draft_text: null,
        compliance_flagged: false,
        flag_reason_th: null,
        updated_at: isoNow,
      })
      .eq("id", id)
      .eq("status", "pending")
      .select("id");

    if (updateErr) return "error";
    if (!updated || updated.length === 0) return "not_found";

    await deleteCommunityImages(oldPaths);
    return "ok";
  } catch {
    return "error";
  }
}
