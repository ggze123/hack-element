import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Reads Facebook Page "feed" webhooks. Meta has no way for apps to read group posts (the Groups
 * API closed in April 2024), so this only works for a Page whose admin connected it to our app.
 *
 * Meta docs: https://developers.facebook.com/docs/graph-api/webhooks/getting-started
 *            https://developers.facebook.com/docs/graph-api/webhooks/reference/page/#feed
 */

export const FACEBOOK_WEBHOOK_BODY_MAX = 256 * 1024;

/** Meta signs the raw body with the App Secret: `X-Hub-Signature-256: sha256=<hex>`. */
export function verifyFacebookSignature(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header || !appSecret) return false;
  const match = /^sha256=([0-9a-f]{64})$/i.exec(header.trim());
  if (!match) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest();
  const given = Buffer.from(match[1], "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Answers Meta's subscribe check. Returns the challenge to echo back, or null to refuse. */
export function answerVerifyChallenge(params: URLSearchParams, verifyToken: string): string | null {
  if (!verifyToken) return null;
  if (params.get("hub.mode") !== "subscribe") return null;
  if (params.get("hub.verify_token") !== verifyToken) return null;
  const challenge = params.get("hub.challenge");
  return challenge && /^[\w-]{1,200}$/.test(challenge) ? challenge : null;
}

export type FacebookFeedAction =
  | {
      readonly kind: "upsert";
      readonly pageId: string;
      readonly postId: string;
      /** Null when Meta left the text out (some photo/video events); the route can fetch it. */
      readonly message: string | null;
      readonly createdMs: number | null;
      readonly edited: boolean;
    }
  | { readonly kind: "remove"; readonly pageId: string; readonly postId: string };

const POST_ITEMS = new Set(["status", "post", "photo", "video", "share"]);
const POST_ID_REGEX = /^\d{1,30}_\d{1,30}$/;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function str(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function toMs(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value < 1e12 ? value * 1000 : value;
  }
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Picks the post events worth acting on: new, edited or removed posts the Page itself wrote, on a
 * Page we allow. Comments, reactions, visitor posts and unknown Pages are skipped.
 */
export function parseFacebookFeedPayload(payload: unknown, allowedPageIds: ReadonlySet<string>): FacebookFeedAction[] {
  const root = asRecord(payload);
  if (!root || root.object !== "page" || !Array.isArray(root.entry)) return [];

  const actions: FacebookFeedAction[] = [];
  for (const rawEntry of root.entry) {
    const entry = asRecord(rawEntry);
    const pageId = str(entry?.id);
    if (!entry || !pageId || !allowedPageIds.has(pageId) || !Array.isArray(entry.changes)) continue;

    for (const rawChange of entry.changes) {
      const change = asRecord(rawChange);
      if (change?.field !== "feed") continue;
      const value = asRecord(change.value);
      if (!value) continue;

      const item = str(value.item);
      const verb = str(value.verb);
      const postId = str(value.post_id);
      if (!item || !POST_ITEMS.has(item) || !verb || !postId || !POST_ID_REGEX.test(postId)) continue;
      // The post id starts with the id of the Page it lives on.
      if (!postId.startsWith(`${pageId}_`)) continue;

      if (verb === "remove" || verb === "hide") {
        actions.push({ kind: "remove", pageId, postId });
        continue;
      }
      if (verb !== "add" && verb !== "edited") continue;

      // Only the Page's own posts, not what visitors write on it.
      const fromId = str(asRecord(value.from)?.id);
      if (fromId !== pageId) continue;
      // Scheduled or draft posts arrive with published: 0.
      if (value.published === 0 || value.published === false) continue;

      actions.push({
        kind: "upsert",
        pageId,
        postId,
        message: str(value.message),
        createdMs: toMs(value.created_time),
        edited: verb === "edited",
      });
    }
  }
  return actions;
}

/** Stable id so an edit replaces the earlier version and a removal finds it. */
export function facebookNewsId(postId: string): string {
  return `fb-${postId}`;
}

/** Link readers can open; facebook.com/<pageId>_<postId> redirects to the post. */
export function facebookPostUrl(postId: string): string {
  return `https://www.facebook.com/${postId}`;
}

export function parsePageIdList(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? "")
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter((s) => /^\d{1,30}$/.test(s))
  );
}
