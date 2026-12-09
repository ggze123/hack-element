import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NewsSnapshot } from "@/lib/server/newsSnapshotStore";

const store = vi.hoisted(() => ({
  saved: null as NewsSnapshot | null,
  writeOk: true,
}));

vi.mock("@/lib/server/newsSnapshotStore", () => ({
  readNewsSnapshot: vi.fn(async () => store.saved),
  writeNewsSnapshot: vi.fn(async (snapshot: NewsSnapshot) => {
    if (!store.writeOk) return false;
    store.saved = snapshot;
    return true;
  }),
}));

import { GET as newsRouteGet } from "@/app/api/news/route";
import { assertNoForbiddenEntities } from "@/lib/compliance/forbiddenGuard";
import { clearLiveNewsCache, refreshNewsSnapshot } from "@/lib/server/newsService";

const RSS_XML = `<rss><channel><item><title>ไฟไหม้โกดัง อ.บางพลี จ.สมุทรปราการ</title><link>https://www.thaipbs.or.th/news/content/900051</link><description>เจ้าหน้าที่ควบคุมเพลิงในพื้นที่ อ.บางพลี</description><pubDate>Mon, 07 Dec 2026 07:00:00 GMT</pubDate></item></channel></rss>`;
const AI_SUMMARY = "เจ้าหน้าที่ควบคุมเพลิงในพื้นที่ อ.บางพลี จ.สมุทรปราการ ได้แล้ว";

function geminiOk(input: string): Response {
  const candidates = JSON.parse(input) as Array<{ candidateIndex: number }>;
  const items = candidates.map((c) => ({
    candidateIndex: c.candidateIndex,
    keep: true,
    category: "fire",
    fireType: "chemical_industrial",
    titleTh: "เพลิงไหม้โกดังเก็บวัสดุ อ.บางพลี จ.สมุทรปราการ",
    summaryTh: AI_SUMMARY,
    detailParagraphsTh: ["เกิดเหตุเพลิงไหม้โกดังเก็บวัสดุในพื้นที่ อ.บางพลี จ.สมุทรปราการ"],
    safetyLessonTh: "หลีกเลี่ยงเส้นทางรอบจุดเกิดเหตุและติดตามประกาศ ปภ. 1784",
  }));
  return new Response(
    JSON.stringify({
      steps: [{ type: "model_output", content: [{ type: "text", text: JSON.stringify({ items }) }] }],
    }),
    { status: 200 }
  );
}

/** Gemini fails the first `failCalls` calls (503), then succeeds. */
function stubFetch(failCalls: number): { models: string[] } {
  const seen = { models: [] as string[] };
  let geminiCalls = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      if (String(url).startsWith("https://news.google.com/")) {
        return new Response(RSS_XML, { status: 200 });
      }
      const body = JSON.parse(String(init?.body ?? "{}")) as { model?: string; input?: string };
      seen.models.push(body.model ?? "");
      geminiCalls += 1;
      if (geminiCalls <= failCalls) {
        return new Response("high demand", { status: 503 });
      }
      return geminiOk(body.input ?? "[]");
    })
  );
  return seen;
}

