import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { COMMUNITY_TEXT_MAX } from "@/lib/community/communityPost";
import {
  clearCommunityAuthFailuresPersistent,
  getCommunityAuthLockout,
  recordCommunityAuthFailurePersistent,
  type CommunityAuthLockoutState,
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

function formatRemainingThai(retryAfterSec: number): string {
  const mins = Math.floor(retryAfterSec / 60);
  const secs = retryAfterSec % 60;
  if (mins >= 15 && secs === 0) return "15 นาที";
  if (mins > 0 && secs > 0) return `${mins} นาที ${secs} วินาที`;
  if (mins > 0) return `${mins} นาที`;
  return `${secs} วินาที`;
}

export function buildLockedResponse(state: CommunityAuthLockoutState): NextResponse {
  const waitText = formatRemainingThai(state.retryAfterSec);
  return NextResponse.json(
    {
      ok: false,
      locked: true,
      retryAfterSec: state.retryAfterSec,
      lockedUntilMs: state.lockedUntilMs,
      remainingAttempts: 0,
      messageTh: `ใส่รหัสส่งข่าวผิดครบ 3 ครั้ง ระบบล็อกการส่งชั่วคราวอีก ${waitText} กรุณารอแล้วลองใหม่`,
    },
    {
      status: 429,
      headers: {
        ...NO_STORE_HEADERS,
        "Retry-After": String(state.retryAfterSec),
      },
    }
  );
}

export async function checkCommunityAuthLockoutResponse(
  req: Request
): Promise<NextResponse | null> {
  const lockout = await getCommunityAuthLockout(extractClientIp(req));
  return lockout.locked ? buildLockedResponse(lockout) : null;
}

export async function denyWrongCode(ip: string): Promise<NextResponse> {
  const state = await recordCommunityAuthFailurePersistent(ip);
  if (process.env.NODE_ENV !== "test") {
    await new Promise((r) => setTimeout(r, 600));
  }
  if (state.locked) {
    return buildLockedResponse(state);
  }
  return NextResponse.json(
    {
      ok: false,
      locked: false,
      remainingAttempts: state.remainingAttempts,
      messageTh: `รหัสสำหรับส่งข่าวไม่ถูกต้อง (เหลือโอกาสลองอีก ${state.remainingAttempts} ครั้ง ก่อนถูกล็อก 15 นาที)`,
    },
    { status: 401, headers: NO_STORE_HEADERS }
  );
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

export function readCodeFromRequest(
  req: Request,
  body?: Record<string, unknown> | null
): string | null {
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
  const lockout = await getCommunityAuthLockout(ip);
  if (lockout.locked) {
    return buildLockedResponse(lockout);
  }
  const givenCode = readCodeFromRequest(req, body);
  if (!codeMatches(givenCode)) {
    return denyWrongCode(ip);
  }
  await clearCommunityAuthFailuresPersistent(ip);
  return null;
}
