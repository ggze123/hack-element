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

const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
const DEFAULT_GEMINI_TIMEOUT_MS = 7000;
const MAX_GEMINI_CANDIDATES = 8;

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
  type: "ARRAY",
  items: {
    type: "OBJECT",
    properties: {
      candidateIndex: { type: "INTEGER" },
      keep: { type: "BOOLEAN" },
      category: { type: "STRING", enum: ["fire", "dust"] },
      fireType: {
        type: "STRING",
        enum: ["chemical_industrial", "wildfire_open_burn", "ambiguous_precautionary"],
      },
      titleTh: { type: "STRING" },
      summaryTh: { type: "STRING" },
      detailParagraphsTh: {
        type: "ARRAY",
        items: { type: "STRING" },
      },
      safetyLessonTh: { type: "STRING" },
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
} as const;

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

  const targetModel = model.trim() || DEFAULT_GEMINI_MODEL;
  const batch = candidates.slice(0, MAX_GEMINI_CANDIDATES);
  const overflow = candidates.slice(MAX_GEMINI_CANDIDATES);

  const payload = {
    systemInstruction: {
      parts: [{ text: GEMINI_SYSTEM_INSTRUCTION }],
    },
    contents: [
      {
        role: "user",
        parts: [
          {
            text: JSON.stringify(
              batch.map((c) => ({
                candidateIndex: c.candidateIndex,
                defaultCategory: c.defaultCategory,
                title: c.rawTitle,
                description: c.rawDesc,
                source: c.rawSource,
              }))
            ),
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: "application/json",
      responseSchema: GEMINI_RESPONSE_SCHEMA,
    },
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let rawText = "";
  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      targetModel
    )}:generateContent`;

    const res = await fetchImpl(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": trimmedKey,
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      return fallbackItemsOnly(candidates);
    }

    const json = (await res.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string }>;
        };
      }>;
    };

    rawText = json.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    if (!rawText) {
      return fallbackItemsOnly(candidates);
    }
  } catch {
    return fallbackItemsOnly(candidates);
  } finally {
    clearTimeout(timer);
  }

  let parsedEntries: GeminiEnrichedEntry[];
  try {
    const parsed: unknown = JSON.parse(rawText);
    if (!Array.isArray(parsed)) {
      return fallbackItemsOnly(candidates);
    }
    parsedEntries = parsed as GeminiEnrichedEntry[];
  } catch {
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

  return {
    aiUsed: true,
    items: resultItems,
  };
}
