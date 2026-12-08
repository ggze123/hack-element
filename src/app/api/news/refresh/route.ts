import { handleSchedule } from "@vercel/schedules";
import { refreshNewsSnapshot } from "@/lib/server/newsService";

// Private function: only Vercel's scheduler can invoke it (see vercel.json
// "schedule/v1beta" trigger), so it has no public URL to protect.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Up to 3 Gemini attempts with retries and waits between them.
export const maxDuration = 300;

export const POST = handleSchedule(async (metadata) => {
  const startedAtMs = Date.now();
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
});
