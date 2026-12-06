"use client";

import {
  AlertTriangle,
  Compass,
  ExternalLink,
  Flame,
  RefreshCw,
  Satellite,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { BlurFade } from "@/components/ui/blur-fade";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { MagicCard } from "@/components/ui/magic-card";
import { NumberTicker } from "@/components/ui/number-ticker";
import { Skeleton } from "@/components/ui/skeleton";
import { OFFICIAL_CHANNELS, type FireType } from "@/data/playbooks";
import type { SituationFeedItem } from "@/lib/feed/situationFeed";
import type { GeoPlace } from "@/lib/geo/types";

interface SituationFeedPanelProps {
  items: readonly SituationFeedItem[];
  firmsOk: boolean;
  firmsErrorCode?: string;
  firmsCachedAtIso: string | null;
  firmsLoading: boolean;
  homePlace: GeoPlace | null;
  onRefreshFirms: () => void;
  onSelectSituationItem: (place: GeoPlace, suggestedType: FireType) => void;
}

function formatThaiTime(iso: string | null): string {
  if (!iso) return "-";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "-";
    return (
      new Intl.DateTimeFormat("th-TH", {
        timeZone: "Asia/Bangkok",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(d) + " น."
    );
  } catch {
    return "-";
  }
}

function previewBadge(item: SituationFeedItem) {
  const state = item.exposurePreview?.state;
  if (state === "DOWNWIND_HIGH_RISK") {
    return { cls: "bg-red-600 text-white border-transparent", label: "อยู่ใต้ลมจากจุดนี้" };
  }
  if (state === "CALM_OR_NEAR_RADIAL_CAUTION") {
    return { cls: "bg-amber-500 text-slate-950 border-transparent", label: "ลมอ่อน/ระยะใกล้ ควรเฝ้าระวัง" };
  }
  if (state === "UPWIND_MONITOR") {
    return { cls: "bg-teal-600 text-white border-transparent", label: "อยู่คนละฝั่งแนวลม" };
  }
  return null;
}

export function SituationFeedPanel({
  items,
  firmsOk,
  firmsErrorCode,
  firmsCachedAtIso,
  firmsLoading,
  homePlace,
  onRefreshFirms,
  onSelectSituationItem,
}: SituationFeedPanelProps) {
  return (
    <div className="space-y-4">
      {/* Satellite Situation Header Card */}
      <Card className="ember-glass rounded-2xl p-4 sm:p-5 gap-3 ring-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-ink flex items-center gap-2">
              <Satellite className="w-5 h-5 text-amber-400 shrink-0" aria-hidden="true" />
              <span>ศูนย์ติดตามจุดความร้อนทั่วไทย (ระดับอำเภอ)</span>
            </h2>
            <p className="text-sm text-ink-muted">
              สรุปจากดาวเทียม NASA FIRMS (VIIRS 24 ชม.) จัดกลุ่มเป็นชื่ออำเภอสาธารณะ ปลอดชื่อบริษัท 100%
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={onRefreshFirms}
            disabled={firmsLoading}
            className="w-full sm:w-auto min-h-[44px] h-auto px-3.5 py-2 rounded-xl border-white/15 bg-white/8 hover:bg-white/14 text-sm font-semibold text-ink gap-2 cursor-pointer"
          >
            <RefreshCw
              className={`w-4 h-4 shrink-0 ${firmsLoading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>{firmsLoading ? "กำลังอัปเดต..." : "อัปเดตดาวเทียม"}</span>
          </Button>
        </div>

        <div className="text-xs text-ink-muted tabular-nums flex flex-wrap gap-x-4 gap-y-1.5">
          <span>
            สถานะฟีด:{" "}
            <strong className="text-ink">
              {firmsLoading
                ? "กำลังโหลด"
                : firmsOk
                  ? "เชื่อมต่อปกติ"
                  : firmsErrorCode === "MISSING_API_KEY"
                    ? "รอตั้งค่าคีย์ NASA FIRMS (FIRMS_MAP_KEY)"
                    : "โหลดข้อมูลดาวเทียมไม่สำเร็จ"}
            </strong>
          </span>
          {firmsCachedAtIso && <span>อัปเดตล่าสุด: {formatThaiTime(firmsCachedAtIso)}</span>}
        </div>

        {!firmsLoading && !firmsOk && (
          <Alert className="rounded-xl bg-caution-bg border-caution-border text-ink p-3.5">
            <AlertTriangle className="w-5 h-5 text-caution" aria-hidden="true" />
            <AlertTitle className="font-bold text-caution">
              {firmsErrorCode === "MISSING_API_KEY"
                ? "ยังไม่ได้ใส่คีย์ NASA FIRMS บนเซิร์ฟเวอร์ — ห้ามถือว่าไม่มีเหตุ"
                : "ไม่สามารถดึงจุดความร้อนจาก NASA FIRMS ได้ในขณะนี้ — ห้ามถือว่าปลอดภัย"}
            </AlertTitle>
            <AlertDescription className="text-sm text-ink/90 mt-1">
              คุณยังเช็กทิศลมรอบบ้าน, วางข้อความข่าวจาก LINE เพื่อเช็กเหนือลม-ใต้ลม และเปิดประกาศทางการจาก ปภ. / GISTDA ด้านล่างได้ทันที
            </AlertDescription>
          </Alert>
        )}
      </Card>

      {/* Hotspot Section Header */}
      <div className="px-1 flex items-center justify-between gap-2">
        <h3 className="text-base font-bold text-ink">
          {homePlace
            ? `พื้นที่พบจุดความร้อน (เรียงใกล้ ${homePlace.nameTh} ก่อน)`
            : "พื้นที่พบจุดความร้อนในประเทศไทย (24 ชม.)"}
        </h3>
        <Badge
          variant="outline"
          className="h-auto px-2.5 py-0.5 text-xs font-semibold text-ink-muted border-white/15 bg-white/6 tabular-nums"
        >
          {items.length} พื้นที่
        </Badge>
      </div>

      {/* Hotspot Groups Feed (MagicCard + BlurFade without outer card nesting) */}
      {firmsLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-28 rounded-2xl bg-white/10 border border-white/12" />
          <Skeleton className="h-28 rounded-2xl bg-white/10 border border-white/12" />
        </div>
      ) : items.length === 0 ? (
        <Card className="ember-glass rounded-2xl p-5 text-sm text-ink-muted gap-2 ring-0">
          <p className="font-semibold text-ink">
            {firmsOk
              ? "ยังไม่พบจุดความร้อนจากดาวเทียม VIIRS ในช่วง 24 ชั่วโมงที่ผ่านมา"
              : "ยังไม่มีรายการจุดความร้อนให้แสดงในขณะนี้"}
          </p>
          <p>
            หมายเหตุ: ดาวเทียมผ่านไทยเป็นรอบและมองไม่ทะลุหลังคาโรงงานหรือเมฆหนา หากได้รับข้อความข่าวไฟไหม้ใน LINE ให้สลับไปแท็บ &ldquo;วางข่าว LINE&rdquo; เพื่อคำนวณทิศลมได้ทันที
          </p>
        </Card>
      ) : (
        <ul className="space-y-3">
          {items.map((item, idx) => {
            const badge = previewBadge(item);
            return (
              <li key={item.place.amphoeCode}>
                <BlurFade delay={Math.min(idx * 0.04, 0.28)}>
                  <MagicCard
                    className="rounded-2xl"
                    gradientFrom="#F97316"
                    gradientTo="#EF4444"
                    gradientColor="rgba(249, 115, 22, 0.14)"
                    gradientOpacity={0.75}
                  >
                    <div className="p-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Flame
                              className={`w-4 h-4 shrink-0 ${
                                item.activeCount6h > 0 ? "text-orange-400" : "text-ink-muted"
                              }`}
                              aria-hidden="true"
                            />
                            <span className="text-base font-bold text-ink">
                              {item.place.fullLabelTh}
                            </span>
                            {item.isNearbyHome && (
                              <Badge className="h-auto px-2 py-0.5 text-xs font-bold bg-danger-bg text-danger border border-danger-border">
                                ใกล้บ้าน &le; 25 กม.
                              </Badge>
                            )}
                          </div>
                          <div className="text-xs text-ink-muted tabular-nums flex flex-wrap gap-x-3 gap-y-1">
                            <span>
                              จุดล่าสุด 6 ชม.:{" "}
                              <strong className="text-ink">
                                <NumberTicker
                                  value={item.activeCount6h}
                                  className="text-ink font-bold tracking-normal"
                                />
                              </strong>
                            </span>
                            <span>
                              6–24 ชม. ก่อน:{" "}
                              <strong className="text-ink">{item.historicalCount24h}</strong>
                            </span>
                            <span>ความร้อนสูงสุด (FRP): {item.maxFrp.toFixed(1)} MW</span>
                            {item.distanceKm !== null && (
                              <span>ห่างบ้าน ~{item.distanceKm.toFixed(1)} กม.</span>
                            )}
                          </div>
                        </div>

                        {badge && (
                          <Badge className={`h-auto px-2.5 py-1 text-xs font-bold shrink-0 ${badge.cls}`}>
                            {badge.label}
                          </Badge>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10">
                        <span className="text-xs text-ink-muted tabular-nums">
                          เวลาดาวเทียม: {formatThaiTime(item.latestAcqUtcIso)}
                        </span>
                        <Button
                          type="button"
                          onClick={() => onSelectSituationItem(item.place, "wildfire_open_burn")}
                          className="min-h-[44px] h-auto px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-sm font-semibold gap-1.5 cursor-pointer"
                        >
                          <Compass className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>เช็กทิศลมเทียบกับบ้าน + คู่มือ 1-2-3</span>
                        </Button>
                      </div>
                    </div>
                  </MagicCard>
                </BlurFade>
              </li>
            );
          })}
        </ul>
      )}

      {/* Official Channels Directory */}
      <Card className="ember-glass rounded-2xl overflow-hidden py-0 gap-0 ring-0">
        <div className="px-4 py-3 border-b border-white/12 bg-white/4">
          <h3 className="text-base font-bold text-ink">ช่องทางประกาศทางการ (ตรวจสอบซ้ำได้โดยตรง)</h3>
        </div>
        <ul className="divide-y divide-white/10">
          {OFFICIAL_CHANNELS.map((ch) => (
            <li key={ch.id}>
              <a
                href={ch.url}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-white/6 transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold text-ink">{ch.nameTh}</div>
                  <div className="text-xs text-ink-muted">{ch.descriptionTh}</div>
                </div>
                <ExternalLink className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
