import { handleSchedule } from "@vercel/schedules";
import { refreshNewsSnapshot } from "@/lib/server/newsService";

// Private function: only Vercel's scheduler can invoke it (see vercel.json
// "schedule/v1beta" trigger), so it has no public URL to protect.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Up to 3 Gemini attempts with retries and waits between them.
export const maxDuration = 300;

const STALE_SCHEDULE_MAX_AGE_MS = 25 * 60 * 1000;

export const POST = handleSchedule(async (metadata) => {
  const startedAtMs = Date.now();
  if (
    metadata.scheduledAt instanceof Date &&
    Number.isFinite(metadata.scheduledAt.getTime()) &&
    startedAtMs - metadata.scheduledAt.getTime() > STALE_SCHEDULE_MAX_AGE_MS
  ) {
    console.log(
      JSON.stringify({
        route: "/api/news/refresh",
        schedule: metadata.name,
        execution_id: metadata.executionId,
        ok: true,
        reason: "STALE_SCHEDULE_SKIPPED",
      })
    );
    return;
  }

  const result = await refreshNewsSnapshot();
  console.log(
    JSON.stringify({
      route: "/api/news/refresh",
      schedule: metadata.name,
      execution_id: metadata.executionId,
      ok: result.ok,
      reason: result.reason,
      attempts: result.attempts,
      item_count: result.itemCount,
      duration_ms: Date.now() - startedAtMs,
    })
  );
  if (result.reason === "BLOB_WRITE_FAILED") {
    throw new Error("BLOB_WRITE_FAILED");
  }
});
