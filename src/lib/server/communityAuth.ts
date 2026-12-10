import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { COMMUNITY_TEXT_MAX } from "@/lib/community/communityPost";
import {
  clearCommunityAuthFailures,
  isCommunityAuthRateLimited,
  recordCommunityAuthFailure,
} from "@/lib/server/communityStore";

export const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

export function extractClientIp(req: Request): string {
  const vercelIp = req.headers.get("x-vercel-forwarded-for")?.split(",").pop()?.trim();
  if (vercelIp) return vercelIp;
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const forwarded = req.headers.get("x-forwarded-for");
  if (!forwarded) return "local";
  const parts = forwarded
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  return parts[parts.length - 1] || "local";
}

function sha256(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/** Compares the admin's code with COMMUNITY_SUBMIT_CODE in constant time. */
export function codeMatches(given: unknown): boolean {
  const expected = process.env.COMMUNITY_SUBMIT_CODE?.trim();
  if (!expected || typeof given !== "string" || !given.trim()) return false;
  return timingSafeEqual(sha256(given.trim()), sha256(expected));
}

export function failJson(status: number, messageTh: string): NextResponse {
  return NextResponse.json(
    { ok: false, messageTh },
    { status, headers: NO_STORE_HEADERS }
  );
}

export async function denyWrongCode(ip: string): Promise<NextResponse> {
  recordCommunityAuthFailure(ip);
  if (process.env.NODE_ENV !== "test") {
    await new Promise((r) => setTimeout(r, 600));
  }
  return failJson(401, "รหัสสำหรับส่งข่าวไม่ถูกต้อง ลองพิมพ์ใหม่ หรือติดต่อทีมทันไฟ");
}

export async function readCommunityJsonBody(
  req: Request
): Promise<Record<string, unknown> | null> {
  try {
    const text = await req.text();
    if (text.length > COMMUNITY_TEXT_MAX * 4 + 4000) return null;
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function readCodeFromRequest(req: Request, body?: Record<string, unknown> | null): string | null {
  const headerCode = req.headers.get("x-submit-code")?.trim();
  if (headerCode) return headerCode;
  const bodyCode = typeof body?.code === "string" ? body.code.trim() : "";
  return bodyCode || null;
}

/**
 * Authenticates admin requests using COMMUNITY_SUBMIT_CODE (header x-submit-code or body.code).
 * Returns null when authorized, or an error NextResponse ready to return.
 */
export async function requireCommunityAdmin(
  req: Request,
  body?: Record<string, unknown> | null
): Promise<NextResponse | null> {
  if (!process.env.COMMUNITY_SUBMIT_CODE?.trim()) {
    return failJson(503, "ระบบส่งข่าวยังไม่เปิดใช้ (ยังไม่ได้ตั้งรหัสส่งข่าว)");
  }
  const ip = extractClientIp(req);
  if (isCommunityAuthRateLimited(ip)) {
    return failJson(429, "ลองรหัสผิดหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่");
  }
  const givenCode = readCodeFromRequest(req, body);
  if (!codeMatches(givenCode)) {
    return denyWrongCode(ip);
  }
  clearCommunityAuthFailures(ip);
  return null;
}