describe("scheduled news snapshot", () => {
  const originalKey = process.env.GEMINI_API_KEY;
  const noSleep = async () => {};

  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-gemini-secret-key";
    store.saved = null;
    store.writeOk = true;
    clearLiveNewsCache();
  });

  afterEach(() => {
    clearLiveNewsCache();
    vi.unstubAllGlobals();
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
  });

  it("retries across attempts when both models are busy, then stores the AI result", async () => {
    // Attempt 1: flash-lite 503, hydrogen 503. Attempt 2: flash-lite succeeds.
    const seen = stubFetch(2);
    const sleeps: number[] = [];
    const result = await refreshNewsSnapshot({
      retryDelayMs: 20_000,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });

    expect(result).toMatchObject({ ok: true, reason: "SNAPSHOT_WRITTEN", attempts: 2, itemCount: 1 });
    expect(seen.models).toEqual(["gemini-3.5-flash-lite", "gemini-4-hydrogen", "gemini-3.5-flash-lite"]);
    expect(sleeps).toEqual([20_000]);
    expect(store.saved?.items[0]?.summaryTh).toBe(AI_SUMMARY);
    assertNoForbiddenEntities(JSON.stringify(store.saved));
  });

  it("never overwrites the last good snapshot when every attempt fails", async () => {
    stubFetch(0);
    await refreshNewsSnapshot({ sleep: noSleep });
    const good = store.saved;
    expect(good).not.toBeNull();

    clearLiveNewsCache();
    stubFetch(Number.MAX_SAFE_INTEGER);
    const result = await refreshNewsSnapshot({ maxAttempts: 2, sleep: noSleep });

    expect(result).toMatchObject({ ok: false, reason: "GEMINI_UNAVAILABLE", attempts: 2 });
    expect(store.saved).toBe(good);
  });

  it("summarizes more than 8 news in batches and stores only AI-summarized, compliant items", async () => {
    const places = ["บางพลี", "บางบ่อ", "พานทอง", "ศรีราชา", "ปลวกแดง", "บ้านฉาง", "บางปะกง", "เมืองระยอง", "บ้านบึง", "สัตหีบ"];
    // Each feed returns at most 6 items, so split 10 places across the two feeds.
    const rssFor = (subset: string[], offset: number) =>
      `<rss><channel>${subset
        .map(
          (p, i) =>
            `<item><title>ไฟไหม้โกดัง อ.${p}</title><link>https://www.thaipbs.or.th/news/content/9100${i + offset}</link><description>x</description><pubDate>Mon, 07 Dec 2026 0${(i + offset) % 9}:00:00 GMT</pubDate></item>`
        )
        .join("")}</channel></rss>`;
    const fireRss = rssFor(places.slice(0, 5), 0);
    const dustRss = rssFor(places.slice(5), 5);
    const batchSizes: number[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
        const u = String(url);
        if (u.startsWith("https://news.google.com/")) {
          return new Response(u.includes("PM2.5") ? dustRss : fireRss, { status: 200 });
        }
        const body = JSON.parse(String(init?.body ?? "{}")) as { input?: string };
        const input = JSON.parse(body.input ?? "[]") as Array<{ candidateIndex: number; title: string }>;
        batchSizes.push(input.length);
        const items = input.map((c) => ({
          candidateIndex: c.candidateIndex,
          keep: true,
          category: "fire",
          fireType: "chemical_industrial",
          titleTh: `สรุป: ${c.title}`,
          // One item fails the forbidden-entity check and must be left out.
          summaryTh: c.title.includes("พานทอง") ? "บริษัท ตัวอย่าง จำกัด เกิดเหตุ" : `AI สรุป ${c.title}`,
          detailParagraphsTh: [`รายละเอียด ${c.title}`],
          safetyLessonTh: "ติดตามประกาศ ปภ. 1784",
        }));
        return new Response(
          JSON.stringify({
            steps: [{ type: "model_output", content: [{ type: "text", text: JSON.stringify({ items }) }] }],
          }),
          { status: 200 }
        );
      })
    );

    const result = await refreshNewsSnapshot({ sleep: noSleep });

    expect(batchSizes.length).toBeGreaterThanOrEqual(2);
    expect(Math.max(...batchSizes)).toBeLessThanOrEqual(8);
    expect(result.ok).toBe(true);
    const saved = store.saved?.items ?? [];
    expect(saved.length).toBe(result.itemCount);
    expect(saved.length).toBe(batchSizes.reduce((a, b) => a + b, 0) - 1);
    expect(saved.every((i) => i.aiEnriched === true)).toBe(true);
    expect(saved.some((i) => i.titleTh.includes("พานทอง"))).toBe(false);
    assertNoForbiddenEntities(JSON.stringify(store.saved));
  });

  it("/api/news serves the snapshot without calling Gemini", async () => {
    store.saved = {
      version: 1,
      fetchedAtIso: new Date().toISOString(),
      items: [
        {
          id: "live-snapshot",
          era: "live",
          category: "fire",
          fireType: "chemical_industrial",
          titleTh: "เพลิงไหม้โกดังเก็บวัสดุ อ.บางพลี จ.สมุทรปราการ",
          summaryTh: AI_SUMMARY,
          detailParagraphsTh: [AI_SUMMARY],
          safetyLessonTh: "ติดตามประกาศ ปภ. 1784",
          displayDateTh: "7 ธ.ค. 2569",
          yearBe: 2569,
          sortTimestampMs: 1796630400000,
          placeLabelTh: "อ.บางพลี จ.สมุทรปราการ",
          geoCode: null,
          sourceNameTh: "Thai PBS",
          sourceUrl: "https://www.thaipbs.or.th/news/content/900051",
          aiEnriched: true,
        },
      ],
    };
    const fetchMock = vi.fn(async () => new Response("unexpected", { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);

    const res = await newsRouteGet();
    const body = (await res.json()) as { aiMode?: string; items: Array<{ summaryTh: string }> };

    expect(fetchMock).not.toHaveBeenCalled();
    expect(body.aiMode).toBe("gemini");
    expect(body.items[0]?.summaryTh).toBe(AI_SUMMARY);
    expect(res.headers.get("Cache-Control")).toBe("public, s-maxage=900, stale-while-revalidate=1800");
  });

  it("/api/news ignores a snapshot older than 24 hours and fetches live", async () => {
    store.saved = {
      version: 1,
      fetchedAtIso: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
      items: [],
    };
    stubFetch(0);

    const body = (await (await newsRouteGet()).json()) as { aiMode?: string; items: unknown[] };
    expect(body.aiMode).toBe("gemini");
    expect(body.items).toHaveLength(1);
  });

  it("preserves prior snapshot AI items from Blob on cold container when batch 2 fails all retries", async () => {
    const places = ["บางพลี", "บางบ่อ", "พานทอง", "ศรีราชา", "ปลวกแดง", "บ้านฉาง", "บางปะกง", "เมืองระยอง", "บ้านบึง", "สัตหีบ"];
    const rssFor = (subset: string[], offset: number) =>
      `<rss><channel>${subset
        .map(
          (p, i) =>
            `<item><title>ไฟไหม้โกดัง อ.${p}</title><link>https://www.thaipbs.or.th/news/content/9200${i + offset}</link><description>x</description><pubDate>Mon, 07 Dec 2026 0${(i + offset) % 9}:00:00 GMT</pubDate></item>`
        )
        .join("")}</channel></rss>`;
    const fireRss = rssFor(places.slice(0, 5), 0);
    const dustRss = rssFor(places.slice(5), 5);

    // Seed an existing Blob snapshot from an earlier run
    store.saved = {
      version: 1,
      fetchedAtIso: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
      items: places.map((p, idx) => ({
        id: `prev-${idx}`,
        era: "live" as const,
        category: "fire" as const,
        fireType: "chemical_industrial" as const,
        titleTh: `สรุปเดิม: ${p}`,
        summaryTh: `สรุปเดิม ${p}`,
        detailParagraphsTh: [`รายละเอียดเดิม ${p}`],
        safetyLessonTh: "ติดตามประกาศ ปภ. 1784",
        displayDateTh: "7 ธ.ค. 2569",
        yearBe: 2569,
        sortTimestampMs: Date.now() - 30 * 60 * 1000 - idx * 1000,
        placeLabelTh: `อ.${p}`,
        geoCode: null,
        sourceNameTh: "Thai PBS",
        sourceUrl: `https://www.thaipbs.or.th/news/content/9200${idx}`,
        aiEnriched: true,
      })),
    };

    // Simulate cold container (empty in-memory map)
    clearLiveNewsCache();

    let geminiBatchCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
        const u = String(url);
        if (u.startsWith("https://news.google.com/")) {
          return new Response(u.includes("PM2.5") ? dustRss : fireRss, { status: 200 });
        }
        geminiBatchCalls += 1;
        // Batch 1 (call 1) succeeds; Batch 2 (subsequent calls) fails with 503
        if (geminiBatchCalls > 1) {
          return new Response("high demand", { status: 503 });
        }
        const body = JSON.parse(String(init?.body ?? "{}")) as { input?: string };
        const input = JSON.parse(body.input ?? "[]") as Array<{ candidateIndex: number; title: string }>;
        const items = input.map((c) => ({
          candidateIndex: c.candidateIndex,
          keep: true,
          category: "fire",
          fireType: "chemical_industrial",
          titleTh: `สรุปใหม่: ${c.title}`,
          summaryTh: `AI ใหม่ ${c.title}`,
          detailParagraphsTh: [`รายละเอียด ${c.title}`],
          safetyLessonTh: "ติดตามประกาศ ปภ. 1784",
        }));
        return new Response(
          JSON.stringify({
            steps: [{ type: "model_output", content: [{ type: "text", text: JSON.stringify({ items }) }] }],
          }),
          { status: 200 }
        );
      })
    );

    const res = await refreshNewsSnapshot({ maxAttempts: 1, sleep: noSleep });
    expect(res.ok).toBe(true);
    // All 10 articles remain in the snapshot (new from batch 1 + recalled from prior Blob snapshot for batch 2)
    expect(store.saved?.items).toHaveLength(10);
    expect(store.saved?.items.some((i) => i.titleTh.startsWith("สรุปเดิม:"))).toBe(true);
  });
});
