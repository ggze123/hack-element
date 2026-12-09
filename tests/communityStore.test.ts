import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NewsItem } from "@/data/fireNewsArchive";

const blobMocks = vi.hoisted(() => {
  class MockBlobNotFoundError extends Error {}
  class MockBlobPreconditionFailedError extends Error {}
  return {
    MockBlobNotFoundError,
    MockBlobPreconditionFailedError,
    get: vi.fn(),
    put: vi.fn(),
  };
});

vi.mock("@vercel/blob", () => ({
  BlobNotFoundError: blobMocks.MockBlobNotFoundError,
  BlobPreconditionFailedError: blobMocks.MockBlobPreconditionFailedError,
  get: blobMocks.get,
  put: blobMocks.put,
}));

import {
  addCommunityPost,
  readCommunityPostsResult,
} from "@/lib/server/communityStore";

function makeItem(id: string, ts: number): NewsItem {
  return {
    id,
    era: "live",
    category: "fire",
    fireType: "wildfire_open_burn",
    titleTh: `ข่าว ${id}`,
    summaryTh: `สรุป ${id}`,
    detailParagraphsTh: [`รายละเอียด ${id}`],
    safetyLessonTh: "ติดตามประกาศ ปภ. 1784",
    displayDateTh: "9 ธ.ค. 2569",
    yearBe: 2569,
    sortTimestampMs: ts,
    placeLabelTh: "อ.แม่ริม จ.เชียงใหม่",
    geoCode: "5007",
    sourceNameTh: "กลุ่มอาสาเฝ้าระวังไฟ",
    sourceUrl: null,
    community: true,
  };
}

describe("communityStore Blob durability & optimistic concurrency", () => {
  const prevToken = process.env.BLOB_READ_WRITE_TOKEN;

  beforeEach(() => {
    process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_test_token";
    blobMocks.get.mockReset();
    blobMocks.put.mockReset();
  });

  afterEach(() => {
    if (prevToken === undefined) delete process.env.BLOB_READ_WRITE_TOKEN;
    else process.env.BLOB_READ_WRITE_TOKEN = prevToken;
  });

  it("aborts addCommunityPost without calling put() on transient Blob read errors", async () => {
    blobMocks.get.mockRejectedValueOnce(new Error("Vercel Blob timeout"));
    const now = Date.parse("2026-12-09T10:00:00Z");

    const ok = await addCommunityPost(makeItem("community-new", now), now);
    expect(ok).toBe(false);
    expect(blobMocks.put).not.toHaveBeenCalled();

    blobMocks.get.mockRejectedValueOnce(new Error("Vercel Blob timeout"));
    const readRes = await readCommunityPostsResult(now);
    expect(readRes).toEqual({ ok: false, items: [] });
  });

  it("retries on BlobPreconditionFailedError using refreshed ETag and creates initial blob on BlobNotFoundError", async () => {
    const now = Date.parse("2026-12-09T10:00:00Z");
    const existing = makeItem("community-existing", now - 1000);
    const concurrent = makeItem("community-concurrent", now - 500);
    const incoming = makeItem("community-incoming", now);

    // 1st read sees etag-1, put conflicts; 2nd read sees etag-2 with concurrent item, put succeeds
    blobMocks.get
      .mockResolvedValueOnce({
        statusCode: 200,
        stream: new Response(JSON.stringify({ version: 1, items: [existing] })).body!,
        blob: { etag: "etag-1" },
      })
      .mockResolvedValueOnce({
        statusCode: 200,
        stream: new Response(JSON.stringify({ version: 1, items: [concurrent, existing] })).body!,
        blob: { etag: "etag-2" },
      });

    blobMocks.put
      .mockRejectedValueOnce(new blobMocks.MockBlobPreconditionFailedError("etag mismatch"))
      .mockResolvedValueOnce({ etag: "etag-3" });

    const ok = await addCommunityPost(incoming, now);
    expect(ok).toBe(true);
    expect(blobMocks.put).toHaveBeenCalledTimes(2);
    expect(blobMocks.put.mock.calls[0]?.[2]).toMatchObject({ ifMatch: "etag-1" });
    expect(blobMocks.put.mock.calls[1]?.[2]).toMatchObject({ ifMatch: "etag-2" });
    const writtenPayload = JSON.parse(String(blobMocks.put.mock.calls[1]?.[1])) as {
      items: NewsItem[];
    };
    expect(writtenPayload.items.map((i) => i.id)).toEqual([
      "community-incoming",
      "community-concurrent",
      "community-existing",
    ]);

    // When blob does not exist yet (BlobNotFoundError), writes with allowOverwrite: false
    blobMocks.get.mockRejectedValueOnce(new blobMocks.MockBlobNotFoundError("not found"));
    blobMocks.put.mockResolvedValueOnce({ etag: "etag-init" });
    const initOk = await addCommunityPost(incoming, now);
    expect(initOk).toBe(true);
    expect(blobMocks.put.mock.calls[2]?.[2]).toMatchObject({ allowOverwrite: false });
  });
});
