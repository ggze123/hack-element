import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { normalizeCommunityImages } from "@/lib/community/communityPost";
import {
  detectImageMimeFromMagicBytes,
  MAX_COMMUNITY_IMAGE_BYTES,
  uploadCommunityImage,
} from "@/lib/server/communityImageStore";
import {
  anonymizeCommunityDraftsWithGemini,
  clearCommunityGeminiCooldowns,
} from "@/lib/server/communityGeminiDraft";
import {
  ingestApifyDataset,
  normalizeApifyRawItem,
} from "@/lib/server/apifyGroupSync";
import {
  insertPendingDrafts,
  readAdminCommunityState,
  readCommunityPosts,
  resetCommunityRateLimitForTest,
  resetCommunityStoreForTest,
  type NewPendingDraft,
} from "@/lib/server/communityStore";
import { GET as communityGET, PATCH as communityPATCH, POST as communityPOST } from "@/app/api/community/route";
import { GET as apifyGET, POST as apifyPOST } from "@/app/api/apify/sync/route";
import { POST as imagePOST } from "@/app/api/community/images/route";

describe("image magic bytes & URL validation", () => {
  it("detects valid JPEG, PNG, and WebP magic bytes and rejects disguised files", () => {
    expect(detectImageMimeFromMagicBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(
      detectImageMimeFromMagicBytes(
        new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])
      )
    ).toBe("image/png");
    expect(
      detectImageMimeFromMagicBytes(
        new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50])
      )
    ).toBe("image/webp");
    expect(detectImageMimeFromMagicBytes(new TextEncoder().encode("<svg><script/></svg>"))).toBeNull();
  });

  it("enforces file size limit and Supabase presence in uploadCommunityImage", async () => {
    vi.stubEnv("SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    try {
      const tooBig = new Uint8Array(MAX_COMMUNITY_IMAGE_BYTES + 1);
      tooBig[0] = 0xff;
      tooBig[1] = 0xd8;
      tooBig[2] = 0xff;
      expect(await uploadCommunityImage(tooBig)).toMatchObject({ ok: false, status: 413 });

      const badMime = new TextEncoder().encode("not an image");
      expect(await uploadCommunityImage(badMime)).toMatchObject({ ok: false, status: 415 });

      const validJpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00]);
      expect(await uploadCommunityImage(validJpg)).toMatchObject({ ok: false, status: 503 });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("validates community image arrays and blocks external URL injection or traversal", () => {
    const prefix = "https://proj.supabase.co/storage/v1/object/public/community-images/";
    const p1 = "posts/2026-12/11111111-1111-4111-8111-111111111111.webp";
    const valid = [{ url: `${prefix}${p1}`, path: p1 }];

    expect(normalizeCommunityImages(valid, prefix)).toEqual(valid);
    expect(normalizeCommunityImages(undefined, prefix)).toEqual([]);
    expect(
      normalizeCommunityImages(
        [{ url: `https://evil.example/${p1}`, path: p1 }],
        prefix
      )
    ).toBe("invalid");
    expect(
      normalizeCommunityImages(
        [{ url: `${prefix}posts/2026-12/../secret.webp`, path: "posts/2026-12/../secret.webp" }],
        prefix
      )
    ).toBe("invalid");
    expect(normalizeCommunityImages([valid[0], valid[0], valid[0], valid[0]], prefix)).toBe("invalid");
  });
});

