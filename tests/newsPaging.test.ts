import { describe, expect, it } from "vitest";
import { NEWS_PAGE_SIZE } from "@/lib/news/newsPaging";

describe("news paging", () => {
  it("shows 7 news items per page", () => {
    expect(NEWS_PAGE_SIZE).toBe(7);
  });
});
