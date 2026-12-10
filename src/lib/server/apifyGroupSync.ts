import { createHash } from "node:crypto";
import type { NewsCategory } from "@/data/fireNewsArchive";
import {
  COMMUNITY_GROUP,
  COMMUNITY_TEXT_MAX,
  formatCommunityThaiDate,
  hasForbiddenCommunityEntity,
  isFireOrDustRelevant,
  normalizeFacebookPostUrl,
  scrubPersonalData,
} from "@/lib/community/communityPost";
import { extractIncidentFromText } from "@/lib/extractor/extractIncident";
import { getGeoIndex } from "@/lib/geo";
import {
  anonymizeCommunityDraftsWithGemini,
  MAX_DRAFT_GEMINI_CANDIDATES,
} from "@/lib/server/communityGeminiDraft";
import {
  findExistingExternalIds,
  insertPendingDrafts,
  type NewPendingDraft,
} from "@/lib/server/communityStore";

const DEFAULT_APIFY_ACTOR = "apify~facebook-groups-scraper";
const APIFY_API_BASE = "https://api.apify.com/v2";
const APIFY_ID_REGEX = /^[A-Za-z0-9_-]{6,64}$/;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const APIFY_TIMEOUT_MS = 15_000;
const MAX_AI_ITEMS_PER_SYNC = 24;

export const APIFY_MIN_POSTS = 1;
export const APIFY_MAX_POSTS = 50;
export const APIFY_DEFAULT_POSTS = 10;

export interface ApifySyncSummary {
  readonly fetched: number;
  readonly irrelevant: number;
  readonly duplicate: number;
  readonly imported: number;
  readonly flagged: number;
  readonly aiUsed: boolean;
}

export interface ApifyConfig {
  readonly token: string;
  readonly actorId: string;
  readonly groupUrls: readonly string[];
}

export function isValidApifyId(id: string): boolean {
  return typeof id === "string" && APIFY_ID_REGEX.test(id);
}

export function getApifyConfig(): ApifyConfig | null {
  const token = process.env.APIFY_API_TOKEN?.trim() ?? "";
  if (!token) return null;
  const actorId = process.env.APIFY_ACTOR_ID?.trim() || DEFAULT_APIFY_ACTOR;
  const rawUrls = process.env.APIFY_FACEBOOK_GROUP_URLS ?? "";
  const groupUrls = rawUrls
    .split(/[\n,]+/)
    .map((u) => normalizeFacebookPostUrl(u))
    .filter((u): u is string => typeof u === "string" && u !== "invalid");
  return { token, actorId, groupUrls };
}

function clampResultsLimit(raw: unknown): number {
  const n = typeof raw === "number" ? Math.round(raw) : APIFY_DEFAULT_POSTS;
  if (!Number.isFinite(n)) return APIFY_DEFAULT_POSTS;
  return Math.min(APIFY_MAX_POSTS, Math.max(APIFY_MIN_POSTS, n));
}

function toSafeCommunityDraftId(postId: string): string {
  const cleaned = postId.replace(/[^A-Za-z0-9_-]/g, "_");
  if (cleaned.length > 0 && cleaned.length <= 48) {
    return `community-apify-${cleaned}`;
  }
  const hash = createHash("sha256").update(postId, "utf8").digest("base64url").slice(0, 20);
  return `community-apify-${hash}`;
}

export interface NormalizedApifyPost {
  readonly postId: string;
  readonly externalId: string;
  readonly text: string;
  readonly postUrl: string | null;
  readonly createdMs: number;
}

function readTimestampMs(raw: Record<string, unknown>, nowMs: number): number {
  const candidates = [raw.time, raw.timestamp, raw.createdAt, raw.publishedAt];
  for (const val of candidates) {
    if (typeof val === "number" && Number.isFinite(val)) {
      const ms = val < 10_000_000_000 ? val * 1000 : val;
      if (ms > 0) return Math.min(ms, nowMs);
    }
    if (typeof val === "string" && val.trim()) {
      const trimmed = val.trim();
      if (/^\d+$/.test(trimmed)) {
        const num = Number(trimmed);
        const ms = num < 10_000_000_000 ? num * 1000 : num;
        if (Number.isFinite(ms) && ms > 0) return Math.min(ms, nowMs);
      }
      const parsed = Date.parse(trimmed);
      if (Number.isFinite(parsed) && parsed > 0) return Math.min(parsed, nowMs);
    }
  }
  return nowMs;
}