describe("communityGeminiDraft anonymizer", () => {
  beforeEach(() => clearCommunityGeminiCooldowns());
  afterEach(() => clearCommunityGeminiCooldowns());

  it("parses Gemini Interactions JSON output and filters keep: false", async () => {
    const mockFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          steps: [
            {
              type: "model_output",
              content: [
                {
                  type: "text",
                  text: JSON.stringify({
                    items: [
                      {
                        candidateIndex: 0,
                        keep: true,
                        category: "fire",
                        fireType: "chemical_industrial",
                        titleTh: "เพลิงไหม้โกดังสินค้า อ.บางพลี จ.สมุทรปราการ",
                        detailParagraphsTh: [
                          "เกิดเหตุเพลิงไหม้โกดังเก็บสินค้าในเขต อ.บางพลี มีกลุ่มควันสีดำหนาแน่น",
                        ],
                      },
                      {
                        candidateIndex: 1,
                        keep: false,
                        category: "fire",
                        fireType: "ambiguous_precautionary",
                        titleTh: "",
                        detailParagraphsTh: [],
                      },
                    ],
                  }),
                },
              ],
            },
          ],
        }),
        { status: 200 }
      )
    );

    const outcome = await anonymizeCommunityDraftsWithGemini({
      candidates: [
        { candidateIndex: 0, scrubbedText: "ไฟไหม้โกดังบริษัทตัวอย่าง อ.บางพลี" },
        { candidateIndex: 1, scrubbedText: "ขายเครื่องดับเพลิงราคาถูก" },
      ],
      apiKey: "test-gemini-key",
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    expect(outcome.aiUsed).toBe(true);
    expect(outcome.resultsByIndex.get(0)?.keep).toBe(true);
    expect(outcome.resultsByIndex.get(0)?.titleTh).toContain("โกดังสินค้า");
    expect(outcome.resultsByIndex.get(1)?.keep).toBe(false);
  });

  it("falls back gracefully when Gemini fails", async () => {
    const mockFetch = vi.fn(async () => new Response("rate limit", { status: 429 }));
    const outcome = await anonymizeCommunityDraftsWithGemini({
      candidates: [{ candidateIndex: 0, scrubbedText: "ไฟไหม้ป่า อ.แม่ริม" }],
      apiKey: "test-gemini-key",
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(outcome.aiUsed).toBe(false);
    expect(outcome.resultsByIndex.size).toBe(0);
  });
});

