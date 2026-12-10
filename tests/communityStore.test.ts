import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NewsItem } from "@/data/fireNewsArchive";

const supabaseMocks = vi.hoisted(() => {
  const tables = new Map<string, Array<Record<string, unknown>>>();
  const getTableRows = (name: string) => {
    let list = tables.get(name);
    if (!list) {
      list = [];
      tables.set(name, list);
    }
    return list;
  };
  const storageRemove = vi.fn(async () => ({ data: [], error: null }));
  const storageUpload = vi.fn(async () => ({ data: { path: "mock" }, error: null }));
  const storageGetPublicUrl = vi.fn((path: string) => ({
    data: { publicUrl: `https://proj.supabase.co/storage/v1/object/public/community-images/${path}` },
  }));
  let forceReadError = false;

  function makeQueryBuilder(tableName: string) {
    const rows = getTableRows(tableName);
    const filters: Array<(row: Record<string, unknown>) => boolean> = [];
    let orderCol: string | null = null;
    let orderAsc = true;
    let limitNum: number | null = null;
    let op: "select" | "upsert" | "update" | "delete" = "select";
    let payloadData: unknown = null;
    let upsertOpts: { onConflict?: string; ignoreDuplicates?: boolean } | undefined;
    let returnSelected = false;

    const execute = async () => {
      if (forceReadError) {
        return { data: null, error: new Error("Supabase network error") };
      }

      if (op === "upsert") {
        const list = Array.isArray(payloadData) ? payloadData : [payloadData];
        const inserted: Array<Record<string, unknown>> = [];
        const conflictCol = upsertOpts?.onConflict ?? "id";
        for (const item of list as Array<Record<string, unknown>>) {
          const val = item[conflictCol];
          const existingIdx =
            val !== null && val !== undefined
              ? rows.findIndex((r) => r[conflictCol] === val)
              : -1;
          if (existingIdx >= 0) {
            if (!upsertOpts?.ignoreDuplicates) {
              rows[existingIdx] = { ...item };
              inserted.push(rows[existingIdx]!);
            }
          } else {
            const copy = { ...item };
            rows.push(copy);
            inserted.push(copy);
          }
        }
        return { data: returnSelected ? inserted : null, error: null };
      }

      const matched = rows.filter((r) => filters.every((fn) => fn(r)));

      if (op === "delete") {
        for (const m of matched) {
          const idx = rows.indexOf(m);
          if (idx >= 0) rows.splice(idx, 1);
        }
        return { data: matched, error: null };
      }

      if (op === "update") {
        const patch = payloadData as Record<string, unknown>;
        const updated: Array<Record<string, unknown>> = [];
        for (const m of matched) {
          Object.assign(m, patch);
          updated.push({ ...m });
        }
        return { data: returnSelected ? updated : null, error: null };
      }

      let out = [...matched];
      if (orderCol) {
        const col = orderCol;
        out.sort((a, b) => {
          const av = Number(a[col] ?? 0);
          const bv = Number(b[col] ?? 0);
          return orderAsc ? av - bv : bv - av;
        });
      }
      if (limitNum !== null) {
        out = out.slice(0, limitNum);
      }
      return { data: out, error: null };
    };

    const builder = {
      select(_cols?: string) {
        returnSelected = true;
        return builder;
      },
      eq(col: string, val: unknown) {
        filters.push((r) => r[col] === val);
        return builder;
      },
      gte(col: string, val: number) {
        filters.push((r) => Number(r[col] ?? 0) >= val);
        return builder;
      },
      in(col: string, vals: unknown[]) {
        const set = new Set(vals);
        filters.push((r) => set.has(r[col]));
        return builder;
      },
      order(col: string, opts?: { ascending?: boolean }) {
        orderCol = col;
        orderAsc = opts?.ascending ?? true;
        return builder;
      },
      limit(n: number) {
        limitNum = n;
        return builder;
      },
      upsert(data: unknown, opts?: { onConflict?: string; ignoreDuplicates?: boolean }) {
        op = "upsert";
        payloadData = data;
        upsertOpts = opts;
        return builder;
      },
      update(data: Record<string, unknown>) {
        op = "update";
        payloadData = data;
        return builder;
      },
      delete() {
        op = "delete";
        return builder;
      },
      async maybeSingle() {
        const res = await execute();
        if (res.error) return { data: null, error: res.error };
        const arr = Array.isArray(res.data) ? res.data : [];
        return { data: arr[0] ?? null, error: null };
      },
      then<TResult1 = unknown, TResult2 = never>(
        onfulfilled?: ((value: { data: unknown; error: unknown }) => TResult1 | PromiseLike<TResult1>) | null,
        onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
      ) {
        return execute().then(onfulfilled, onrejected);
      },
    };
    return builder;
  }

  return {
    getTableRows,
    clearTables() {
      tables.clear();
    },
    storageRemove,
    storageUpload,
    storageGetPublicUrl,
    setForceReadError(v: boolean) {
      forceReadError = v;
    },
    createClient: vi.fn(() => ({
      from: (tableName: string) => makeQueryBuilder(tableName),
      storage: {
        from: () => ({
          upload: storageUpload,
          getPublicUrl: storageGetPublicUrl,
          remove: storageRemove,
        }),
      },
    })),
  };
});

