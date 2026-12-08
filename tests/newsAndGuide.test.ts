import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as newsRouteGet } from "@/app/api/news/route";
import {
  FIRE_GUIDE_INTRO,
  FIRE_TYPE_COMPARISON,
  PREPAREDNESS_CHECKLIST,
} from "@/data/fireGuide";
import {
  CURATED_FIRE_NEWS,
  NEWS_SEARCH_SUGGESTIONS,
} from "@/data/fireNewsArchive";
import { assertNoForbiddenEntities } from "@/lib/compliance/forbiddenGuard";
import { getGeoIndex, resolveByCode } from "@/lib/geo";
import { filterNewsItems, mergeAndSortNews } from "@/lib/news/newsFilter";
import { clearLiveNewsCache, parseAndSanitizeRssXml } from "@/lib/server/newsService";

describe("curated fire guide and past-to-present news compliance", () => {
  it("contains zero forbidden entity tokens across fireGuide.ts and CURATED_FIRE_NEWS", () => {
    assertNoForbiddenEntities(FIRE_GUIDE_INTRO.titleTh);
    assertNoForbiddenEntities(FIRE_GUIDE_INTRO.leadTh);
    assertNoForbiddenEntities(FIRE_GUIDE_INTRO.smokeTruthTh);

    for (const row of FIRE_TYPE_COMPARISON) {
      assertNoForbiddenEntities(row.nameTh);
      assertNoForbiddenEntities(row.causeTh);
      assertNoForbiddenEntities(row.smokeRiskTh);
      assertNoForbiddenEntities(row.firstActionTh);
    }

    for (const item of PREPAREDNESS_CHECKLIST) {
      assertNoForbiddenEntities(item);
    }

    for (const suggestion of NEWS_SEARCH_SUGGESTIONS) {
      assertNoForbiddenEntities(suggestion);
    }

    for (const news of CURATED_FIRE_NEWS) {
      assertNoForbiddenEntities(news.titleTh);
      assertNoForbiddenEntities(news.summaryTh);
      assertNoForbiddenEntities(news.safetyLessonTh);
      assertNoForbiddenEntities(news.placeLabelTh);
      assertNoForbiddenEntities(news.sourceNameTh);
      news.detailParagraphsTh.forEach((p) => assertNoForbiddenEntities(p));
    }
  });

  it("resolves every non-null geoCode in CURATED_FIRE_NEWS via getGeoIndex()", () => {
    const geo = getGeoIndex();
    for (const news of CURATED_FIRE_NEWS) {
      if (news.geoCode !== null) {
        const place = resolveByCode(news.geoCode, geo);
        expect(place, `Invalid geoCode ${news.geoCode} on ${news.id}`).not.toBeNull();
      }
    }
  });

  it("uses direct HTTPS article URLs (not bare homepages) for every CURATED_FIRE_NEWS entry", () => {
    for (const news of CURATED_FIRE_NEWS) {
      expect(news.sourceUrl, `Missing sourceUrl on ${news.id}`).not.toBeNull();
      const parsed = new URL(news.sourceUrl!);
      expect(parsed.protocol).toBe("https:");
      expect(parsed.pathname, `Bare homepage URL found on ${news.id}`).not.toBe("/");
      assertNoForbiddenEntities(news.sourceUrl!);
    }
  });
});

