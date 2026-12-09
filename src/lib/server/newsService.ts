import { createHash } from "node:crypto";
import type { NewsCategory, NewsItem } from "@/data/fireNewsArchive";
import { hasForbiddenEntity } from "@/lib/compliance/forbiddenGuard";
import { extractIncidentFromText } from "@/lib/extractor/extractIncident";
import { getGeoIndex } from "@/lib/geo";
import {
  CORPORATE_BRAND_GUARD_REGEX,
  clearGeminiModelCooldowns,
  decodeXmlEntities,
  enrichNewsCandidatesWithGemini,
  MAX_GEMINI_CANDIDATES,
  formatThaiDateAndYear,
  stripHtmlEmojisAndTags,
  type RawNewsCandidate,
} from "@/lib/server/geminiNewsEnricher";
import {
  readNewsSnapshot,
  writeNewsSnapshot,
  type NewsSnapshot,
} from "@/lib/server/newsSnapshotStore";

export { CORPORATE_BRAND_GUARD_REGEX, stripHtmlEmojisAndTags };

export interface NewsApiResponse {
  readonly newsOk: boolean;
  readonly fetchedAtIso: string;
  readonly items: readonly NewsItem[];
  /**
   * gemini: fresh AI summaries. gemini_cached: Gemini failed this time, so
   * items reuse earlier AI summaries where available. rss_only: no AI at all.
   */
  readonly aiMode?: "gemini" | "gemini_cached" | "rss_only";
  readonly errorCode?: string;
}

const NEWS_FETCH_TIMEOUT_MS = 5000;
const MAX_ITEMS_PER_FEED = 6;
const LIVE_NEWS_CACHE_TTL_MS = 10 * 60 * 1000;
const AI_FALLBACK_CACHE_TTL_MS = 2 * 60 * 1000;
const LAST_GOOD_AI_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const LAST_GOOD_AI_MAX_ENTRIES = 120;

const RELEVANT_TOPIC_REGEX =
  /ไฟไหม้|เพลิงไหม้|อัคคีภัย|ไฟป่า|ก๊าซรั่ว|สารเคมี|ดับเพลิง|หมอกควัน|ค่าฝุ่น|pm\s*2\.?5|คุณภาพอากาศ/i;

const OFF_TOPIC_ENTERTAINMENT_REGEX =
  /ละคร|ซีรีส์|netflix|ดารา|บันเทิง|เพลง|ฟุตบอล|หวย|สลาก|ดวง|ราศี|แซ่บ|ไฟลุก/i;

const UNTRUSTED_SOCIAL_SOURCE_REGEX = /facebook|tiktok|instagram|twitter|daradaily/i;

const COURT_LEGAL_GUARD_REGEX = /คดี|ศาล(?![าี])/i;

const RSS_SOURCES: ReadonlyArray<{
  readonly category: NewsCategory;
  readonly url: string;
}> = [
  {
    category: "fire",
    url: "https://news.google.com/rss/search?q=%E0%B9%84%E0%B8%9F%E0%B9%84%E0%B8%AB%E0%B8%A1%E0%B9%89+OR+%E0%B8%AD%E0%B8%B1%E0%B8%84%E0%B8%84%E0%B8%B5%E0%B8%A0%E0%B8%B1%E0%B8%A2+%E0%B8%9B%E0%B8%A3%E0%B8%B0%E0%B9%80%E0%B8%97%E0%B8%A8%E0%B9%84%E0%B8%97%E0%B8%A2&hl=th&gl=TH&ceid=TH:th",
  },
  {
    category: "dust",
    url: "https://news.google.com/rss/search?q=PM2.5+OR+%E0%B8%9D%E0%B8%B8%E0%B9%88%E0%B8%99+%E0%B8%9B%E0%B8%A3%E0%B8%B0%E0%B9%80%E0%B8%97%E0%B8%A8%E0%B9%84%E0%B8%97%E0%B8%A2&hl=th&gl=TH&ceid=TH:th",
  },
];

