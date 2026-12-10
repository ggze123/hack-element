import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  buildCommunityNewsItem,
  normalizeFacebookPostUrl,
  scrubPersonalData,
} from "@/lib/community/communityPost";
import { getGeoIndex } from "@/lib/geo";
import { mergeAndSortNews } from "@/lib/news/newsFilter";
import { resetCommunityRateLimitForTest } from "@/lib/server/communityStore";
import { DELETE, GET, POST } from "@/app/api/community/route";

const geo = getGeoIndex();
const now = Date.parse("2026-03-10T07:00:00Z");

describe("scrubPersonalData", () => {
  it("removes phones, emails, LINE ids, mentions, house numbers and links", () => {
    const { text, removedCount } = scrubPersonalData(
      "ไฟไหม้หลังบ้านเลขที่ 12/3 โทร 081-234-5678 ไลน์ abc_123 @สมชาย อีเมล a@b.co ดู https://x.y/z 🔥"
    );
    expect(text).not.toMatch(/081|abc_123|สมชาย|a@b\.co|https|12\/3|🔥/);
    expect(removedCount).toBe(6);
  });
});

describe("normalizeFacebookPostUrl", () => {
  it("keeps https Facebook links without tracking params and rejects others", () => {
    expect(normalizeFacebookPostUrl("https://www.facebook.com/groups/1/posts/2?fbclid=x")).toBe(
      "https://www.facebook.com/groups/1/posts/2"
    );
    expect(normalizeFacebookPostUrl("http://facebook.com/a")).toBe("invalid");
    expect(normalizeFacebookPostUrl("https://evil.example/facebook.com")).toBe("invalid");
    expect(normalizeFacebookPostUrl("  ")).toBeNull();
  });
});

