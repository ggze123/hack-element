import { NextResponse } from "next/server";
import {
  APIFY_MAX_POSTS,
  APIFY_MIN_POSTS,
  getApifyRunStatus,
  getLatestSucceededApifyDatasetId,
  ingestApifyDataset,
  isValidApifyId,
  startApifyGroupRun,
} from "@/lib/server/apifyGroupSync";
import {
  extractClientIp,
  failJson,
  NO_STORE_HEADERS,
  readCommunityJsonBody,
  requireCommunityAdmin,
} from "@/lib/server/communityAuth";
import { isCommunityAuthRateLimited } from "@/lib/server/communityStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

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

  const mode = body.mode === undefined ? "run" : body.mode;
  if (mode !== "run" && mode !== "latest") {
    return failJson(400, "โหมดการดึงข้อมูลไม่ถูกต้อง");
  }

  let maxPosts: number | undefined;
  if (body.maxPosts !== undefined) {
    if (
      typeof body.maxPosts !== "number" ||
      !Number.isInteger(body.maxPosts) ||
      body.maxPosts < APIFY_MIN_POSTS ||
      body.maxPosts > APIFY_MAX_POSTS
    ) {
      return failJson(
        400,
        `จำนวนโพสต์ต้องเป็นตัวเลขระหว่าง ${APIFY_MIN_POSTS} ถึง ${APIFY_MAX_POSTS} โพสต์`
      );
    }
    maxPosts = body.maxPosts;
  }

  if (mode === "latest") {
    const latest = await getLatestSucceededApifyDatasetId();
    if (!latest.ok) return failJson(latest.status, latest.messageTh);
    const ingested = await ingestApifyDataset(latest.datasetId, { maxPosts });
    if (!ingested.ok) return failJson(ingested.status, ingested.messageTh);
    return NextResponse.json(
      { ok: true, status: "SUCCEEDED", summary: ingested.summary },
      { headers: NO_STORE_HEADERS }
    );
  }

  const started = await startApifyGroupRun({ maxPosts });
  if (!started.ok) return failJson(started.status, started.messageTh);
  return NextResponse.json(
    { ok: true, status: started.status, runId: started.runId },
    { headers: NO_STORE_HEADERS }
  );
}

export async function GET(req: Request) {
  const authErr = await requireCommunityAdmin(req);
  if (authErr) return authErr;

  const runId = new URL(req.url).searchParams.get("runId")?.trim() ?? "";
  if (!isValidApifyId(runId)) {
    return failJson(400, "รหัสรอบ Apify ไม่ถูกต้อง");
  }

  const run = await getApifyRunStatus(runId);
  if (!run.ok) return failJson(run.status, run.messageTh);

  if (run.status === "READY" || run.status === "RUNNING") {
    return NextResponse.json(
      { ok: true, status: run.status, runId: run.runId },
      { headers: NO_STORE_HEADERS }
    );
  }

  if (run.status === "SUCCEEDED") {
    if (!run.defaultDatasetId) {
      return failJson(502, "รอบ Apify สำเร็จแต่ไม่พบชุดข้อมูล");
    }
    const ingested = await ingestApifyDataset(run.defaultDatasetId);
    if (!ingested.ok) return failJson(ingested.status, ingested.messageTh);
    return NextResponse.json(
      { ok: true, status: "SUCCEEDED", runId: run.runId, summary: ingested.summary },
      { headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    {
      ok: false,
      status: run.status,
      messageTh: `การดึงข้อมูลจาก Apify หยุดทำงาน (${run.status})`,
    },
    { status: 502, headers: NO_STORE_HEADERS }
  );
}
