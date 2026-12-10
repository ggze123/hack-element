import type { NewsCategory, NewsItem } from "@/data/fireNewsArchive";
import { hasForbiddenEntity } from "@/lib/compliance/forbiddenGuard";
import { extractIncidentFromText } from "@/lib/extractor/extractIncident";
import type { GeoIndex } from "@/lib/geo/types";

/**
 * The volunteer group whose admins post news here. The group asked to be credited by name.
 * TODO: replace with the group's real name and link once the admin confirms them.
 */
export const COMMUNITY_GROUP = {
  nameTh: "กลุ่มอาสาเฝ้าระวังไฟ",
  url: null as string | null,
} as const;

export const COMMUNITY_ID_PREFIX = "community-";
export const COMMUNITY_TEXT_MAX = 4000;
export const COMMUNITY_MAX_IMAGES = 3;
export const COMMUNITY_IMAGE_PATH_REGEX = /^posts\/\d{4}-\d{2}\/[a-f0-9-]+\.(?:webp|jpg|png)$/i;
const TITLE_MAX = 90;
const SUMMARY_MAX = 220;
const PARAGRAPH_MAX = 600;
const MAX_PARAGRAPHS = 6;

export interface CommunityImageRef {
  readonly url: string;
  readonly path: string;
}

/** Brand names the news pipeline already refuses (kept in step with the Gemini guard). */
export const CORPORATE_BRAND_REGEX =
  /(?:บริษัท|ห้างหุ้นส่วน|บ\.?จ\.?ก\.?|บ\.?ม\.?จ\.?|ห\.?จ\.?ก\.?)[^\n]{0,40}จำกัด|จำกัด\s*\(มหาชน\)|มหาชน|โรงกลั่น|ปั๊มบางจาก|โรงกลั่นบางจาก|บางจาก\s*(?:คอร์ป|กรุ๊ป|ปิโตร|จำกัด|มหาชน)|ปตท|ไทยออยล์|เอสซีจี|ซีพี|เซ็นทรัล|โลตัส|แม็คโคร|บิ๊กซี|โฮมโปร|ไทวัสดุ|ไออาร์พีซี|ปิโตรเลียม|คอร์ปอเรชั่น|กรุ๊ป/i;

const URL_REGEX = /\b(?:https?:\/\/|www\.)\S+/gi;
const EMAIL_REGEX = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
const PHONE_REGEX = /(?:\+?66[-\s]?|0)\d{1,2}[-\s]?\d{3}[-\s]?\d{3,4}/g;
const LINE_ID_REGEX = /(?:ไอดี\s*ไลน์|ไลน์\s*ไอดี|line\s*id|ไลน์|line)\s*[:：]?\s*@?[\w.-]{3,}/gi;
const MENTION_REGEX = /@[\w.฀-๿-]+/g;
const HOUSE_NUMBER_REGEX = /(?:บ้านเลขที่|เลขที่)\s*\d+(?:[/-]\d+)*/g;
const EMOJI_REGEX = /\p{Extended_Pictographic}|️|‍/gu;
const HASHTAG_REGEX = /#\S+/g;

const FIRE_WORDS = /ไฟ|ไหม้|เพลิง|ควัน|เผา|จุดความร้อน/;
const DUST_WORDS = /ฝุ่น|PM\s*2\.?5|หมอกควัน|คุณภาพอากาศ/i;

const FACEBOOK_HOSTS = new Set(["facebook.com", "www.facebook.com", "m.facebook.com", "web.facebook.com", "fb.com", "www.fb.com", "fb.watch"]);

export type CommunityRejectCode = "EMPTY" | "TOO_LONG" | "FORBIDDEN_ENTITY" | "BAD_POST_URL";

export const COMMUNITY_REJECT_MESSAGES: Record<CommunityRejectCode, string> = {
  EMPTY: "ยังไม่มีข้อความข่าว วางข้อความโพสต์ก่อนแล้วกดส่งอีกครั้ง",
  TOO_LONG: `ข้อความยาวเกิน ${COMMUNITY_TEXT_MAX.toLocaleString("th-TH")} ตัวอักษร ตัดให้สั้นลงแล้วส่งใหม่`,
  FORBIDDEN_ENTITY:
    "ข้อความมีชื่อบริษัท ห้าง แบรนด์ หรือเรื่องคดีความ เว็บนี้ไม่ลงชื่อเหล่านี้ ช่วยลบออกแล้วส่งใหม่",
  BAD_POST_URL: "ลิงก์โพสต์ต้องเป็นลิงก์ Facebook ที่ขึ้นต้นด้วย https:// (หรือเว้นว่างไว้)",
};

export type CommunityPostResult =
  | { readonly ok: true; readonly item: NewsItem; readonly removedCount: number }
  | { readonly ok: false; readonly code: CommunityRejectCode };

/** Accepts only https Facebook links, so a submitted link can't send readers somewhere else. */
export function normalizeFacebookPostUrl(raw: string | null | undefined): string | null | "invalid" {
  const value = raw?.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !FACEBOOK_HOSTS.has(url.hostname.toLowerCase())) return "invalid";
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (/^(?:fbclid|mibextid|rdid|share_url|__cft__|__tn__)/i.test(key)) url.searchParams.delete(key);
    }
    return url.toString();
  } catch {
    return "invalid";
  }
}

/** Removes contact details and other personal data. Returns the cleaned text and how many pieces went. */
export function scrubPersonalData(text: string): { text: string; removedCount: number } {
  let removedCount = 0;
  const drop = (re: RegExp) => (input: string) =>
    input.replace(re, () => {
      removedCount += 1;
      return " ";
    });
  const cleaned = [
    drop(URL_REGEX),
    drop(EMAIL_REGEX),
    drop(LINE_ID_REGEX),
    drop(PHONE_REGEX),
    drop(MENTION_REGEX),
    drop(HOUSE_NUMBER_REGEX),
  ].reduce((acc, fn) => fn(acc), text);

  const tidy = cleaned
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(EMOJI_REGEX, " ")
    .replace(HASHTAG_REGEX, " ")
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { text: tidy, removedCount };
}