vi.mock("@supabase/supabase-js", () => ({
  createClient: supabaseMocks.createClient,
}));

import {
  AUTH_LOCKOUT_MS,
  addCommunityPost,
  approveCommunityDraft,
  clearCommunityAuthFailuresPersistent,
  findExistingExternalIds,
  getCommunityAuthLockout,
  insertPendingDrafts,
  readAdminCommunityState,
  readCommunityPostsResult,
  recordCommunityAuthFailurePersistent,
  rejectCommunityDraft,
  removeCommunityPost,
  resetCommunityRateLimitForTest,
  resetCommunityStoreForTest,
  type NewPendingDraft,
} from "@/lib/server/communityStore";
import { resetSupabaseAdminForTest } from "@/lib/server/supabaseAdmin";

function makeItem(id: string, ts: number, imageUrls?: string[]): NewsItem {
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
    ...(imageUrls && imageUrls.length > 0 ? { imageUrls } : {}),
  };
}

function makePendingDraft(id: string, externalId: string, ts: number): NewPendingDraft {
  return {
    id,
    externalId,
    sourceKind: "apify",
    category: "fire",
    fireType: "wildfire_open_burn",
    titleTh: `ร่าง ${id}`,
    summaryTh: `สรุปร่าง ${id}`,
    detailParagraphsTh: [`รายละเอียดร่าง ${id}`],
    safetyLessonTh: "ติดตามประกาศ ปภ. 1784",
    displayDateTh: "9 ธ.ค. 2569",
    yearBe: 2569,
    sortTimestampMs: ts,
    placeLabelTh: "อ.แม่ริม จ.เชียงใหม่",
    geoCode: "5007",
    sourceNameTh: "กลุ่มอาสาเฝ้าระวังไฟ",
    sourceUrl: "https://www.facebook.com/groups/1/posts/100",
    images: [
      {
        url: "https://proj.supabase.co/storage/v1/object/public/community-images/posts/2026-12/11111111-1111-4111-8111-111111111111.webp",
        path: "posts/2026-12/11111111-1111-4111-8111-111111111111.webp",
      },
    ],
    draftText: `ร่าง ${id} ไฟไหม้ป่า อ.แม่ริม`,
    aiEnriched: true,
    complianceFlagged: false,
    flagReasonTh: null,
  };
}

