import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import type { NewsItem } from "@/data/fireNewsArchive";
import {
  buildCommunityNewsItem,
  COMMUNITY_REJECT_MESSAGES,
  COMMUNITY_TEXT_MAX,
} from "@/lib/community/communityPost";
import { getGeoIndex } from "@/lib/geo";
import {
  addCommunityPost,
  clearCommunityAuthFailures,
  isCommunityAuthRateLimited,
  readCommunityPostsResult,
  recordCommunityAuthFailure,
  removeCommunityPost,
} from "@/lib/server/communityStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function extractClientIp(req: Request): string {
  const vercelIp = req.headers.get("x-vercel-forwarded-for")?.split(",").pop()?.trim();
  if (vercelIp) return vercelIp;
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const forwarded = req.headers.get("x-forwarded-for");
  if (!forwarded) return "local";
  const parts = forwarded.split(",").map((part) => part.trim()).filter(Boolean);
  return parts[parts.length - 1] || "local";
}

export interface CommunityListResponse {
  readonly ok: boolean;
  readonly items: readonly NewsItem[];
}

export async function GET(): Promise<NextResponse<CommunityListResponse>> {
  const res = await readCommunityPostsResult();
  if (!res.ok) {
    return NextResponse.json(
      { ok: false, items: [] },
      { headers: { "Cache-Control": "no-store" } }
    );
  }
  return NextResponse.json(
    { ok: true, items: res.items },
    { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" } }
  );
}

function sha256(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/** Compares the admin's code with COMMUNITY_SUBMIT_CODE in constant time. No code set → nobody can post. */
function codeMatches(given: unknown): boolean {
  const expected = process.env.COMMUNITY_SUBMIT_CODE?.trim();
  if (!expected || typeof given !== "string" || !given.trim()) return false;
  return timingSafeEqual(sha256(given.trim()), sha256(expected));
}

function fail(status: number, messageTh: string) {
  return NextResponse.json({ ok: false, messageTh }, { status, headers: { "Cache-Control": "no-store" } });
}

async function denyWrongCode(ip: string) {
  recordCommunityAuthFailure(ip);
  // Slow down guessing a little.
  if (process.env.NODE_ENV !== "test") {
    await new Promise((r) => setTimeout(r, 600));
  }
  return fail(401, "รหัสสำหรับส่งข่าวไม่ถูกต้อง ลองพิมพ์ใหม่ หรือติดต่อทีมทันไฟ");
}

async function readBody(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const text = await req.text();
    if (text.length > COMMUNITY_TEXT_MAX * 4 + 2000) return null;
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Post a news item. With `preview: true` it only returns what the item would look like. */
export async function POST(req: Request) {
  if (!process.env.COMMUNITY_SUBMIT_CODE?.trim()) {
    return fail(503, "ระบบส่งข่าวยังไม่เปิดใช้ (ยังไม่ได้ตั้งรหัสส่งข่าว)");
  }
  const ip = extractClientIp(req);
  if (isCommunityAuthRateLimited(ip)) {
    return fail(429, "ลองรหัสผิดหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่");
  }
  const body = await readBody(req);
  if (!body) return fail(400, "ข้อมูลที่ส่งมาไม่ถูกต้อง ลองใหม่อีกครั้ง");
  if (!codeMatches(body.code)) return denyWrongCode(ip);
  clearCommunityAuthFailures(ip);

  const nowMs = Date.now();
  const result = buildCommunityNewsItem({
    text: typeof body.text === "string" ? body.text : "",
    postUrl: typeof body.postUrl === "string" ? body.postUrl : null,
    geo: getGeoIndex(),
    nowMs,
    id: randomUUID(),
  });
  if (!result.ok) return fail(422, COMMUNITY_REJECT_MESSAGES[result.code]);

  if (body.preview === true) {
    return NextResponse.json(
      { ok: true, preview: true, item: result.item, removedCount: result.removedCount },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  const saved = await addCommunityPost(result.item, nowMs);
  if (!saved) return fail(502, "บันทึกข่าวไม่สำเร็จ ลองส่งใหม่อีกครั้งในอีกสักครู่");
  return NextResponse.json(
    { ok: true, item: result.item, removedCount: result.removedCount },
    { headers: { "Cache-Control": "no-store" } }
  );
}

/** Take a posted item down. */
export async function DELETE(req: Request) {
  if (!process.env.COMMUNITY_SUBMIT_CODE?.trim()) {
    return fail(503, "ระบบส่งข่าวยังไม่เปิดใช้ (ยังไม่ได้ตั้งรหัสส่งข่าว)");
  }
  const ip = extractClientIp(req);
  if (isCommunityAuthRateLimited(ip)) {
    return fail(429, "ลองรหัสผิดหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่");
  }
  const body = await readBody(req);
  if (!body) return fail(400, "ข้อมูลที่ส่งมาไม่ถูกต้อง ลองใหม่อีกครั้ง");
  if (!codeMatches(body.code)) return denyWrongCode(ip);
  clearCommunityAuthFailures(ip);
  if (typeof body.id !== "string" || !body.id) return fail(400, "ไม่พบข่าวที่จะลบ");
  const removed = await removeCommunityPost(body.id);
  if (removed === "not_found") return fail(404, "ไม่พบข่าวนี้ อาจถูกลบไปแล้ว");
  if (!removed) return fail(502, "ลบข่าวไม่สำเร็จ ลองใหม่อีกครั้ง");
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