function extractPostIdFromUrl(url: string | null): string | null {
  if (!url) return null;
  const match =
    url.match(/(?:posts|permalink)\/(\d+)/) ??
    url.match(/[?&]multi_permalinks=(\d+)/) ??
    url.match(/\/(\d{8,})\/?$/);
  return match?.[1] ?? null;
}

export function normalizeApifyRawItem(
  raw: unknown,
  nowMs: number = Date.now()
): NormalizedApifyPost | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;

  const textCandidates = [obj.text, obj.message, obj.postText, obj.caption];
  const rawText = textCandidates.find(
    (v): v is string => typeof v === "string" && v.trim().length > 0
  );
  if (!rawText) return null;

  const urlCandidates = [obj.url, obj.topLevelUrl, obj.facebookUrl, obj.postUrl];
  let postUrl: string | null = null;
  for (const u of urlCandidates) {
    if (typeof u !== "string" || !u.trim()) continue;
    const normalized = normalizeFacebookPostUrl(u);
    if (normalized && normalized !== "invalid") {
      postUrl = normalized;
      break;
    }
  }

  const idCandidates = [obj.postId, obj.id, obj.legacyId];
  let postId = "";
  for (const cand of idCandidates) {
    if (typeof cand === "string" && cand.trim()) {
      postId = cand.trim();
      break;
    }
    if (typeof cand === "number" && Number.isFinite(cand)) {
      postId = String(cand);
      break;
    }
  }
  if (!postId) {
    postId = extractPostIdFromUrl(postUrl) ?? "";
  }
  if (!postId) return null;

  return {
    postId,
    externalId: `apify:${postId}`,
    text: rawText.slice(0, COMMUNITY_TEXT_MAX),
    postUrl,
    createdMs: readTimestampMs(obj, nowMs),
  };
}

export async function startApifyGroupRun(params: {
  maxPosts?: number;
  fetchImpl?: typeof fetch;
}): Promise<
  | { readonly ok: true; readonly runId: string; readonly status: string }
  | { readonly ok: false; readonly status: number; readonly messageTh: string }
