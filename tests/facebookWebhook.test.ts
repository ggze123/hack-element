import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  answerVerifyChallenge,
  parseFacebookFeedPayload,
  parsePageIdList,
  verifyFacebookSignature,
} from "@/lib/community/facebookWebhook";
import { GET, POST } from "@/app/api/facebook/webhook/route";
import { readCommunityPosts } from "@/lib/server/communityStore";

const SECRET = "test-app-secret";
const PAGE = "1111";
const pages = new Set([PAGE]);

function sign(body: string, secret = SECRET) {
  return `sha256=${createHmac("sha256", secret).update(body, "utf8").digest("hex")}`;
}

function feed(value: Record<string, unknown>, pageId = PAGE) {
  return { object: "page", entry: [{ id: pageId, time: 1, changes: [{ field: "feed", value }] }] };
}

const FIRE_TEXT =
  "ไฟไหม้หญ้าข้างทาง ต.บางพลีใหญ่ อ.บางพลี จ.สมุทรปราการ ควันเยอะ\nเจ้าหน้าที่กำลังควบคุมเพลิง โทร 081-234-5678";

describe("verifyFacebookSignature", () => {
  it("accepts Meta's signature and refuses anything else", () => {
    const body = '{"a":1}';
    expect(verifyFacebookSignature(body, sign(body), SECRET)).toBe(true);
    expect(verifyFacebookSignature(body, sign(body, "other"), SECRET)).toBe(false);
    expect(verifyFacebookSignature(`${body} `, sign(body), SECRET)).toBe(false);
    expect(verifyFacebookSignature(body, null, SECRET)).toBe(false);
    expect(verifyFacebookSignature(body, "sha256=zz", SECRET)).toBe(false);
  });
});

describe("answerVerifyChallenge", () => {
  it("echoes the challenge only for the right token", () => {
    const ok = new URLSearchParams({ "hub.mode": "subscribe", "hub.verify_token": "tok", "hub.challenge": "123" });
    expect(answerVerifyChallenge(ok, "tok")).toBe("123");
    expect(answerVerifyChallenge(ok, "nope")).toBeNull();
    expect(answerVerifyChallenge(ok, "")).toBeNull();
  });
});

describe("parseFacebookFeedPayload", () => {
  it("keeps the Page's own new, edited and removed posts", () => {
    const add = parseFacebookFeedPayload(
      feed({ item: "status", verb: "add", post_id: `${PAGE}_22`, message: "hi", from: { id: PAGE }, created_time: 1700000000 }),
      pages
    );
    expect(add).toEqual([
      { kind: "upsert", pageId: PAGE, postId: `${PAGE}_22`, message: "hi", createdMs: 1700000000000, edited: false },
    ]);
    const remove = parseFacebookFeedPayload(feed({ item: "post", verb: "remove", post_id: `${PAGE}_22` }), pages);
    expect(remove).toEqual([{ kind: "remove", pageId: PAGE, postId: `${PAGE}_22` }]);
  });

  it("skips comments, visitor posts, unpublished posts and other Pages", () => {
    const base = { verb: "add", post_id: `${PAGE}_22`, message: "x", from: { id: PAGE } };
    expect(parseFacebookFeedPayload(feed({ ...base, item: "comment" }), pages)).toEqual([]);
    expect(parseFacebookFeedPayload(feed({ ...base, item: "status", from: { id: "999" } }), pages)).toEqual([]);
    expect(parseFacebookFeedPayload(feed({ ...base, item: "status", published: 0 }), pages)).toEqual([]);
    expect(parseFacebookFeedPayload(feed({ ...base, item: "status" }, "2222"), pages)).toEqual([]);
    expect(parseFacebookFeedPayload(feed({ ...base, item: "status", post_id: "2222_22" }), pages)).toEqual([]);
    expect(parseFacebookFeedPayload({ object: "user", entry: [] }, pages)).toEqual([]);
  });

  it("reads the Page id list from env", () => {
    expect([...parsePageIdList(" 1111, 2222 abc\n3333")]).toEqual(["1111", "2222", "3333"]);
  });
});

describe("/api/facebook/webhook", () => {
  beforeEach(() => {
    vi.stubEnv("FACEBOOK_APP_SECRET", SECRET);
    vi.stubEnv("FACEBOOK_VERIFY_TOKEN", "verify-me");
    vi.stubEnv("FACEBOOK_PAGE_IDS", PAGE);
    vi.stubEnv("FACEBOOK_PAGE_ACCESS_TOKEN", "");
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    vi.stubEnv("BLOB_STORE_ID", "");
  });
  afterEach(() => vi.unstubAllEnvs());

  function post(payload: unknown, signature?: string) {
    const body = JSON.stringify(payload);
    return POST(
      new Request("http://x/api/facebook/webhook", {
        method: "POST",
        body,
        headers: { "x-hub-signature-256": signature ?? sign(body) },
      })
    );
  }

  it("answers Meta's subscribe check", async () => {
    const res = await GET(
      new Request("http://x/api/facebook/webhook?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=987")
    );
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("987");
  });

  it("is off when not configured", async () => {
    vi.stubEnv("FACEBOOK_APP_SECRET", "");
    expect((await GET(new Request("http://x/api/facebook/webhook"))).status).toBe(503);
  });

  it("refuses a bad signature", async () => {
    const res = await post(feed({}), "sha256=" + "0".repeat(64));
    expect(res.status).toBe(401);
  });

  it("adds, edits and removes a Page post in the news list", async () => {
    const postId = `${PAGE}_${Date.now()}`;
    const storedId = `community-fb-${postId}`;
    const created = Math.floor(Date.now() / 1000) - 60;
    const value = { item: "status", verb: "add", post_id: postId, from: { id: PAGE }, created_time: created };

    const added = await post(feed({ ...value, message: FIRE_TEXT }));
    expect(await added.json()).toMatchObject({ ok: true, outcomes: ["saved"] });
    const item = (await readCommunityPosts()).find((i) => i.id === storedId);
    expect(item?.sourceUrl).toBe(`https://www.facebook.com/${postId}`);
    expect(item?.detailParagraphsTh.join(" ")).not.toMatch(/081/);
    expect(item?.sortTimestampMs).toBe(created * 1000);

    const edited = await post(feed({ ...value, verb: "edited", message: `${FIRE_TEXT}\nบริษัท ตัวอย่าง จำกัด` }));
    expect(await edited.json()).toMatchObject({ outcomes: ["rejected"] });
    expect((await readCommunityPosts()).some((i) => i.id === storedId)).toBe(false);

    await post(feed({ ...value, message: FIRE_TEXT }));
    const removed = await post(feed({ item: "status", verb: "remove", post_id: postId }));
    expect(await removed.json()).toMatchObject({ outcomes: ["removed"] });
    expect((await readCommunityPosts()).some((i) => i.id === storedId)).toBe(false);
  });

  it("skips a post with no text when there is no Page token to fetch it", async () => {
    const res = await post(
      feed({ item: "photo", verb: "add", post_id: `${PAGE}_5`, from: { id: PAGE }, created_time: Math.floor(Date.now() / 1000) })
    );
    expect(await res.json()).toMatchObject({ outcomes: ["skipped"] });
  });
});
