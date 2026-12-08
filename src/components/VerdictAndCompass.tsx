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
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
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
  Icon: typeof AlertOctagon;
}

function getStateVisual(state: PlumeExposureState, mode: "home_ambient" | "incident_check"): StateVisualStyle {
  switch (state) {
    case "DOWNWIND_HIGH_RISK":
      return {
        containerClass: "bg-danger-bg border-danger-border",
        badgeClass: "bg-[#A8231A] text-white border-transparent",
        badgeText: "ความเสี่ยงสูง · อยู่ใต้ลม",
        headline: "บ้านคุณอยู่ใต้ลม — ควันพัดเข้าหา",
        compassStroke: "#F87171",
        compassFill: "rgba(239, 68, 68, 0.28)",
        Icon: AlertOctagon,
      };
    case "CALM_OR_NEAR_RADIAL_CAUTION":
      return {
        containerClass: "bg-caution-bg border-caution-border",
        badgeClass: "bg-[#9A560C] text-white border-transparent",
        badgeText: "เฝ้าระวังพิเศษ · ลมอ่อน/ระยะใกล้",
        headline: "ควันมีโอกาสลอยขังรอบทิศ",
        compassStroke: "#FBBF24",
        compassFill: "rgba(245, 158, 11, 0.24)",
        Icon: AlertTriangle,
      };
    case "DATA_UNAVAILABLE":
      return {
        containerClass: "bg-caution-bg border-caution-border",
        badgeClass: "bg-[#9A560C] text-white border-transparent",
        badgeText: "ข้อมูลลมขัดข้อง",
        headline: "โหลดทิศลมไม่สำเร็จ — ห้ามถือว่าปลอดภัย",
        compassStroke: "#FBBF24",
        compassFill: "rgba(245, 158, 11, 0.18)",
        Icon: AlertTriangle,
      };
    case "UPWIND_MONITOR":
      return {
        containerClass: "bg-monitor-bg border-monitor-border",
        badgeClass: "bg-[#1F6B45] text-white border-transparent",
        badgeText: "คนละฝั่งแนวลมหลัก",
        headline: "ขณะนี้อยู่เหนือลม — ยังต้องเฝ้าระวัง",
        compassStroke: "#2DD4BF",
        compassFill: "rgba(20, 184, 166, 0.24)",
        Icon: Compass,
      };
    case "OUT_OF_RANGE_MONITOR":
      return {
        containerClass: "bg-surface border-border",
        badgeClass: "bg-ink text-ground border-transparent",
        badgeText: "อยู่นอกรัศมีเฝ้าระวังหลัก",
        headline: "จุดเกิดเหตุอยู่ไกล — ติดตามแนวโน้มทิศลม",
        compassStroke: "#94A3B8",
        compassFill: "rgba(148, 163, 184, 0.20)",
        Icon: Info,
      };
    case "NO_NEARBY_HOTSPOT_DETECTED":
      return {
        containerClass: "bg-monitor-bg border-monitor-border",
        badgeClass: "bg-[#1F6B45] text-white border-transparent",
        badgeText: mode === "home_ambient" ? "เฝ้าระวังรอบบ้าน" : "รอจุดอ้างอิง",
        headline: "ยังไม่พบจุดความร้อนดาวเทียม 6 ชม. รอบบ้าน",
        compassStroke: "#2DD4BF",
        compassFill: "rgba(20, 184, 166, 0.24)",
        Icon: Wind,
      };
    case "UNLOCATED_INCIDENT_WIND":
      return {
        containerClass: "bg-caution-bg border-caution-border",
        badgeClass: "bg-[#9A560C] text-white border-transparent",
        badgeText: "ยังไม่ทราบระยะจากบ้านคุณ",
        headline: "แสดงทิศควันจุดเกิดเหตุ — กรุณาเลือกพื้นที่บ้านด้านบน",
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

  const visual = getStateVisual(assessment.state, mode);
  const { Icon } = visual;
  const isCalmPooling = assessment.state === "CALM_OR_NEAR_RADIAL_CAUTION";
  const hasBearing =
    typeof assessment.plumeBearingDeg === "number" && Number.isFinite(assessment.plumeBearingDeg);
  const coneAngle = assessment.coneHalfAngleDeg ?? 35;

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
            <span>พิกัดกลางอำเภอโดยประมาณ</span>
          </Badge>
        )}
      </div>

      <div className="flex items-start justify-between gap-3 sm:gap-3.5">
        <div className="min-w-0 flex-1 space-y-2">
          <h2 className="text-lg sm:text-xl font-bold text-ink leading-snug text-balance">
            {visual.headline}
          </h2>

          <p className="text-sm text-ink leading-relaxed">{assessment.reasonTh}</p>
        </div>

        {/* Calibrated Smoke-Plume Tactical Compass Dial */}
        <div className="relative shrink-0 flex items-center justify-center">
          <div
            className="w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-shell border border-shell-soft flex items-center justify-center"
            aria-label={
              hasBearing && assessment.plumeDirectionTh
                ? `เข็มทิศชี้ทิศควันพัดไปทางทิศ${assessment.plumeDirectionTh}`
                : "เข็มทิศทิศควัน"
            }
          >
            <svg viewBox="0 0 112 112" className="w-full h-full" role="img" aria-hidden="true">
              <circle cx="56" cy="56" r="49" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.5" />
              <circle cx="56" cy="56" r="32" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="1" strokeDasharray="3 3" />
              <line x1="56" y1="7" x2="56" y2="13" stroke="#94A3B8" strokeWidth="1.5" />
              <line x1="105" y1="56" x2="99" y2="56" stroke="#94A3B8" strokeWidth="1.5" />
              <line x1="56" y1="105" x2="56" y2="99" stroke="#94A3B8" strokeWidth="1.5" />
              <line x1="7" y1="56" x2="13" y2="56" stroke="#94A3B8" strokeWidth="1.5" />

              <text x="56" y="19" textAnchor="middle" fontSize="10" fontWeight="700" fill="#F8FAFC">
                น
              </text>
              <text x="95" y="59" textAnchor="middle" fontSize="9" fontWeight="600" fill="#CBD5E1">
                ต.อ
              </text>
              <text x="56" y="96" textAnchor="middle" fontSize="9" fontWeight="600" fill="#CBD5E1">
                ต
              </text>
              <text x="17" y="59" textAnchor="middle" fontSize="9" fontWeight="600" fill="#CBD5E1">
                ต.ต
              </text>

              {isCalmPooling && (
                <>
                  <circle
                    cx="56"
                    cy="56"
                    r="34"
                    fill={visual.compassFill}
                    stroke={visual.compassStroke}
                    strokeWidth="1.75"
                    strokeDasharray="4 3"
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

              {hasBearing && (
                <motion.g
                  style={{ transformOrigin: "56px 56px" }}
                  initial={false}
                  animate={{ rotate: assessment.plumeBearingDeg ?? 0 }}
                  transition={{ type: "spring", stiffness: 70, damping: 16, mass: 0.9 }}
                >
                  {!isCalmPooling && <path d={buildConePath(coneAngle)} fill={visual.compassFill} />}
                  <line
                    x1="56"
                    y1="70"
                    x2="56"
                    y2="34"
                    stroke={visual.compassStroke}
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                  <polygon points="56,26 49,37 63,37" fill={visual.compassStroke} />
                </motion.g>
              )}

              <circle cx="56" cy="56" r="4" fill="#F8FAFC" />
            </svg>
          </div>
        </div>
      </div>

      {/* Compact Numeric Readout Strip */}
      <div className="pt-2.5 border-t border-black/10 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-ink tabular-nums">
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
            {assessment.windSpeedKmh !== null ? `${assessment.windSpeedKmh.toFixed(1)} กม./ชม.` : "-"}
          </strong>
        </div>
        {assessment.distanceKm !== null && (
          <div>
            <span className="text-ink-muted">ระยะห่าง: </span>
            <strong className="font-bold">~{assessment.distanceKm.toFixed(1)} กม.</strong>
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
  );
}
