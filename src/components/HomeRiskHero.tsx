"use client";

import { ArrowRight, Share2 } from "lucide-react";
import { motion } from "motion/react";
import { NumberTicker } from "@/components/ui/number-ticker";
import { Skeleton } from "@/components/ui/skeleton";
import { PLUME_CONFIG, type PlumeAssessment } from "@/lib/plume/plumeEngine";
import {
  RISK_STEP_LABELS,
  summarizeHomeRisk,
  type RiskTone,
} from "@/lib/plume/riskLevel";
import { describeWindStrengthTh, formatWindFromToTh } from "@/lib/plume/windDisplay";

interface HomeRiskHeroProps {
  assessment: PlumeAssessment;
  /** False when the satellite hotspot feed failed; the hero then refuses to show a low level. */
  hotspotDataOk: boolean;
  hotspotsLoading: boolean;
  windLoading: boolean;
  windObservedAtIso: string | null;
  onOpenWindTool: () => void;
  onShare: () => void;
}

const TONE_STYLES: Record<RiskTone, { chip: string; dot: string; fill: string; card: string }> = {
  monitor: {
    chip: "bg-monitor-bg text-monitor",
    dot: "bg-monitor-solid",
    fill: "bg-monitor-solid",
    card: "border-border",
  },
  caution: {
    chip: "bg-caution-bg text-caution",
    dot: "bg-caution-solid",
    fill: "bg-caution-solid",
    card: "border-caution-border",
  },
  danger: {
    chip: "bg-danger-bg text-danger",
    dot: "bg-danger-solid",
    fill: "bg-danger-solid",
    card: "border-danger-border",
  },
  neutral: {
    chip: "bg-muted text-ink-muted",
    dot: "bg-ink-muted",
    fill: "bg-ink-muted",
    card: "border-caution-border",
  },
};

