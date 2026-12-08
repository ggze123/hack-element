"use client";

import { Skeleton } from "@/components/ui/skeleton";
import type { Pm25HistorySnapshot } from "@/lib/clients/openMeteo";
import { PM25_BAND_LABEL, PM25_STANDARD_UGM3, pm25Band, type Pm25Band } from "@/lib/plume/riskLevel";
import { spokenThaiHour, thaiDayWord } from "@/lib/time/thaiTime";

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

/** Hour labels every 6 bars between the first point and "now"; the day word shows where it changes. */
function axisLabels(points: readonly { iso: string }[]) {
  const nowIso = points[points.length - 1].iso;
  const indices = [0];
  for (let i = 6; i < points.length - 3; i += 6) indices.push(i);
  let lastDay: string | null = null;
  return indices.map((i) => {
    const day = thaiDayWord(points[i].iso, nowIso);
    const showDay = day !== lastDay;
    lastDay = day;
    return { i, text: spokenThaiHour(points[i].iso), day: showDay ? day : "" };
  });
}

function whenLabel(iso: string, nowIso: string): string {
  return `${spokenThaiHour(iso)} ${thaiDayWord(iso, nowIso)}`.trim();
}

const W = 320;
const H = 114;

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
  const plotH = H;
  const barW = W / points.length;
  const thresholdY = plotH - (PM25_STANDARD_UGM3 / scaleMax) * plotH;
  const bandsPresent = Array.from(new Set(values.map(pm25Band)));
  const labels = axisLabels(points);
  const peakWhen = whenLabel(peak.iso, latest.iso);

  const summary = `ฝุ่น PM2.5 ตอนนี้ ${Math.round(latest.pm25)} ไมโครกรัมต่อลูกบาศก์เมตร (${PM25_BAND_LABEL[pm25Band(latest.pm25)]}) สูงสุดใน 24 ชั่วโมง ${Math.round(peak.pm25)} ตอน ${peakWhen} แนวโน้ม${trendText}`;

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
          <div>{peakWhen}</div>
        </div>
      </div>

      <p className="sr-only">{summary}</p>
      <div className="relative mt-5">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block w-full h-auto"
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
              <title>{`${whenLabel(p.iso, latest.iso)} · ${Math.round(p.pm25)} µg/m³`}</title>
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
      </svg>
        {thresholdY > 0 && (
          <span
            className="absolute left-0 -translate-y-full pb-0.5 text-[11px] leading-none text-danger"
            style={{ top: `${(thresholdY / H) * 100}%` }}
          >
            ค่ามาตรฐาน {PM25_STANDARD_UGM3}
          </span>
        )}
      </div>

      <div className="relative mt-1.5 h-8 text-xs text-ink-muted tabular-nums" aria-hidden="true">
        {labels.map(({ i, text, day }) => {
          const center = ((i + 0.5) / points.length) * 100;
          return i === 0 ? (
            <div key={i} className="absolute left-0 top-0 leading-tight whitespace-nowrap">
              {text}
              {day && <div className="text-[11px] opacity-80">{day}</div>}
            </div>
          ) : (
            <div
              key={i}
              className="absolute top-0 -translate-x-1/2 text-center leading-tight whitespace-nowrap"
              style={{ left: `${center}%` }}
            >
              {text}
              {day && <div className="text-[11px] opacity-80">{day}</div>}
            </div>
          );
        })}
        <div className="absolute right-0 top-0 leading-tight font-semibold text-ink">ตอนนี้</div>
      </div>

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
