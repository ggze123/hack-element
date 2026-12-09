"use client";

import { ArrowLeft, ChevronDown, FlaskConical, Lock } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useId, useState } from "react";
import { toast } from "sonner";
import { AppShellClient } from "@/components/AppShellClient";
import { DemoModeProvider } from "@/lib/demo/DemoModeContext";
import {
  DEFAULT_DEMO_SCENARIO,
  DEMO_SCENARIOS,
  getDemoScenario,
  isDemoScenarioId,
  type DemoScenario,
  type DemoScenarioId,
} from "@/lib/demo/demoScenarios";

const TONE_DOT: Record<DemoScenario["tone"], string> = {
  danger: "bg-red-600",
  caution: "bg-amber-500",
  monitor: "bg-emerald-600",
  neutral: "bg-stone-500",
};

/** The real app fed by simulated data, with a bar on top for picking the scenario. */
export function DemoShellClient() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const fromUrl = searchParams.get("scenario");
  const scenarioId: DemoScenarioId = isDemoScenarioId(fromUrl) ? fromUrl : DEFAULT_DEMO_SCENARIO;
  const scenario = getDemoScenario(scenarioId);
  const [open, setOpen] = useState(false);
  const panelId = useId();

  const pick = (next: DemoScenario) => {
    setOpen(false);
    if (next.id === scenarioId) return;
    const params = new URLSearchParams(searchParams.toString());
    params.set("scenario", next.id);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    toast.info(`เปลี่ยนเป็นสถานการณ์: ${next.titleTh}`);
  };

  return (
    <DemoModeProvider value={true}>
      <div className="sticky top-0 z-[45] border-b border-amber-300 bg-amber-50/95 text-amber-950 backdrop-blur dark:border-amber-500/40 dark:bg-[#2A1E08]/95 dark:text-amber-100 pt-[env(safe-area-inset-top)]">
        <div className="max-w-3xl mx-auto px-4 py-2 flex items-center gap-2">
          <FlaskConical className="w-4 h-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold leading-tight">
              โหมดทดลอง · ข้อมูลจำลอง<span className="hidden sm:inline"> ไม่ใช่เหตุการณ์จริง</span>
            </p>
            <p className="text-xs leading-tight truncate opacity-80">
              สถานการณ์: <span className="font-semibold">{scenario.titleTh}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls={panelId}
            aria-label="เปลี่ยนสถานการณ์จำลอง"
            className="min-h-[44px] shrink-0 rounded-full border border-amber-400 bg-white/70 px-3.5 text-sm font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-white transition-colors duration-150 dark:border-amber-500/50 dark:bg-white/5 dark:hover:bg-white/10"
          >
            เปลี่ยน<span className="hidden sm:inline">สถานการณ์</span>
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </button>
        </div>

        {open && (
          <div
            id={panelId}
            className="max-w-3xl mx-auto px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] max-h-[calc(100dvh-5rem)] overflow-y-auto overscroll-contain"
          >
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2" aria-label="เลือกสถานการณ์จำลอง">
              {DEMO_SCENARIOS.map((s) => {
                const active = s.id === scenarioId;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => pick(s)}
                      aria-pressed={active}
                      className={`w-full min-h-[56px] text-left rounded-xl border px-3 py-2 cursor-pointer transition-colors duration-150 ${
                        active
                          ? "border-amber-600 bg-white ring-2 ring-amber-500/40 dark:bg-white/10"
                          : "border-amber-300 bg-white/60 hover:bg-white dark:border-amber-500/30 dark:bg-white/5 dark:hover:bg-white/10"
                      }`}
                    >
                      <span className="flex items-center gap-2 text-sm font-bold">
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${TONE_DOT[s.tone]}`} aria-hidden="true" />
                        {s.titleTh}
                        {active && <span className="ml-auto text-xs font-semibold opacity-80">กำลังดูอยู่</span>}
                      </span>
                      <span className="block text-xs mt-0.5 opacity-80">{s.detailTh}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="text-xs mt-2.5 leading-relaxed opacity-85">
              ลองกดได้ทุกอย่างเหมือนเว็บจริง: เปลี่ยนบ้าน ดูแผนที่ อ่านข่าว ดูวิธีรับมือ เปิดเครื่องมือเช็กลม
              หรือวางข้อความข่าวให้ตรวจ ในโหมดนี้ไม่มีการบันทึกบ้านของคุณ
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-4">
              <Link
                href="/"
                className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold underline underline-offset-4"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                กลับไปหน้าเว็บจริง
              </Link>
              <button
                type="button"
                onClick={() => {
                  void fetch("/api/demo-auth", { method: "DELETE" }).finally(() => {
                    setOpen(false);
                    router.refresh();
                  });
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold underline underline-offset-4 cursor-pointer"
              >
                <Lock className="w-4 h-4" aria-hidden="true" />
                ล็อกหน้าทดลอง
              </button>
            </div>
          </div>
        )}
      </div>

      <AppShellClient demo={{ scenarioId }} />
    </DemoModeProvider>
  );
}