export function formatBangkokTime(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return (
    new Intl.DateTimeFormat("th-TH", {
      timeZone: "Asia/Bangkok",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(d) + " น."
  );
}

export function HomeRiskHeroSkeleton() {
  return (
    <section
      aria-busy="true"
      aria-label="กำลังโหลดสถานะรอบบ้าน"
      className="bg-surface border border-border rounded-[28px] p-5 sm:p-6 space-y-4"
    >
      <Skeleton className="h-7 w-32 rounded-full bg-muted" />
      <div className="space-y-2">
        <Skeleton className="h-8 w-4/5 bg-muted" />
        <Skeleton className="h-8 w-3/5 bg-muted" />
      </div>
      <div className="space-y-2">
        <Skeleton className="h-4 w-full bg-muted" />
        <Skeleton className="h-4 w-11/12 bg-muted" />
      </div>
      <Skeleton className="h-2 w-full rounded-full bg-muted" />
      <Skeleton className="h-[52px] w-full rounded-2xl bg-muted" />
    </section>
  );
}

export function HomeRiskHero({
  assessment,
  hotspotDataOk,
  hotspotsLoading,
  windLoading,
  windObservedAtIso,
  onOpenWindTool,
  onShare,
}: HomeRiskHeroProps) {
  if (windLoading || hotspotsLoading) return <HomeRiskHeroSkeleton />;

  const summary = summarizeHomeRisk(assessment.state, {
    hotspotDataOk,
    windSpeedKmh: assessment.windSpeedKmh,
  });
  const tone = TONE_STYLES[summary.tone];
  const hasBearing =
    typeof assessment.plumeBearingDeg === "number" && Number.isFinite(assessment.plumeBearingDeg);
  const isCalmWind =
    assessment.windSpeedKmh !== null && assessment.windSpeedKmh < PLUME_CONFIG.CALM_WIND_KMH;
  const windStrength = describeWindStrengthTh(assessment.windSpeedKmh);
  const { fromTh, toTh } = formatWindFromToTh(assessment.windFromDeg, assessment.plumeBearingDeg);
  const updatedAt = formatBangkokTime(windObservedAtIso);
  const chipText =
    summary.level !== null
      ? `ระดับ ${summary.level} จาก 4 · ${summary.label}`
      : summary.label;

  return (
    <motion.section
      // Re-keyed per risk level so the card rises in again whenever the verdict changes.
      key={`${summary.tone}-${summary.level ?? "none"}`}
      initial={{ opacity: 0, y: 14, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 260, damping: 26 }}
      aria-labelledby="home-risk-heading"
      aria-live="polite"
      className={`bg-surface border rounded-[28px] p-5 sm:p-6 ${tone.card}`}
    >
      <span
        className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold ${tone.chip}`}
      >
        <span className={`w-2 h-2 rounded-full ${tone.dot}`} aria-hidden="true" />
        {chipText}
      </span>

      <h1
        id="home-risk-heading"
        className="mt-3.5 text-[1.75rem] sm:text-3xl font-bold leading-tight tracking-tight text-ink text-balance"
      >
        {summary.headline}
      </h1>

      <p className="mt-2 text-[0.95rem] leading-relaxed text-ink-muted">{assessment.reasonTh}</p>

      {(hasBearing || assessment.windSpeedKmh !== null) && (
        <div className="mt-4 flex items-center gap-3.5 rounded-2xl bg-muted px-3.5 py-3">
          <div
            className="relative w-16 h-16 shrink-0 rounded-full bg-shell border border-shell-soft dark:bg-[#121418] dark:border-[#3E4552] flex items-center justify-center"
            aria-hidden="true"
          >
            <svg viewBox="0 0 80 80" className="w-full h-full">
              <circle cx="40" cy="40" r="35" fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="1" />
              <text x="40" y="13" textAnchor="middle" fontSize="8" fontWeight="700" fill="#F8FAFC">
                น
              </text>
              <text x="69" y="42.5" textAnchor="middle" fontSize="7" fontWeight="600" fill="#CBD5E1">
                ต.อ
              </text>
              <text x="40" y="72" textAnchor="middle" fontSize="7" fontWeight="600" fill="#CBD5E1">
                ต
              </text>
              <text x="11" y="42.5" textAnchor="middle" fontSize="7" fontWeight="600" fill="#CBD5E1">
                ต.ต
              </text>

              {isCalmWind && (
                <>
                  <circle
                    cx="40"
                    cy="40"
                    r="21"
                    fill="rgba(245, 158, 11, 0.2)"
                    stroke="#FBBF24"
                    strokeWidth="1.4"
                    strokeDasharray="3 2.5"
                  />
                  <circle
                    cx="40"
                    cy="40"
                    r="12"
                    fill="none"
                    stroke="#FBBF24"
                    strokeWidth="1.2"
                    strokeDasharray="2.5 2.5"
                  />
                </>
              )}
            </svg>

            {!isCalmWind && hasBearing && (
              <motion.svg
                viewBox="0 0 80 80"
                className="pointer-events-none absolute inset-0 w-full h-full"
                style={{ transformOrigin: "50% 50%" }}
                initial={false}
                animate={{ rotate: assessment.plumeBearingDeg ?? 0 }}
                transition={{ type: "spring", stiffness: 70, damping: 16 }}
                aria-hidden="true"
              >
                <path
                  d="M 40 40 L 29 19 A 24 24 0 0 1 51 19 Z"
                  fill="rgba(45, 212, 191, 0.22)"
                />
                <line
                  x1="40"
                  y1="40"
                  x2="40"
                  y2="23"
                  stroke="#2DD4BF"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <polygon points="40,16 35,24.5 45,24.5" fill="#2DD4BF" />
              </motion.svg>
            )}

            <svg
              viewBox="0 0 80 80"
              className="pointer-events-none absolute inset-0 w-full h-full"
              aria-hidden="true"
            >
              <circle cx="40" cy="40" r="3" fill="#F8FAFC" />
            </svg>
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 font-bold ${
                  isCalmWind
                    ? "bg-caution-bg text-caution"
                    : "bg-surface text-ink border border-border"
                }`}
              >
                {windStrength.labelTh}
              </span>
              {assessment.windSpeedKmh !== null && (
                <span className="text-ink-muted tabular-nums font-medium">
                  ความเร็ว{" "}
                  <NumberTicker
                    value={assessment.windSpeedKmh}
                    decimalPlaces={1}
                    className="font-bold text-ink tracking-normal"
                  />{" "}
                  กม./ชม.
                </span>
              )}
            </div>

            <p className="text-sm font-semibold text-ink leading-snug">
              {isCalmWind ? (
                "ลมสงบ ควันอาจลอยค้างรอบ ๆ"
              ) : fromTh && toTh ? (
                <>
                  <span className="text-ink-muted font-normal">พัดมาจากทิศ{fromTh} → </span>
                  <span>พัดควันไปทางทิศ{toTh}</span>
                </>
              ) : toTh ? (
                `ลมพัดควันไปทางทิศ${toTh}`
              ) : (
                "ไม่ทราบทิศทางลม"
              )}
            </p>

            {updatedAt && (
              <span className="block text-xs text-ink-muted tabular-nums">ข้อมูลลมเมื่อ {updatedAt}</span>
            )}
          </div>
        </div>
      )}

      <div className="mt-4" aria-hidden={summary.level === null}>
        <div
          className="grid grid-cols-4 gap-1"
          role="img"
          aria-label={
            summary.level !== null
              ? `ระดับความเสี่ยง ${summary.level} จาก 4 (${RISK_STEP_LABELS[summary.level - 1]})`
              : "ยังบอกระดับความเสี่ยงไม่ได้"
          }
        >
          {RISK_STEP_LABELS.map((label, i) => (
            <span
              key={label}
              className={`h-2 rounded-full ${
                summary.level !== null && i < summary.level ? tone.fill : "bg-muted"
              }`}
            />
          ))}
        </div>
        <div className="mt-1.5 grid grid-cols-4 gap-1 text-xs text-ink-muted">
          {RISK_STEP_LABELS.map((label, i) => (
            <span
              key={label}
              className={`${i === 3 ? "text-right" : i === 0 ? "" : "text-center"} ${
                summary.level === i + 1 ? "font-bold text-ink" : ""
              }`}
            >
              {label}
            </span>
          ))}
        </div>
      </div>

      <div className="mt-5 grid grid-cols-[1fr_auto] gap-2">
        <button
          type="button"
          onClick={onOpenWindTool}
          data-ripple
          className="relative overflow-hidden min-h-[52px] rounded-2xl bg-primary text-primary-foreground font-semibold text-base inline-flex items-center justify-center gap-2 cursor-pointer hover:bg-primary/90 transition-colors duration-150"
        >
          ดูวิธีรับมือ
          <ArrowRight className="w-5 h-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onShare}
          aria-label="แชร์สถานะรอบบ้านเป็นรูป"
          className="min-h-[52px] min-w-[52px] px-4 rounded-2xl border border-border bg-surface text-ink font-semibold inline-flex items-center justify-center gap-2 cursor-pointer hover:bg-muted transition-colors duration-150"
        >
          <Share2 className="w-5 h-5" aria-hidden="true" />
          <span className="hidden sm:inline">แชร์</span>
        </button>
      </div>
    </motion.section>
  );
}