describe("apifyGroupSync & /api/apify/sync", () => {
  const now = Date.parse("2026-12-10T02:00:00Z");

  beforeEach(() => {
    vi.stubEnv("APIFY_API_TOKEN", "apify-test-token");
    vi.stubEnv("APIFY_ACTOR_ID", "apify~facebook-groups-scraper");
    vi.stubEnv("APIFY_FACEBOOK_GROUP_URLS", "https://www.facebook.com/groups/firewatch");
    vi.stubEnv("COMMUNITY_SUBMIT_CODE", "admin-code-999");
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubEnv("SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    resetCommunityStoreForTest();
    resetCommunityRateLimitForTest();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    resetCommunityStoreForTest();
    resetCommunityRateLimitForTest();
  });

  it("normalizes Apify Facebook group items", () => {
    const item = normalizeApifyRawItem(
      {
        postId: "99887766",
        text: "ไฟไหม้หญ้าข้างทาง อ.บางพลี",
        url: "https://www.facebook.com/groups/1/posts/99887766?fbclid=abc",
        time: Math.floor((now - 60_000) / 1000),
      },
      now
    );
    expect(item).toMatchObject({
      postId: "99887766",
      externalId: "apify:99887766",
      postUrl: "https://www.facebook.com/groups/1/posts/99887766",
    });
  });

  it("filters irrelevant/stale posts, scrubs PII, flags forbidden company names, and deduplicates across runs", async () => {
    const mockFetch = vi.fn(async () =>
      new Response(
        JSON.stringify([
          {
            postId: "post-fire-clean",
            text: "ไฟไหม้ป่าบนดอย อ.แม่ริม จ.เชียงใหม่ โทร 081-111-2222",
            url: "https://www.facebook.com/groups/1/posts/1",
            time: new Date(now - 3600_000).toISOString(),
          },
          {
            postId: "post-fire-brand",
            text: "ไฟไหม้โกดังบริษัท สมมติ จำกัด อ.บางพลี จ.สมุทรปราการ ควันดำมาก",
            url: "https://www.facebook.com/groups/1/posts/2",
            time: new Date(now - 7200_000).toISOString(),
          },
          {
            postId: "post-irrelevant",
            text: "ขายทุเรียนหมอนทองราคาถูก ส่งฟรีทั่วไทย",
            url: "https://www.facebook.com/groups/1/posts/3",
            time: new Date(now - 3600_000).toISOString(),
          },
          {
            postId: "post-too-old",
            text: "ไฟไหม้ตลาดเก่า อ.แม่ริม",
            url: "https://www.facebook.com/groups/1/posts/4",
            time: new Date(now - 45 * 24 * 3600_000).toISOString(),
          },
        ]),
        { status: 200 }
      )
    );

    const first = await ingestApifyDataset("dataset12345", {
      nowMs: now,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.summary).toEqual({
      fetched: 4,
      irrelevant: 2,
      duplicate: 0,
      imported: 2,
      flagged: 1,
      aiUsed: false,
    });

    const state = await readAdminCommunityState(now);
    const flagged = state.pending.find((d) => d.id === "community-apify-post-fire-brand");
    const clean = state.pending.find((d) => d.id === "community-apify-post-fire-clean");
    expect(flagged?.complianceFlagged).toBe(true);
    expect(clean?.complianceFlagged).toBe(false);
    expect(clean?.draftText).not.toContain("081-111-2222");

    // Running again with the same dataset must skip both as duplicates
    const second = await ingestApifyDataset("dataset12345", {
      nowMs: now,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(second.ok).toBe(true);
    if (second.ok) {
      expect(second.summary.imported).toBe(0);
      expect(second.summary.duplicate).toBe(2);
    }
  });

  it("guards /api/apify/sync with code and supports async run start + status polling", async () => {
    const unauth = await apifyPOST(
      new Request("http://t.test/api/apify/sync", {
        method: "POST",
        body: JSON.stringify({ code: "wrong", mode: "run" }),
      })
    );
    expect(unauth.status).toBe(401);

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { id: "runABC123", status: "READY" } }), {
          status: 201,
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: { id: "runABC123", status: "RUNNING", defaultDatasetId: "dsXYZ789" },
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: { id: "runABC123", status: "SUCCEEDED", defaultDatasetId: "dsXYZ789" },
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              postId: "777",
              text: "ไฟไหม้ป่าใกล้หมู่บ้าน อ.แม่ริม จ.เชียงใหม่",
              url: "https://www.facebook.com/groups/1/posts/777",
              time: Date.now(),
            },
          ]),
          { status: 200 }
        )
      );

    const startRes = await apifyPOST(
      new Request("http://t.test/api/apify/sync", {
        method: "POST",
        body: JSON.stringify({ code: "admin-code-999", mode: "run", maxPosts: 12 }),
      })
    );
    expect(startRes.status).toBe(200);
    expect(await startRes.json()).toMatchObject({ ok: true, runId: "runABC123", status: "READY" });
    const startInit = fetchSpy.mock.calls[0]?.[1] as { body?: string } | undefined;
    expect(JSON.parse(startInit?.body ?? "{}")).toMatchObject({
      resultsLimit: 12,
      viewOption: "CHRONOLOGICAL",
    });

    const runningRes = await apifyGET(
      new Request("http://t.test/api/apify/sync?runId=runABC123", {
        headers: { "x-submit-code": "admin-code-999" },
      })
    );
    expect(await runningRes.json()).toMatchObject({ ok: true, status: "RUNNING" });

    const doneRes = await apifyGET(
      new Request("http://t.test/api/apify/sync?runId=runABC123", {
        headers: { "x-submit-code": "admin-code-999" },
      })
    );
    expect(await doneRes.json()).toMatchObject({
      ok: true,
      status: "SUCCEEDED",
      summary: { imported: 1 },
    });
    expect(fetchSpy).toHaveBeenCalled();

    for (const badCount of [0, 51, 10.5]) {
      const badRes = await apifyPOST(
        new Request("http://t.test/api/apify/sync", {
          method: "POST",
          body: JSON.stringify({ code: "admin-code-999", mode: "run", maxPosts: badCount }),
        })
      );
      expect(badRes.status).toBe(400);
    }
  });
});

