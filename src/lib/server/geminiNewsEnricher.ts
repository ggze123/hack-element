import { createHash } from "node:crypto";
import type { NewsCategory, NewsItem } from "@/data/fireNewsArchive";
import type { FireType } from "@/data/playbooks";
import { hasForbiddenEntity } from "@/lib/compliance/forbiddenGuard";
import { extractIncidentFromText } from "@/lib/extractor/extractIncident";
import { getGeoIndex } from "@/lib/geo";

export const CORPORATE_BRAND_GUARD_REGEX =
  /จำกัด|มหาชน|โรงกลั่น|บางจาก|ปตท|ไทยออยล์|เอสซีจี|ซีพี|เซ็นทรัล|โลตัส|แม็คโคร|บิ๊กซี|โฮมโปร|ไทวัสดุ|ไออาร์พีซี|ปิโตรเลียม|คอร์ปอเรชั่น|กรุ๊ป/i;

const UNSAFE_SAFETY_CLAIM_REGEX =
  /(?<!ห้าม(?:ถือ|คิด)?ว่า)(?:ปลอดภัย\s*100%|ถือว่าปลอดภัย)/i;

// flash-lite first: gemini-4-hydrogen's free tier is only 20 requests/day and
// is usually exhausted, so trying it first just adds a wasted call per request.
const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const FALLBACK_GEMINI_MODELS = ["gemini-3.5-flash-lite", "gemini-4-hydrogen"] as const;
// After a 429 (quota exhausted) skip that model for a while instead of
// spending a request on it every time.
const QUOTA_COOLDOWN_MS = 30 * 60 * 1000;
const modelCooldownUntilMs = new Map<string, number>();

export function clearGeminiModelCooldowns(): void {
  modelCooldownUntilMs.clear();
}
const DEFAULT_GEMINI_TIMEOUT_MS = 12000;
export const MAX_GEMINI_CANDIDATES = 8;
const GEMINI_INTERACTIONS_ENDPOINT = "https://generativelanguage.googleapis.com/v1/interactions";
const GEMINI_API_REVISION = "2026-05-20";

function sanitizeDiagnosticDetail(raw: string): string {
  return raw
    .replace(/AIza[0-9A-Za-z_-]+/g, "[REDACTED_KEY]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
}

function logGeminiOutcome(params: {
  geminiModel: string;
  geminiStatus: number;
  startedAtMs: number;
  aiUsed: boolean;
  errorCode: string | null;
  errorDetail?: string;
}): void {
  console.log(
    JSON.stringify({
      route: "/api/news",
      gemini_model: params.geminiModel,
      gemini_status: params.geminiStatus,
      gemini_latency_ms: Math.max(0, Date.now() - params.startedAtMs),
      ai_used: params.aiUsed,
      error_code: params.errorCode,
      error_detail: params.errorDetail ? sanitizeDiagnosticDetail(params.errorDetail) : null,
    })
  );
}

export interface RawNewsCandidate {
  readonly candidateIndex: number;
  readonly rawTitle: string;
  readonly rawDesc: string;
  readonly rawSource: string;
  readonly pubDate: string;
  readonly safeUrl: string;
  readonly defaultCategory: NewsCategory;
  readonly needsAnonymization: boolean;
  readonly fallbackItem: NewsItem | null;
}

export interface EnrichResult {
  readonly aiUsed: boolean;
  readonly items: NewsItem[];
}

interface GeminiEnrichedEntry {
  candidateIndex?: unknown;
  keep?: unknown;
  category?: unknown;
  fireType?: unknown;
  titleTh?: unknown;
  summaryTh?: unknown;
  detailParagraphsTh?: unknown;
  safetyLessonTh?: unknown;
}

export function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ");
}

export function stripHtmlEmojisAndTags(input: string): string {
  return decodeXmlEntities(input)
    .replace(/<[^>]*>/g, " ")
    .replace(/\p{Emoji_Presentation}|\p{Extended_Pictographic}|\uFE0F/gu, " ")
    .replace(/#\S+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function formatThaiDateAndYear(pubDateRaw: string): {
  displayDateTh: string;
  yearBe: number;
  sortTimestampMs: number;
} {
  const parsedMs = Date.parse(pubDateRaw);
  const ts = Number.isFinite(parsedMs) ? parsedMs : Date.now();
  const date = new Date(ts);
  const displayDateTh = new Intl.DateTimeFormat("th-TH", {
    timeZone: "Asia/Bangkok",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);

  const yearCe = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Bangkok",
      year: "numeric",
    }).format(date)
  );
  const yearBe = Number.isFinite(yearCe) ? yearCe + 543 : 2569;

  return {
    displayDateTh,
    yearBe,
    sortTimestampMs: ts,
  };
}

