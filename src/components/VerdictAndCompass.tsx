"use client";

import {
  AlertOctagon,
  AlertTriangle,
  Compass,
  Info,
  MapPin,
  Wind,
} from "lucide-react";
import { motion } from "motion/react";
import { Badge } from "@/components/ui/badge";
import { BorderBeam } from "@/components/ui/border-beam";
import { Card } from "@/components/ui/card";
import { NumberTicker } from "@/components/ui/number-ticker";
import { Ripple } from "@/components/ui/ripple";
import { ShineBorder } from "@/components/ui/shine-border";
import { Skeleton } from "@/components/ui/skeleton";
import { TextAnimate } from "@/components/ui/text-animate";
import type { GeoPlace } from "@/lib/geo/types";
import type { PlumeAssessment, PlumeExposureState } from "@/lib/plume/plumeEngine";

interface VerdictAndCompassProps {
  mode: "home_ambient" | "incident_check";
  homePlace: GeoPlace | null;
  incidentPlace: GeoPlace | null;
  assessment: PlumeAssessment;
  windLoading: boolean;
  windObservedAtIso: string | null;
}

interface StateVisualStyle {
  containerClass: string;
  badgeClass: string;
  badgeText: string;
  headline: string;
  compassStroke: string;
  compassFill: string;
  beamColors: { from: string; to: string } | null;
  shineColors: string[];
  showRipple: boolean;
  Icon: typeof AlertOctagon;
}

function getStateVisual(state: PlumeExposureState, mode: "home_ambient" | "incident_check"): StateVisualStyle {
  switch (state) {
    case "DOWNWIND_HIGH_RISK":
      return {
        containerClass: "bg-danger-bg border-danger-border",
        badgeClass: "bg-red-600 text-white border-transparent",
        badgeText: "ความเสี่ยงสูง · อยู่ใต้ลม",
        headline: "บ้านคุณอยู่ใต้ลม — ควันพัดเข้าหา",
        compassStroke: "#F87171",
        compassFill: "rgba(239, 68, 68, 0.28)",
        beamColors: { from: "#F97316", to: "#EF4444" },
        shineColors: ["#F97316", "#EF4444"],
        showRipple: true,
        Icon: AlertOctagon,
      };
    case "CALM_OR_NEAR_RADIAL_CAUTION":
      return {
        containerClass: "bg-caution-bg border-caution-border",
        badgeClass: "bg-amber-500 text-slate-950 border-transparent",
        badgeText: "เฝ้าระวังพิเศษ · ลมอ่อน/ระยะใกล้",
        headline: "ควันมีโอกาสลอยขังรอบทิศ",
        compassStroke: "#FBBF24",
        compassFill: "rgba(245, 158, 11, 0.24)",
        beamColors: { from: "#F59E0B", to: "#FDE047" },
        shineColors: ["#F59E0B", "#FDE047"],
        showRipple: true,
        Icon: AlertTriangle,
      };
    case "DATA_UNAVAILABLE":
      return {
        containerClass: "bg-caution-bg border-caution-border",
        badgeClass: "bg-amber-500 text-slate-950 border-transparent",
        badgeText: "ข้อมูลลมขัดข้อง",
        headline: "โหลดทิศลมไม่สำเร็จ — ห้ามถือว่าปลอดภัย",
        compassStroke: "#FBBF24",
        compassFill: "rgba(245, 158, 11, 0.18)",
        beamColors: null,
        shineColors: ["#F59E0B", "#FDE68A", "#D97706"],
        showRipple: false,
        Icon: AlertTriangle,
      };
    case "UPWIND_MONITOR":
      return {
        containerClass: "bg-monitor-bg border-monitor-border",
        badgeClass: "bg-teal-600 text-white border-transparent",
        badgeText: "คนละฝั่งแนวลมหลัก",
        headline: "ขณะนี้อยู่เหนือลม — ยังต้องเฝ้าระวัง",
        compassStroke: "#2DD4BF",
        compassFill: "rgba(20, 184, 166, 0.24)",
        beamColors: null,
        shineColors: ["#14B8A6", "#5EEAD4", "#0F766E"],
        showRipple: false,
        Icon: Compass,
      };
    case "OUT_OF_RANGE_MONITOR":
      return {
        containerClass: "ember-glass",
        badgeClass: "bg-slate-700 text-slate-100 border-white/15",
        badgeText: "อยู่นอกรัศมีเฝ้าระวังหลัก",
        headline: "จุดเกิดเหตุอยู่ไกล — ติดตามแนวโน้มทิศลม",
        compassStroke: "#94A3B8",
        compassFill: "rgba(148, 163, 184, 0.20)",
        beamColors: null,
        shineColors: ["#94A3B8", "#CBD5E1", "#64748B"],
        showRipple: false,
        Icon: Info,
      };
    case "NO_NEARBY_HOTSPOT_DETECTED":
      return {
        containerClass: "bg-monitor-bg border-monitor-border",
        badgeClass: "bg-teal-600 text-white border-transparent",
        badgeText: mode === "home_ambient" ? "เฝ้าระวังรอบบ้าน" : "รอจุดอ้างอิง",
        headline: "ยังไม่พบจุดความร้อนดาวเทียม 6 ชม. รอบบ้าน",
        compassStroke: "#2DD4BF",
        compassFill: "rgba(20, 184, 166, 0.24)",
        beamColors: null,
        shineColors: ["#14B8A6", "#5EEAD4", "#0F766E"],
        showRipple: false,
        Icon: Wind,
      };
  }
}