let cachedLiveNews: {
  expiresAtMs: number;
  modeKey: "gemini" | "rss_only";
  payload: NewsApiResponse;
} | null = null;

// Last successful AI-enriched item per article URL, so a Gemini outage
// (503 high demand / 429 quota) does not drop the page back to generic text.
const lastGoodAiItemsByUrl = new Map<string, { item: NewsItem; storedAtMs: number }>();

export function clearLiveNewsCache(): void {
  cachedLiveNews = null;
  snapshotReadCache = null;
  lastGoodAiItemsByUrl.clear();
  clearGeminiModelCooldowns();
}

/** Drops only the short-lived response cache; keeps last-good AI items and cooldowns. */
export function clearLiveNewsCacheForTests(): void {
  cachedLiveNews = null;
  snapshotReadCache = null;
}

function rememberAiItems(items: readonly NewsItem[], nowMs: number): void {
  for (const item of items) {
    if (item.aiEnriched && item.sourceUrl) {
      lastGoodAiItemsByUrl.delete(item.sourceUrl);
      lastGoodAiItemsByUrl.set(item.sourceUrl, { item, storedAtMs: nowMs });
    }
  }
  for (const [url, entry] of lastGoodAiItemsByUrl) {
    if (
      lastGoodAiItemsByUrl.size > LAST_GOOD_AI_MAX_ENTRIES ||
      nowMs - entry.storedAtMs > LAST_GOOD_AI_MAX_AGE_MS
    ) {
      lastGoodAiItemsByUrl.delete(url);
    }
  }
}

function recallAiItem(url: string, nowMs: number): NewsItem | null {
  const entry = lastGoodAiItemsByUrl.get(url);
  if (!entry || nowMs - entry.storedAtMs > LAST_GOOD_AI_MAX_AGE_MS) return null;
  return entry.item;
}

function readTagValue(block: string, tag: string): string {
  const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
  return match ? match[1].trim() : "";
}

function sanitizeHttpsUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(decodeXmlEntities(rawUrl).trim());
    if (parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function inferCategory(text: string, fallback: NewsCategory): NewsCategory {
  if (/pm\s*2\.?5|ค่าฝุ่น|หมอกควัน|คุณภาพอากาศ/i.test(text)) {
    return "dust";
  }
  if (/ไฟไหม้|เพลิงไหม้|อัคคีภัย|สารเคมี|โกดัง|ไฟป่า/i.test(text)) {
    return "fire";
  }
  return fallback;
}

function buildDeterministicNewsItem(params: {
  titleWithoutTail: string;
  rawDesc: string;
  rawTitle: string;
  rawSource: string;
  pubDate: string;
  safeUrl: string;
  defaultCategory: NewsCategory;
  geo: ReturnType<typeof getGeoIndex>;
}): NewsItem {
  const {
    titleWithoutTail,
    rawDesc,
    rawTitle,
    rawSource,
    pubDate,
    safeUrl,
    defaultCategory,
    geo,
  } = params;

  const combinedRaw = `${titleWithoutTail} ${rawDesc}`;
  const extraction = extractIncidentFromText(combinedRaw, geo);
  const category = inferCategory(combinedRaw, defaultCategory);
  const { displayDateTh, yearBe, sortTimestampMs } = formatThaiDateAndYear(pubDate);

  // Prevent Google News RSS <description> from echoing Title + SourceName verbatim
  const titlePrefix = titleWithoutTail.slice(0, 20);
  const isDuplicateDescription =
    !rawDesc ||
    rawDesc === rawTitle ||
    rawDesc.includes(titleWithoutTail) ||
    (titlePrefix.length >= 8 && rawDesc.startsWith(titlePrefix));

  const summaryText = isDuplicateDescription
    ? category === "dust"
      ? "ติดตามรายงานสถานการณ์ฝุ่น PM2.5 และคุณภาพอากาศล่าสุด พร้อมคำแนะนำการป้องกันและเช็กทิศทางลมในพื้นที่"
      : "รายงานเหตุอัคคีภัยล่าสุด — แตะอ่านต่อเพื่อดูวิธีรับมือ 3 ขั้น และเช็กว่าลมจะพัดควันมาทางบ้านคุณไหม"
    : rawDesc;

  const placeLabelTh = extraction.matchedPlace
    ? extraction.matchedPlace.fullLabelTh
    : "ประเทศไทย";

  const idHash = createHash("sha256")
    .update(`${defaultCategory}:${titleWithoutTail}:${safeUrl}`)
    .digest("base64url")
    .slice(0, 16);

  return {
    id: `live-${idHash}`,
    era: "live",
    category,
    fireType:
      category === "dust" && extraction.fireType === "ambiguous_precautionary"
        ? "wildfire_open_burn"
        : extraction.fireType,
    titleTh: titleWithoutTail,
    summaryTh: summaryText.slice(0, 220),
    detailParagraphsTh: [
      summaryText,
      "หากคุณอาศัยอยู่ในพื้นที่ใกล้เคียงเหตุการณ์นี้ สามารถกดปุ่มด้านล่างเพื่อตรวจสอบทิศทางลมและแนวพัดพาควันเทียบกับพื้นที่บ้านของคุณได้ทันที",
    ],
    safetyLessonTh:
      category === "dust"
        ? "ปิดประตูหน้าต่างในช่วงค่าฝุ่นสูง ใช้เครื่องฟอกอากาศ HEPA และสวมหน้ากาก N95 เมื่อต้องออกนอกอาคาร"
        : "หลีกเลี่ยงการเข้าไปใกล้พื้นที่เกิดเหตุ ตรวจสอบทิศลมก่อนเปิดรับอากาศ และติดตามประกาศ ปภ. 1784",
    displayDateTh,
    yearBe,
    sortTimestampMs,
    placeLabelTh,
    geoCode: extraction.matchedPlace?.code ?? null,
    sourceNameTh: rawSource,
    sourceUrl: safeUrl,
  };
}

function extractRssCandidates(
  xml: string,
  defaultCategory: NewsCategory,
  startIndex: number
): RawNewsCandidate[] {
  const geo = getGeoIndex();
  const candidates: RawNewsCandidate[] = [];
  const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/gi) ?? [];

  for (const block of itemMatches) {
    if (candidates.length >= MAX_ITEMS_PER_FEED) break;

    const rawTitle = stripHtmlEmojisAndTags(readTagValue(block, "title"));
    const rawDesc = stripHtmlEmojisAndTags(readTagValue(block, "description"));
    const rawSource = stripHtmlEmojisAndTags(readTagValue(block, "source")) || "ข่าวสาธารณะ";
    const pubDate = readTagValue(block, "pubDate");
    const safeUrl = sanitizeHttpsUrl(readTagValue(block, "link"));

    if (!rawTitle || !safeUrl) continue;

    // Clean publisher suffix appended by Google News RSS (e.g., " - ชื่อสำนักข่าว")
    const titleWithoutTail = rawTitle.replace(/\s+-\s+[^-]+$/, "").trim() || rawTitle;
    const combinedRaw = `${titleWithoutTail} ${rawDesc}`;

    if (
      !RELEVANT_TOPIC_REGEX.test(combinedRaw) ||
      OFF_TOPIC_ENTERTAINMENT_REGEX.test(combinedRaw) ||
      UNTRUSTED_SOCIAL_SOURCE_REGEX.test(rawSource)
    ) {
      continue;
    }

    // Never pass court/legal news or corporate publisher names into AI or output
    if (
      COURT_LEGAL_GUARD_REGEX.test(titleWithoutTail) ||
      COURT_LEGAL_GUARD_REGEX.test(rawDesc) ||
      hasForbiddenEntity(rawSource) ||
      CORPORATE_BRAND_GUARD_REGEX.test(rawSource)
    ) {
      continue;
    }

    const hasCorporateToken =
      hasForbiddenEntity(titleWithoutTail) ||
      hasForbiddenEntity(rawDesc) ||
      CORPORATE_BRAND_GUARD_REGEX.test(titleWithoutTail) ||
      CORPORATE_BRAND_GUARD_REGEX.test(rawDesc);

    const fallbackItem = hasCorporateToken
      ? null
      : buildDeterministicNewsItem({
          titleWithoutTail,
          rawDesc,
          rawTitle,
          rawSource,
          pubDate,
          safeUrl,
          defaultCategory,
          geo,
        });

    candidates.push({
      candidateIndex: startIndex + candidates.length,
      rawTitle: titleWithoutTail,
      rawDesc,
      rawSource,
      pubDate,
      safeUrl,
      defaultCategory,
      needsAnonymization: hasCorporateToken,
      fallbackItem,
    });
  }

  return candidates;
}