describe("buildCommunityNewsItem", () => {
  it("builds a credited news item and finds the district", () => {
    const res = buildCommunityNewsItem({
      text: "ไฟป่าลุกลามบนดอย อ.แม่ริม จ.เชียงใหม่\nเจ้าหน้าที่กำลังควบคุมเพลิง ควันลอยไปทางทิศใต้ โทร 0812345678",
      geo,
      nowMs: now,
      id: "t1",
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.item.community).toBe(true);
    expect(res.item.id).toBe("community-t1");
    expect(res.item.placeLabelTh).toContain("แม่ริม");
    expect(res.item.category).toBe("fire");
    expect(JSON.stringify(res.item)).not.toContain("0812345678");
  });

  it("refuses company and court mentions", () => {
    const res = buildCommunityNewsItem({ text: "ไฟไหม้โกดังของบริษัทแห่งหนึ่ง อ.บางพลี", geo, nowMs: now, id: "t2" });
    expect(res).toEqual({ ok: false, code: "FORBIDDEN_ENTITY" });
  });

  it("preserves Thai abbreviation headlines, allows benign words, catches obfuscated entities, and never dedups distinct community posts", () => {
    const abbrev1 = buildCommunityNewsItem({
      text: "เวลา 14.30 น. ปภ. แจ้งเหตุไฟไหม้ป่า อ.แม่ริม จ.เชียงใหม่ กำลังจำกัดวงเพลิง",
      geo,
      nowMs: now,
      id: "abbrev-1",
    });
    expect(abbrev1.ok).toBe(true);
    if (abbrev1.ok) {
      expect(abbrev1.item.titleTh).toContain("ไฟไหม้ป่า");
      expect(abbrev1.item.titleTh).not.toBe("เวลา 14.30 น.");
    }

    const benignSubdistrict = buildCommunityNewsItem({
      text: "ไฟไหม้หญ้าข้างทาง แขวงบางจาก เขตพระโขนง ความเสียหายมหาศาล ศาลพระภูมิไหม้เสียหาย",
      geo,
      nowMs: now + 1000,
      id: "benign-1",
    });
    expect(benignSubdistrict.ok).toBe(true);

    const zeroWidthBypass = buildCommunityNewsItem({
      text: "ไฟไหม้โกดัง บริ\u200Bษัท ตัวอย่าง อ.บางพลี",
      geo,
      nowMs: now,
      id: "zw-1",
    });
    expect(zeroWidthBypass).toEqual({ ok: false, code: "FORBIDDEN_ENTITY" });

    // Distinct community reports with matching headlines must both survive mergeAndSortNews
    const commA = buildCommunityNewsItem({
      text: "ปภ. แจ้งเหตุไฟไหม้ป่า อ.แม่ริม จ.เชียงใหม่",
      geo,
      nowMs: now,
      id: "comm-a",
    });
    const commB = buildCommunityNewsItem({
      text: "ปภ. แจ้งเหตุไฟไหม้ป่า อ.แม่ริม จ.เชียงใหม่",
      geo,
      nowMs: now + 60_000,
      id: "comm-b",
    });
    expect(commA.ok && commB.ok).toBe(true);
    if (commA.ok && commB.ok) {
      const merged = mergeAndSortNews([commA.item, commB.item], []);
      expect(merged).toHaveLength(2);
    }
  });
});

describe("/api/community", () => {
  const prev = process.env.COMMUNITY_SUBMIT_CODE;
  beforeEach(() => {
    resetCommunityRateLimitForTest();
  });
  afterEach(() => {
    resetCommunityRateLimitForTest();
    process.env.COMMUNITY_SUBMIT_CODE = prev;
  });
  const req = (method: string, body: unknown, ip = "198.51.100.1") =>
    new Request("http://t.test/api/community", {
      method,
      headers: { "x-forwarded-for": ip },
      body: JSON.stringify(body),
    });

  it("is closed when no code is set for both POST and DELETE", async () => {
    delete process.env.COMMUNITY_SUBMIT_CODE;
    expect((await POST(req("POST", { code: "x", text: "ไฟไหม้ป่า อ.แม่ริม เชียงใหม่" }))).status).toBe(503);
    expect((await DELETE(req("DELETE", { code: "x", id: "community-1" }))).status).toBe(503);
  });

  it("rejects a wrong code, posts with the right one, then deletes", async () => {
    process.env.COMMUNITY_SUBMIT_CODE = "test-code-123";
    expect((await POST(req("POST", { code: "nope", text: "ไฟไหม้ป่า อ.แม่ริม เชียงใหม่" }))).status).toBe(401);

    const ok = await POST(req("POST", { code: "test-code-123", text: "ไฟไหม้ป่า อ.แม่ริม เชียงใหม่ ควันเยอะมาก" }));
    expect(ok.status).toBe(200);
    const { item } = (await ok.json()) as { item: { id: string } };
    const list = (await (await GET()).json()) as { items: { id: string }[] };
    expect(list.items.some((i) => i.id === item.id)).toBe(true);

    expect((await DELETE(req("DELETE", { code: "test-code-123", id: item.id }))).status).toBe(200);
    const after = (await (await GET()).json()) as { items: { id: string }[] };
    expect(after.items.some((i) => i.id === item.id)).toBe(false);
  });

  it("locks for 15 minutes after 3 wrong codes on /api/community", async () => {
    process.env.COMMUNITY_SUBMIT_CODE = "test-code-123";
    const ip = "203.0.113.88";

    const first = await POST(req("POST", { code: "wrong", text: "ไฟไหม้ป่า อ.แม่ริม" }, ip));
    expect(first.status).toBe(401);
    expect(await first.json()).toMatchObject({ ok: false, locked: false, remainingAttempts: 2 });

    const second = await POST(req("POST", { code: "wrong", text: "ไฟไหม้ป่า อ.แม่ริม" }, ip));
    expect(second.status).toBe(401);
    expect(await second.json()).toMatchObject({ ok: false, locked: false, remainingAttempts: 1 });

    const third = await POST(req("POST", { code: "wrong", text: "ไฟไหม้ป่า อ.แม่ริม" }, ip));
    expect(third.status).toBe(429);
    expect(Number(third.headers.get("retry-after"))).toBeGreaterThanOrEqual(890);
    expect(await third.json()).toMatchObject({
      ok: false,
      locked: true,
      remainingAttempts: 0,
    });

    const lockedEvenCorrect = await POST(
      req("POST", { code: "test-code-123", text: "ไฟไหม้ป่า อ.แม่ริม" }, ip)
    );
    expect(lockedEvenCorrect.status).toBe(429);
    expect(await lockedEvenCorrect.json()).toMatchObject({ ok: false, locked: true });
  });
});