describe("/api/community PATCH moderation & image upload guards", () => {
  beforeEach(() => {
    vi.stubEnv("COMMUNITY_SUBMIT_CODE", "admin-code-999");
    vi.stubEnv("SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    resetCommunityStoreForTest();
    resetCommunityRateLimitForTest();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    resetCommunityStoreForTest();
    resetCommunityRateLimitForTest();
  });

  it("blocks approval when edited text still contains forbidden company entity, then approves once cleaned", async () => {
    const now = Date.now();
    const draft: NewPendingDraft = {
      id: "community-apify-50",
      externalId: "apify:50",
      sourceKind: "apify",
      category: "fire",
      fireType: "chemical_industrial",
      titleTh: "ไฟไหม้โกดังบริษัทตัวอย่าง อ.บางพลี",
      summaryTh: "ไฟไหม้โกดังบริษัทตัวอย่าง อ.บางพลี",
      detailParagraphsTh: ["ไฟไหม้โกดังบริษัทตัวอย่าง อ.บางพลี"],
      safetyLessonTh: "โทร 199",
      displayDateTh: "10 ธ.ค. 2569",
      yearBe: 2569,
      sortTimestampMs: now,
      placeLabelTh: "อ.บางพลี จ.สมุทรปราการ",
      geoCode: "1103",
      sourceNameTh: "กลุ่มอาสาเฝ้าระวังไฟ",
      sourceUrl: "https://www.facebook.com/groups/1/posts/50",
      images: [],
      draftText: "ไฟไหม้โกดังบริษัทตัวอย่าง อ.บางพลี",
      aiEnriched: false,
      complianceFlagged: true,
      flagReasonTh: "พบคำต้องห้าม",
    };
    await insertPendingDrafts([draft], now);

    const adminGet = await communityGET(
      new Request("http://t.test/api/community?scope=admin", {
        headers: { "x-submit-code": "admin-code-999" },
      })
    );
    expect(adminGet.status).toBe(200);
    expect(((await adminGet.json()) as { pending: unknown[] }).pending).toHaveLength(1);

    // Try approving without removing บริษัท -> blocked with 422
    const blocked = await communityPATCH(
      new Request("http://t.test/api/community", {
        method: "PATCH",
        body: JSON.stringify({
          code: "admin-code-999",
          action: "approve",
          id: "community-apify-50",
          text: "ไฟไหม้โกดังบริษัทตัวอย่าง อ.บางพลี จ.สมุทรปราการ",
        }),
      })
    );
    expect(blocked.status).toBe(422);

    const imgUrl =
      "https://proj.supabase.co/storage/v1/object/public/community-images/posts/2026-12/11111111-1111-4111-8111-111111111111.webp";
    const approved = await communityPATCH(
      new Request("http://t.test/api/community", {
        method: "PATCH",
        body: JSON.stringify({
          code: "admin-code-999",
          action: "approve",
          id: "community-apify-50",
          text: "ไฟไหม้โกดังเก็บสินค้า อ.บางพลี จ.สมุทรปราการ ควันลอยไปทางทิศใต้",
          images: [
            {
              url: imgUrl,
              path: "posts/2026-12/11111111-1111-4111-8111-111111111111.webp",
            },
          ],
        }),
      })
    );
    expect(approved.status).toBe(200);

    const liveItems = await readCommunityPosts();
    expect(liveItems).toHaveLength(1);
    expect(liveItems[0]?.imageUrls).toEqual([imgUrl]);
  });

  it("rejects unauthorized image upload and rejects invalid image array on POST /api/community", async () => {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: "image/jpeg" }));

    const unauthImg = await imagePOST(
      new Request("http://t.test/api/community/images", {
        method: "POST",
        body: form,
      })
    );
    expect(unauthImg.status).toBe(401);

    const badImgPost = await communityPOST(
      new Request("http://t.test/api/community", {
        method: "POST",
        body: JSON.stringify({
          code: "admin-code-999",
          text: "ไฟไหม้ป่า อ.แม่ริม เชียงใหม่ มีควันมาก",
          images: [{ url: "https://evil.example/evil.png", path: "../evil.png" }],
        }),
      })
    );
    expect(badImgPost.status).toBe(400);
  });
});