/**
 * Parses and strictly sanitizes RSS XML synchronously (without AI).
 * Drops off-topic entertainment, social-only sources, non-HTTPS links,
 * and any item containing forbidden company/brand/legal/court entities.
 */
export function parseAndSanitizeRssXml(
  xml: string,
  defaultCategory: NewsCategory
): NewsItem[] {
  const candidates = extractRssCandidates(xml, defaultCategory, 0);
  return candidates.flatMap((c) => (c.fallbackItem ? [c.fallbackItem] : []));
}

async function collectRssCandidates(): Promise<RawNewsCandidate[] | null> {
  const rawCandidates: RawNewsCandidate[] = [];
  let anyFeedSucceeded = false;

  await Promise.all(
    RSS_SOURCES.map(async (src, feedIdx) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), NEWS_FETCH_TIMEOUT_MS);
      try {
        const res = await fetch(src.url, {
          signal: controller.signal,
          headers: {
            Accept: "application/rss+xml, application/xml, text/xml",
          },
          cache: "no-store",
        });
        if (!res.ok) return;
        const xml = await res.text();
        anyFeedSucceeded = true;
        rawCandidates.push(...extractRssCandidates(xml, src.category, feedIdx * 100));
      } catch {
        // Graceful per-feed isolation
      } finally {
        clearTimeout(timer);
      }
    })
  );

  if (!anyFeedSucceeded) return null;

  // Deduplicate raw candidates by normalized title before AI call to preserve free quota
  const dedupedCandidates: RawNewsCandidate[] = [];
  const seenRawTitles = new Set<string>();
  for (const cand of rawCandidates) {
    const key = cand.rawTitle.toLowerCase();
    if (seenRawTitles.has(key)) continue;
    seenRawTitles.add(key);
    dedupedCandidates.push({
      ...cand,
      candidateIndex: dedupedCandidates.length,
    });
  }
  return dedupedCandidates;
}

function dedupeAndSortItems(items: readonly NewsItem[]): NewsItem[] {
  const deduped: NewsItem[] = [];
  const seen = new Set<string>();
  for (const item of [...items].sort((a, b) => b.sortTimestampMs - a.sortTimestampMs)) {
    const key = item.titleTh.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
  }
  return deduped;
}

// ---- Scheduled snapshot (written by /api/news/refresh, read by /api/news) ----

/** Snapshot younger than this is reported as fresh "gemini". */
const SNAPSHOT_FRESH_MS = 2 * 60 * 60 * 1000;
/** Snapshot older than this is ignored and /api/news fetches live instead. */
const SNAPSHOT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const SNAPSHOT_READ_CACHE_MS = 60 * 1000;
const REFRESH_GEMINI_TIMEOUT_MS = 25 * 1000;
const REFRESH_MAX_ATTEMPTS = 3;
const REFRESH_RETRY_DELAY_MS = 20 * 1000;
/** Stop starting new Gemini attempts after this, to stay under maxDuration (300s). */
const REFRESH_TIME_BUDGET_MS = 200 * 1000;