function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

export function isFireOrDustRelevant(text: string): boolean {
  return FIRE_WORDS.test(text) || DUST_WORDS.test(text);
}

export function hasForbiddenCommunityEntity(text: string): boolean {
  return hasForbiddenEntity(text) || CORPORATE_BRAND_REGEX.test(text);
}

export function normalizeCommunityImages(
  raw: unknown,
  allowedUrlPrefix: string | null
): CommunityImageRef[] | "invalid" {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > COMMUNITY_MAX_IMAGES) return "invalid";
  const seenPaths = new Set<string>();
  const result: CommunityImageRef[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") return "invalid";
    const candidate = entry as { url?: unknown; path?: unknown };
    if (typeof candidate.path !== "string" || typeof candidate.url !== "string") return "invalid";
    const path = candidate.path.trim();
    const rawUrl = candidate.url.trim();
    if (!path || path.startsWith("/") || path.includes("..") || !COMMUNITY_IMAGE_PATH_REGEX.test(path)) {
      return "invalid";
    }
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return "invalid";
    }
    if (parsed.protocol !== "https:" || parsed.search || parsed.hash) return "invalid";
    const normalizedUrl = parsed.toString();
    if (allowedUrlPrefix !== null) {
      if (normalizedUrl !== `${allowedUrlPrefix}${path}`) {
        return "invalid";
      }
    } else if (!parsed.pathname.endsWith(`/${path}`)) {
      return "invalid";
    }
    if (seenPaths.has(path)) continue;
    seenPaths.add(path);
    result.push({ url: normalizedUrl, path });
  }
  return result;
}

export function formatCommunityThaiDate(ms: number): { displayDateTh: string; yearBe: number } {
  const date = new Date(ms);
  const displayDateTh = new Intl.DateTimeFormat("th-TH", {
    timeZone: "Asia/Bangkok",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
  const yearCe = Number(
    new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Bangkok", year: "numeric" }).format(date)
  );
  return { displayDateTh, yearBe: yearCe + 543 };
}

/**
 * Turns a post an admin pasted into a news item: strips personal data, refuses company and
 * court mentions, finds the district, and credits the group.
 */
export function buildCommunityNewsItem(params: {
  text: string;
  postUrl?: string | null;
  geo: GeoIndex;
  nowMs: number;
  id: string;
  imageUrls?: readonly string[];
  aiEnriched?: boolean;
}): CommunityPostResult {
  const raw = params.text ?? "";
  if (raw.length > COMMUNITY_TEXT_MAX) return { ok: false, code: "TOO_LONG" };

  const postUrl = normalizeFacebookPostUrl(params.postUrl);
  if (postUrl === "invalid") return { ok: false, code: "BAD_POST_URL" };

  const { text, removedCount } = scrubPersonalData(raw);
  if (text.replace(/\s/g, "").length < 10) return { ok: false, code: "EMPTY" };
  if (hasForbiddenCommunityEntity(text)) {
    return { ok: false, code: "FORBIDDEN_ENTITY" };
  }

  const paragraphs = text
    .split(/\n\s*\n|\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const titleSource = paragraphs[0] ?? text;
  const firstSentence = titleSource.split(/(?<=[!?])\s+|\s{2,}/)[0] ?? titleSource;
  const titleTh = clip(firstSentence, TITLE_MAX);
  const rest = paragraphs.slice(1).join(" ");
  const summaryTh = clip(rest || text, SUMMARY_MAX);
  const detailParagraphsTh = paragraphs.slice(0, MAX_PARAGRAPHS).map((p) => clip(p, PARAGRAPH_MAX));

  const extracted = extractIncidentFromText(text, params.geo);
  const place = extracted.matchedPlace;
  const category: NewsCategory = DUST_WORDS.test(text) && !FIRE_WORDS.test(text.replace(/หมอกควัน/g, "")) ? "dust" : "fire";
  const { displayDateTh, yearBe } = formatCommunityThaiDate(params.nowMs);
  const cleanImageUrls = (params.imageUrls ?? []).filter(
    (url): url is string => typeof url === "string" && url.startsWith("https://")
  );

  return {
    ok: true,
    removedCount,
    item: {
      id: `${COMMUNITY_ID_PREFIX}${params.id}`,
      era: "live",
      category,
      fireType: extracted.fireType,
      titleTh,
      summaryTh,
      detailParagraphsTh,
      safetyLessonTh:
        "ข่าวนี้มาจากอาสาในพื้นที่ ยังไม่ได้รับการยืนยันจากหน่วยงานรัฐ ถ้าอยู่ใกล้ ให้ติดตามประกาศทางการ และโทร 199 ทันทีเมื่อเห็นไฟ",
      displayDateTh,
      yearBe,
      sortTimestampMs: params.nowMs,
      placeLabelTh: place ? place.fullLabelTh : "ไม่ระบุพื้นที่",
      geoCode: place ? place.code : null,
      sourceNameTh: COMMUNITY_GROUP.nameTh,
      sourceUrl: postUrl ?? COMMUNITY_GROUP.url,
      community: true,
      ...(params.aiEnriched ? { aiEnriched: true } : {}),
      ...(cleanImageUrls.length > 0 ? { imageUrls: cleanImageUrls } : {}),
    },
  };
}

export function isCommunityItem(item: Pick<NewsItem, "id">): boolean {
  return item.id.startsWith(COMMUNITY_ID_PREFIX);
}
