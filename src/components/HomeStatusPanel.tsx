"use client";

import { ChevronRight, LocateFixed, Map, Search, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { HomeRiskHero } from "@/components/HomeRiskHero";
import { Pm25TrendChart } from "@/components/Pm25TrendChart";
import { ShareStatusDialog } from "@/components/ShareStatusDialog";
import { BlurFade } from "@/components/ui/blur-fade";
import { NumberTicker } from "@/components/ui/number-ticker";
import { Skeleton } from "@/components/ui/skeleton";
import type { NewsItem } from "@/data/fireNewsArchive";
import type { Pm25HistorySnapshot, RegionalPm25Snapshot } from "@/lib/clients/openMeteo";
import type { SituationFeedItem } from "@/lib/feed/situationFeed";
import { findNearestPlace } from "@/lib/geo";
import type { GeoIndex, GeoPlace } from "@/lib/geo/types";
import { haversineDistanceKm, type FirmsHotspot, type PlumeAssessment } from "@/lib/plume/plumeEngine";
import { PM25_BAND_LABEL, pm25Band, summarizeHomeRisk } from "@/lib/plume/riskLevel";
import type { StatusCardData } from "@/lib/share/statusCard";

interface HomeStatusPanelProps {
  homePlace: GeoPlace | null;
  assessment: PlumeAssessment;
  windLoading: boolean;
  windObservedAtIso: string | null;
  pm25: RegionalPm25Snapshot | null;
  pm25History: Pm25HistorySnapshot | null;
  pm25HistoryLoading: boolean;
  hotspots: readonly FirmsHotspot[];
  firmsOk: boolean;
  firmsLoading: boolean;
  situationFeed: readonly SituationFeedItem[];
  geo: GeoIndex;
  latestNews: readonly NewsItem[];
  newsLoading: boolean;
  onOpenHomePicker: () => void;
  onOpenWindTool: () => void;
  onOpenMapTab: () => void;
  onOpenNewsTab: () => void;
  onSelectArticle: (article: NewsItem) => void;
}

const REGIONS = [
  { id: "north", label: "เหนือ" },
  { id: "northeast", label: "อีสาน" },
  { id: "central", label: "กลาง-ตะวันออก" },
  { id: "west", label: "ตะวันตก" },
  { id: "south", label: "ใต้" },
] as const;
type RegionId = (typeof REGIONS)[number]["id"];

/** Thai province codes: 1x central, 2x east, 3x-4x northeast, 5x-6x north, 7x west, 8x-9x south. */
function regionOfProvinceCode(provinceCode: string): RegionId | null {
  switch (provinceCode.charAt(0)) {
    case "1":
    case "2":
      return "central";
    case "3":
    case "4":
      return "northeast";
    case "5":
    case "6":
      return "north";
    case "7":
      return "west";
    case "8":
    case "9":
      return "south";
    default:
      return null;
  }
}

const PM25_TEXT: Record<ReturnType<typeof pm25Band>, string> = {
  good: "text-monitor",
  moderate: "text-caution",
  sensitive: "text-caution",
  unhealthy: "text-danger",
};

function StatCard({
  label,
  loading,
  value,
  decimals = 0,
  unit,
  note,
  noteClassName = "text-ink-muted",
}: {
  label: string;
  loading: boolean;
  /** Counted up from zero when it appears; null means no data. */
  value: number | null;
  decimals?: number;
  unit?: string;
  note?: string;
  noteClassName?: string;
}) {
  return (
    <div className="bg-surface border border-border rounded-[20px] px-3.5 py-3 min-w-0">
      <dt className="text-xs leading-snug text-ink-muted min-h-[2lh]">{label}</dt>
      <dd className="mt-1">
        {loading ? (
          <Skeleton className="h-7 w-12 bg-muted" />
        ) : value !== null ? (
          <>
            <NumberTicker
              value={value}
              decimalPlaces={decimals}
              className="text-2xl font-bold text-ink tracking-tight"
            />
            {unit && <span className="ml-1 text-xs text-ink-muted">{unit}</span>}
            {note && <span className={`block text-xs font-semibold truncate ${noteClassName}`}>{note}</span>}
          </>
        ) : (
          <span className="text-sm text-ink-muted">ยังไม่มีข้อมูล</span>
        )}
      </dd>
    </div>
  );
}

function LatestNewsCard({
  items,
  loading,
  onSelectArticle,
  onOpenNewsTab,
}: {
  items: readonly NewsItem[];
  loading: boolean;
  onSelectArticle: (article: NewsItem) => void;
  onOpenNewsTab: () => void;
}) {
  return (
    <section aria-labelledby="latest-news-heading">
      <div className="flex items-baseline justify-between px-1 mb-1">
        <h2 id="latest-news-heading" className="text-lg font-bold text-ink">
          ข่าวล่าสุด
        </h2>
        <button
          type="button"
          onClick={onOpenNewsTab}
          className="min-h-[44px] px-1 text-sm font-semibold text-primary underline underline-offset-4 cursor-pointer"
        >
          ดูทั้งหมด
        </button>
      </div>
      <div className="bg-surface border border-border rounded-[20px] divide-y divide-border overflow-hidden">
        {loading && items.length === 0
          ? [0, 1].map((i) => (
              <div key={i} className="px-4 py-3.5 space-y-2">
                <Skeleton className="h-3.5 w-32 bg-muted" />
                <Skeleton className="h-4 w-full bg-muted" />
              </div>
            ))
          : items.map((item, index) => (
              <BlurFade key={item.id} delay={index * 0.08} offset={10} direction="up">
              <button
                type="button"
                onClick={() => onSelectArticle(item)}
                className="group w-full text-left px-4 py-3.5 flex items-center gap-3 hover:bg-muted transition-colors duration-150 cursor-pointer"
              >
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
                    {item.aiEnriched && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-accent px-1.5 py-0.5 font-semibold text-accent-foreground">
                        <Sparkles className="w-3 h-3" aria-hidden="true" />
                        สรุปโดย AI
                      </span>
                    )}
                    <span>{item.displayDateTh}</span>
                  </span>
                  <span className="mt-1 block text-[0.95rem] font-medium leading-snug text-ink line-clamp-2">
                    {item.titleTh}
                  </span>
                </span>
                <ChevronRight
                  className="w-4 h-4 shrink-0 text-ink-muted transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:translate-x-1 group-hover:text-primary group-active:translate-x-1"
                  aria-hidden="true"
                />
              </button>
              </BlurFade>
            ))}
      </div>
    </section>
  );
}

