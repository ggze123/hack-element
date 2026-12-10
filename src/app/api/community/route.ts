import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { NewsItem } from "@/data/fireNewsArchive";
import {
  buildCommunityNewsItem,
  COMMUNITY_ID_PREFIX,
  COMMUNITY_REJECT_MESSAGES,
  normalizeCommunityImages,
} from "@/lib/community/communityPost";
import { getGeoIndex } from "@/lib/geo";
import {
  failJson,
  NO_STORE_HEADERS,
  readCommunityJsonBody,
  requireCommunityAdmin,
} from "@/lib/server/communityAuth";
import {
  addCommunityPost,
  approveCommunityDraft,
  isCommunityAuthRateLimited,
  readAdminCommunityState,
  readCommunityDraftById,
  readCommunityPostsResult,
  rejectCommunityDraft,
  removeCommunityPost,
} from "@/lib/server/communityStore";
import { extractClientIp } from "@/lib/server/communityAuth";
import { getSupabasePublicImagePrefix } from "@/lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export interface CommunityListResponse {
  readonly ok: boolean;
  readonly items: readonly NewsItem[];
}

export async function GET(): Promise<NextResponse>;
export async function GET(req: Request): Promise<NextResponse>;
export async function GET(req?: Request): Promise<NextResponse> {
  const scope = req ? new URL(req.url).searchParams.get("scope") : null;
  if (scope === "admin" && req) {
    const authErr = await requireCommunityAdmin(req);
    if (authErr) return authErr;
    const adminState = await readAdminCommunityState();
    if (!adminState.ok) {
      return failJson(502, "โหลดคิวข่าวจากฐานข้อมูลไม่สำเร็จ ลองใหม่อีกครั้ง");
    }
    return NextResponse.json(
      { ok: true, pending: adminState.pending, approved: adminState.approved },
      { headers: NO_STORE_HEADERS }
    );
  }

  const res = await readCommunityPostsResult();
  if (!res.ok) {
    return NextResponse.json(
      { ok: false, items: [] } satisfies CommunityListResponse,
      { headers: NO_STORE_HEADERS }
    );
  }
  return NextResponse.json(
    { ok: true, items: res.items } satisfies CommunityListResponse,
    { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" } }
  );
}

/** Post a news item directly, or preview how it will appear after scrubbing. */
export async function POST(req: Request) {
  if (!process.env.COMMUNITY_SUBMIT_CODE?.trim()) {
    return failJson(503, "ระบบส่งข่าวยังไม่เปิดใช้ (ยังไม่ได้ตั้งรหัสส่งข่าว)");
  }
  const ip = extractClientIp(req);
  if (isCommunityAuthRateLimited(ip)) {
    return failJson(429, "ลองรหัสผิดหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่");
  }
  const body = await readCommunityJsonBody(req);
  if (!body) return failJson(400, "ข้อมูลที่ส่งมาไม่ถูกต้อง ลองใหม่อีกครั้ง");
  const authErr = await requireCommunityAdmin(req, body);
  if (authErr) return authErr;

  const images = normalizeCommunityImages(body.images, getSupabasePublicImagePrefix());
  if (images === "invalid") {
    return failJson(400, "ข้อมูลรูปภาพไม่ถูกต้อง (แนบได้สูงสุด 3 รูปจากระบบเท่านั้น)");
  }

  const nowMs = Date.now();
  const result = buildCommunityNewsItem({
    text: typeof body.text === "string" ? body.text : "",
    postUrl: typeof body.postUrl === "string" ? body.postUrl : null,
    geo: getGeoIndex(),
    nowMs,
    id: randomUUID(),
    imageUrls: images.map((img) => img.url),
  });
  if (!result.ok) return failJson(422, COMMUNITY_REJECT_MESSAGES[result.code]);

  if (body.preview === true) {
    return NextResponse.json(
      { ok: true, preview: true, item: result.item, removedCount: result.removedCount },
      { headers: NO_STORE_HEADERS }
    );
  }

  const saved = await addCommunityPost(result.item, nowMs, {
    sourceKind: "manual",
    images,
  });
  if (!saved) return failJson(502, "บันทึกข่าวไม่สำเร็จ ลองส่งใหม่อีกครั้งในอีกสักครู่");
  return NextResponse.json(
    { ok: true, item: result.item, removedCount: result.removedCount },
    { headers: NO_STORE_HEADERS }
  );
}

/** Approve or reject a pending draft in the moderation queue. */
export async function PATCH(req: Request) {
  if (!process.env.COMMUNITY_SUBMIT_CODE?.trim()) {
    return failJson(503, "ระบบส่งข่าวยังไม่เปิดใช้ (ยังไม่ได้ตั้งรหัสส่งข่าว)");
  }
  const ip = extractClientIp(req);
  if (isCommunityAuthRateLimited(ip)) {
    return failJson(429, "ลองรหัสผิดหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่");
  }
  const body = await readCommunityJsonBody(req);
  if (!body) return failJson(400, "ข้อมูลที่ส่งมาไม่ถูกต้อง ลองใหม่อีกครั้ง");
  const authErr = await requireCommunityAdmin(req, body);
  if (authErr) return authErr;

  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!id) return failJson(400, "ไม่พบรหัสข่าวในคิว");

  if (body.action === "reject") {
    const res = await rejectCommunityDraft(id);
    if (res === "not_found") return failJson(404, "ไม่พบข่าวรออนุมัตินี้ อาจถูกจัดการไปแล้ว");
    if (res === "error") return failJson(502, "ปฏิเสธข่าวไม่สำเร็จ ลองใหม่อีกครั้ง");
    return NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
  }

  if (body.action === "approve") {
    const draft = await readCommunityDraftById(id);
    if (!draft) return failJson(404, "ไม่พบข่าวรออนุมัตินี้ อาจถูกจัดการไปแล้ว");

    const rawImages = body.images !== undefined ? body.images : draft.images;
    const images = normalizeCommunityImages(rawImages, getSupabasePublicImagePrefix());
    if (images === "invalid") {
      return failJson(400, "ข้อมูลรูปภาพไม่ถูกต้อง (แนบได้สูงสุด 3 รูปจากระบบเท่านั้น)");
    }

    const suffix = id.startsWith(COMMUNITY_ID_PREFIX)
      ? id.slice(COMMUNITY_ID_PREFIX.length)
      : id;
    const result = buildCommunityNewsItem({
      text: typeof body.text === "string" ? body.text : draft.draftText,
      postUrl:
        body.postUrl !== undefined
          ? typeof body.postUrl === "string"
            ? body.postUrl
            : null
          : draft.sourceUrl,
      geo: getGeoIndex(),
      nowMs: draft.sortTimestampMs || Date.now(),
      id: suffix,
      imageUrls: images.map((img) => img.url),
      aiEnriched: draft.aiEnriched,
    });
    if (!result.ok) return failJson(422, COMMUNITY_REJECT_MESSAGES[result.code]);

    const approved = await approveCommunityDraft(id, result.item, images);
    if (approved === "not_found") return failJson(404, "ไม่พบข่าวรออนุมัตินี้ อาจถูกจัดการไปแล้ว");
    if (approved === "error") return failJson(502, "อนุมัติข่าวไม่สำเร็จ ลองใหม่อีกครั้ง");
    return NextResponse.json(
      { ok: true, item: result.item, removedCount: result.removedCount },
      { headers: NO_STORE_HEADERS }
    );
  }

  return failJson(400, "คำสั่งจัดการคิวข่าวไม่ถูกต้อง");
}

/** Take a posted item down and clean up any attached Storage images. */
export async function DELETE(req: Request) {
  if (!process.env.COMMUNITY_SUBMIT_CODE?.trim()) {
    return failJson(503, "ระบบส่งข่าวยังไม่เปิดใช้ (ยังไม่ได้ตั้งรหัสส่งข่าว)");
  }
  const ip = extractClientIp(req);
  if (isCommunityAuthRateLimited(ip)) {
    return failJson(429, "ลองรหัสผิดหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่");
  }
  const body = await readCommunityJsonBody(req);
  if (!body) return failJson(400, "ข้อมูลที่ส่งมาไม่ถูกต้อง ลองใหม่อีกครั้ง");
  const authErr = await requireCommunityAdmin(req, body);
  if (authErr) return authErr;

  if (typeof body.id !== "string" || !body.id) return failJson(400, "ไม่พบข่าวที่จะลบ");
  const removed = await removeCommunityPost(body.id);
  if (removed === "not_found") return failJson(404, "ไม่พบข่าวนี้ อาจถูกลบไปแล้ว");
  if (!removed) return failJson(502, "ลบข่าวไม่สำเร็จ ลองใหม่อีกครั้ง");
  return NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
}