function isPostAiTextCompliant(text: string): boolean {
  if (!text) return false;
  if (hasForbiddenEntity(text)) return false;
  if (CORPORATE_BRAND_GUARD_REGEX.test(text)) return false;
  if (UNSAFE_SAFETY_CLAIM_REGEX.test(text)) return false;
  return true;
}

function normalizeAiFireType(raw: unknown, category: NewsCategory): FireType {
  if (
    raw === "chemical_industrial" ||
    raw === "wildfire_open_burn" ||
    raw === "ambiguous_precautionary"
  ) {
    return raw;
  }
  return category === "dust" ? "wildfire_open_burn" : "ambiguous_precautionary";
}

function normalizeAiCategory(raw: unknown, fallback: NewsCategory): NewsCategory {
  if (raw === "fire" || raw === "dust") {
    return raw;
  }
  return fallback;
}

const GEMINI_SYSTEM_INSTRUCTION = `คุณคือบรรณาธิการข่าวสาธารณภัยและมลพิษทางอากาศประจำประเทศไทย (แอป "ทันไฟ")
หน้าที่ของคุณคือคัดกรองและเขียนข่าวใหม่จากรายการ RSS ให้กระชับ ชัดเจน และปฏิบัติตามกฎความปลอดภัยของข้อมูลอย่างเคร่งครัด:
1. คัดทิ้ง (keep: false) หากเป็นข่าวบันเทิง ละคร โฆษณา ไม่ใช่เหตุไฟไหม้/ไฟป่า/สารเคมีรั่ว/ฝุ่น PM2.5 หรือเป็นข่าวคดีความ/ฟ้องร้องในชั้นศาล
2. ปกปิดชื่อเอกชน 100%: ลบชื่อบริษัท ห้างร้าน โรงงาน แบรนด์เอกชน คำว่า บริษัท/บจก./บมจ./หจก. ชื่อบุคคล และคำว่า คดี/ศาล ออกทั้งหมด ให้ใช้คำทั่วไปแทน เช่น "โกดังเก็บสินค้า", "สถานประกอบการอุตสาหกรรม", "พื้นที่เกษตร" คู่กับชื่อตำบล/อำเภอ/จังหวัดเท่านั้น
3. ห้ามแต่งข้อเท็จจริงเพิ่มจากต้นทาง และห้ามใช้คำว่า "ปลอดภัย 100%" หรือ "ถือว่าปลอดภัย" เด็ดขาด
4. เขียนเป็นภาษาไทยสุภาพ กระชับ:
   - titleTh: พาดหัวสั้นไม่เกิน 110 ตัวอักษร ปราศจากชื่อบริษัทและอีโมจิ
   - summaryTh: สรุปเหตุการณ์และผลกระทบไม่เกิน 220 ตัวอักษร
   - detailParagraphsTh: 2 ย่อหน้าสั้น ๆ อธิบายสถานการณ์และแนวทางติดตามทิศทางลม
   - safetyLessonTh: คำแนะนำปฏิบัติตัว 1 ประโยคที่สอดคล้องกับ ปภ. 1784 / กรมควบคุมมลพิษ`;

const GEMINI_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          candidateIndex: { type: "integer" },
          keep: { type: "boolean" },
          category: { type: "string", enum: ["fire", "dust"] },
          fireType: {
            type: "string",
            enum: ["chemical_industrial", "wildfire_open_burn", "ambiguous_precautionary"],
          },
          titleTh: { type: "string" },
          summaryTh: { type: "string" },
          detailParagraphsTh: {
            type: "array",
            items: { type: "string" },
          },
          safetyLessonTh: { type: "string" },
        },
        required: [
          "candidateIndex",
          "keep",
          "category",
          "fireType",
          "titleTh",
          "summaryTh",
          "detailParagraphsTh",
          "safetyLessonTh",
        ],
      },
    },
  },
  required: ["items"],
} as const;

interface InteractionContentBlock {
  type?: unknown;
  text?: unknown;
}

interface InteractionStep {
  type?: unknown;
  content?: unknown;
}

interface GeminiInteractionsResponse {
  steps?: unknown;
  outputs?: unknown;
}

function extractInteractionJsonText(json: GeminiInteractionsResponse): string {
  if (Array.isArray(json.steps)) {
    const parts: string[] = [];
    for (const step of json.steps as InteractionStep[]) {
      if (step?.type !== "model_output" || !Array.isArray(step.content)) continue;
      for (const block of step.content as InteractionContentBlock[]) {
        if (block?.type === "text" && typeof block.text === "string") {
          parts.push(block.text);
        }
      }
    }
    if (parts.length > 0) {
      return parts.join("");
    }
  }
  return "";
}

