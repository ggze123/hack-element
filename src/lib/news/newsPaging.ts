/** How many news cards one page shows before the list moves to the next page. */
export const NEWS_PAGE_SIZE = 7;

/** Page numbers to show: all of them when few, otherwise first, last and the ones around the current page. */
export function buildPageList(current: number, total: number): (number | "gap")[] {
  if (total <= 5) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set([1, total, current - 1, current, current + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((x, y) => x - y);
  const out: (number | "gap")[] = [];
  for (const p of sorted) {
    const prev = out[out.length - 1];
    if (typeof prev === "number" && p - prev > 1) out.push("gap");
    out.push(p);
  }
  return out;
}
