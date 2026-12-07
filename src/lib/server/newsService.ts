import { createHash } from "node:crypto";
import type { NewsCategory, NewsItem } from "@/data/fireNewsArchive";
import { hasForbiddenEntity } from "@/lib/compliance/forbiddenGuard";
import { extractIncidentFromText } from "@/lib/extractor/extractIncident";
import { getGeoIndex } from "@/lib/geo";

export interface NewsApiResponse {
  readonly newsOk: boolean;
  readonly fetchedAtIso: string;
  readonly items: readonly NewsItem[];
  readonly errorCode?: string;
}

const NEWS_FETCH_TIMEOUT_MS = 5000;
const MAX_ITEMS_PER_FEED = 6;

const RELEVANT_TOPIC_REGEX =
  /ไฟไหม้|เพลิงไหม้|อัคคีภัย|ไฟป่า|ก๊าซรั่ว|สารเคมี|ดับเพลิง|หมอกควัน|ค่าฝุ่น|pm\s*2\.?5|คุณภาพอากาศ/i;

const OFF_TOPIC_ENTERTAINMENT_REGEX =
  /ละคร|ซีรีส์|netflix|ดารา|บันเทิง|เพลง|ฟุตบอล|หวย|สลาก|ดวง|ราศี|แซ่บ|ไฟลุก/i;

const UNTRUSTED_SOCIAL_SOURCE_REGEX = /facebook|tiktok|instagram|twitter|daradaily/i;

const CORPORATE_BRAND_GUARD_REGEX =
  /จำกัด|มหาชน|โรงกลั่น|บางจาก|ปตท|ไทยออยล์|เอสซีจี|ซีพี|เซ็นทรัล|โลตัส|แม็คโคร|บิ๊กซี|โฮมโปร|ไทวัสดุ|ไออาร์พีซี|ปิโตรเลียม|คอร์ปอเรชั่น|กรุ๊ป/i;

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

function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function stripHtmlEmojisAndTags(input: string): string {
  return decodeXmlEntities(input)
    .replace(/<[^>]*>/g, " ")
    .replace(/\p{Emoji_Presentation}|\p{Extended_Pictographic}|\uFE0F/gu, " ")
    .replace(/#\S+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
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

function formatThaiDateAndYear(pubDateRaw: string): {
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

function inferCategory(text: string, fallback: NewsCategory): NewsCategory {
  if (/pm\s*2\.?5|ค่าฝุ่น|หมอกควัน|คุณภาพอากาศ/i.test(text)) {
    return "dust";
  }
  if (/ไฟไหม้|เพลิงไหม้|อัคคีภัย|สารเคมี|โกดัง|ไฟป่า/i.test(text)) {
    return "fire";
  }
  return fallback;
}

/**
 * Parses and strictly sanitizes RSS XML.
 * Drops off-topic entertainment, social-only sources, non-HTTPS links,
 * and any item containing forbidden company/brand/legal/court entities.
 */
export function parseAndSanitizeRssXml(
  xml: string,
  defaultCategory: NewsCategory
): NewsItem[] {
  const geo = getGeoIndex();
  const items: NewsItem[] = [];
  const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/gi) ?? [];

  for (const block of itemMatches) {
    if (items.length >= MAX_ITEMS_PER_FEED) break;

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

    // Hard Pass/Fail Compliance Gate + private brand/refinery guard for external feeds
    if (
      hasForbiddenEntity(titleWithoutTail) ||
      hasForbiddenEntity(rawDesc) ||
      hasForbiddenEntity(rawSource) ||
      CORPORATE_BRAND_GUARD_REGEX.test(titleWithoutTail) ||
      CORPORATE_BRAND_GUARD_REGEX.test(rawDesc)
    ) {
      continue;
    }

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
        : "รายงานเหตุอัคคีภัยล่าสุด — กดอ่านรายละเอียดเพื่อดูแนวทางปฏิบัติตัว 1-2-3 และเช็กทิศทางลมเทียบกับพื้นที่บ้าน"
      : rawDesc;

    const placeLabelTh = extraction.matchedPlace
      ? extraction.matchedPlace.fullLabelTh
      : "ประเทศไทย";

    const idHash = createHash("sha256")
      .update(`${defaultCategory}:${titleWithoutTail}:${safeUrl}`)
      .digest("base64url")
      .slice(0, 16);

    items.push({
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
    });
  }

  return items;
}

export async function fetchLiveFireNewsServer(): Promise<NewsApiResponse> {
  const fetchedAtIso = new Date().toISOString();
  const collected: NewsItem[] = [];
  let anyFeedSucceeded = false;

  await Promise.all(
    RSS_SOURCES.map(async (src) => {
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
        collected.push(...parseAndSanitizeRssXml(xml, src.category));
      } catch {
        // Graceful per-feed isolation
      } finally {
        clearTimeout(timer);
      }
    })
  );

  if (!anyFeedSucceeded) {
    return {
      newsOk: false,
      fetchedAtIso,
      items: [],
      errorCode: "UPSTREAM_NEWS_UNAVAILABLE",
    };
  }

  const deduped: NewsItem[] = [];
  const seen = new Set<string>();
  for (const item of collected.sort((a, b) => b.sortTimestampMs - a.sortTimestampMs)) {
    const key = item.titleTh.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
  }

  return {
    newsOk: true,
    fetchedAtIso,
    items: deduped,
  };
}
