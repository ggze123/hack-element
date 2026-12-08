"use client";

import { RefreshCw, WifiOff, History } from "lucide-react";
import { useEffect, useState } from "react";

/** Tracks navigator.onLine; starts as online so server and first client render match. */
export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

/** Data older than this is called out as stale. */
export const STALE_DATA_MS = 3 * 60 * 60 * 1000;

function formatClock(ms: number): string {
  return (
    new Intl.DateTimeFormat("th-TH", {
      timeZone: "Asia/Bangkok",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(ms)) + " น."
  );
}

export type FreshnessState =
  | { kind: "ok" }
  | { kind: "offline"; lastLoadedAtMs: number | null }
  | { kind: "stale"; ageHours: number }
  | { kind: "failed" };

/** Decides which notice, if any, the home screen should show about data age or connectivity. */
export function computeFreshness(params: {
  online: boolean;
  lastLoadedAtMs: number | null;
  dataLoading: boolean;
  dataFailed: boolean;
  nowMs: number;
}): FreshnessState {
  const { online, lastLoadedAtMs, dataLoading, dataFailed, nowMs } = params;
  if (!online) return { kind: "offline", lastLoadedAtMs };
  if (dataLoading) return { kind: "ok" };
  if (dataFailed) return { kind: "failed" };
  if (lastLoadedAtMs !== null && nowMs - lastLoadedAtMs > STALE_DATA_MS) {
    return { kind: "stale", ageHours: Math.floor((nowMs - lastLoadedAtMs) / 3_600_000) };
  }
  return { kind: "ok" };
}

export function DataFreshnessBanner({
  state,
  onRetry,
}: {
  state: FreshnessState;
  onRetry: () => void;
}) {
  if (state.kind === "ok") return null;

  const Icon = state.kind === "offline" ? WifiOff : History;
  const message =
    state.kind === "offline"
      ? state.lastLoadedAtMs !== null
        ? `ไม่มีอินเทอร์เน็ต · แสดงข้อมูลที่โหลดไว้เมื่อ ${formatClock(state.lastLoadedAtMs)}`
        : "ไม่มีอินเทอร์เน็ต · ยังโหลดข้อมูลไม่ได้"
      : state.kind === "stale"
        ? `ข้อมูลนี้อัปเดตล่าสุดเมื่อ ${state.ageHours} ชม. ก่อน อาจไม่ตรงกับตอนนี้`
        : "โหลดข้อมูลสัญญาณไฟไหม้จากดาวเทียมไม่สำเร็จ สิ่งที่เห็นอาจไม่ครบ";

  return (
    <div
      role="status"
      className="mb-4 flex items-center gap-3 rounded-2xl border border-caution-border bg-caution-bg px-4 py-2.5 text-sm text-caution"
    >
      <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
      <span className="flex-1 min-w-0 font-medium">{message}</span>
      {state.kind !== "offline" && (
        <button
          type="button"
          onClick={onRetry}
          className="shrink-0 min-h-[40px] px-3 rounded-xl inline-flex items-center gap-1.5 font-semibold hover:bg-caution/10 cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
          โหลดใหม่
        </button>
      )}
    </div>
  );
}