> {
  const config = getApifyConfig();
  if (!config) {
    return {
      ok: false,
      status: 503,
      messageTh: "ยังไม่ได้ตั้งค่า APIFY_API_TOKEN ในระบบ",
    };
  }
  if (config.groupUrls.length === 0) {
    return {
      ok: false,
      status: 503,
      messageTh: "ยังไม่ได้ตั้งค่าลิงก์กลุ่ม Facebook ใน APIFY_FACEBOOK_GROUP_URLS",
    };
  }

  const fetchImpl = params.fetchImpl ?? fetch;
  const resultsLimit = clampResultsLimit(params.maxPosts);

  try {
    const res = await fetchImpl(
      `${APIFY_API_BASE}/acts/${encodeURIComponent(config.actorId)}/runs`,
      {
        method: "POST",
        signal: AbortSignal.timeout(APIFY_TIMEOUT_MS),
        headers: {
          Authorization: `Bearer ${config.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          startUrls: config.groupUrls.map((url) => ({ url })),
          resultsLimit,
          viewOption: "CHRONOLOGICAL",
        }),
      }
    );
    if (!res.ok) {
      return {
        ok: false,
        status: 502,
        messageTh: `สั่งรัน Apify ไม่สำเร็จ (HTTP ${res.status})`,
      };
    }
    const json = (await res.json()) as { data?: { id?: unknown; status?: unknown } };
    const runId = typeof json.data?.id === "string" ? json.data.id : "";
    const status = typeof json.data?.status === "string" ? json.data.status : "READY";
    if (!isValidApifyId(runId)) {
      return {
        ok: false,
        status: 502,
        messageTh: "Apify ไม่ได้ส่งรหัสรอบการทำงานกลับมา",
      };
    }
    return { ok: true, runId, status };
  } catch {
    return {
      ok: false,
      status: 502,
      messageTh: "เชื่อมต่อ Apify ไม่สำเร็จ ลองใหม่อีกครั้ง",
    };
  }
}

export async function getApifyRunStatus(
  runId: string,
  fetchImpl: typeof fetch = fetch
): Promise<
  | {
      readonly ok: true;
      readonly runId: string;
      readonly status: string;
      readonly defaultDatasetId: string | null;
    }
  | { readonly ok: false; readonly status: number; readonly messageTh: string }
> {
  if (!isValidApifyId(runId)) {
    return { ok: false, status: 400, messageTh: "รหัสรอบ Apify ไม่ถูกต้อง" };
  }
  const config = getApifyConfig();
  if (!config) {
    return { ok: false, status: 503, messageTh: "ยังไม่ได้ตั้งค่า APIFY_API_TOKEN ในระบบ" };
  }

  try {
    const res = await fetchImpl(`${APIFY_API_BASE}/actor-runs/${encodeURIComponent(runId)}`, {
      method: "GET",
      signal: AbortSignal.timeout(APIFY_TIMEOUT_MS),
      headers: { Authorization: `Bearer ${config.token}` },
      cache: "no-store",
    });
    if (!res.ok) {
      return {
        ok: false,
        status: 502,
        messageTh: `เช็กสถานะ Apify ไม่สำเร็จ (HTTP ${res.status})`,
      };
    }
    const json = (await res.json()) as {
      data?: { id?: unknown; status?: unknown; defaultDatasetId?: unknown };
    };
    const status = typeof json.data?.status === "string" ? json.data.status : "UNKNOWN";
    const datasetId =
      typeof json.data?.defaultDatasetId === "string" &&
      isValidApifyId(json.data.defaultDatasetId)
        ? json.data.defaultDatasetId
        : null;
    return { ok: true, runId, status, defaultDatasetId: datasetId };
  } catch {
    return { ok: false, status: 502, messageTh: "เชื่อมต่อ Apify ไม่สำเร็จ ลองใหม่อีกครั้ง" };
  }
}

export async function getLatestSucceededApifyDatasetId(
  fetchImpl: typeof fetch = fetch
): Promise<
  | { readonly ok: true; readonly datasetId: string }
  | { readonly ok: false; readonly status: number; readonly messageTh: string }
> {
  const config = getApifyConfig();
  if (!config) {
    return { ok: false, status: 503, messageTh: "ยังไม่ได้ตั้งค่า APIFY_API_TOKEN ในระบบ" };
  }

  try {
    const res = await fetchImpl(
      `${APIFY_API_BASE}/acts/${encodeURIComponent(config.actorId)}/runs/last?status=SUCCEEDED`,
      {
        method: "GET",
        signal: AbortSignal.timeout(APIFY_TIMEOUT_MS),
        headers: { Authorization: `Bearer ${config.token}` },
        cache: "no-store",
      }
    );
    if (res.status === 404) {
      return { ok: false, status: 404, messageTh: "ยังไม่พบรอบ Apify ที่รันสำเร็จมาก่อน" };
    }
    if (!res.ok) {
      return {
        ok: false,
        status: 502,
        messageTh: `ดึงข้อมูลรอบล่าสุดจาก Apify ไม่สำเร็จ (HTTP ${res.status})`,
      };
    }
    const json = (await res.json()) as { data?: { defaultDatasetId?: unknown } };
    const datasetId =
      typeof json.data?.defaultDatasetId === "string" ? json.data.defaultDatasetId : "";
    if (!isValidApifyId(datasetId)) {
      return { ok: false, status: 404, messageTh: "ไม่พบชุดข้อมูลของรอบล่าสุด" };
    }
    return { ok: true, datasetId };
  } catch {
    return { ok: false, status: 502, messageTh: "เชื่อมต่อ Apify ไม่สำเร็จ ลองใหม่อีกครั้ง" };
  }
}

function clipText(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trim()}…`;
}

export async function ingestApifyDataset(
  datasetId: string,
  options?: {
    nowMs?: number;
    fetchImpl?: typeof fetch;
    geminiApiKey?: string;
    maxPosts?: number;
  }
): Promise<
  | { readonly ok: true; readonly summary: ApifySyncSummary }
  | { readonly ok: false; readonly status: number; readonly messageTh: string }
> {
  if (!isValidApifyId(datasetId)) {
    return { ok: false, status: 400, messageTh: "รหัสชุดข้อมูล Apify ไม่ถูกต้อง" };
  }
  const config = getApifyConfig();
  if (!config) {
    return { ok: false, status: 503, messageTh: "ยังไม่ได้ตั้งค่า APIFY_API_TOKEN ในระบบ" };
  }

  const nowMs = options?.nowMs ?? Date.now();
  const fetchImpl = options?.fetchImpl ?? fetch;
  const datasetLimit = clampResultsLimit(options?.maxPosts ?? APIFY_MAX_POSTS);

  let rawItems: unknown[];
  try {
    const res = await fetchImpl(
      `${APIFY_API_BASE}/datasets/${encodeURIComponent(datasetId)}/items?clean=true&limit=${datasetLimit}`,
      {
        method: "GET",
        signal: AbortSignal.timeout(APIFY_TIMEOUT_MS),
        headers: { Authorization: `Bearer ${config.token}` },
        cache: "no-store",
      }
    );
    if (!res.ok) {
      return {
        ok: false,
        status: 502,
        messageTh: `ดึงโพสต์จาก Apify ไม่สำเร็จ (HTTP ${res.status})`,
      };
    }
    const parsed: unknown = await res.json();
    if (!Array.isArray(parsed)) {
      return { ok: false, status: 502, messageTh: "รูปแบบข้อมูลจาก Apify ไม่ถูกต้อง" };
    }
    rawItems = parsed;
  } catch {
    return { ok: false, status: 502, messageTh: "เชื่อมต่อ Apify ไม่สำเร็จ ลองใหม่อีกครั้ง" };
  }

  const fetched = rawItems.length;
  let irrelevant = 0;
  let duplicate = 0;

  interface PreFilteredCandidate {
    readonly post: NormalizedApifyPost;
    readonly scrubbedText: string;
  }

  const seenInBatch = new Set<string>();
  const candidates: PreFilteredCandidate[] = [];

  for (const raw of rawItems) {
    const normalized = normalizeApifyRawItem(raw, nowMs);
    if (!normalized) {
      irrelevant += 1;
      continue;
    }
    if (nowMs - normalized.createdMs > MAX_AGE_MS) {
      irrelevant += 1;
      continue;
    }
    if (seenInBatch.has(normalized.externalId)) {
      duplicate += 1;
      continue;
    }
    seenInBatch.add(normalized.externalId);

    const { text: scrubbedText } = scrubPersonalData(normalized.text);
    if (scrubbedText.replace(/\s/g, "").length < 10 || !isFireOrDustRelevant(scrubbedText)) {
      irrelevant += 1;
      continue;
    }
    candidates.push({ post: normalized, scrubbedText });
  }

  const existingIds = await findExistingExternalIds(
    candidates.map((c) => c.post.externalId)
  );
  if (existingIds === null) {
    return {
      ok: false,
      status: 502,
      messageTh: "ตรวจสอบโพสต์ซ้ำในฐานข้อมูลไม่สำเร็จ ลองใหม่อีกครั้ง",
    };
  }

  const freshCandidates = candidates.filter((c) => {
    if (existingIds.has(c.post.externalId)) {
      duplicate += 1;
      return false;
    }
    return true;
  });

  if (freshCandidates.length === 0) {
    return {
      ok: true,
      summary: { fetched, irrelevant, duplicate, imported: 0, flagged: 0, aiUsed: false },
    };
  }

  let anyAiUsed = false;
  const geminiResults = new Map<
    number,
    Awaited<ReturnType<typeof anonymizeCommunityDraftsWithGemini>>["resultsByIndex"] extends ReadonlyMap<
      number,
      infer V
    >
      ? V
      : never
  >();

  const aiCandidates = freshCandidates.slice(0, MAX_AI_ITEMS_PER_SYNC);
  for (let offset = 0; offset < aiCandidates.length; offset += MAX_DRAFT_GEMINI_CANDIDATES) {
    const slice = aiCandidates.slice(offset, offset + MAX_DRAFT_GEMINI_CANDIDATES);
    const outcome = await anonymizeCommunityDraftsWithGemini({
      candidates: slice.map((c, idx) => ({
        candidateIndex: offset + idx,
        scrubbedText: c.scrubbedText,
      })),
      apiKey: options?.geminiApiKey ?? process.env.GEMINI_API_KEY,
      fetchImpl,
    });
    if (outcome.aiUsed) anyAiUsed = true;
    for (const [k, v] of outcome.resultsByIndex) {
      geminiResults.set(k, v);
    }
  }

  const geo = getGeoIndex();
  const draftsToInsert: NewPendingDraft[] = [];
  let flagged = 0;

  for (let i = 0; i < freshCandidates.length; i += 1) {
    const { post, scrubbedText } = freshCandidates[i]!;
    const aiResult = geminiResults.get(i);

    if (aiResult && aiResult.keep === false) {
      irrelevant += 1;
      continue;
    }

    const useAi = Boolean(aiResult && aiResult.keep);
    const rawDraftText = useAi
      ? [aiResult!.titleTh, ...aiResult!.detailParagraphsTh].join("\n\n")
      : scrubbedText;
    const draftText = scrubPersonalData(rawDraftText).text.slice(0, COMMUNITY_TEXT_MAX);
    if (draftText.replace(/\s/g, "").length < 10) {
      irrelevant += 1;
      continue;
    }

    const hasForbidden = hasForbiddenCommunityEntity(draftText);
    if (hasForbidden) flagged += 1;

    const extracted = extractIncidentFromText(draftText, geo);
    const category: NewsCategory = useAi
      ? aiResult!.category
      : /ฝุ่น|pm\s*2\.?5|หมอกควัน/i.test(draftText) && !/ไฟ|ไหม้|เพลิง|เผา/.test(draftText.replace(/หมอกควัน/g, ""))
        ? "dust"
        : "fire";
    const fireType = useAi ? aiResult!.fireType : extracted.fireType;
    const titleTh = useAi ? clipText(aiResult!.titleTh, 90) : clipText(draftText.split(/\n/)[0] ?? draftText, 90);
    const paragraphs = useAi
      ? aiResult!.detailParagraphsTh
      : draftText
          .split(/\n\s*\n|\n/)
          .map((p) => p.trim())
          .filter(Boolean)
          .slice(0, 6);
    const summaryTh = clipText(paragraphs.join(" ") || draftText, 220);
    const { displayDateTh, yearBe } = formatCommunityThaiDate(post.createdMs);

    draftsToInsert.push({
      id: toSafeCommunityDraftId(post.postId),
      externalId: post.externalId,
      sourceKind: "apify",
      category,
      fireType,
      titleTh,
      summaryTh,
      detailParagraphsTh: paragraphs,
      safetyLessonTh:
        "ข่าวนี้มาจากอาสาในพื้นที่ ยังไม่ได้รับการยืนยันจากหน่วยงานรัฐ ถ้าอยู่ใกล้ ให้ติดตามประกาศทางการ และโทร 199 ทันทีเมื่อเห็นไฟ",
      displayDateTh,
      yearBe,
      sortTimestampMs: post.createdMs,
      placeLabelTh: extracted.matchedPlace ? extracted.matchedPlace.fullLabelTh : "ไม่ระบุพื้นที่",
      geoCode: extracted.matchedPlace ? extracted.matchedPlace.code : null,
      sourceNameTh: COMMUNITY_GROUP.nameTh,
      sourceUrl: post.postUrl ?? COMMUNITY_GROUP.url,
      images: [],
      draftText,
      aiEnriched: useAi,
      complianceFlagged: hasForbidden,
      flagReasonTh: hasForbidden
        ? "พบคำต้องห้าม (ชื่อบริษัท/แบรนด์/คดีความ) กรุณาแก้ไขลบออกก่อนกดอนุมัติ"
        : null,
    });
  }

  const inserted = await insertPendingDrafts(draftsToInsert, nowMs);
  if (inserted === null) {
    return {
      ok: false,
      status: 502,
      messageTh: "บันทึกคิวข่าวลงฐานข้อมูลไม่สำเร็จ ลองใหม่อีกครั้ง",
    };
  }

  return {
    ok: true,
    summary: {
      fetched,
      irrelevant,
      duplicate: duplicate + Math.max(0, draftsToInsert.length - inserted),
      imported: inserted,
      flagged,
      aiUsed: anyAiUsed,
    },
  };
}
