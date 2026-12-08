"use client";

import {
  ArrowRight,
  ClipboardPaste,
  ExternalLink,
  Flame,
  RefreshCw,
  Satellite,
  Search,
  Sparkles,
  Wind,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  NEWS_SEARCH_SUGGESTIONS,
  type NewsItem,
} from "@/data/fireNewsArchive";
import { OFFICIAL_CHANNELS } from "@/data/playbooks";
import type { RegionalPm25Snapshot } from "@/lib/clients/openMeteo";
import type { GeoPlace } from "@/lib/geo/types";
import {
  filterNewsItems,
  type CategoryFilter,
  type EraFilter,
} from "@/lib/news/newsFilter";

interface DailyNewsPanelProps {
  items: readonly NewsItem[];
  newsLoading: boolean;
  newsOk: boolean;
  onRefreshNews: () => void;
  onSelectArticle: (item: NewsItem) => void;
  homePlace: GeoPlace | null;
  pm25: RegionalPm25Snapshot | null;
  firmsOk: boolean;
  firmsLoading: boolean;
  firmsAreaCount: number;
  onOpenWindTool: () => void;
  onOpenFirmsTool: () => void;
  onOpenLineVerifyTool: () => void;
}

export function DailyNewsPanel({
  items,
  newsLoading,
  newsOk,
  onRefreshNews,
  onSelectArticle,
  homePlace,
  pm25,
  firmsOk,
  firmsLoading,
  firmsAreaCount,
  onOpenWindTool,
  onOpenFirmsTool,
  onOpenLineVerifyTool,
}: DailyNewsPanelProps) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [era, setEra] = useState<EraFilter>("all");

  const filteredItems = useMemo(
    () => filterNewsItems(items, { query, category, era }),
    [items, query, category, era]
  );

  const hasActiveFilters = query.trim().length > 0 || category !== "all" || era !== "all";

  const resetFilters = () => {
    setQuery("");
    setCategory("all");
    setEra("all");
  };

  return (
    <div className="space-y-5">
      {/* Header + Dedicated Inline News Search Bar */}
      <section className="bg-surface border border-border rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h1 className="text-2xl sm:text-3xl font-bold text-ink leading-tight">
              ข่าวประจำวัน
            </h1>
            <p className="text-sm sm:text-base text-ink-muted">
              รวมข่าวสารอัคคีภัยและฝุ่น PM2.5 ตั้งแต่อดีตจนถึงปัจจุบัน (คัดกรองข้อมูลสาธารณะ 100% ปลอดชื่อเอกชนและนิติบุคคล)
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={onOpenLineVerifyTool}
            className="self-start shrink-0 min-h-[44px] h-auto px-3.5 py-2 rounded-xl border-border bg-ground hover:bg-muted text-sm font-bold text-ink gap-1.5 cursor-pointer"
          >
            <ClipboardPaste className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            <span>ตรวจข่าว LINE</span>
          </Button>
        </div>

        {/* Dedicated Inline News Search Bar (directly under ข่าวประจำวัน) */}
        <div className="relative">
          <label htmlFor="daily-news-search" className="sr-only">
            ค้นหาข่าวอัคคีภัยและฝุ่น
          </label>
          <div className="relative flex items-center">
            <Search
              className="w-5 h-5 text-ink-muted absolute left-3.5 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="daily-news-search"
              type="text"
              inputMode="search"
              role="searchbox"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoComplete="off"
              placeholder="ค้นหาข่าวอัคคีภัย ฝุ่น PM2.5 จังหวัด หรือปี พ.ศ. (เช่น บางพลี, เชียงใหม่, 2564)"
              className="w-full min-h-[48px] pl-11 pr-11 py-2.5 rounded-xl bg-ground border border-border text-base text-ink placeholder:text-ink-muted outline-none! focus-visible:bg-surface focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25"
            />
            {query.length > 0 && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="ล้างคำค้นหาข่าว"
                className="absolute right-1.5 min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-ink-muted hover:bg-muted hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Wrappable Category & Era Filters */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="กรองหมวดหมู่ข่าว">
            {(
              [
                { id: "all", label: "ทั้งหมด" },
                { id: "fire", label: "อัคคีภัย" },
                { id: "dust", label: "ฝุ่น PM2.5" },
              ] as const
            ).map((cat) => {
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-full text-xs sm:text-sm font-bold border transition-colors cursor-pointer ${
                    active
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-surface text-ink border-border hover:bg-muted"
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}

            <span className="h-5 w-px bg-border mx-1 hidden sm:inline-block" aria-hidden="true" />

            {(
              [
                { id: "all", label: "ทุกช่วงเวลา" },
                { id: "live", label: "ข่าวล่าสุด" },
                { id: "archive", label: "คลังอดีต (2536–ปัจจุบัน)" },
              ] as const
            ).map((er) => {
              const active = era === er.id;
              return (
                <button
                  key={er.id}
                  type="button"
                  onClick={() => setEra(er.id)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-full text-xs sm:text-sm font-semibold border transition-colors cursor-pointer ${
                    active
                      ? "bg-ink text-ground border-ink"
                      : "bg-ground text-ink-muted border-border hover:bg-muted hover:text-ink"
                  }`}
                >
                  {er.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <span className="text-xs font-semibold text-ink-muted tabular-nums">
              {filteredItems.length} รายการ
            </span>
            <Button
              type="button"
              variant="outline"
              onClick={onRefreshNews}
              disabled={newsLoading}
              className="min-h-[38px] h-auto px-3 py-1.5 rounded-lg border-border bg-surface hover:bg-muted text-xs font-semibold text-ink gap-1.5 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 shrink-0 ${newsLoading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>อัปเดตข่าว</span>
            </Button>
          </div>
        </div>
      </section>

      {/* Compact 2-Column Live Telemetry Strip (PM2.5 + NASA FIRMS) */}
      <section aria-label="ข้อมูลฝุ่นและจุดความร้อนสด" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={onOpenWindTool}
          className="text-left bg-surface border border-border hover:border-ink rounded-2xl p-4 flex items-center justify-between gap-3 cursor-pointer transition-colors"
        >
          <div className="min-w-0 space-y-1">
            <div className="text-xs font-bold text-monitor flex items-center gap-1.5">
              <Wind className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>ฝุ่น PM2.5 รอบพื้นที่ (~45 กม.)</span>
            </div>
            <div className="text-base font-bold text-ink tabular-nums">
              {!homePlace
                ? "แตะเพื่อตั้งพื้นที่บ้าน"
                : pm25 === null
                  ? "กำลังโหลดค่าฝุ่น..."
                  : pm25.aqOk && pm25.pm25 !== null
                    ? `${pm25.pm25.toFixed(1)} µg/m³`
                    : "ข้อมูลฝุ่นไม่พร้อมใช้งาน"}
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onOpenFirmsTool}
          className="text-left bg-surface border border-border hover:border-ink rounded-2xl p-4 flex items-center justify-between gap-3 cursor-pointer transition-colors"
        >
          <div className="min-w-0 space-y-1">
            <div className="text-xs font-bold text-primary flex items-center gap-1.5">
              <Satellite className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>จุดความร้อน NASA FIRMS (24 ชม.)</span>
            </div>
            <div className="text-base font-bold text-ink tabular-nums">
              {firmsLoading
                ? "กำลังตรวจสอบดาวเทียม..."
                : firmsOk
                  ? firmsAreaCount > 0
                    ? `พบ ${firmsAreaCount} พื้นที่ทั่วไทย`
                    : "ยังไม่พบจุดความร้อน 24 ชม."
                  : "ดูประกาศดาวเทียม / ปภ."}
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
        </button>
      </section>

      {/* Live Feed Status Note if RSS unavailable */}
      {!newsLoading && !newsOk && (
        <div className="px-4 py-2.5 rounded-xl bg-caution-bg border border-caution-border text-xs font-medium text-caution">
          ไม่สามารถดึงฟีดข่าวภายนอกได้ชั่วคราว — กำลังแสดงคลังเหตุการณ์สำคัญและข้อมูลดาวเทียม/ฝุ่นสดในระบบตามปกติ
        </div>
      )}

      {/* News Cards List */}
      {newsLoading && items.length === 0 ? (
        <div className="space-y-3">
          <Skeleton className="h-36 rounded-2xl bg-muted border border-border" />
          <Skeleton className="h-36 rounded-2xl bg-muted border border-border" />
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-surface border border-border rounded-2xl p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-ink">ไม่พบข่าวที่ตรงกับคำค้นหาหรือตัวกรอง</h2>
            <p className="text-sm text-ink-muted">
              ลองเลือกคำค้นหายอดนิยมด้านล่าง หรือล้างตัวกรองเพื่อดูข่าวอัคคีภัยและฝุ่นทั้งหมดตั้งแต่อดีตถึงปัจจุบัน
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {NEWS_SEARCH_SUGGESTIONS.map((suggestion) => (
              <Button
                key={suggestion}
                type="button"
                variant="outline"
                onClick={() => {
                  setCategory("all");
                  setEra("all");
                  setQuery(suggestion);
                }}
                className="min-h-[44px] h-auto px-3.5 py-2 rounded-xl border-border bg-ground hover:bg-muted text-sm font-semibold text-ink cursor-pointer"
              >
                {suggestion}
              </Button>
            ))}
            {hasActiveFilters && (
              <Button
                type="button"
                onClick={resetFilters}
                className="min-h-[44px] h-auto px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-sm font-bold cursor-pointer"
              >
                ล้างคำค้นหาและตัวกรอง
              </Button>
            )}
          </div>
        </div>
      ) : (
        <ul className="space-y-3">
          {filteredItems.map((item) => {
            const isLive = item.era === "live";
            const isFire = item.category === "fire";
            return (
              <li key={item.id}>
                <article className="bg-surface border border-border hover:border-ink rounded-2xl p-4 sm:p-5 space-y-3 transition-colors">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Badge
                      className={`h-auto px-2.5 py-0.5 font-bold tabular-nums ${
                        isLive
                          ? "bg-primary text-primary-foreground border-transparent"
                          : "bg-muted text-ink-muted border border-border"
                      }`}
                    >
                      {isLive ? "ล่าสุด" : `เหตุการณ์อดีต · พ.ศ. ${item.yearBe}`}
                    </Badge>
                    <Badge
                      variant="outline"
                      className={`h-auto px-2.5 py-0.5 font-semibold gap-1 ${
                        isFire
                          ? "bg-accent text-accent-foreground border-primary/25"
                          : "bg-monitor-bg text-monitor border-monitor-border"
                      }`}
                    >
                      {isFire ? (
                        <Flame className="w-3 h-3 shrink-0" aria-hidden="true" />
                      ) : (
                        <Wind className="w-3 h-3 shrink-0" aria-hidden="true" />
                      )}
                      <span>{isFire ? "อัคคีภัย" : "ฝุ่น PM2.5"}</span>
                    </Badge>
                    {item.aiEnriched && (
                      <Badge
                        variant="outline"
                        className="h-auto px-2 py-0.5 font-semibold gap-1 bg-ground text-ink border-border"
                      >
                        <Sparkles className="w-3 h-3 text-primary shrink-0" aria-hidden="true" />
                        <span>สรุปโดย AI</span>
                      </Badge>
                    )}
                    <span className="font-semibold text-ink-muted tabular-nums">
                      {item.displayDateTh} · {item.placeLabelTh}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <h2 className="text-lg font-bold text-ink leading-snug">{item.titleTh}</h2>
                    <p className="text-sm sm:text-base text-ink-muted leading-relaxed line-clamp-2">
                      {item.summaryTh}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-border flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-ink-muted">ที่มา: {item.sourceNameTh}</span>
                    <Button
                      type="button"
                      onClick={() => onSelectArticle(item)}
                      className="min-h-[44px] h-auto px-4 py-2 rounded-xl bg-ground hover:bg-primary text-ink hover:text-primary-foreground border border-border hover:border-primary text-sm font-bold gap-1.5 cursor-pointer transition-colors ml-auto"
                    >
                      <span>คลิกอ่านรายละเอียด</span>
                      <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </Button>
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      )}

      {/* Official Channels Directory */}
      <section className="bg-surface border border-border rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-border bg-ground">
          <h3 className="text-sm font-bold text-ink">แหล่งประกาศทางการ (ตรวจสอบซ้ำได้โดยตรง)</h3>
        </div>
        <ul className="divide-y divide-border">
          {OFFICIAL_CHANNELS.map((ch) => (
            <li key={ch.id}>
              <a
                href={ch.url}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-ground transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold text-ink">{ch.nameTh}</div>
                  <div className="text-xs text-ink-muted">{ch.descriptionTh}</div>
                </div>
                <ExternalLink className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
