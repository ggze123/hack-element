"use client";

import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  ExternalLink,
  Flame,
  RefreshCw,
  Search,
  Sparkles,
  Wind,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  NEWS_SEARCH_SUGGESTIONS,
  type NewsItem,
} from "@/data/fireNewsArchive";
import { OFFICIAL_CHANNELS } from "@/data/playbooks";
import {
  filterNewsItems,
  type CategoryFilter,
  type EraFilter,
} from "@/lib/news/newsFilter";
import { buildPageList, NEWS_PAGE_SIZE } from "@/lib/news/newsPaging";

interface DailyNewsPanelProps {
  items: readonly NewsItem[];
  newsLoading: boolean;
  newsOk: boolean;
  onRefreshNews: () => void;
  onSelectArticle: (item: NewsItem) => void;
  onOpenLineVerifyTool: () => void;
}

export function DailyNewsPanel({
  items,
  newsLoading,
  newsOk,
  onRefreshNews,
  onSelectArticle,
  onOpenLineVerifyTool,
}: DailyNewsPanelProps) {
  const [query, setQueryState] = useState("");
  const [category, setCategoryState] = useState<CategoryFilter>("all");
  const [era, setEraState] = useState<EraFilter>("all");
  const [page, setPage] = useState(1);
  const listTopRef = useRef<HTMLDivElement | null>(null);

  // Any change to what is being searched starts again from page 1.
  const setQuery = (value: string) => {
    setQueryState(value);
    setPage(1);
  };
  const setCategory = (value: CategoryFilter) => {
    setCategoryState(value);
    setPage(1);
  };
  const setEra = (value: EraFilter) => {
    setEraState(value);
    setPage(1);
  };

  const filteredItems = useMemo(
    () => filterNewsItems(items, { query, category, era }),
    [items, query, category, era]
  );

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / NEWS_PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageItems = filteredItems.slice(
    (currentPage - 1) * NEWS_PAGE_SIZE,
    currentPage * NEWS_PAGE_SIZE
  );

  const goToPage = (next: number) => {
    const target = Math.min(Math.max(1, next), totalPages);
    if (target === currentPage) return;
    setPage(target);
    listTopRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };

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
              ข่าวสาร
            </h1>
            <p className="text-sm sm:text-base text-ink-muted">
              ข่าวไฟไหม้และฝุ่น PM2.5 ทั้งข่าวใหม่และเหตุการณ์ในอดีต ไม่ระบุชื่อบริษัทหรือเอกชน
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

        {/* Dedicated Inline News Search Bar (directly under ข่าวสาร) */}
        <div className="relative">
          <label htmlFor="daily-news-search" className="sr-only">
            ค้นหาข่าวไฟไหม้และฝุ่น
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
              placeholder="พิมพ์ชื่อจังหวัด อำเภอ หรือปี พ.ศ. เช่น เชียงใหม่"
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
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="เลือกประเภทข่าว">
            {(
              [
                { id: "all", label: "ทั้งหมด" },
                { id: "fire", label: "ไฟไหม้" },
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
                { id: "archive", label: "เหตุการณ์ในอดีต" },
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
              {filteredItems.length} ข่าว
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
              <span>โหลดข่าวใหม่</span>
            </Button>
          </div>
        </div>
      </section>

      {/* Live Feed Status Note if RSS unavailable */}
      {!newsLoading && !newsOk && (
        <div className="px-4 py-2.5 rounded-xl bg-caution-bg border border-caution-border text-xs font-medium text-caution">
          ตอนนี้โหลดข่าวใหม่ไม่ได้ชั่วคราว จึงแสดงข่าวเหตุการณ์สำคัญในอดีตไปก่อน
        </div>
      )}

      {/* News Cards List (paged) */}
      <div ref={listTopRef} className="scroll-mt-24" aria-hidden="true" />
      {newsLoading && items.length === 0 ? (
        <div className="space-y-3">
          <Skeleton className="h-36 rounded-2xl bg-muted border border-border" />
          <Skeleton className="h-36 rounded-2xl bg-muted border border-border" />
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-surface border border-border rounded-2xl p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-ink">ไม่เจอข่าวที่ตรงกับคำค้น</h2>
            <p className="text-sm text-ink-muted">
              ลองแตะคำที่คนค้นบ่อยด้านล่าง หรือล้างคำค้นเพื่อดูข่าวทั้งหมด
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
                ล้างคำค้น ดูข่าวทั้งหมด
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
        <ul className="space-y-3" aria-label={`ข่าว หน้า ${currentPage} จาก ${totalPages}`}>
          {pageItems.map((item) => {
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
                      {isLive ? "ล่าสุด" : `เหตุการณ์ในอดีต · พ.ศ. ${item.yearBe}`}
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
                      <span>{isFire ? "ไฟไหม้" : "ฝุ่น PM2.5"}</span>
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
                      <span>แตะอ่านต่อ</span>
                      <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </Button>
                  </div>
                </article>
              </li>
            );
          })}
        </ul>

        {totalPages > 1 && (
          <nav aria-label="เลือกหน้าข่าว" className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => goToPage(currentPage - 1)}
                disabled={currentPage === 1}
                className="min-h-[44px] h-auto px-3 py-2 rounded-xl border-border bg-surface hover:bg-muted text-sm font-bold text-ink gap-1 cursor-pointer disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>ก่อนหน้า</span>
              </Button>

              <ol className="flex items-center gap-1">
                {buildPageList(currentPage, totalPages).map((p, i) =>
                  p === "gap" ? (
                    <li key={`gap-${i}`} className="px-1 text-sm text-ink-muted" aria-hidden="true">
                      …
                    </li>
                  ) : (
                    <li key={p}>
                      <button
                        type="button"
                        onClick={() => goToPage(p)}
                        aria-label={`หน้า ${p}`}
                        aria-current={p === currentPage ? "page" : undefined}
                        className={`min-h-[44px] min-w-[44px] rounded-xl text-sm font-bold tabular-nums border transition-colors cursor-pointer ${
                          p === currentPage
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-surface text-ink border-border hover:bg-muted"
                        }`}
                      >
                        {p}
                      </button>
                    </li>
                  )
                )}
              </ol>

              <Button
                type="button"
                variant="outline"
                onClick={() => goToPage(currentPage + 1)}
                disabled={currentPage === totalPages}
                className="min-h-[44px] h-auto px-3 py-2 rounded-xl border-border bg-surface hover:bg-muted text-sm font-bold text-ink gap-1 cursor-pointer disabled:opacity-40"
              >
                <span>ถัดไป</span>
                <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </Button>
            </div>
            <p className="text-center text-xs text-ink-muted tabular-nums">
              ข่าวที่ {(currentPage - 1) * NEWS_PAGE_SIZE + 1}–
              {Math.min(currentPage * NEWS_PAGE_SIZE, filteredItems.length)} จาก {filteredItems.length} ข่าว
            </p>
          </nav>
        )}
        </div>
      )}

      {/* Official Channels Directory */}
      <section className="bg-surface border border-border rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-border bg-ground">
          <h3 className="text-sm font-bold text-ink">ดูประกาศจากหน่วยงานรัฐโดยตรง</h3>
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