let snapshotReadCache: { expiresAtMs: number; snapshot: NewsSnapshot | null } | null = null;

async function readSnapshotCached(nowMs: number): Promise<NewsSnapshot | null> {
  if (snapshotReadCache && snapshotReadCache.expiresAtMs > nowMs) {
    return snapshotReadCache.snapshot;
  }
  const snapshot = await readNewsSnapshot();
  snapshotReadCache = { expiresAtMs: nowMs + SNAPSHOT_READ_CACHE_MS, snapshot };
  return snapshot;
}

export interface NewsRefreshResult {
  readonly ok: boolean;
  readonly reason: string;
  readonly attempts: number;
  readonly itemCount: number;
}

/**
 * Background refresh: fetch RSS, ask Gemini (retrying across models and
 * attempts), and store the result. A failed run never overwrites the last
 * good snapshot, so visitors keep seeing the previous AI summaries.
 */
export async function refreshNewsSnapshot(options?: {
  maxAttempts?: number;
  retryDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}): Promise<NewsRefreshResult> {
  const maxAttempts = options?.maxAttempts ?? REFRESH_MAX_ATTEMPTS;
  const retryDelayMs = options?.retryDelayMs ?? REFRESH_RETRY_DELAY_MS;
  const sleep =
    options?.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return { ok: false, reason: "MISSING_GEMINI_API_KEY", attempts: 0, itemCount: 0 };
  }

  const candidates = await collectRssCandidates();
  if (!candidates) {
    return { ok: false, reason: "UPSTREAM_NEWS_UNAVAILABLE", attempts: 0, itemCount: 0 };
  }
  if (candidates.length === 0) {
    return { ok: false, reason: "NO_NEWS_CANDIDATES", attempts: 0, itemCount: 0 };
  }

  // Seed prior persisted AI summaries so cold serverless containers keep unaffected
  // batches' summaries when another batch fails all Gemini retries.
  const prevSnapshot = await readNewsSnapshot();
  if (prevSnapshot && prevSnapshot.items.length > 0) {
    const prevMs = Date.parse(prevSnapshot.fetchedAtIso);
    rememberAiItems(prevSnapshot.items, Number.isFinite(prevMs) ? prevMs : Date.now());
  }

  // Gemini summarizes at most MAX_GEMINI_CANDIDATES per call, so send the
  // candidates in batches; each batch gets its own retries.
  const batches: RawNewsCandidate[][] = [];
  for (let i = 0; i < candidates.length; i += MAX_GEMINI_CANDIDATES) {
    batches.push(candidates.slice(i, i + MAX_GEMINI_CANDIDATES));
  }

  const deadlineMs = Date.now() + REFRESH_TIME_BUDGET_MS;
  const aiItems: NewsItem[] = [];
  let totalAttempts = 0;
  let anyBatchSucceeded = false;

  for (const batch of batches) {
    let batchSucceeded = false;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (Date.now() > deadlineMs) break;
      totalAttempts += 1;
      const enriched = await enrichNewsCandidatesWithGemini({
        candidates: batch,
        apiKey,
        model: process.env.GEMINI_MODEL,
        timeoutMs: REFRESH_GEMINI_TIMEOUT_MS,
      });
      if (enriched.aiUsed) {
        // Keep only items the AI summarized and that passed the compliance
        // checks; never put generic fallback text into the snapshot.
        aiItems.push(...enriched.items.filter((item) => item.aiEnriched));
        batchSucceeded = true;
        anyBatchSucceeded = true;
        break;
      }
      if (attempt < maxAttempts && Date.now() + retryDelayMs < deadlineMs) {
        await sleep(retryDelayMs);
      }
    }
    if (!batchSucceeded) {
      // This batch failed every attempt: reuse earlier AI summaries if we have them.
      const recallNowMs = Date.now();
      for (const cand of batch) {
        const cached = recallAiItem(cand.safeUrl, recallNowMs);
        if (cached) aiItems.push(cached);
      }
    }
  }

  if (!anyBatchSucceeded) {
    return { ok: false, reason: "GEMINI_UNAVAILABLE", attempts: totalAttempts, itemCount: 0 };
  }

  const nowMs = Date.now();
  const items = dedupeAndSortItems(aiItems);
  if (items.length === 0) {
    return { ok: false, reason: "NO_AI_ITEMS", attempts: totalAttempts, itemCount: 0 };
  }

  rememberAiItems(items, nowMs);
  const written = await writeNewsSnapshot({
    version: 1,
    fetchedAtIso: new Date(nowMs).toISOString(),
    items,
  });
  // Make this instance serve the new snapshot right away.
  snapshotReadCache = null;
  cachedLiveNews = null;
  return {
    ok: written,
    reason: written ? "SNAPSHOT_WRITTEN" : "BLOB_WRITE_FAILED",
    attempts: totalAttempts,
    itemCount: items.length,
  };
}

