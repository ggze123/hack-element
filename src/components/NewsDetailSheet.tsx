"use client";

import {
  AlertTriangle,
  Compass,
  ExternalLink,
  Flame,
  ShieldCheck,
  Sparkles,
  Wind,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import type { NewsItem } from "@/data/fireNewsArchive";
import type { FireType } from "@/data/playbooks";
import { getGeoIndex, resolveByCode } from "@/lib/geo";
import type { GeoPlace } from "@/lib/geo/types";

interface NewsDetailSheetProps {
  article: NewsItem | null;
  onClose: () => void;
  onCheckWindForPlace: (place: GeoPlace, fireType: FireType) => void;
}

function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  return isMobile;
}

export function NewsDetailSheet({
  article,
  onClose,
  onCheckWindForPlace,
}: NewsDetailSheetProps) {
  const isMobile = useIsMobileViewport();
  const geo = useMemo(() => getGeoIndex(), []);

  const resolvedPlace = useMemo(() => {
    if (!article?.geoCode) return null;
    return resolveByCode(article.geoCode, geo);
  }, [article, geo]);

  const isOpen = Boolean(article);
  const isLive = article?.era === "live";
  const isFire = article?.category === "fire";

  const body = article ? (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Badge
          className={`h-auto px-2.5 py-0.5 font-bold tabular-nums ${
            isLive
              ? "bg-primary text-primary-foreground border-transparent"
              : "bg-muted text-ink-muted border border-border"
          }`}
        >
          {isLive ? "ข่าวล่าสุด" : `เหตุการณ์ในอดีต · พ.ศ. ${article.yearBe}`}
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
        {article.aiEnriched && (
          <Badge
            variant="outline"
            className="h-auto px-2 py-0.5 font-semibold gap-1 bg-ground text-ink border-border"
          >
            <Sparkles className="w-3 h-3 text-primary shrink-0" aria-hidden="true" />
            <span>สรุปโดย AI</span>
          </Badge>
        )}
        <span className="font-semibold text-ink-muted tabular-nums">
          {article.displayDateTh} · {article.placeLabelTh}
        </span>
      </div>

      {!isLive && (
        <div className="rounded-xl bg-caution-bg border border-caution-border p-3.5 flex items-start gap-2.5 text-sm text-caution">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed">
            <strong>ข่าวนี้เป็นเหตุการณ์เก่า (พ.ศ. {article.yearBe})</strong>{" "}
            ไม่ได้เกิดขึ้นตอนนี้ ถ้ามีคนส่งภาพหรือข้อความนี้มาใน LINE ให้ดูวันที่ก่อนเชื่อหรือส่งต่อ
          </p>
        </div>
      )}

      <div className="space-y-3 text-base text-ink leading-relaxed">
        {article.detailParagraphsTh.map((p, idx) => (
          <p key={idx}>{p}</p>
        ))}
      </div>

      {article.imageUrls && article.imageUrls.length > 0 && (
        <div
          className={`grid gap-2 ${
            article.imageUrls.length === 1 ? "grid-cols-1" : "grid-cols-2"
          }`}
        >
          {article.imageUrls.map((url, idx) => (
            <a
              key={url}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className={`block overflow-hidden rounded-xl border border-border bg-ground hover:opacity-95 transition-opacity ${
                article.imageUrls!.length === 3 && idx === 0 ? "col-span-2" : ""
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={url}
                alt={`${article.titleTh} (รูปที่ ${idx + 1})`}
                loading="lazy"
                decoding="async"
                className="w-full max-h-72 object-cover"
              />
            </a>
          ))}
        </div>
      )}

      <div className="rounded-xl bg-monitor-bg border border-monitor-border p-4 space-y-1.5">
        <div className="text-sm font-bold text-monitor flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>สิ่งที่ควรทำ</span>
        </div>
        <p className="text-sm text-ink leading-relaxed">{article.safetyLessonTh}</p>
      </div>

      <div className="pt-3 border-t border-border flex flex-col sm:flex-row gap-2.5">
        {resolvedPlace && (
          <Button
            type="button"
            onClick={() => {
              onCheckWindForPlace(resolvedPlace, article.fireType);
            }}
            className="flex-1 min-h-[48px] h-auto px-4 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-sm font-bold gap-2 cursor-pointer"
          >
            <Compass className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>ควันจากที่นี่จะมาทางบ้านไหม</span>
          </Button>
        )}

        {article.sourceUrl && (
          <a
            href={article.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[48px] px-4 py-2.5 rounded-xl border border-border bg-ground hover:bg-muted text-ink font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors"
          >
            <span>อ่านข่าวต้นฉบับ ({article.sourceNameTh})</span>
            <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
          </a>
        )}
      </div>
    </div>
  ) : null;

  if (isMobile) {
    return (
      <Drawer
        open={isOpen}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <DrawerContent className="bg-surface border-t border-border text-ink max-h-[90dvh] overflow-hidden *:min-w-0">
          <DrawerHeader className="shrink-0 px-4 pt-3 pb-2 flex-row items-start justify-between gap-3 text-left! min-w-0 border-b border-border">
            <div className="min-w-0 flex-1 space-y-1">
              <DrawerTitle className="text-lg font-bold text-ink leading-snug">
                {article?.titleTh ?? "รายละเอียดข่าว"}
              </DrawerTitle>
              <DrawerDescription className="text-xs text-ink-muted">
                {article ? `ที่มา: ${article.sourceNameTh}` : ""}
              </DrawerDescription>
            </div>
            <DrawerClose asChild>
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                aria-label="ปิดรายละเอียดข่าว"
                className="min-h-[44px] min-w-[44px] shrink-0 rounded-xl border-border bg-surface text-ink hover:bg-muted cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </Button>
            </DrawerClose>
          </DrawerHeader>
          <div className="min-w-0 min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-4 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            {body}
          </div>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="w-[calc(100vw-2rem)] max-w-2xl sm:max-w-2xl min-w-0 bg-surface border-border text-ink max-h-[88dvh] overflow-y-auto p-5 sm:p-6 rounded-2xl *:min-w-0"
      >
        <DialogHeader className="flex-row items-start justify-between gap-3 text-left min-w-0 pb-3 border-b border-border">
          <div className="min-w-0 flex-1 space-y-1">
            <DialogTitle className="text-xl font-bold text-ink leading-snug">
              {article?.titleTh ?? "รายละเอียดข่าว"}
            </DialogTitle>
            <DialogDescription className="text-xs text-ink-muted">
              {article ? `ที่มา: ${article.sourceNameTh}` : ""}
            </DialogDescription>
          </div>
          <DialogClose asChild>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              aria-label="ปิดรายละเอียดข่าว"
              className="min-h-[44px] min-w-[44px] shrink-0 rounded-xl border-border bg-surface text-ink hover:bg-muted cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </Button>
          </DialogClose>
        </DialogHeader>
        {body}
      </DialogContent>
    </Dialog>
  );
}