function FirmsSummaryCard({
  hotspots,
  firmsOk,
  firmsLoading,
  geo,
  onOpenMapTab,
}: Pick<HomeStatusPanelProps, "hotspots" | "firmsOk" | "firmsLoading" | "geo" | "onOpenMapTab">) {
  const regionCounts = useMemo(() => {
    const counts: Record<RegionId, number> = { north: 0, northeast: 0, central: 0, west: 0, south: 0 };
    for (const hs of hotspots) {
      const place = findNearestPlace(hs.lat, hs.lng, 60, geo);
      const region = place ? regionOfProvinceCode(place.provinceCode) : null;
      if (region) counts[region] += 1;
    }
    return counts;
  }, [geo, hotspots]);

  const maxCount = Math.max(1, ...Object.values(regionCounts));

  return (
    <section
      aria-labelledby="firms-summary-heading"
      className="bg-surface border border-border rounded-3xl p-4 sm:p-5 space-y-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="firms-summary-heading" className="text-base font-bold text-ink">
            สัญญาณไฟไหม้ทั่วไทย แยกตามภาค
          </h2>
          <p className="text-sm text-ink-muted">ความร้อนผิดปกติที่ดาวเทียมจับได้ ใน 24 ชม. ที่ผ่านมา</p>
        </div>
        <button
          type="button"
          onClick={onOpenMapTab}
          className="min-h-[44px] shrink-0 px-3.5 rounded-xl border border-border bg-surface text-sm font-semibold text-ink inline-flex items-center gap-1.5 hover:bg-muted cursor-pointer transition-colors"
        >
          <Map className="w-4 h-4" aria-hidden="true" />
          ดูแผนที่
        </button>
      </div>

      {firmsLoading ? (
        <div className="space-y-2" aria-busy="true" aria-label="กำลังโหลดข้อมูลสัญญาณไฟไหม้จากดาวเทียม">
          {REGIONS.map((r) => (
            <Skeleton key={r.id} className="h-3 w-full bg-muted" />
          ))}
        </div>
      ) : firmsOk ? (
        hotspots.length > 0 ? (
          <ul className="space-y-1.5" aria-label="จำนวนสัญญาณไฟไหม้แยกตามภาค">
            {REGIONS.map((r) => {
              const count = regionCounts[r.id];
              return (
                <li key={r.id} className="grid grid-cols-[6.5rem_1fr_2.5rem] items-center gap-2 text-sm">
                  <span className="text-ink-muted">{r.label}</span>
                  <span className="h-2.5 rounded-full bg-muted overflow-hidden" aria-hidden="true">
                    <span
                      className="block h-full rounded-full bg-primary"
                      style={{ width: `${Math.round((count / maxCount) * 100)}%` }}
                    />
                  </span>
                  <span className="text-right font-bold text-ink tabular-nums">{count}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-ink-muted">ดาวเทียมรอบล่าสุดยังไม่พบสัญญาณไฟไหม้ในไทย</p>
        )
      ) : (
        <p className="text-sm text-caution">โหลดข้อมูลดาวเทียมไม่สำเร็จ ลองใหม่อีกครั้ง</p>
      )}
      <p className="text-xs text-ink-muted">
        ดาวเทียมผ่านเป็นช่วง ๆ และมองไม่ทะลุเมฆหรือหลังคา ตัวเลขนี้จึงน้อยกว่าไฟไหม้ที่เกิดขึ้นจริง
      </p>
    </section>
  );
}

export function HomeStatusPanel(props: HomeStatusPanelProps) {
  const {
    homePlace,
    assessment,
    windLoading,
    windObservedAtIso,
    pm25,
    pm25History,
    pm25HistoryLoading,
    hotspots,
    firmsOk,
    firmsLoading,
    latestNews,
    newsLoading,
    onOpenHomePicker,
    onOpenWindTool,
    onOpenNewsTab,
    onSelectArticle,
  } = props;

  const [shareOpenedAtIso, setShareOpenedAtIso] = useState<string | null>(null);

  const nearestHotspotInfo = useMemo<{
    readonly km: number;
    readonly ageTier: FirmsHotspot["ageTier"];
  } | null>(() => {
    if (!homePlace || !firmsOk) return null;
    let bestKm = Infinity;
    let bestTier: FirmsHotspot["ageTier"] = "active_6h";
    for (const hs of hotspots) {
      if (hs.confidence === "l") continue;
      const dist = haversineDistanceKm(homePlace.lat, homePlace.lng, hs.lat, hs.lng);
      if (!Number.isFinite(dist)) continue;
      if (
        dist < bestKm ||
        (dist === bestKm && hs.ageTier === "active_6h" && bestTier !== "active_6h")
      ) {
        bestKm = dist;
        bestTier = hs.ageTier;
      }
    }
    return Number.isFinite(bestKm) ? { km: bestKm, ageTier: bestTier } : null;
  }, [firmsOk, homePlace, hotspots]);
  const nearestHotspotKm = nearestHotspotInfo?.km ?? null;

  const pm = pm25?.aqOk && typeof pm25.pm25 === "number" ? pm25.pm25 : null;
  const pmBand = pm !== null ? pm25Band(pm) : null;
  const pm25Loading = Boolean(homePlace) && pm25 === null;

  const shareData = useMemo<Omit<StatusCardData, "placeName"> | null>(() => {
    if (!shareOpenedAtIso) return null;
    const risk = summarizeHomeRisk(assessment.state, {
      hotspotDataOk: firmsOk,
      windSpeedKmh: assessment.windSpeedKmh,
    });
    return {
      level: risk.level,
      tone: risk.tone,
      levelLabel: risk.label,
      headline: risk.headline,
      pm25: pm,
      pm25Label: pmBand ? PM25_BAND_LABEL[pmBand] : null,
      nearestKm: nearestHotspotKm,
      checkedAtIso: shareOpenedAtIso,
      siteUrl: typeof window !== "undefined" ? window.location.origin : "https://thunfire.vercel.app",
    };
  }, [assessment.state, assessment.windSpeedKmh, firmsOk, nearestHotspotKm, pm, pmBand, shareOpenedAtIso]);

  const nationwide = useMemo(
    () => (firmsOk ? hotspots.filter((hs) => hs.confidence !== "l").length : null),
    [firmsOk, hotspots]
  );
  const newsPreview = latestNews.slice(0, 2);

  if (!homePlace) {
    return (
      <div className="space-y-4">
        <section className="bg-surface border border-border rounded-[28px] p-5 sm:p-6 space-y-4">
          <div className="space-y-2">
            <h1 className="text-[1.75rem] sm:text-3xl font-bold leading-tight tracking-tight text-ink text-balance">
              ควันไฟจะมาทางบ้านคุณไหม
            </h1>
            <p className="text-[0.95rem] text-ink-muted leading-relaxed">
              เลือกตำบลหรืออำเภอที่บ้านคุณอยู่ แล้วดูได้ทันทีว่าลมจะพัดควันมาทางบ้านไหม
              ไม่ต้องสมัคร และที่อยู่ของคุณเก็บไว้ในเครื่องนี้เท่านั้น
            </p>
          </div>
          <div className="grid gap-2.5">
            <button
              type="button"
              onClick={onOpenHomePicker}
              data-ripple
              className="relative overflow-hidden min-h-[52px] rounded-2xl bg-primary text-primary-foreground text-base font-semibold inline-flex items-center justify-center gap-2 cursor-pointer hover:bg-primary/90 transition-colors"
            >
              <LocateFixed className="w-5 h-5" aria-hidden="true" />
              เลือกบ้านของฉัน
            </button>
            <button
              type="button"
              onClick={onOpenHomePicker}
              className="min-h-[48px] rounded-2xl border border-border bg-surface text-base font-semibold text-ink inline-flex items-center justify-center gap-2 cursor-pointer hover:bg-muted transition-colors"
            >
              <Search className="w-5 h-5" aria-hidden="true" />
              พิมพ์ชื่อตำบลหรืออำเภอ
            </button>
          </div>
        </section>

        <LatestNewsCard
          items={newsPreview}
          loading={newsLoading}
          onSelectArticle={onSelectArticle}
          onOpenNewsTab={onOpenNewsTab}
        />
        <FirmsSummaryCard {...props} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <HomeRiskHero
        assessment={assessment}
        hotspotDataOk={firmsOk}
        hotspotsLoading={firmsLoading}
        windLoading={windLoading}
        windObservedAtIso={windObservedAtIso}
        onOpenWindTool={onOpenWindTool}
        onShare={() => setShareOpenedAtIso(new Date().toISOString())}
      />

      <dl className="grid grid-cols-3 gap-2.5">
        <StatCard
          label="PM2.5"
          loading={pm25Loading}
          value={pm !== null ? Math.round(pm) : null}
          unit="µg/m³"
          note={pmBand ? PM25_BAND_LABEL[pmBand] : undefined}
          noteClassName={pmBand ? PM25_TEXT[pmBand] : undefined}
        />
        <StatCard
          label="สัญญาณไฟไหม้ใกล้สุด"
          loading={firmsLoading}
          value={
            nearestHotspotKm !== null
              ? nearestHotspotKm < 10
                ? nearestHotspotKm
                : Math.round(nearestHotspotKm)
              : null
          }
          decimals={nearestHotspotKm !== null && nearestHotspotKm < 10 ? 1 : 0}
          unit="กม."
          note={
            nearestHotspotInfo
              ? nearestHotspotInfo.ageTier === "active_6h"
                ? "ใน 6 ชม."
                : "6–24 ชม."
              : undefined
          }
        />
        <StatCard label="สัญญาณไฟไหม้ทั่วไทย" loading={firmsLoading} value={nationwide} unit="จุด" note="24 ชม." />
      </dl>

      <Pm25TrendChart history={pm25History} loading={pm25HistoryLoading} />

      <LatestNewsCard
        items={newsPreview}
        loading={newsLoading}
        onSelectArticle={onSelectArticle}
        onOpenNewsTab={onOpenNewsTab}
      />

      <FirmsSummaryCard {...props} />

      <ShareStatusDialog
        open={shareOpenedAtIso !== null}
        onClose={() => setShareOpenedAtIso(null)}
        data={shareData}
        placeName={homePlace.nameTh}
      />
    </div>
  );
}