function fallbackItemsOnly(candidates: readonly RawNewsCandidate[]): EnrichResult {
  return {
    aiUsed: false,
    items: candidates.flatMap((c) => (c.fallbackItem ? [c.fallbackItem] : [])),
  };
}

export async function enrichNewsCandidatesWithGemini(params: {
  candidates: readonly RawNewsCandidate[];
  apiKey: string | undefined;
  model?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<EnrichResult> {
  const {
    candidates,
    apiKey,
    model = DEFAULT_GEMINI_MODEL,
    fetchImpl = fetch,
    timeoutMs = DEFAULT_GEMINI_TIMEOUT_MS,
  } = params;

  const trimmedKey = apiKey?.trim();
  if (!trimmedKey || candidates.length === 0) {
    return fallbackItemsOnly(candidates);
  }

  const requestedModel = model.trim() || DEFAULT_GEMINI_MODEL;
  const allModels = [requestedModel, ...FALLBACK_GEMINI_MODELS].filter(
    (m, i, arr) => arr.indexOf(m) === i
  );
  const cooldownNowMs = Date.now();
  const readyModels = allModels.filter(
    (m) => (modelCooldownUntilMs.get(m) ?? 0) <= cooldownNowMs
  );
  // If every model is cooling down, still try them all rather than giving up.
  const candidateModels = readyModels.length > 0 ? readyModels : allModels;
  const batch = candidates.slice(0, MAX_GEMINI_CANDIDATES);
  const overflow = candidates.slice(MAX_GEMINI_CANDIDATES);
  const overallStartedAtMs = Date.now();
  const serializedInput = JSON.stringify(
    batch.map((c) => ({
      candidateIndex: c.candidateIndex,
      defaultCategory: c.defaultCategory,
      title: c.rawTitle,
      description: c.rawDesc,
      source: c.rawSource,
    }))
  );

  let rawText = "";
  let responseStatus = 0;
  let activeModel = requestedModel;

  for (let i = 0; i < candidateModels.length; i++) {
    activeModel = candidateModels[i] ?? DEFAULT_GEMINI_MODEL;
    const hasFallbackRemaining = i < candidateModels.length - 1;
    const attemptStartedAtMs = Date.now();

    const payload = {
      model: activeModel,
      store: false,
      system_instruction: GEMINI_SYSTEM_INSTRUCTION,
      input: serializedInput,
      generation_config: {
        thinking_level: "low",
      },
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: GEMINI_RESPONSE_SCHEMA,
      },
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetchImpl(GEMINI_INTERACTIONS_ENDPOINT, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": trimmedKey,
          "Api-Revision": GEMINI_API_REVISION,
        },
        body: JSON.stringify(payload),
      });

      responseStatus = res.status;
      if (!res.ok) {
        const errorBody = await res.text().catch(() => "");
        logGeminiOutcome({
          geminiModel: activeModel,
          geminiStatus: res.status,
          startedAtMs: attemptStartedAtMs,
          aiUsed: false,
          errorCode: `GEMINI_HTTP_${res.status}`,
          errorDetail: errorBody || res.statusText,
        });
        if (res.status === 429) {
          modelCooldownUntilMs.set(activeModel, Date.now() + QUOTA_COOLDOWN_MS);
        }
        if ((res.status === 429 || res.status === 503) && hasFallbackRemaining) {
          continue;
        }
        return fallbackItemsOnly(candidates);
      }

      const json = (await res.json()) as GeminiInteractionsResponse;
      rawText = extractInteractionJsonText(json);
      if (!rawText) {
        logGeminiOutcome({
          geminiModel: activeModel,
          geminiStatus: res.status,
          startedAtMs: attemptStartedAtMs,
          aiUsed: false,
          errorCode: "GEMINI_EMPTY_OUTPUT",
          errorDetail: "No model_output text block in Interactions response",
        });
        return fallbackItemsOnly(candidates);
      }
      break;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const isAbort = err instanceof Error && err.name === "AbortError";
      logGeminiOutcome({
        geminiModel: activeModel,
        geminiStatus: responseStatus,
        startedAtMs: attemptStartedAtMs,
        aiUsed: false,
        errorCode: isAbort ? "GEMINI_TIMEOUT" : "GEMINI_FETCH_FAILED",
        errorDetail: message,
      });
      return fallbackItemsOnly(candidates);
    } finally {
      clearTimeout(timer);
    }
  }

  let parsedEntries: GeminiEnrichedEntry[];
  try {
    const parsed: unknown = JSON.parse(rawText);
    const itemsArray = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === "object" && Array.isArray((parsed as { items?: unknown }).items)
        ? (parsed as { items: unknown[] }).items
        : null;
    if (!itemsArray) {
      logGeminiOutcome({
        geminiModel: activeModel,
        geminiStatus: responseStatus,
        startedAtMs: overallStartedAtMs,
        aiUsed: false,
        errorCode: "GEMINI_INVALID_SHAPE",
        errorDetail: rawText,
      });
      return fallbackItemsOnly(candidates);
    }
    parsedEntries = itemsArray as GeminiEnrichedEntry[];
  } catch (err) {
    logGeminiOutcome({
      geminiModel: activeModel,
      geminiStatus: responseStatus,
      startedAtMs: overallStartedAtMs,
      aiUsed: false,
      errorCode: "GEMINI_JSON_PARSE_FAILED",
      errorDetail: err instanceof Error ? err.message : rawText,
    });
    return fallbackItemsOnly(candidates);
  }

  const byIndex = new Map<number, GeminiEnrichedEntry>();
  for (const entry of parsedEntries) {
    if (typeof entry?.candidateIndex === "number" && Number.isInteger(entry.candidateIndex)) {
      byIndex.set(entry.candidateIndex, entry);
    }
  }

  const geo = getGeoIndex();
  const resultItems: NewsItem[] = [];

  for (const candidate of batch) {
    const entry = byIndex.get(candidate.candidateIndex);
    if (!entry) {
      if (candidate.fallbackItem) {
        resultItems.push(candidate.fallbackItem);
      }
      continue;
    }

    if (entry.keep === false) {
      continue;
    }

    const cleanTitle = stripHtmlEmojisAndTags(
      typeof entry.titleTh === "string" ? entry.titleTh : ""
    ).slice(0, 120);
    const cleanSummary = stripHtmlEmojisAndTags(
      typeof entry.summaryTh === "string" ? entry.summaryTh : ""
    ).slice(0, 240);
    const cleanSafetyLesson = stripHtmlEmojisAndTags(
      typeof entry.safetyLessonTh === "string" ? entry.safetyLessonTh : ""
    ).slice(0, 240);

    const rawParagraphs = Array.isArray(entry.detailParagraphsTh)
      ? entry.detailParagraphsTh.filter((p): p is string => typeof p === "string")
      : [];
    const cleanParagraphs = rawParagraphs
      .map((p) => stripHtmlEmojisAndTags(p))
      .filter((p) => p.length > 0)
      .slice(0, 3);

    if (cleanParagraphs.length === 0 && cleanSummary) {
      cleanParagraphs.push(cleanSummary);
    }

    const allFieldsSafe =
      isPostAiTextCompliant(cleanTitle) &&
      isPostAiTextCompliant(cleanSummary) &&
      isPostAiTextCompliant(cleanSafetyLesson) &&
      cleanParagraphs.length > 0 &&
      cleanParagraphs.every((p) => isPostAiTextCompliant(p)) &&
      !hasForbiddenEntity(candidate.rawSource);

    if (!allFieldsSafe) {
      if (candidate.fallbackItem) {
        resultItems.push(candidate.fallbackItem);
      }
      continue;
    }

    const category = normalizeAiCategory(entry.category, candidate.defaultCategory);
    const fireType = normalizeAiFireType(entry.fireType, category);
    const extraction = extractIncidentFromText(
      `${cleanTitle} ${cleanSummary} ${cleanParagraphs.join(" ")}`,
      geo
    );

    const placeLabelTh = extraction.matchedPlace
      ? extraction.matchedPlace.fullLabelTh
      : candidate.fallbackItem?.placeLabelTh ?? "ประเทศไทย";
    const geoCode = extraction.matchedPlace
      ? extraction.matchedPlace.code
      : candidate.fallbackItem?.geoCode ?? null;

    const { displayDateTh, yearBe, sortTimestampMs } = formatThaiDateAndYear(candidate.pubDate);

    const idHash = createHash("sha256")
      .update(`${category}:${cleanTitle}:${candidate.safeUrl}`)
      .digest("base64url")
      .slice(0, 16);

    resultItems.push({
      id: `live-${idHash}`,
      era: "live",
      category,
      fireType,
      titleTh: cleanTitle,
      summaryTh: cleanSummary,
      detailParagraphsTh: cleanParagraphs,
      safetyLessonTh: cleanSafetyLesson,
      displayDateTh,
      yearBe,
      sortTimestampMs,
      placeLabelTh,
      geoCode,
      sourceNameTh: candidate.rawSource,
      sourceUrl: candidate.safeUrl,
      aiEnriched: true,
    });
  }

  for (const extra of overflow) {
    if (extra.fallbackItem) {
      resultItems.push(extra.fallbackItem);
    }
  }

  logGeminiOutcome({
    geminiModel: activeModel,
    geminiStatus: responseStatus,
    startedAtMs: overallStartedAtMs,
    aiUsed: true,
    errorCode: null,
  });

  return {
    aiUsed: true,
    items: resultItems,
  };
}
