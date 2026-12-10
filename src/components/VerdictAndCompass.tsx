"use client";

import {
  AlertOctagon,
  AlertTriangle,
  CircleDot,
  Clock,
  Compass,
  Info,
  MapPin,
  Navigation2,
  Wind,
} from "lucide-react";
import { motion } from "motion/react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { GeoPlace } from "@/lib/geo/types";
import {
  PLUME_CONFIG,
  type PlumeAssessment,
  type PlumeExposureState,
  type WindForecastSlot,
} from "@/lib/plume/plumeEngine";
import {
  bearingToShortThaiDirection8,
  describeWindStrengthTh,
  evaluateForecastShiftTowardHome,
  formatWindFromToTh,
} from "@/lib/plume/windDisplay";

interface VerdictAndCompassProps {
  mode: "home_ambient" | "incident_check";
  homePlace: GeoPlace | null;
  incidentPlace: GeoPlace | null;
  assessment: PlumeAssessment;
  windLoading: boolean;
  windObservedAtIso: string | null;
  windForecast?: readonly WindForecastSlot[];
  hotspotDataOk?: boolean;
}

interface StateVisualStyle {
  containerClass: string;
  badgeClass: string;
  badgeText: string;
  headline: string;
  compassStroke: string;
  compassFill: string;
  Icon: typeof AlertOctagon;
}

