import type { NewsCategory, NewsEra, NewsItem } from "@/data/fireNewsArchive";

export type CategoryFilter = "all" | NewsCategory;
export type EraFilter = "all" | NewsEra;

export interface NewsFilterOptions {
  readonly query: string;
  readonly category: CategoryFilter;
  readonly era: EraFilter;
}

const CATEGORY_ALIASES: Record<NewsCategory, readonly string[]> = {
  fire: ["อัคคีภัย", "ไฟไหม้", "เพลิงไหม้", "สารเคมี", "โกดัง", "ไฟป่า", "โรงงาน"],
  dust: ["ฝุ่น", "pm2.5", "pm25", "หมอกควัน", "อากาศ", "ไฟป่า"],
};

export function filterNewsItems(
  items: readonly NewsItem[],
  options: NewsFilterOptions
): NewsItem[] {
  const normalizedQuery = options.query.trim().toLowerCase();

  return items.filter((item) => {
    if (options.category !== "all" && item.category !== options.category) {
      return false;
    }
    if (options.era !== "all" && item.era !== options.era) {
      return false;
    }
    if (!normalizedQuery) {
      return true;
    }

    const haystack = [
      item.titleTh,
      item.summaryTh,
      item.placeLabelTh,
      item.displayDateTh,
      String(item.yearBe),
      item.sourceNameTh,
      ...CATEGORY_ALIASES[item.category],
    ]
      .join(" ")
      .toLowerCase();

    const terms = normalizedQuery.split(/\s+/).filter(Boolean);
    return terms.every((term) => haystack.includes(term));
  });
}

export function mergeAndSortNews(
  liveItems: readonly NewsItem[],
  curatedItems: readonly NewsItem[]
): NewsItem[] {
  const seenTitles = new Set<string>();
  const sortedLive = [...liveItems].sort((a, b) => b.sortTimestampMs - a.sortTimestampMs);
  const sortedCurated = [...curatedItems].sort((a, b) => b.sortTimestampMs - a.sortTimestampMs);

  const merged: NewsItem[] = [];
  for (const item of [...sortedLive, ...sortedCurated]) {
    const key = item.community ? `id:${item.id}` : item.titleTh.trim().toLowerCase();
    if (!key || seenTitles.has(key)) {
      continue;
    }
    seenTitles.add(key);
    merged.push(item);
  }
  return merged;
}
