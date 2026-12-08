import { describe, expect, it } from "vitest";
import { buildPageList, NEWS_PAGE_SIZE } from "@/lib/news/newsPaging";

describe("news paging", () => {
  it("shows 7 news items per page", () => {
    expect(NEWS_PAGE_SIZE).toBe(7);
  });

  it("lists every page when there are 5 or fewer", () => {
    expect(buildPageList(1, 3)).toEqual([1, 2, 3]);
    expect(buildPageList(2, 5)).toEqual([1, 2, 3, 4, 5]);
  });

  it("collapses far pages into gaps around the current page", () => {
    expect(buildPageList(1, 9)).toEqual([1, 2, "gap", 9]);
    expect(buildPageList(5, 9)).toEqual([1, "gap", 4, 5, 6, "gap", 9]);
    expect(buildPageList(9, 9)).toEqual([1, "gap", 8, 9]);
  });
});