function formatBangkokTime(iso: string | null): string {
  if (!iso) return "ไม่ทราบเวลา";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "ไม่ทราบเวลา";
    return (
      new Intl.DateTimeFormat("th-TH", {
        timeZone: "Asia/Bangkok",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(d) + " น."
    );
  } catch {
    return "ไม่ทราบเวลา";
  }
}

function buildConePath(halfAngleDeg: number): string {
  // Cone centered pointing UP (0 deg in SVG group, rotated afterwards by plumeBearingDeg)
  const cx = 56;
  const cy = 56;
  const r = 42;
  const startRad = ((-90 - halfAngleDeg) * Math.PI) / 180;
  const endRad = ((-90 + halfAngleDeg) * Math.PI) / 180;
  const x1 = cx + r * Math.cos(startRad);
  const y1 = cy + r * Math.sin(startRad);
  const x2 = cx + r * Math.cos(endRad);
  const y2 = cy + r * Math.sin(endRad);
  return `M ${cx} ${cy} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z`;
}

export function VerdictAndCompass({
  mode,
  homePlace,
  incidentPlace,
  assessment,
  windLoading,
  windObservedAtIso,
}: VerdictAndCompassProps) {
  if (windLoading) {
    return (
      <Card
        aria-busy="true"
        aria-label="กำลังโหลดข้อมูลทิศลม"
        className="ember-glass rounded-2xl p-4 sm:p-5 gap-3 ring-0"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-2.5 flex-1">
            <Skeleton className="h-6 w-36 rounded-full bg-white/10" />
            <Skeleton className="h-7 w-64 bg-white/10" />
            <Skeleton className="h-4 w-full bg-white/10" />
          </div>
          <Skeleton className="w-28 h-28 rounded-full bg-white/10 shrink-0" />
        </div>
      </Card>
    );
  }

  const visual = getStateVisual(assessment.state, mode);
  const { Icon } = visual;
  const isCalmPooling = assessment.state === "CALM_OR_NEAR_RADIAL_CAUTION";
  const hasBearing = typeof assessment.plumeBearingDeg === "number" && Number.isFinite(assessment.plumeBearingDeg);
  const coneAngle = assessment.coneHalfAngleDeg ?? 35;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
    >
      <Card
        aria-live="polite"
        className={`relative overflow-hidden rounded-2xl border backdrop-blur-md p-4 sm:p-5 gap-3.5 ring-0 transition-colors duration-300 ${visual.containerClass}`}
      >
      {visual.beamColors ? (
        <BorderBeam
          size={140}
          duration={7}
          borderWidth={2}
          colorFrom={visual.beamColors.from}
          colorTo={visual.beamColors.to}
        />
      ) : (
        <ShineBorder borderWidth={1.5} duration={12} shineColor={visual.shineColors} />
      )}

      <div className="relative z-10 flex items-start justify-between gap-3.5">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              className={`h-auto px-2.5 py-1 text-xs font-bold gap-1.5 ${visual.badgeClass}`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{visual.badgeText}</span>
            </Badge>
            {assessment.isApproximation && (
              <Badge
                variant="outline"
                className="h-auto px-2.5 py-0.5 text-xs font-medium bg-white/8 border-white/15 text-ink-muted gap-1"
              >
                <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>พิกัดกลางอำเภอโดยประมาณ</span>
              </Badge>
            )}
          </div>

          <TextAnimate
            key={visual.headline}
            as="h2"
            by="text"
            animation="blurInUp"
            startOnView={false}
            duration={0.38}
            className="text-lg sm:text-xl font-bold text-ink leading-snug text-balance"
            segmentClassName="inline whitespace-normal"
          >
            {visual.headline}
          </TextAnimate>

          <p className="text-sm text-ink/90 leading-relaxed">
            {assessment.reasonTh}
          </p>
        </div>

        {/* Calibrated 112x112px Smoke-Plume Tactical Compass Dial with optional Ripple */}
        <div className="relative shrink-0 flex items-center justify-center">
          {visual.showRipple && (
            <Ripple
              mainCircleSize={118}
              mainCircleOpacity={0.22}
              numCircles={3}
              className="mask-none"
            />
          )}
          <div
            className="relative z-10 w-28 h-28 rounded-full bg-[#0B1420]/95 border border-white/20 flex items-center justify-center"
            aria-label={
              hasBearing && assessment.plumeDirectionTh
                ? `เข็มทิศชี้ทิศควันพัดไปทางทิศ${assessment.plumeDirectionTh}`
                : "เข็มทิศทิศควัน"
            }
          >
            <svg viewBox="0 0 112 112" className="w-28 h-28" role="img" aria-hidden="true">
              {/* Outer calibration ring & 4 cardinal ticks */}
              <circle cx="56" cy="56" r="49" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.5" />
              <circle cx="56" cy="56" r="32" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="1" strokeDasharray="3 3" />
              <line x1="56" y1="7" x2="56" y2="13" stroke="#94A3B8" strokeWidth="1.5" />
              <line x1="105" y1="56" x2="99" y2="56" stroke="#94A3B8" strokeWidth="1.5" />
              <line x1="56" y1="105" x2="56" y2="99" stroke="#94A3B8" strokeWidth="1.5" />
              <line x1="7" y1="56" x2="13" y2="56" stroke="#94A3B8" strokeWidth="1.5" />

              {/* Cardinal Labels (Thai) */}
              <text x="56" y="19" textAnchor="middle" fontSize="10" fontWeight="700" fill="#F8FAFC">
                น
              </text>
              <text x="95" y="59" textAnchor="middle" fontSize="9" fontWeight="600" fill="#94A3B8">
                ต.อ
              </text>
              <text x="56" y="96" textAnchor="middle" fontSize="9" fontWeight="600" fill="#94A3B8">
                ต
              </text>
              <text x="17" y="59" textAnchor="middle" fontSize="9" fontWeight="600" fill="#94A3B8">
                ต.ต
              </text>

              {/* Calm-wind / near-radial pooling rings */}
              {isCalmPooling && (
                <>
                  <motion.circle
                    cx="56"
                    cy="56"
                    r="34"
                    fill={visual.compassFill}
                    stroke={visual.compassStroke}
                    strokeWidth="1.75"
                    strokeDasharray="4 3"
                    style={{ transformOrigin: "56px 56px" }}
                    animate={{ scale: [0.97, 1.03, 0.97], opacity: [0.78, 1, 0.78] }}
                    transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
                  />
                  <circle
                    cx="56"
                    cy="56"
                    r="20"
                    fill="none"
                    stroke={visual.compassStroke}
                    strokeWidth="1.5"
                    strokeDasharray="3 3"
                  />
                </>
              )}

              {/* Plume Cone + Directional Arrow pointing TO where smoke blows */}
              {hasBearing && (
                <motion.g
                  style={{ transformOrigin: "56px 56px" }}
                  initial={{ rotate: (assessment.plumeBearingDeg ?? 0) - 24 }}
                  animate={{ rotate: assessment.plumeBearingDeg ?? 0 }}
                  transition={{ type: "spring", stiffness: 62, damping: 14, mass: 1 }}
                >
                  {!isCalmPooling && (
                    <path
                      d={buildConePath(coneAngle)}
                      fill={visual.compassFill}
                      className="animate-cone-drift"
                    />
                  )}
                  <line
                    x1="56"
                    y1="72"
                    x2="56"
                    y2="24"
                    stroke={visual.compassStroke}
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                  <polygon
                    points="56,16 49,28 63,28"
                    fill={visual.compassStroke}
                  />
                </motion.g>
              )}

              {/* Center Anchor Dot */}
              <circle cx="56" cy="56" r="4" fill="#F8FAFC" />
            </svg>
          </div>
        </div>
      </div>

      {/* Compact Numeric Readout Strip */}
      <div className="relative z-10 pt-2.5 border-t border-white/15 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-ink tabular-nums">
        <div>
          <span className="text-ink-muted">ควันไปทาง: </span>
          <strong className="font-bold">
            {assessment.plumeDirectionTh
              ? `ทิศ${assessment.plumeDirectionTh} (${Math.round(assessment.plumeBearingDeg ?? 0)}°)`
              : "ไม่ทราบ"}
          </strong>
        </div>
        <div>
          <span className="text-ink-muted">ความเร็วลม: </span>
          <strong className="font-bold">
            {assessment.windSpeedKmh !== null ? (
              <>
                <NumberTicker
                  value={assessment.windSpeedKmh}
                  decimalPlaces={1}
                  className="text-ink font-bold tracking-normal"
                />{" "}
                กม./ชม.
              </>
            ) : (
              "-"
            )}
          </strong>
        </div>
        {assessment.distanceKm !== null && (
          <div>
            <span className="text-ink-muted">ระยะห่าง: </span>
            <strong className="font-bold">
              ~
              <NumberTicker
                value={assessment.distanceKm}
                decimalPlaces={1}
                className="text-ink font-bold tracking-normal"
              />{" "}
              กม.
            </strong>
          </div>
        )}
        <div className="text-xs text-ink-muted ml-auto">
          อัปเดตลม {formatBangkokTime(windObservedAtIso)}
          {incidentPlace && homePlace
            ? ` · ${incidentPlace.nameTh} -> ${homePlace.nameTh}`
            : incidentPlace
              ? ` · พิกัด ${incidentPlace.nameTh}`
              : ""}
        </div>
      </div>
    </Card>
  </motion.div>
  );
}
