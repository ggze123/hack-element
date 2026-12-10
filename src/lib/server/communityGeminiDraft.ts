import type { NewsCategory } from "@/data/fireNewsArchive";
import type { FireType } from "@/data/playbooks";
import { scrubPersonalData } from "@/lib/community/communityPost";
import { stripHtmlEmojisAndTags } from "@/lib/server/geminiNewsEnricher";

const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const FALLBACK_GEMINI_MODELS = ["gemini-3.5-flash-lite", "gemini-4-hydrogen"] as const;
const QUOTA_COOLDOWN_MS = 30 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 15_000;
export const MAX_DRAFT_GEMINI_CANDIDATES = 8;
const GEMINI_INTERACTIONS_ENDPOINT = "https://generativelanguage.googleapis.com/v1/interactions";
const GEMINI_API_REVISION = "2026-05-20";

const modelCooldownUntilMs = new Map<string, number>();

export function clearCommunityGeminiCooldowns(): void {
  modelCooldownUntilMs.clear();
}

export interface CommunityDraftCandidate {
  readonly candidateIndex: number;
  readonly scrubbedText: string;
}

export interface GeminiDraftResult {
  readonly keep: boolean;
  readonly category: NewsCategory;
  readonly fireType: FireType;
  readonly titleTh: string;
  readonly detailParagraphsTh: readonly string[];
}

export interface CommunityGeminiOutcome {
  readonly aiUsed: boolean;
  readonly resultsByIndex: ReadonlyMap<number, GeminiDraftResult>;
}

const DRAFT_SYSTEM_INSTRUCTION = `คุณคือบรรณาธิการข่าวสาธารณภัยและมลพิษทางอากาศประจำประเทศไทย (แอป "ทันไฟ")
หน้าที่ของคุณคือคัดกรองและเรียบเรียงโพสต์จากกลุ่มอาสาบน Facebook เพื่อเตรียมให้แอดมินตรวจอนุมัติ โดยมีกฎเหล็กดังนี้:
1. คัดทิ้ง (keep: false) หากเป็นโฆษณา ขายของ ถามลอย ๆ ข่าวบันเทิง หรือไม่เกี่ยวข้องกับเหตุไฟไหม้ ไฟป่า ควัน สารเคมีรั่ว หรือฝุ่น PM2.5 ในประเทศไทย หรือเป็นข่าวคดีความ/ฟ้องร้องในชั้นศาล
2. ปกปิดชื่อเอกชนและข้อมูลส่วนบุคคล 100%: ลบชื่อบริษัท ห้างร้าน โรงงาน แบรนด์เอกชน คำว่า บริษัท/บจก./บมจ./หจก./จำกัด/มหาชน ชื่อบุคคล เบอร์โทร อีเมล ไอดีไลน์ ทะเบียนรถ บ้านเลขที่ และคำว่า คดี/ศาล ออกทั้งหมด ให้ใช้คำทั่วไปแทน เช่น "โกดังเก็บสินค้า", "สถานประกอบการ", "อาคารพาณิชย์", "พื้นที่เกษตร" คู่กับชื่อตำบล/อำเภอ/จังหวัดเท่านั้น
3. ห้ามแต่งข้อเท็จจริงหรือชื่อสถานที่เพิ่มจากข้อความต้นทาง และห้ามใช้คำว่า "ปลอดภัย 100%" หรือ "ถือว่าปลอดภัย" เด็ดขาด
4. เขียนเป็นภาษาไทยสุภาพ กระชับ ปราศจากอีโมจิและแฮชแท็ก:
   - titleTh: พาดหัวสั้นไม่เกิน 90 ตัวอักษร
   - detailParagraphsTh: 1-3 ย่อหน้าสั้น ๆ สรุปเหตุการณ์ สถานที่ เวลา และลักษณะควัน/ลมตามที่ปรากฏในโพสต์`;

const DRAFT_RESPONSE_SCHEMA = {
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
          detailParagraphsTh: {
            type: "array",
            items: { type: "string" },
          },
        },
        required: [
          "candidateIndex",
          "keep",
          "category",
          "fireType",
          "titleTh",
          "detailParagraphsTh",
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
    if (parts.length > 0) return parts.join("");
  }
  if (Array.isArray(json.outputs)) {
    const parts: string[] = [];
    for (const block of json.outputs as InteractionContentBlock[]) {
      if (block?.type === "text" && typeof block.text === "string") {
        parts.push(block.text);
      }
    }
    if (parts.length > 0) return parts.join("");
  }
  return "";
}

function normalizeFireType(raw: unknown, category: NewsCategory): FireType {
  if (
    raw === "chemical_industrial" ||
    raw === "wildfire_open_burn" ||
    raw === "ambiguous_precautionary"
  ) {
    return raw;
  }
  return category === "dust" ? "wildfire_open_burn" : "ambiguous_precautionary";
}

function normalizeCategory(raw: unknown): NewsCategory {
  return raw === "dust" ? "dust" : "fire";
}