export async function fetchLiveFireNewsServer(options?: {
  bypassCache?: boolean;
}): Promise<NewsApiResponse> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const modeKey: "gemini" | "rss_only" = apiKey ? "gemini" : "rss_only";
  const nowMs = Date.now();

  if (
    !options?.bypassCache &&
    cachedLiveNews &&
    cachedLiveNews.modeKey === modeKey &&
    cachedLiveNews.expiresAtMs > nowMs
  ) {
    return cachedLiveNews.payload;
  }

  // Prefer the scheduled snapshot: instant, and unaffected by Gemini outages.
  if (modeKey === "gemini") {
    const snapshot = await readSnapshotCached(nowMs);
    if (snapshot && snapshot.items.length > 0) {
      const ageMs = nowMs - Date.parse(snapshot.fetchedAtIso);
      if (ageMs <= SNAPSHOT_MAX_AGE_MS) {
        return {
          newsOk: true,
          fetchedAtIso: snapshot.fetchedAtIso,
          items: snapshot.items,
          aiMode: ageMs <= SNAPSHOT_FRESH_MS ? "gemini" : "gemini_cached",
        };
      }
    }
  }

  const fetchedAtIso = new Date(nowMs).toISOString();
  const dedupedCandidates = await collectRssCandidates();

  if (!dedupedCandidates) {
    return {
      newsOk: false,
      fetchedAtIso,
      items: [],
      errorCode: "UPSTREAM_NEWS_UNAVAILABLE",
    };
  }

  const enriched = await enrichNewsCandidatesWithGemini({
    candidates: dedupedCandidates,
    apiKey,
    model: process.env.GEMINI_MODEL,
  });

  let resultItems: NewsItem[] = enriched.items;
  let usedCachedAi = false;
  if (enriched.aiUsed) {
    rememberAiItems(enriched.items, nowMs);
  } else if (modeKey === "gemini") {
    // Gemini failed: reuse an earlier AI summary of the same article if we have one.
    resultItems = dedupedCandidates.flatMap((cand) => {
      const cached = recallAiItem(cand.safeUrl, nowMs);
      if (cached) {
        usedCachedAi = true;
        return [cached];
      }
      return cand.fallbackItem ? [cand.fallbackItem] : [];
    });
  }

  const responsePayload: NewsApiResponse = {
    newsOk: true,
    fetchedAtIso,
    items: dedupeAndSortItems(resultItems),
    aiMode: enriched.aiUsed ? "gemini" : usedCachedAi ? "gemini_cached" : "rss_only",
  };

  const ttlMs =
    modeKey === "gemini" && !enriched.aiUsed ? AI_FALLBACK_CACHE_TTL_MS : LIVE_NEWS_CACHE_TTL_MS;

  cachedLiveNews = {
    expiresAtMs: Date.now() + ttlMs,
    modeKey,
    payload: responsePayload,
  };

  return responsePayload;
}