describe("newsFilter & mergeAndSortNews", () => {
  it("filters by Thai query, yearBe, category, and era accurately", () => {
    const bangPhli = filterNewsItems(CURATED_FIRE_NEWS, {
      query: "บางพลี",
      category: "all",
      era: "all",
    });
    expect(bangPhli.some((i) => i.id === "archive-2564-kingkaew")).toBe(true);

    const year2536 = filterNewsItems(CURATED_FIRE_NEWS, {
      query: "2536",
      category: "fire",
      era: "archive",
    });
    expect(year2536.map((i) => i.id)).toEqual(["archive-2536-nakhonpathom"]);

    const dustOnly = filterNewsItems(CURATED_FIRE_NEWS, {
      query: "PM2.5",
      category: "dust",
      era: "all",
    });
    expect(dustOnly.length).toBeGreaterThanOrEqual(3);
    expect(dustOnly.every((i) => i.category === "dust")).toBe(true);

    const none = filterNewsItems(CURATED_FIRE_NEWS, {
      query: "คำค้นที่ไม่มีอยู่จริงxyz",
      category: "all",
      era: "all",
    });
    expect(none).toHaveLength(0);
  });

  it("sorts live items newest-first before curated archive items and deduplicates titles", () => {
    const liveItem = {
      ...CURATED_FIRE_NEWS[0],
      id: "live-sample-1",
      era: "live" as const,
      titleTh: "ข่าวสดไฟป่า อ.แม่ริม จ.เชียงใหม่",
      sortTimestampMs: Date.UTC(2026, 11, 7),
    };
    const dupTitle = {
      ...CURATED_FIRE_NEWS[0],
      id: "live-dup",
      era: "live" as const,
      sortTimestampMs: Date.UTC(2026, 11, 6),
    };

    const merged = mergeAndSortNews([liveItem, dupTitle], CURATED_FIRE_NEWS);
    expect(merged[0]?.id).toBe("live-sample-1");
    expect(
      merged.filter((m) => m.titleTh === CURATED_FIRE_NEWS[0].titleTh)
    ).toHaveLength(1);
  });
});