export async function anonymizeCommunityDraftsWithGemini(params: {
  candidates: readonly CommunityDraftCandidate[];
  apiKey?: string | undefined;
  model?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<CommunityGeminiOutcome> {
  const {
    candidates,
    apiKey = process.env.GEMINI_API_KEY,
    model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
    fetchImpl = fetch,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  } = params;

  const trimmedKey = apiKey?.trim();
  if (!trimmedKey || candidates.length === 0) {
    return { aiUsed: false, resultsByIndex: new Map() };
  }

  const requestedModel = model.trim() || DEFAULT_GEMINI_MODEL;
  const allModels = [requestedModel, ...FALLBACK_GEMINI_MODELS].filter(
    (m, i, arr) => arr.indexOf(m) === i
  );
  const nowMs = Date.now();
  const readyModels = allModels.filter((m) => (modelCooldownUntilMs.get(m) ?? 0) <= nowMs);
  const candidateModels = readyModels.length > 0 ? readyModels : allModels;

  const batch = candidates.slice(0, MAX_DRAFT_GEMINI_CANDIDATES);
  const serializedInput = JSON.stringify(
    batch.map((c) => ({
      candidateIndex: c.candidateIndex,
      postText: c.scrubbedText.slice(0, 2000),
    }))
  );

  let rawText = "";
  for (let i = 0; i < candidateModels.length; i += 1) {
    const activeModel = candidateModels[i] ?? DEFAULT_GEMINI_MODEL;
    const hasFallbackRemaining = i < candidateModels.length - 1;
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
        body: JSON.stringify({
          model: activeModel,
          store: false,
          system_instruction: DRAFT_SYSTEM_INSTRUCTION,
          input: serializedInput,
          generation_config: { thinking_level: "low" },
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: DRAFT_RESPONSE_SCHEMA,
          },
        }),
      });

      if (!res.ok) {
        if (res.status === 429) {
          modelCooldownUntilMs.set(activeModel, Date.now() + QUOTA_COOLDOWN_MS);
        }
        if ((res.status === 429 || res.status === 503) && hasFallbackRemaining) {
          continue;
        }
        return { aiUsed: false, resultsByIndex: new Map() };
      }

      const json = (await res.json()) as GeminiInteractionsResponse;
      rawText = extractInteractionJsonText(json);
      if (!rawText) {
        return { aiUsed: false, resultsByIndex: new Map() };
      }
      break;
    } catch {
      return { aiUsed: false, resultsByIndex: new Map() };
    } finally {
      clearTimeout(timer);
    }
  }

  if (!rawText) {
    return { aiUsed: false, resultsByIndex: new Map() };
  }

  let parsedItems: unknown[];
  try {
    const parsed: unknown = JSON.parse(rawText);
    const arr = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === "object" && Array.isArray((parsed as { items?: unknown }).items)
        ? (parsed as { items: unknown[] }).items
        : null;
    if (!arr) return { aiUsed: false, resultsByIndex: new Map() };
    parsedItems = arr;
  } catch {
    return { aiUsed: false, resultsByIndex: new Map() };
  }

  const resultsByIndex = new Map<number, GeminiDraftResult>();
  for (const rawEntry of parsedItems) {
    if (!rawEntry || typeof rawEntry !== "object") continue;
    const entry = rawEntry as {
      candidateIndex?: unknown;
      keep?: unknown;
      category?: unknown;
      fireType?: unknown;
      titleTh?: unknown;
      detailParagraphsTh?: unknown;
    };
    if (typeof entry.candidateIndex !== "number" || !Number.isInteger(entry.candidateIndex)) {
      continue;
    }
    const category = normalizeCategory(entry.category);
    const fireType = normalizeFireType(entry.fireType, category);
    if (entry.keep === false) {
      resultsByIndex.set(entry.candidateIndex, {
        keep: false,
        category,
        fireType,
        titleTh: "",
        detailParagraphsTh: [],
      });
      continue;
    }

    const rawTitle = stripHtmlEmojisAndTags(typeof entry.titleTh === "string" ? entry.titleTh : "");
    const titleTh = scrubPersonalData(rawTitle).text.slice(0, 90);
    const rawParagraphs = Array.isArray(entry.detailParagraphsTh)
      ? entry.detailParagraphsTh.filter((p): p is string => typeof p === "string")
      : [];
    const detailParagraphsTh = rawParagraphs
      .map((p) => scrubPersonalData(stripHtmlEmojisAndTags(p)).text)
      .filter((p) => p.length > 0)
      .slice(0, 3);

    if (!titleTh && detailParagraphsTh.length === 0) continue;
    resultsByIndex.set(entry.candidateIndex, {
      keep: true,
      category,
      fireType,
      titleTh: titleTh || detailParagraphsTh[0]!.slice(0, 90),
      detailParagraphsTh: detailParagraphsTh.length > 0 ? detailParagraphsTh : [titleTh],
    });
  }

  return {
    aiUsed: resultsByIndex.size > 0,
    resultsByIndex,
  };
}
