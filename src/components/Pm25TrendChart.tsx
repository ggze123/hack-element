"use client";

import { Skeleton } from "@/components/ui/skeleton";
import type { Pm25HistorySnapshot } from "@/lib/clients/openMeteo";
import { PM25_BAND_LABEL, PM25_STANDARD_UGM3, pm25Band, type Pm25Band } from "@/lib/plume/riskLevel";

const BAND_FILL: Record<Pm25Band, string> = {
  good: "fill-monitor-solid",
  moderate: "fill-caution-solid",
  sensitive: "fill-[#D9621B]",
  unhealthy: "fill-danger-solid",
};

const BAND_SWATCH: Record<Pm25Band, string> = {
  good: "bg-monitor-solid",
  moderate: "bg-caution-solid",
  sensitive: "bg-[#D9621B]",
  unhealthy: "bg-danger-solid",
};

function hourLabel(iso: string): string {
  return new Intl.DateTimeFormat("th-TH", {
    timeZone: "Asia/Bangkok",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

const W = 320;
const H = 132;
const AXIS_H = 18;

export function Pm25TrendChart({
  history,
  loading,
}: {
  history: Pm25HistorySnapshot | null;
  loading: boolean;
}) {
  if (loading) {
    return (
      <section
        aria-busy="true"
        aria-label="กำลังโหลดกราฟฝุ่น"
        className="bg-surface border border-border rounded-3xl p-4 sm:p-5 space-y-3"
      >
        <Skeleton className="h-5 w-44 bg-muted" />
        <Skeleton className="h-32 w-full rounded-xl bg-muted" />
      </section>
    );
  }

  if (!history?.ok || history.points.length < 2) {
    return (
      <section className="bg-surface border border-border rounded-3xl p-4 sm:p-5">
        <h2 className="text-base font-bold text-ink">ฝุ่น PM2.5 รอบบ้าน ย้อนหลัง 24 ชม.</h2>
        <p className="mt-1 text-sm text-ink-muted">ยังโหลดข้อมูลย้อนหลังไม่ได้ ลองเปิดหน้านี้ใหม่อีกครั้ง</p>
      </section>
    );
  }

  const points = history.points;
  const values = points.map((p) => p.pm25);
  const latest = points[points.length - 1];
  const peak = points.reduce((a, b) => (b.pm25 > a.pm25 ? b : a));
  const first = points[0];
  const delta = latest.pm25 - first.pm25;
  const trendText =
    Math.abs(delta) < 3 ? "ค่อนข้างคงที่" : delta > 0 ? "กำลังเพิ่มขึ้น" : "กำลังลดลง";
  const scaleMax = Math.max(50, Math.ceil(Math.max(...values) * 1.15));
  const plotH = H - AXIS_H;
  const barW = W / points.length;
  const thresholdY = plotH - (PM25_STANDARD_UGM3 / scaleMax) * plotH;
  const bandsPresent = Array.from(new Set(values.map(pm25Band)));
  const midIndex = Math.floor(points.length / 2);

  const summary = `ฝุ่น PM2.5 ตอนนี้ ${Math.round(latest.pm25)} ไมโครกรัมต่อลูกบาศก์เมตร (${PM25_BAND_LABEL[pm25Band(latest.pm25)]}) สูงสุดใน 24 ชั่วโมง ${Math.round(peak.pm25)} เวลา ${hourLabel(peak.iso)} แนวโน้ม${trendText}`;

  return (
    <section aria-labelledby="pm25-trend-heading" className="bg-surface border border-border rounded-3xl p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="pm25-trend-heading" className="text-base font-bold text-ink">
            ฝุ่น PM2.5 รอบบ้าน ย้อนหลัง 24 ชม.
          </h2>
          <p className="text-sm text-ink-muted">
            ตอนนี้{" "}
            <strong className="text-ink tabular-nums">{Math.round(latest.pm25)}</strong> µg/m³ ·{" "}
            {trendText}
          </p>
        </div>
        <div className="text-right text-xs text-ink-muted tabular-nums shrink-0">
          สูงสุด <strong className="text-sm text-ink">{Math.round(peak.pm25)}</strong>
          <div>{hourLabel(peak.iso)}</div>
        </div>
      </div>

      <p className="sr-only">{summary}</p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-3 w-full h-auto"
        role="img"
        aria-label={summary}
      >
        {points.map((p, i) => {
          const h = Math.max(2, (p.pm25 / scaleMax) * plotH);
          return (
            <rect
              key={p.iso}
              x={i * barW + 1.25}
              y={plotH - h}
              width={Math.max(1, barW - 2.5)}
              height={h}
              rx={2.5}
              className={BAND_FILL[pm25Band(p.pm25)]}
            >
              <title>{`${hourLabel(p.iso)} · ${Math.round(p.pm25)} µg/m³`}</title>
            </rect>
          );
        })}
        <line
          x1={0}
          x2={W}
          y1={thresholdY}
          y2={thresholdY}
          className="stroke-danger"
          strokeWidth={1.25}
          strokeDasharray="5 4"
        />
        <text x={2} y={thresholdY - 4} fontSize={10} className="fill-danger">
          ค่ามาตรฐาน {PM25_STANDARD_UGM3}
        </text>
        <text x={0} y={H - 4} fontSize={10} className="fill-ink-muted">
          {hourLabel(first.iso)}
        </text>
        <text x={midIndex * barW} y={H - 4} fontSize={10} textAnchor="middle" className="fill-ink-muted">
          {hourLabel(points[midIndex].iso)}
        </text>
        <text x={W} y={H - 4} fontSize={10} textAnchor="end" className="fill-ink-muted">
          ตอนนี้
        </text>
      </svg>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
        {bandsPresent.map((band) => (
          <span key={band} className="inline-flex items-center gap-1.5">
            <span className={`w-2.5 h-2.5 rounded-sm ${BAND_SWATCH[band]}`} aria-hidden="true" />
            {PM25_BAND_LABEL[band]}
          </span>
        ))}
        <span className="ml-auto">เป็นค่าคาดการณ์ ไม่ใช่ค่าจากเครื่องวัด</span>
      </div>
    </section>
  );
}
