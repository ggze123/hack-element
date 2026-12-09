import { NextResponse } from "next/server";
import { buildCommunityNewsItem, COMMUNITY_ID_PREFIX } from "@/lib/community/communityPost";
import {
  answerVerifyChallenge,
  FACEBOOK_WEBHOOK_BODY_MAX,
  facebookNewsId,
  facebookPostUrl,
  parseFacebookFeedPayload,
  parsePageIdList,
  verifyFacebookSignature,
  type FacebookFeedAction,
} from "@/lib/community/facebookWebhook";
import { getGeoIndex } from "@/lib/geo";
import { addCommunityPost, removeCommunityPost } from "@/lib/server/communityStore";

/**
 * Facebook Page feed webhook. When the partner's Page posts, Meta calls this URL and the post goes
 * through the same checks as /submit (personal data stripped, company and court mentions refused)
 * before it shows in the news tab. Edits replace the item; deleting or hiding the post takes it down.
 *
 * Off until FACEBOOK_APP_SECRET, FACEBOOK_VERIFY_TOKEN and FACEBOOK_PAGE_IDS are set.
 * Setup steps: docs/facebook-page-webhook.md
 */

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const GRAPH_TIMEOUT_MS = 4000;

interface WebhookConfig {
  readonly appSecret: string;
  readonly verifyToken: string;
  readonly pageIds: Set<string>;
  readonly pageToken: string;
  readonly graphVersion: string;
}

function readConfig(): WebhookConfig | null {
  const appSecret = process.env.FACEBOOK_APP_SECRET?.trim() ?? "";
  const verifyToken = process.env.FACEBOOK_VERIFY_TOKEN?.trim() ?? "";
  const pageIds = parsePageIdList(process.env.FACEBOOK_PAGE_IDS);
  if (!appSecret || !verifyToken || pageIds.size === 0) return null;
  const graphVersion = process.env.FACEBOOK_GRAPH_VERSION?.trim() || "v24.0";
  return {
    appSecret,
    verifyToken,
    pageIds,
    pageToken: process.env.FACEBOOK_PAGE_ACCESS_TOKEN?.trim() ?? "",
    graphVersion: /^v\d+\.\d+$/.test(graphVersion) ? graphVersion : "v24.0",
  };
}

const noStore = { "Cache-Control": "no-store" };

/** Meta's subscribe check when the webhook URL is saved in the App Dashboard. */
export async function GET(req: Request) {
  const config = readConfig();
  if (!config) return new NextResponse("Not configured", { status: 503, headers: noStore });
  const challenge = answerVerifyChallenge(new URL(req.url).searchParams, config.verifyToken);
  if (!challenge) return new NextResponse("Forbidden", { status: 403, headers: noStore });
  return new NextResponse(challenge, { status: 200, headers: { ...noStore, "Content-Type": "text/plain" } });
}

/** Fills in the text when Meta's event left it out (some photo and video posts). */
async function fetchPostMessage(postId: string, config: WebhookConfig): Promise<string | null> {
  if (!config.pageToken) return null;
  const url = new URL(`https://graph.facebook.com/${config.graphVersion}/${postId}`);
  url.searchParams.set("fields", "message");
  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${config.pageToken}` },
      signal: AbortSignal.timeout(GRAPH_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { message?: unknown };
    return typeof data.message === "string" && data.message.trim() ? data.message : null;
  } catch {
    return null;
  }
}

type Outcome = "saved" | "removed" | "rejected" | "skipped" | "failed";

async function handleAction(action: FacebookFeedAction, config: WebhookConfig, nowMs: number): Promise<Outcome> {
  const storedId = `${COMMUNITY_ID_PREFIX}${facebookNewsId(action.postId)}`;

  if (action.kind === "remove") {
    const removed = await removeCommunityPost(storedId, nowMs);
    return removed === false ? "failed" : "removed";
  }

  const postedMs =
    action.createdMs && action.createdMs <= nowMs + 5 * 60 * 1000 ? Math.min(action.createdMs, nowMs) : nowMs;
  if (nowMs - postedMs > MAX_AGE_MS) return "skipped";

  const message = action.message ?? (await fetchPostMessage(action.postId, config));
  if (!message) return "skipped";

  const result = buildCommunityNewsItem({
    text: message,
    postUrl: facebookPostUrl(action.postId),
    geo: getGeoIndex(),
    nowMs: postedMs,
    id: facebookNewsId(action.postId),
  });

  if (!result.ok) {
    // An edit that now breaks the rules takes the earlier version down too.
    if (action.edited) {
      const removed = await removeCommunityPost(storedId, nowMs);
      if (removed === false) return "failed";
    }
    return "rejected";
  }
  return (await addCommunityPost(result.item, nowMs)) ? "saved" : "failed";
}

export async function POST(req: Request) {
  const config = readConfig();
  if (!config) return new NextResponse("Not configured", { status: 503, headers: noStore });

  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > FACEBOOK_WEBHOOK_BODY_MAX) return new NextResponse("Too large", { status: 413, headers: noStore });
  const rawBody = await req.text();
  if (rawBody.length > FACEBOOK_WEBHOOK_BODY_MAX) return new NextResponse("Too large", { status: 413, headers: noStore });

  if (!verifyFacebookSignature(rawBody, req.headers.get("x-hub-signature-256"), config.appSecret)) {
    return new NextResponse("Bad signature", { status: 401, headers: noStore });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return new NextResponse("Bad JSON", { status: 400, headers: noStore });
  }

  const nowMs = Date.now();
  const outcomes: Outcome[] = [];
  // One at a time: every write rewrites the same Blob file.
  for (const action of parseFacebookFeedPayload(payload, config.pageIds)) {
    outcomes.push(await handleAction(action, config, nowMs));
  }

  // A failed write gets a 500 so Meta sends the event again later; everything else is final.
  const status = outcomes.includes("failed") ? 500 : 200;
  return NextResponse.json({ ok: status === 200, outcomes }, { status, headers: noStore });
}