function getStateVisual(
  state: PlumeExposureState,
  mode: "home_ambient" | "incident_check",
  options: { hotspotDataOk: boolean; isCalmWind: boolean }
): StateVisualStyle {
  if (mode === "home_ambient" && state === "NO_NEARBY_HOTSPOT_DETECTED" && !options.hotspotDataOk) {
    return {
      containerClass: "bg-caution-bg border-caution-border",
      badgeClass: "bg-[#9A560C] text-white border-transparent",
      badgeText: "โหลดข้อมูลดาวเทียมไม่ได้",
      headline: "ยังเช็กสัญญาณไฟไหม้รอบบ้านไม่ได้ อย่าเพิ่งวางใจ",
      compassStroke: "#FBBF24",
      compassFill: "rgba(245, 158, 11, 0.18)",
      Icon: AlertTriangle,
    };
  }
  switch (state) {
    case "DOWNWIND_HIGH_RISK":
      return {
        containerClass: "bg-danger-bg border-danger-border",
        badgeClass: "bg-[#A8231A] text-white border-transparent",
        badgeText: "ความเสี่ยงสูง",
        headline: "ลมกำลังพัดควันมาทางบ้านคุณ",
        compassStroke: "#F87171",
        compassFill: "rgba(239, 68, 68, 0.28)",
        Icon: AlertOctagon,
      };
    case "CALM_OR_NEAR_RADIAL_CAUTION":
      return {
        containerClass: "bg-caution-bg border-caution-border",
        badgeClass: "bg-[#9A560C] text-white border-transparent",
        badgeText: "ระวังมาก",
        headline: options.isCalmWind
          ? "ควันอาจลอยค้างอยู่รอบ ๆ ได้ทุกทิศ"
          : "ไฟอยู่ใกล้บ้าน ควันอาจกระจายมาได้ทุกทาง",
        compassStroke: "#FBBF24",
        compassFill: "rgba(245, 158, 11, 0.24)",
        Icon: AlertTriangle,
      };
    case "DATA_UNAVAILABLE":
      return {
        containerClass: "bg-caution-bg border-caution-border",
        badgeClass: "bg-[#9A560C] text-white border-transparent",
        badgeText: "โหลดข้อมูลลมไม่ได้",
        headline: "ยังบอกไม่ได้ว่าควันไปทางไหน อย่าเพิ่งวางใจ",
        compassStroke: "#FBBF24",
        compassFill: "rgba(245, 158, 11, 0.18)",
        Icon: AlertTriangle,
      };
    case "UPWIND_MONITOR":
      return {
        containerClass: "bg-monitor-bg border-monitor-border",
        badgeClass: "bg-[#1F6B45] text-white border-transparent",
        badgeText: "เฝ้าระวัง",
        headline: "ตอนนี้ลมพัดควันไปทางอื่น แต่ยังต้องระวัง",
        compassStroke: "#2DD4BF",
        compassFill: "rgba(20, 184, 166, 0.24)",
        Icon: Compass,
      };
    case "OUT_OF_RANGE_MONITOR":
      return {
        containerClass: "bg-surface border-border",
        badgeClass: "bg-ink text-ground border-transparent",
        badgeText: "อยู่ไกล",
        headline: "ที่เกิดเหตุอยู่ไกลบ้าน แต่ติดตามทิศลมไว้",
        compassStroke: "#94A3B8",
        compassFill: "rgba(148, 163, 184, 0.20)",
        Icon: Info,
      };
    case "NO_NEARBY_HOTSPOT_DETECTED":
      return {
        containerClass: "bg-monitor-bg border-monitor-border",
        badgeClass: "bg-[#1F6B45] text-white border-transparent",
        badgeText: mode === "home_ambient" ? "เฝ้าระวังรอบบ้าน" : "ยังไม่ได้เลือกที่เกิดเหตุ",
        headline: "ดาวเทียมยังไม่พบสัญญาณไฟไหม้ใกล้บ้านใน 6 ชม.",
        compassStroke: "#2DD4BF",
        compassFill: "rgba(20, 184, 166, 0.24)",
        Icon: Wind,
      };
    case "UNLOCATED_INCIDENT_WIND":
      return {
        containerClass: "bg-caution-bg border-caution-border",
        badgeClass: "bg-[#9A560C] text-white border-transparent",
        badgeText: "ยังไม่รู้ว่าห่างบ้านเท่าไร",
        headline: "เห็นทิศควันแล้ว เลือกบ้านของคุณด้านบนเพื่อเทียบ",
        compassStroke: "#FBBF24",
        compassFill: "rgba(245, 158, 11, 0.24)",
        Icon: Compass,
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
  const cx = 64;
  const cy = 64;
  const r = 46;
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
  windForecast = [],
  hotspotDataOk = true,
}: VerdictAndCompassProps) {
  if (windLoading) {
    return (
      <Card
        aria-busy="true"
        aria-label="กำลังโหลดข้อมูลทิศลม"
        className="bg-surface border border-border rounded-2xl p-4 sm:p-5 gap-3 ring-0"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-2.5 flex-1">
            <Skeleton className="h-6 w-36 rounded-full bg-muted" />
            <Skeleton className="h-7 w-64 bg-muted" />
            <Skeleton className="h-4 w-full bg-muted" />
          </div>
          <Skeleton className="w-28 h-28 rounded-full bg-muted shrink-0" />
        </div>
      </Card>
    );
  }

  const isRadialCaution = assessment.state === "CALM_OR_NEAR_RADIAL_CAUTION";
  const isCalmWind =
    assessment.windSpeedKmh !== null && assessment.windSpeedKmh < PLUME_CONFIG.CALM_WIND_KMH;
  const visual = getStateVisual(assessment.state, mode, {
    hotspotDataOk,
    isCalmWind,
  });
  const { Icon } = visual;
  const hasBearing =
    typeof assessment.plumeBearingDeg === "number" && Number.isFinite(assessment.plumeBearingDeg);
  const coneAngle = assessment.coneHalfAngleDeg ?? 35;
  const windStrength = describeWindStrengthTh(assessment.windSpeedKmh);
  const { fromTh, toTh } = formatWindFromToTh(assessment.windFromDeg, assessment.plumeBearingDeg);

  // Plot relative Home position on the compass dial when comparing Fire -> Home
  const hasHomeComparison =
    typeof assessment.fireToHomeBearingDeg === "number" &&
    Number.isFinite(assessment.fireToHomeBearingDeg);
  let homeMarker: { x: number; y: number; labelX: number; labelY: number } | null = null;
  if (hasHomeComparison) {
    const thetaRad = ((assessment.fireToHomeBearingDeg! - 90) * Math.PI) / 180;
    const radialPx =
      assessment.distanceKm !== null
        ? Math.min(42, Math.max(24, 22 + (assessment.distanceKm / 15) * 18))
        : 34;
    const x = 64 + radialPx * Math.cos(thetaRad);
    const y = 64 + radialPx * Math.sin(thetaRad);
    const labelY = y > 64 ? Math.min(110, y + 12) : Math.max(24, y - 9);
    const labelX = Math.min(108, Math.max(20, x));
    homeMarker = { x, y, labelX, labelY };
  }

  const canWarnForecastTowardHome =
    assessment.state !== "OUT_OF_RANGE_MONITOR" &&
    assessment.state !== "NO_NEARBY_HOTSPOT_DETECTED";
  const firstShiftSlot = canWarnForecastTowardHome
    ? windForecast.find((slot) =>
        evaluateForecastShiftTowardHome(
          slot,
          assessment.fireToHomeBearingDeg,
          assessment.coneHalfAngleDeg
        )
      )
    : undefined;

  return (
    <Card
      aria-live="polite"
      className={`rounded-2xl border p-4 sm:p-5 gap-3.5 ring-0 transition-colors duration-200 ${visual.containerClass}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge className={`h-auto px-2.5 py-1 text-xs font-bold gap-1.5 whitespace-normal text-left ${visual.badgeClass}`}>
          <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{visual.badgeText}</span>
        </Badge>
        {assessment.isApproximation && (
          <Badge
            variant="outline"
            className="h-auto px-2.5 py-0.5 text-xs font-medium bg-surface/80 border-border text-ink-muted gap-1 whitespace-normal text-left"
          >
            <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>ใช้จุดกลางอำเภอ (ค่าประมาณ)</span>
          </Badge>
        )}
      </div>

      <div className="flex items-start justify-between gap-3 sm:gap-4">
        <div className="min-w-0 flex-1 space-y-2">
          <h2 className="text-lg sm:text-xl font-bold text-ink leading-snug text-balance">
            {visual.headline}
          </h2>

          <p className="text-sm text-ink leading-relaxed">{assessment.reasonTh}</p>
        </div>

        {/* Calibrated Smoke-Plume Tactical Compass Dial (Fire vs Home) */}
        <div className="relative shrink-0 flex flex-col items-center gap-1.5">
          <div
            className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-shell border border-shell-soft dark:bg-[#121418] dark:border-[#3E4552] flex items-center justify-center"
            aria-label={
              hasBearing && assessment.plumeDirectionTh
                ? `ลูกศรชี้ทางที่ควันลอยไป: ทิศ${assessment.plumeDirectionTh}`
                : "ลูกศรบอกทางที่ควันลอยไป"
            }
          >
            <svg viewBox="0 0 128 128" className="w-full h-full" role="img" aria-hidden="true">
              <circle cx="64" cy="64" r="56" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.5" />
              <circle cx="64" cy="64" r="36" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="1" strokeDasharray="3 3" />
              <line x1="64" y1="8" x2="64" y2="14" stroke="#94A3B8" strokeWidth="1.5" />
              <line x1="120" y1="64" x2="114" y2="64" stroke="#94A3B8" strokeWidth="1.5" />
              <line x1="64" y1="120" x2="64" y2="114" stroke="#94A3B8" strokeWidth="1.5" />
              <line x1="8" y1="64" x2="14" y2="64" stroke="#94A3B8" strokeWidth="1.5" />

              <text x="64" y="21" textAnchor="middle" fontSize="10" fontWeight="700" fill="#F8FAFC">
                น
              </text>
              <text x="108" y="67" textAnchor="middle" fontSize="9" fontWeight="600" fill="#CBD5E1">
                ต.อ
              </text>
              <text x="64" y="111" textAnchor="middle" fontSize="9" fontWeight="600" fill="#CBD5E1">
                ต
              </text>
              <text x="20" y="67" textAnchor="middle" fontSize="9" fontWeight="600" fill="#CBD5E1">
                ต.ต
              </text>

              {isRadialCaution && (
                <>
                  <circle
                    cx="64"
                    cy="64"
                    r="38"
                    fill={visual.compassFill}
                    stroke={visual.compassStroke}
                    strokeWidth="1.75"
                    strokeDasharray="4 3"
                  />
                  <circle
                    cx="64"
                    cy="64"
                    r="22"
                    fill="none"
                    stroke={visual.compassStroke}
                    strokeWidth="1.5"
                    strokeDasharray="3 3"
                  />
                </>
              )}
            </svg>

            {hasBearing && (
              <motion.svg
                viewBox="0 0 128 128"
                className="pointer-events-none absolute inset-0 w-full h-full"
                style={{ transformOrigin: "50% 50%" }}
                initial={false}
                animate={{ rotate: assessment.plumeBearingDeg ?? 0 }}
                transition={{ type: "spring", stiffness: 70, damping: 16, mass: 0.9 }}
                aria-hidden="true"
              >
                {!isRadialCaution && <path d={buildConePath(coneAngle)} fill={visual.compassFill} />}
                <line
                  x1="64"
                  y1="64"
                  x2="64"
                  y2="34"
                  stroke={visual.compassStroke}
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                <polygon points="64,23 57.5,35 70.5,35" fill={visual.compassStroke} />
              </motion.svg>
            )}

            <svg
              viewBox="0 0 128 128"
              className="pointer-events-none absolute inset-0 w-full h-full"
              aria-hidden="true"
            >
              {homeMarker && (
                <>
                  <line
                    x1="64"
                    y1="64"
                    x2={homeMarker.x}
                    y2={homeMarker.y}
                    stroke="rgba(248, 250, 252, 0.45)"
                    strokeWidth="1.2"
                    strokeDasharray="2.5 2.5"
                  />
                  <circle cx={homeMarker.x} cy={homeMarker.y} r="6.5" fill="#F8FAFC" stroke="#0E2439" strokeWidth="1.5" />
                  <circle cx={homeMarker.x} cy={homeMarker.y} r="2.2" fill="#0E2439" />
                  <rect
                    x={homeMarker.labelX - 11}
                    y={homeMarker.labelY - 7}
                    width="22"
                    height="11"
                    rx="3.5"
                    fill="#0E2439"
                    stroke="rgba(255,255,255,0.65)"
                    strokeWidth="0.7"
                  />
                  <text
                    x={homeMarker.labelX}
                    y={homeMarker.labelY + 1}
                    textAnchor="middle"
                    fontSize="7.5"
                    fontWeight="700"
                    fill="#F8FAFC"
                  >
                    บ้าน
                  </text>
                </>
              )}

              {hasHomeComparison ? (
                <circle cx="64" cy="64" r="5" fill="#EF4444" stroke="#FFFFFF" strokeWidth="1.5" />
              ) : (
                <circle cx="64" cy="64" r="4.5" fill="#F8FAFC" />
              )}
            </svg>
          </div>
          {hasHomeComparison && (
            <span className="text-[11px] font-medium text-ink-muted text-center leading-tight">
              จุดแดง = ไฟ · จุดขาว = บ้าน
            </span>
          )}
        </div>
      </div>

      {/* Compact Numeric Readout Strip */}
      <div className="pt-2.5 border-t border-border flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-ink tabular-nums">
        <span className="inline-flex items-center rounded-full bg-surface/85 border border-border px-2.5 py-0.5 text-xs font-bold text-ink">
          {windStrength.labelTh}
        </span>
        <div>
          <span className="text-ink-muted">
            {fromTh && toTh ? `พัดมาจากทิศ${fromTh} → ไปทาง ` : "ควันลอยไปทาง "}
          </span>
          <strong className="font-bold">
            {toTh
              ? `ทิศ${toTh} (${Math.round(assessment.plumeBearingDeg ?? 0)}°)`
              : "ไม่ทราบ"}
          </strong>
        </div>
        <div>
          <span className="text-ink-muted">ลมแรง </span>
          <strong className="font-bold">
            {assessment.windSpeedKmh !== null ? `${assessment.windSpeedKmh.toFixed(1)} กม./ชม.` : "-"}
          </strong>
        </div>
        {assessment.distanceKm !== null && (
          <div>
            <span className="text-ink-muted">ห่างบ้าน </span>
            <strong className="font-bold">~{assessment.distanceKm.toFixed(1)} กม.</strong>
          </div>
        )}
        <div className="text-xs text-ink-muted ml-auto">
          ข้อมูลลมเมื่อ {formatBangkokTime(windObservedAtIso)}
          {incidentPlace && homePlace
            ? ` · ${incidentPlace.nameTh} -> ${homePlace.nameTh}`
            : incidentPlace
              ? ` · ที่เกิดเหตุ ${incidentPlace.nameTh}`
              : ""}
        </div>
      </div>

      {/* 6-Hour Wind Forecast Strip */}
      {windForecast.length > 0 && (
        <div className="pt-3 border-t border-border space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-ink inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
              <span>แนวโน้มลมอีก 6 ชม.</span>
            </span>
            {firstShiftSlot && (
              <span className="inline-flex items-center gap-1 rounded-full bg-danger-bg border border-danger-border px-2.5 py-0.5 text-xs font-bold text-danger">
                <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>
                  {assessment.state === "DOWNWIND_HIGH_RISK"
                    ? `แนวโน้ม: อีก ${firstShiftSlot.offsetHours} ชม. ลมยังพัดควันมาทางบ้านคุณ`
                    : `แนวโน้ม: อีก ${firstShiftSlot.offsetHours} ชม. ลมอาจพัดควันมาทางบ้านคุณ`}
                </span>
              </span>
            )}
          </div>

          <div className="grid grid-cols-4 gap-1.5 text-center tabular-nums">
            <div
              className={`rounded-xl border px-2 py-2 flex flex-col items-center gap-1 ${
                assessment.state === "DOWNWIND_HIGH_RISK"
                  ? "border-danger-border bg-danger-bg/60"
                  : "border-border bg-surface/80"
              }`}
            >
              <span className="text-[11px] font-bold text-ink">ตอนนี้</span>
              {isCalmWind || !hasBearing ? (
                <CircleDot className="w-4 h-4 text-caution" aria-hidden="true" />
              ) : (
                <Navigation2
                  className="w-4 h-4 text-primary"
                  style={{ transform: `rotate(${assessment.plumeBearingDeg ?? 0}deg)` }}
                  fill="currentColor"
                  aria-hidden="true"
                />
              )}
              <span className="text-xs font-bold text-ink">
                {isCalmWind
                  ? "ลมสงบ"
                  : hasBearing
                    ? bearingToShortThaiDirection8(assessment.plumeBearingDeg!)
                    : "-"}
              </span>
              <span className="text-[11px] text-ink-muted">
                {assessment.windSpeedKmh !== null ? `${Math.round(assessment.windSpeedKmh)} กม./ชม.` : "-"}
              </span>
            </div>

            {windForecast.map((slot) => {
              const slotCalm = slot.windSpeedKmh < PLUME_CONFIG.CALM_WIND_KMH;
              const towardHome =
                canWarnForecastTowardHome &&
                evaluateForecastShiftTowardHome(
                  slot,
                  assessment.fireToHomeBearingDeg,
                  assessment.coneHalfAngleDeg
                );
              return (
                <div
                  key={slot.offsetHours}
                  className={`rounded-xl border px-2 py-2 flex flex-col items-center gap-1 ${
                    towardHome
                      ? "border-danger-border bg-danger-bg/60"
                      : "border-border bg-surface/80"
                  }`}
                >
                  <span className={`text-[11px] font-bold ${towardHome ? "text-danger" : "text-ink-muted"}`}>
                    +{slot.offsetHours} ชม.
                  </span>
                  {slotCalm ? (
                    <CircleDot className="w-4 h-4 text-caution" aria-hidden="true" />
                  ) : (
                    <Navigation2
                      className={`w-4 h-4 ${towardHome ? "text-danger" : "text-primary"}`}
                      style={{ transform: `rotate(${slot.plumeBearingDeg}deg)` }}
                      fill="currentColor"
                      aria-hidden="true"
                    />
                  )}
                  <span className={`text-xs font-bold ${towardHome ? "text-danger" : "text-ink"}`}>
                    {slotCalm ? "ลมสงบ" : bearingToShortThaiDirection8(slot.plumeBearingDeg)}
                  </span>
                  <span className="text-[11px] text-ink-muted">
                    {Math.round(slot.windSpeedKmh)} กม./ชม.
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Card>
  );
}