describe("communityStore Supabase Postgres + Storage lifecycle", () => {
  beforeEach(() => {
    vi.stubEnv("SUPABASE_URL", "https://proj.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-role-secret");
    vi.stubEnv("SUPABASE_STORAGE_BUCKET", "community-images");
    supabaseMocks.clearTables();
    supabaseMocks.setForceReadError(false);
    supabaseMocks.storageRemove.mockClear();
    resetSupabaseAdminForTest();
    resetCommunityStoreForTest();
    resetCommunityRateLimitForTest();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    resetSupabaseAdminForTest();
    resetCommunityStoreForTest();
    resetCommunityRateLimitForTest();
  });

  it("returns ok: false on Supabase error instead of silently returning empty", async () => {
    supabaseMocks.setForceReadError(true);
    const res = await readCommunityPostsResult(Date.parse("2026-12-09T10:00:00Z"));
    expect(res).toEqual({ ok: false, items: [] });
  });

  it("stores approved posts with images, isolates pending/rejected from public feed, and deletes Storage photos on removal", async () => {
    const now = Date.parse("2026-12-09T10:00:00Z");
    const imgRef = {
      url: "https://proj.supabase.co/storage/v1/object/public/community-images/posts/2026-12/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp",
      path: "posts/2026-12/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp",
    };

    const ok = await addCommunityPost(
      makeItem("community-manual-1", now, [imgRef.url]),
      now,
      { sourceKind: "manual", images: [imgRef] }
    );
    expect(ok).toBe(true);

    const inserted = await insertPendingDrafts(
      [
        makePendingDraft("community-apify-1", "apify:1", now - 1000),
        makePendingDraft("community-apify-2", "apify:2", now - 2000),
      ],
      now
    );
    expect(inserted).toBe(2);

    // Public read returns ONLY approved posts with imageUrls
    const publicFeed = await readCommunityPostsResult(now);
    expect(publicFeed.ok).toBe(true);
    expect(publicFeed.items.map((i) => i.id)).toEqual(["community-manual-1"]);
    expect(publicFeed.items[0]?.imageUrls).toEqual([imgRef.url]);

    // Admin read sees both pending and approved
    const adminState = await readAdminCommunityState(now);
    expect(adminState.ok).toBe(true);
    expect(adminState.pending.map((p) => p.id)).toEqual([
      "community-apify-1",
      "community-apify-2",
    ]);

    // Reject apify-2 -> deletes attached draft image from Storage & keeps external_id blocked from re-import
    const rejectRes = await rejectCommunityDraft("community-apify-2", now);
    expect(rejectRes).toBe("ok");
    expect(supabaseMocks.storageRemove).toHaveBeenCalledWith([
      "posts/2026-12/11111111-1111-4111-8111-111111111111.webp",
    ]);

    const existing = await findExistingExternalIds(["apify:1", "apify:2", "apify:3"]);
    expect([...(existing ?? [])].sort()).toEqual(["apify:1", "apify:2"]);

    const dupInsert = await insertPendingDrafts(
      [makePendingDraft("community-apify-2-retry", "apify:2", now)],
      now
    );
    expect(dupInsert).toBe(0);

    // Approve apify-1 with updated image list -> old image cleaned up
    const newImg = {
      url: "https://proj.supabase.co/storage/v1/object/public/community-images/posts/2026-12/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.webp",
      path: "posts/2026-12/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.webp",
    };
    supabaseMocks.storageRemove.mockClear();
    const approveRes = await approveCommunityDraft(
      "community-apify-1",
      makeItem("community-apify-1", now - 1000, [newImg.url]),
      [newImg],
      now
    );
    expect(approveRes).toBe("ok");
    expect(supabaseMocks.storageRemove).toHaveBeenCalledWith([
      "posts/2026-12/11111111-1111-4111-8111-111111111111.webp",
    ]);

    // Removing approved post deletes its Storage images
    supabaseMocks.storageRemove.mockClear();
    const removed = await removeCommunityPost("community-manual-1", now);
    expect(removed).toBe(true);
    expect(supabaseMocks.storageRemove).toHaveBeenCalledWith([imgRef.path]);
    expect(await removeCommunityPost("community-manual-1", now)).toBe("not_found");
  });

  it("falls back to in-memory storage when Supabase env vars are unset", async () => {
    vi.stubEnv("SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    resetSupabaseAdminForTest();

    const now = Date.parse("2026-12-09T10:00:00Z");
    await addCommunityPost(makeItem("community-mem-1", now), now);
    const res = await readCommunityPostsResult(now);
    expect(res.ok).toBe(true);
    expect(res.items.map((i) => i.id)).toEqual(["community-mem-1"]);
  });

  it("persists 3-strike 15-minute auth lockout in Supabase using hashed IP across cold starts", async () => {
    const t0 = Date.parse("2026-12-10T05:00:00Z");
    const ip = "198.51.100.77";

    const f1 = await recordCommunityAuthFailurePersistent(ip, t0);
    expect(f1).toMatchObject({ locked: false, fails: 1, remainingAttempts: 2 });

    const f2 = await recordCommunityAuthFailurePersistent(ip, t0 + 1000);
    expect(f2).toMatchObject({ locked: false, fails: 2, remainingAttempts: 1 });

    const f3 = await recordCommunityAuthFailurePersistent(ip, t0 + 2000);
    expect(f3.locked).toBe(true);
    expect(f3.remainingAttempts).toBe(0);
    expect(f3.lockedUntilMs).toBe(t0 + 2000 + AUTH_LOCKOUT_MS);

    const lockoutRows = supabaseMocks.getTableRows("community_auth_lockouts");
    expect(lockoutRows).toHaveLength(1);
    expect(JSON.stringify(lockoutRows[0])).not.toContain(ip);

    // Simulate Vercel cold start by clearing in-memory cache; DB still enforces lock
    resetCommunityRateLimitForTest();
    const stillLocked = await getCommunityAuthLockout(ip, t0 + 60_000);
    expect(stillLocked.locked).toBe(true);
    expect(stillLocked.retryAfterSec).toBeGreaterThan(800);

    // After 15 minutes pass, lockout unlocks automatically and clears DB row
    const unlocked = await getCommunityAuthLockout(ip, t0 + 2000 + AUTH_LOCKOUT_MS + 1000);
    expect(unlocked).toMatchObject({ locked: false, fails: 0, remainingAttempts: 3 });
    expect(supabaseMocks.getTableRows("community_auth_lockouts")).toHaveLength(0);

    // Valid login clears active failures
    await recordCommunityAuthFailurePersistent(ip, t0 + 2000 + AUTH_LOCKOUT_MS + 2000);
    expect(supabaseMocks.getTableRows("community_auth_lockouts")).toHaveLength(1);
    await clearCommunityAuthFailuresPersistent(ip);
    expect(supabaseMocks.getTableRows("community_auth_lockouts")).toHaveLength(0);
  });
});