describe("RSS sanitizer & /api/news route", () => {
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const originalGeminiModel = process.env.GEMINI_MODEL;

  afterEach(() => {
    clearLiveNewsCache();
    vi.unstubAllGlobals();
    if (originalGeminiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalGeminiKey;
    }
    if (originalGeminiModel === undefined) {
      delete process.env.GEMINI_MODEL;
    } else {
      process.env.GEMINI_MODEL = originalGeminiModel;
    }
  });

  it("drops forbidden company/court items and non-HTTPS links while keeping clean Thai fire/dust news", () => {
    const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0">
        <channel>
          <item>
            <title>ไฟไหม้โรงงาน บริษัท เอบีซี จำกัด อ.บางพลี - สำนักข่าว</title>
            <link>https://example.com/bad-company</link>
            <description>เกิดเหตุเพลิงไหม้</description>
            <pubDate>Mon, 07 Dec 2026 06:00:00 GMT</pubDate>
          </item>
          <item>
            <title>ศาลสั่งฟ้องคดีเพลิงไหม้โกดัง - สำนักข่าว</title>
            <link>https://example.com/bad-court</link>
            <description>ความคืบหน้าคดี</description>
            <pubDate>Mon, 07 Dec 2026 05:00:00 GMT</pubDate>
          </item>
          <item>
            <title>ลิงก์ไม่ปลอดภัย - สำนักข่าว</title>
            <link>http://insecure.example.com/news</link>
            <description>ไฟไหม้ อ.แม่ริม</description>
            <pubDate>Mon, 07 Dec 2026 04:00:00 GMT</pubDate>
          </item>
          <item>
            <title>แซ่บไฟลุก! เพลิงพระนาง ขึ้นอันดับ 1 Netflix ไทย - daradaily</title>
            <link>https://example.com/drama</link>
            <description>กระแสละครดัง</description>
            <pubDate>Mon, 07 Dec 2026 03:30:00 GMT</pubDate>
            <source>daradaily</source>
          </item>
          <item>
            <title>ไฟไหม้โรงกลั่นน้ำมันบางจาก เขตพระโขนง - สำนักข่าว</title>
            <link>https://example.com/brand</link>
            <description>เหตุเพลิงไหม้โรงกลั่น</description>
            <pubDate>Mon, 07 Dec 2026 03:00:00 GMT</pubDate>
            <source>สำนักข่าว</source>
          </item>
          <item>
            <title>กรมอุตุฯ เตือน ฝุ่น PM2.5 ภาคเหนือ 🌤️ #PM25 - สำนักข่าว</title>
            <link>https://facebook.com/post/123</link>
            <description>เตือนค่าฝุ่น</description>
            <pubDate>Mon, 07 Dec 2026 02:30:00 GMT</pubDate>
            <source>Facebook</source>
          </item>
          <item>
            <title>เฝ้าระวังไฟป่าและฝุ่น PM2.5 บริเวณ อ.แม่ริม จ.เชียงใหม่ 🌤️ #ฝุ่นPM25 - กรมควบคุมมลพิษ</title>
            <link>https://air4thai.pcd.go.th/news/123</link>
            <description>&lt;a href="https://air4thai.pcd.go.th/news/123"&gt;เฝ้าระวังไฟป่าและฝุ่น PM2.5 บริเวณ อ.แม่ริม จ.เชียงใหม่&lt;/a&gt; กรมควบคุมมลพิษ</description>
            <pubDate>Mon, 07 Dec 2026 07:00:00 GMT</pubDate>
            <source>กรมควบคุมมลพิษ</source>
          </item>
        </channel>
      </rss>`;

    const parsed = parseAndSanitizeRssXml(sampleXml, "fire");
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.era).toBe("live");
    expect(parsed[0]?.category).toBe("dust");
    expect(parsed[0]?.geoCode).toBe("5007");
    expect(parsed[0]?.titleTh).not.toContain("🌤️");
    expect(parsed[0]?.titleTh).not.toContain("#ฝุ่นPM25");
    expect(parsed[0]?.summaryTh).not.toContain("กรมควบคุมมลพิษ");
    expect(parsed[0]?.sourceUrl).toBe("https://air4thai.pcd.go.th/news/123");
    assertNoForbiddenEntities(JSON.stringify(parsed));
  });

  it("GET /api/news returns no-store when upstream RSS fails and s-maxage=900 when upstream succeeds", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("error", { status: 503 })));
    const failRes = await newsRouteGet();
    expect(failRes.status).toBe(200);
    expect(failRes.headers.get("Cache-Control")).toBe("no-store");
    const failBody = (await failRes.json()) as { newsOk: boolean; items: unknown[] };
    expect(failBody.newsOk).toBe(false);
    expect(failBody.items).toHaveLength(0);

    const okXml = `<rss><channel><item><title>ไฟไหม้โกดัง อ.บางพลี จ.สมุทรปราการ</title><link>https://www.disaster.go.th/1</link><description>ปภ. เข้าควบคุมเพลิง</description><pubDate>Mon, 07 Dec 2026 07:00:00 GMT</pubDate></item></channel></rss>`;
    vi.stubGlobal("fetch", vi.fn(async () => new Response(okXml, { status: 200 })));
    const okRes = await newsRouteGet();
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("Cache-Control")).toBe(
      "public, s-maxage=900, stale-while-revalidate=1800"
    );
    const okBody = (await okRes.json()) as { newsOk: boolean; items: unknown[] };
    expect(okBody.newsOk).toBe(true);
    expect(okBody.items.length).toBeGreaterThanOrEqual(1);
  });

  it("enriches and anonymizes corporate RSS news with Gemini API using x-goog-api-key header", async () => {
    process.env.GEMINI_API_KEY = "test-gemini-secret-key";

    const mixedRssXml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0">
        <channel>
          <item>
            <title>ไฟไหม้โรงงาน บริษัท เอบีซี จำกัด อ.บางพลี จ.สมุทรปราการ - ไทยพีบีเอส</title>
            <link>https://www.thaipbs.or.th/news/content/900001</link>
            <description>เกิดเหตุเพลิงไหม้โกดังเก็บวัสดุใน อ.บางพลี</description>
            <pubDate>Mon, 07 Dec 2026 08:00:00 GMT</pubDate>
            <source>Thai PBS</source>
          </item>
          <item>
            <title>เฝ้าระวังไฟป่า อ.แม่ริม จ.เชียงใหม่ - ปภ.</title>
            <link>https://dpmreporter.disaster.go.th/portal/disaster-news/900002</link>
            <description>ติดตามจุดความร้อนในเขต อ.แม่ริม จ.เชียงใหม่</description>
            <pubDate>Mon, 07 Dec 2026 07:30:00 GMT</pubDate>
            <source>ปภ.</source>
          </item>
        </channel>
      </rss>`;

    let geminiEndpointCalled = "";
    let geminiApiKeyHeader = "";
    let geminiApiRevisionHeader = "";
    let geminiRequestBody: Record<string, unknown> | null = null;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
        const u = String(url);
        if (u.startsWith("https://news.google.com/")) {
          return new Response(mixedRssXml, { status: 200 });
        }
        if (u.startsWith("https://generativelanguage.googleapis.com/")) {
          geminiEndpointCalled = u;
          const headers = new Headers(init?.headers);
          geminiApiKeyHeader = headers.get("x-goog-api-key") ?? "";
          geminiApiRevisionHeader = headers.get("Api-Revision") ?? "";

          const bodyParsed = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown> & {
            input?: string;
          };
          geminiRequestBody = bodyParsed;
          const candidatesInput = JSON.parse(bodyParsed.input ?? "[]") as Array<{
            candidateIndex: number;
          }>;

          const aiOutput = candidatesInput.map((c, idx) =>
            idx === 0
              ? {
                  candidateIndex: c.candidateIndex,
                  keep: true,
                  category: "fire",
                  fireType: "chemical_industrial",
                  titleTh: "เพลิงไหม้สถานประกอบการอุตสาหกรรม อ.บางพลี จ.สมุทรปราการ",
                  summaryTh:
                    "เกิดเหตุเพลิงไหม้พื้นที่เก็บวัสดุใน อ.บางพลี จ.สมุทรปราการ เจ้าหน้าที่อยู่ระหว่างควบคุมเพลิงและเฝ้าระวังควัน",
                  detailParagraphsTh: [
                    "เกิดเหตุเพลิงไหม้ภายในโกดังเก็บวัสดุเขต อ.บางพลี จ.สมุทรปราการ มีกลุ่มควันลอยตามทิศลม",
                    "ประชาชนรอบพื้นที่ควรปิดหน้าต่างและเช็กทิศทางลมเทียบกับตำแหน่งบ้านอย่างต่อเนื่อง",
                  ],
                  safetyLessonTh:
                    "หลีกเลี่ยงเส้นทางรอบจุดเกิดเหตุและติดตามประกาศ ปภ. 1784 อย่างใกล้ชิด",
                }
              : {
                  candidateIndex: c.candidateIndex,
                  keep: true,
                  category: "fire",
                  fireType: "wildfire_open_burn",
                  titleTh: "เฝ้าระวังไฟป่าเขต อ.แม่ริม จ.เชียงใหม่",
                  summaryTh: "หน่วยงานท้องถิ่นติดตามจุดความร้อนและเฝ้าระวังแนวกันไฟในเขต อ.แม่ริม",
                  detailParagraphsTh: [
                    "เจ้าหน้าที่ลาดตระเวนเฝ้าระวังไฟป่าในพื้นที่ อ.แม่ริม จ.เชียงใหม่",
                    "ติดตามค่าฝุ่น PM2.5 และทิศทางลมประจำวันผ่านแอปทันไฟ",
                  ],
                  safetyLessonTh: "งดเผาในที่โล่งและเตรียมหน้ากาก N95 เมื่อค่าฝุ่นสูง",
                }
          );

          return new Response(
            JSON.stringify({
              steps: [
                {
                  type: "model_output",
                  content: [{ type: "text", text: JSON.stringify({ items: aiOutput }) }],
                },
              ],
            }),
            { status: 200 }
          );
        }
        throw new Error(`Unexpected fetch URL: ${u}`);
      })
    );

    const res = await newsRouteGet();
    expect(res.status).toBe(200);
    expect(geminiEndpointCalled).toBe("https://generativelanguage.googleapis.com/v1/interactions");
    expect(geminiEndpointCalled).not.toContain("key=");
    expect(geminiApiKeyHeader).toBe("test-gemini-secret-key");
    expect(geminiApiRevisionHeader).toBe("2026-05-20");
    expect(geminiRequestBody).not.toBeNull();
    expect(geminiRequestBody?.["model"]).toBe("gemini-3.5-flash-lite");
    expect(geminiRequestBody?.["store"]).toBe(false);
    expect(
      (geminiRequestBody?.["generation_config"] as { thinking_level?: string } | undefined)
        ?.thinking_level
    ).toBe("low");
    expect(
      (geminiRequestBody?.["response_format"] as { mime_type?: string } | undefined)?.mime_type
    ).toBe("application/json");
    expect(geminiRequestBody).not.toHaveProperty("temperature");

    const body = (await res.json()) as {
      newsOk: boolean;
      aiMode?: string;
      items: Array<{ titleTh: string; geoCode: string | null; aiEnriched?: boolean }>;
    };
    expect(body.newsOk).toBe(true);
    expect(body.aiMode).toBe("gemini");
    expect(body.items).toHaveLength(2);
    expect(body.items.every((i) => i.aiEnriched === true)).toBe(true);
    expect(body.items[0]?.geoCode).toBe("1103");
    expect(JSON.stringify(body)).not.toContain("test-gemini-secret-key");
    assertNoForbiddenEntities(JSON.stringify(body));
  });

  it("drops post-AI items that leak forbidden terms and preserves deterministic fallback for clean RSS", async () => {
    process.env.GEMINI_API_KEY = "test-gemini-secret-key";

    const mixedRssXml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0">
        <channel>
          <item>
            <title>ไฟไหม้โรงงาน บริษัท เอบีซี จำกัด อ.บางพลี</title>
            <link>https://www.thaipbs.or.th/news/content/900011</link>
            <description>ไฟไหม้โกดัง อ.บางพลี</description>
            <pubDate>Mon, 07 Dec 2026 08:00:00 GMT</pubDate>
          </item>
          <item>
            <title>เฝ้าระวังไฟป่า อ.แม่ริม จ.เชียงใหม่</title>
            <link>https://dpmreporter.disaster.go.th/portal/disaster-news/900012</link>
            <description>เฝ้าระวังไฟป่าในพื้นที่ อ.แม่ริม</description>
            <pubDate>Mon, 07 Dec 2026 07:30:00 GMT</pubDate>
          </item>
        </channel>
      </rss>`;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
        const u = String(url);
        if (u.startsWith("https://news.google.com/")) {
          return new Response(mixedRssXml, { status: 200 });
        }
        const bodyParsed = JSON.parse(String(init?.body ?? "{}")) as {
          input?: string;
        };
        const candidatesInput = JSON.parse(bodyParsed.input ?? "[]") as Array<{
          candidateIndex: number;
        }>;

        // Simulate naughty AI leaking "บริษัท" on idx 0 and "คดี" on idx 1
        const leakyOutput = candidatesInput.map((c, idx) => ({
          candidateIndex: c.candidateIndex,
          keep: true,
          category: "fire",
          fireType: "wildfire_open_burn",
          titleTh: idx === 0 ? "ไฟไหม้ บริษัท เอบีซี จำกัด" : "ติดตามคดีไฟป่า อ.แม่ริม",
          summaryTh: "สรุปเหตุการณ์",
          detailParagraphsTh: ["รายละเอียด 1", "รายละเอียด 2"],
          safetyLessonTh: "ติดตามประกาศ ปภ. 1784",
        }));

        return new Response(
          JSON.stringify({
            steps: [
              {
                type: "model_output",
                content: [{ type: "text", text: JSON.stringify({ items: leakyOutput }) }],
              },
            ],
          }),
          { status: 200 }
        );
      })
    );

    const res = await newsRouteGet();
    const body = (await res.json()) as {
      newsOk: boolean;
      aiMode?: string;
      items: Array<{ titleTh: string; geoCode: string | null; aiEnriched?: boolean }>;
    };

    expect(body.newsOk).toBe(true);
    expect(body.items).toHaveLength(1);
    expect(body.items[0]?.geoCode).toBe("5007");
    expect(body.items[0]?.aiEnriched).toBeUndefined();
    assertNoForbiddenEntities(JSON.stringify(body));
  });

  it("falls back seamlessly to rss_only when Gemini returns HTTP 429 or GEMINI_API_KEY is unset", async () => {
    const cleanRssXml = `<rss><channel><item><title>ไฟไหม้โกดัง อ.บางพลี จ.สมุทรปราการ</title><link>https://www.thaipbs.or.th/news/content/900021</link><description>เจ้าหน้าที่เข้าควบคุมเพลิงในพื้นที่ อ.บางพลี</description><pubDate>Mon, 07 Dec 2026 07:00:00 GMT</pubDate></item></channel></rss>`;

    // Case 1: GEMINI_API_KEY set, but Gemini returns 429 quota exceeded
    process.env.GEMINI_API_KEY = "test-gemini-secret-key";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: RequestInfo | URL) => {
        if (String(url).startsWith("https://news.google.com/")) {
          return new Response(cleanRssXml, { status: 200 });
        }
        return new Response("Too Many Requests", { status: 429 });
      })
    );

    const quotaRes = await newsRouteGet();
    expect(quotaRes.status).toBe(200);
    expect(quotaRes.headers.get("Cache-Control")).toBe(
      "public, s-maxage=30, stale-while-revalidate=60"
    );
    const quotaBody = (await quotaRes.json()) as {
      newsOk: boolean;
      aiMode?: string;
      items: unknown[];
    };
    expect(quotaBody.newsOk).toBe(true);
    expect(quotaBody.aiMode).toBe("rss_only");
    expect(quotaBody.items).toHaveLength(1);

    // Case 2: GEMINI_API_KEY unset -> never calls Gemini endpoint
    clearLiveNewsCache();
    delete process.env.GEMINI_API_KEY;
    const requestedUrls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: RequestInfo | URL) => {
        requestedUrls.push(String(url));
        return new Response(cleanRssXml, { status: 200 });
      })
    );

    const noKeyRes = await newsRouteGet();
    const noKeyBody = (await noKeyRes.json()) as {
      newsOk: boolean;
      aiMode?: string;
      items: unknown[];
    };
    expect(noKeyBody.newsOk).toBe(true);
    expect(noKeyBody.aiMode).toBe("rss_only");
    expect(noKeyBody.items).toHaveLength(1);
    expect(
      requestedUrls.some((u) => u.includes("generativelanguage.googleapis.com"))
    ).toBe(false);
  });

  it("fails over automatically to gemini-4-hydrogen when gemini-3.5-flash-lite returns HTTP 503", async () => {
    process.env.GEMINI_API_KEY = "test-gemini-secret-key";
    const cleanRssXml = `<rss><channel><item><title>ไฟไหม้โกดัง อ.บางพลี จ.สมุทรปราการ</title><link>https://www.thaipbs.or.th/news/content/900031</link><description>เจ้าหน้าที่ควบคุมเพลิงในพื้นที่ อ.บางพลี</description><pubDate>Mon, 07 Dec 2026 07:00:00 GMT</pubDate></item></channel></rss>`;
    const modelsTried: string[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
        const u = String(url);
        if (u.startsWith("https://news.google.com/")) {
          return new Response(cleanRssXml, { status: 200 });
        }
        const bodyParsed = JSON.parse(String(init?.body ?? "{}")) as {
          model?: string;
          input?: string;
        };
        modelsTried.push(bodyParsed.model ?? "");
        if (bodyParsed.model === "gemini-3.5-flash-lite") {
          return new Response(
            JSON.stringify({ error: { message: "high demand", code: "service_unavailable" } }),
            { status: 503 }
          );
        }
        const candidatesInput = JSON.parse(bodyParsed.input ?? "[]") as Array<{
          candidateIndex: number;
        }>;
        const aiOutput = candidatesInput.map((c) => ({
          candidateIndex: c.candidateIndex,
          keep: true,
          category: "fire",
          fireType: "chemical_industrial",
          titleTh: "เพลิงไหม้โกดังเก็บวัสดุ อ.บางพลี จ.สมุทรปราการ",
          summaryTh: "เจ้าหน้าที่ควบคุมเพลิงในพื้นที่ อ.บางพลี จ.สมุทรปราการ แล้ว",
          detailParagraphsTh: [
            "เกิดเหตุเพลิงไหม้โกดังเก็บวัสดุในพื้นที่ อ.บางพลี จ.สมุทรปราการ",
            "ติดตามทิศทางลมและแนวพัดพาควันรอบพื้นที่อย่างใกล้ชิด",
          ],
          safetyLessonTh: "หลีกเลี่ยงเส้นทางรอบจุดเกิดเหตุและติดตามประกาศ ปภ. 1784",
        }));
        return new Response(
          JSON.stringify({
            steps: [
              {
                type: "model_output",
                content: [{ type: "text", text: JSON.stringify({ items: aiOutput }) }],
              },
            ],
          }),
          { status: 200 }
        );
      })
    );

    const res = await newsRouteGet();
    expect(res.status).toBe(200);
    expect(modelsTried).toEqual(["gemini-3.5-flash-lite", "gemini-4-hydrogen"]);

    const body = (await res.json()) as {
      newsOk: boolean;
      aiMode?: string;
      items: Array<{ aiEnriched?: boolean }>;
    };
    expect(body.newsOk).toBe(true);
    expect(body.aiMode).toBe("gemini");
    expect(body.items).toHaveLength(1);
    expect(body.items[0]?.aiEnriched).toBe(true);
  });

  it("reuses the last good AI summary when Gemini later fails, and skips a model for a while after HTTP 429", async () => {
    process.env.GEMINI_API_KEY = "test-gemini-secret-key";
    const cleanRssXml = `<rss><channel><item><title>ไฟไหม้โกดัง อ.บางพลี จ.สมุทรปราการ</title><link>https://www.thaipbs.or.th/news/content/900041</link><description>เจ้าหน้าที่ควบคุมเพลิงในพื้นที่ อ.บางพลี</description><pubDate>Mon, 07 Dec 2026 07:00:00 GMT</pubDate></item></channel></rss>`;
    const aiSummary = "เจ้าหน้าที่ควบคุมเพลิงในพื้นที่ อ.บางพลี จ.สมุทรปราการ ได้แล้ว";
    let geminiMode: "ok" | "down" = "ok";
    const modelsTried: string[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
        if (String(url).startsWith("https://news.google.com/")) {
          return new Response(cleanRssXml, { status: 200 });
        }
        const bodyParsed = JSON.parse(String(init?.body ?? "{}")) as {
          model?: string;
          input?: string;
        };
        modelsTried.push(bodyParsed.model ?? "");
        if (geminiMode === "down") {
          return bodyParsed.model === "gemini-4-hydrogen"
            ? new Response("quota", { status: 429 })
            : new Response("high demand", { status: 503 });
        }
        const candidatesInput = JSON.parse(bodyParsed.input ?? "[]") as Array<{
          candidateIndex: number;
        }>;
        const aiOutput = candidatesInput.map((c) => ({
          candidateIndex: c.candidateIndex,
          keep: true,
          category: "fire",
          fireType: "chemical_industrial",
          titleTh: "เพลิงไหม้โกดังเก็บวัสดุ อ.บางพลี จ.สมุทรปราการ",
          summaryTh: aiSummary,
          detailParagraphsTh: ["เกิดเหตุเพลิงไหม้โกดังเก็บวัสดุในพื้นที่ อ.บางพลี จ.สมุทรปราการ"],
          safetyLessonTh: "หลีกเลี่ยงเส้นทางรอบจุดเกิดเหตุและติดตามประกาศ ปภ. 1784",
        }));
        return new Response(
          JSON.stringify({
            steps: [
              {
                type: "model_output",
                content: [{ type: "text", text: JSON.stringify({ items: aiOutput }) }],
              },
            ],
          }),
          { status: 200 }
        );
      })
    );

    type Body = {
      aiMode?: string;
      items: Array<{ summaryTh: string; aiEnriched?: boolean }>;
    };

    // 1) Gemini works: fresh AI summary.
    const first = (await (await newsRouteGet()).json()) as Body;
    expect(first.aiMode).toBe("gemini");
    expect(first.items[0]?.summaryTh).toBe(aiSummary);

    // 2) Gemini down (503 + 429): the earlier AI summary is reused, not the generic text.
    geminiMode = "down";
    const { clearLiveNewsCacheForTests } = await import("@/lib/server/newsService");
    clearLiveNewsCacheForTests();
    modelsTried.length = 0;
    const secondRes = await newsRouteGet();
    expect(secondRes.headers.get("Cache-Control")).toBe(
      "public, s-maxage=30, stale-while-revalidate=60"
    );
    const second = (await secondRes.json()) as Body;
    expect(modelsTried).toEqual(["gemini-3.5-flash-lite", "gemini-4-hydrogen"]);
    expect(second.aiMode).toBe("gemini_cached");
    expect(second.items).toHaveLength(1);
    expect(second.items[0]?.summaryTh).toBe(aiSummary);
    expect(second.items[0]?.aiEnriched).toBe(true);

    // 3) The model that returned 429 is skipped on the next request.
    clearLiveNewsCacheForTests();
    modelsTried.length = 0;
    await newsRouteGet();
    expect(modelsTried).toEqual(["gemini-3.5-flash-lite"]);
  });
});
