import { NextResponse } from "next/server";
import {
  clearDemoAuthFailures,
  createDemoSessionToken,
  DEMO_AUTH_COOKIE_NAME,
  DEMO_SESSION_TTL_SEC,
  isDemoAuthRateLimited,
  recordDemoAuthFailure,
  verifyDemoPasscode,
} from "@/lib/server/demoAuth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BODY_BYTES = 1024;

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

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

export async function POST(req: Request) {
  const ip = extractClientIp(req);
  const nowMs = Date.now();

  if (isDemoAuthRateLimited(ip, nowMs)) {
    return NextResponse.json(
      { ok: false, messageTh: "ลองผิดหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่" },
      { status: 429, headers: { "Cache-Control": "no-store" } }
    );
  }

  let passcode: unknown;
  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY_BYTES) {
      return NextResponse.json(
        { ok: false, messageTh: "ข้อมูลไม่ถูกต้อง" },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      passcode = (parsed as Record<string, unknown>).passcode;
    }
  } catch {
    return NextResponse.json(
      { ok: false, messageTh: "ข้อมูลไม่ถูกต้อง" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (isDemoAuthRateLimited(ip, Date.now())) {
    return NextResponse.json(
      { ok: false, messageTh: "ลองผิดหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่" },
      { status: 429, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!verifyDemoPasscode(passcode)) {
    recordDemoAuthFailure(ip, nowMs);
    if (process.env.NODE_ENV !== "test") {
      await new Promise((r) => setTimeout(r, 600));
    }
    return NextResponse.json(
      { ok: false, messageTh: "รหัสผ่าน 6 หลักไม่ถูกต้อง" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  clearDemoAuthFailures(ip);
  const token = createDemoSessionToken(nowMs);
  const res = NextResponse.json({ ok: true }, { status: 200, headers: { "Cache-Control": "no-store" } });
  res.cookies.set(DEMO_AUTH_COOKIE_NAME, token, cookieOptions(DEMO_SESSION_TTL_SEC));
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true }, { status: 200, headers: { "Cache-Control": "no-store" } });
  res.cookies.set(DEMO_AUTH_COOKIE_NAME, "", cookieOptions(0));
  return res;
}
