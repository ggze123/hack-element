"use client";

import {
  AlertTriangle,
  Compass,
  ExternalLink,
  Flame,
  List,
  Map as MapIcon,
  RefreshCw,
  Satellite,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  filterAndPrioritizeHotspots,
  type HotspotMapFilter,
} from "@/lib/plume/hotspotMapUtils";
import { LazyHotspotMap } from "@/components/LazyHotspotMap";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { OFFICIAL_CHANNELS, type FireType } from "@/data/playbooks";
import type { SituationFeedItem } from "@/lib/feed/situationFeed";
import type { GeoPlace } from "@/lib/geo/types";
import { haversineDistanceKm, type FirmsHotspot } from "@/lib/plume/plumeEngine";

interface SituationFeedPanelProps {
  items: readonly SituationFeedItem[];
  hotspots: readonly FirmsHotspot[];
  firmsOk: boolean;
  firmsErrorCode?: string;
  firmsCachedAtIso: string | null;
  firmsLoading: boolean;
  homePlace: GeoPlace | null;
  onRefreshFirms: () => void;
  onSelectSituationItem: (place: GeoPlace, suggestedType: FireType, hotspot?: FirmsHotspot) => void;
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
    return { cls: "bg-[#A8231A] text-white border-transparent", label: "อยู่ใต้ลมจากจุดนี้" };
  }
  if (state === "CALM_OR_NEAR_RADIAL_CAUTION") {
    return { cls: "bg-[#9A560C] text-white border-transparent", label: "ลมอ่อน/ระยะใกล้ ควรเฝ้าระวัง" };
  }
  if (state === "UPWIND_MONITOR") {
    return { cls: "bg-[#1F6B45] text-white border-transparent", label: "อยู่คนละฝั่งแนวลม" };
  }
  return null;
}

interface SelectedHotspotState {
  hotspot: FirmsHotspot;
  place: GeoPlace | null;
  groupItem: SituationFeedItem | null;
  spotKey: string;
}

export function SituationFeedPanel({
  items,
  hotspots,
  firmsOk,
  firmsErrorCode,
  firmsCachedAtIso,
  firmsLoading,
  homePlace,
  onRefreshFirms,
  onSelectSituationItem,
}: SituationFeedPanelProps) {
  const [viewMode, setViewMode] = useState<"map" | "list">("map");
  const [timeFilter, setTimeFilter] = useState<HotspotMapFilter>("all_24h");
  const [selectedSpot, setSelectedSpot] = useState<SelectedHotspotState | null>(null);

  useEffect(() => {
    if (!homePlace && timeFilter === "near_home_50km") {
      setTimeFilter("all_24h");
    }
  }, [homePlace, timeFilter]);

  useEffect(() => {
    setSelectedSpot(null);
  }, [timeFilter, hotspots]);

  const { filteredTotal } = useMemo(
    () => filterAndPrioritizeHotspots(hotspots, timeFilter, homePlace, 450),
    [homePlace, hotspots, timeFilter]
  );

  const selectedDistanceKm = useMemo(() => {
    if (!selectedSpot || !homePlace) return null;
    return haversineDistanceKm(
      homePlace.lat,
      homePlace.lng,
      selectedSpot.hotspot.lat,
      selectedSpot.hotspot.lng
    );
  }, [homePlace, selectedSpot]);

  return (
    <div className="space-y-4">
      {/* Satellite Situation Header Card */}
      <Card className="bg-surface border border-border rounded-2xl p-4 sm:p-5 gap-3 ring-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-ink flex items-center gap-2">
              <Satellite className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
              <span>ศูนย์ติดตามจุดความร้อนทั่วไทย (ดาวเทียม VIIRS)</span>
            </h2>
            <p className="text-sm text-ink-muted">
              สรุปจากดาวเทียม NASA FIRMS (NOAA-20, NOAA-21 และ SNPP ใน 24 ชม.) ปลอดชื่อเอกชนและนิติบุคคล 100%
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={onRefreshFirms}
            disabled={firmsLoading}
            className="w-full sm:w-auto min-h-[44px] h-auto px-3.5 py-2 rounded-xl border-border bg-surface hover:bg-muted text-sm font-semibold text-ink gap-2 cursor-pointer"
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
            <AlertDescription className="text-sm text-ink mt-1">
              คุณยังเช็กทิศลมรอบบ้าน, วางข้อความข่าวจาก LINE เพื่อเช็กเหนือลม-ใต้ลม และเปิดประกาศทางการจาก ปภ. / GISTDA ด้านล่างได้ทันที
            </AlertDescription>
          </Alert>
        )}
      </Card>

      {/* View Switcher Header (แผนที่ | รายชื่ออำเภอ) */}
      <div className="px-1 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0 flex items-center gap-2 flex-wrap">
          <h3 className="text-base font-bold text-ink">
            {viewMode === "map" ? "แผนที่จุดความร้อนทั่วไทย" : "รายชื่ออำเภอที่พบจุดความร้อน"}
          </h3>
          <Badge
            variant="outline"
            className="h-auto px-2.5 py-0.5 text-xs font-semibold text-ink-muted border-border bg-surface tabular-nums"
          >
            {hotspots.length} จุด · {items.length} พื้นที่
          </Badge>
        </div>

        <div
          role="group"
          aria-label="สลับมุมมองจุดความร้อน"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-surface border border-border"
        >
          <button
            type="button"
            onClick={() => setViewMode("map")}
            aria-pressed={viewMode === "map"}
            className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              viewMode === "map"
                ? "bg-primary text-primary-foreground"
                : "bg-surface text-ink hover:bg-muted"
            }`}
          >
            <MapIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>แผนที่</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("list")}
            aria-pressed={viewMode === "list"}
            className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              viewMode === "list"
                ? "bg-primary text-primary-foreground"
                : "bg-surface text-ink hover:bg-muted"
            }`}
          >
            <List className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>รายชื่ออำเภอ</span>
          </button>
        </div>
      </div>

      {/* Main View: Hotspot Map (Default) or District List */}
      {firmsLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-[340px] rounded-2xl bg-muted border border-border" />
          <Skeleton className="h-20 rounded-2xl bg-muted border border-border" />
        </div>
      ) : viewMode === "map" ? (
        <div className="space-y-3">
          {/* Wrappable Time & Proximity Filter Chips */}
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="กรองจุดความร้อนบนแผนที่">
            <button
              type="button"
              onClick={() => setTimeFilter("all_24h")}
              className={`min-h-[38px] px-3 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                timeFilter === "all_24h"
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-surface text-ink border-border hover:bg-muted"
              }`}
            >
              ทั้งหมด 24 ชม.
            </button>
            <button
              type="button"
              onClick={() => setTimeFilter("active_6h")}
              className={`min-h-[38px] px-3 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                timeFilter === "active_6h"
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-surface text-ink border-border hover:bg-muted"
              }`}
            >
              ล่าสุด &le; 6 ชม.
            </button>
            {homePlace && (
              <button
                type="button"
                onClick={() => setTimeFilter("near_home_50km")}
                className={`min-h-[38px] px-3 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                  timeFilter === "near_home_50km"
                    ? "bg-monitor-solid text-white border-monitor-solid"
                    : "bg-surface text-ink border-border hover:bg-muted"
                }`}
              >
                ใกล้บ้าน &le; 50 กม.
              </button>
            )}
          </div>

          <Card className="bg-surface border border-border rounded-2xl p-3.5 sm:p-4 gap-3 ring-0">
            <LazyHotspotMap
              hotspots={hotspots}
              situationItems={items}
              homePlace={homePlace}
              timeFilter={timeFilter}
              selectedSpotKey={selectedSpot?.spotKey ?? null}
              onSelectHotspot={(hotspot, place, groupItem, spotKey) =>
                setSelectedSpot({ hotspot, place, groupItem, spotKey })
              }
              onSwitchToList={() => setViewMode("list")}
            />
          </Card>

          {/* Below-Map Selection Summary Card or Honest Empty/Hint Notice */}
          {selectedSpot ? (
            <Card className="bg-surface border border-border rounded-2xl p-4 gap-3 ring-0">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      className={`h-auto px-2.5 py-0.5 text-xs font-bold border-transparent ${
                        selectedSpot.hotspot.ageTier === "active_6h"
                          ? "bg-[#A8231A] text-white"
                          : "bg-caution-bg text-caution border border-caution-border"
                      }`}
                    >
                      {selectedSpot.hotspot.ageTier === "active_6h"
                        ? "ล่าสุด ≤ 6 ชม."
                        : "ย้อนหลัง 6–24 ชม."}
                    </Badge>
                    {selectedSpot.groupItem && previewBadge(selectedSpot.groupItem) && (
                      <Badge
                        className={`h-auto px-2.5 py-0.5 text-xs font-bold ${
                          previewBadge(selectedSpot.groupItem)!.cls
                        }`}
                      >
                        {previewBadge(selectedSpot.groupItem)!.label}
                      </Badge>
                    )}
                  </div>

                  <h4 className="text-base font-bold text-ink">
                    {selectedSpot.place?.fullLabelTh ?? "พิกัดจุดความร้อนใกล้ชายแดน / นอกเขตอำเภอ"}
                  </h4>
                </div>
              </div>

              <div className="text-xs text-ink-muted tabular-nums flex flex-wrap gap-x-3.5 gap-y-1">
                {selectedSpot.groupItem && (
                  <>
                    <span>
                      จุดในอำเภอ (6 ชม.):{" "}
                      <strong className="text-ink">{selectedSpot.groupItem.activeCount6h}</strong>
                    </span>
                    <span>
                      6–24 ชม.:{" "}
                      <strong className="text-ink">{selectedSpot.groupItem.historicalCount24h}</strong>
                    </span>
                  </>
                )}
                <span>
                  กำลังความร้อน (FRP):{" "}
                  <strong className="text-ink">{selectedSpot.hotspot.frp.toFixed(1)} MW</strong>
                </span>
                {selectedDistanceKm !== null && (
                  <span>
                    ห่างบ้าน: <strong className="text-ink">~{selectedDistanceKm.toFixed(1)} กม.</strong>
                  </span>
                )}
                <span>เวลาดาวเทียม: {formatThaiTime(selectedSpot.hotspot.acqUtcIso)}</span>
              </div>

              <div className="pt-2 border-t border-border flex flex-wrap items-center justify-between gap-2">
                {selectedSpot.place ? (
                  <Button
                    type="button"
                    onClick={() =>
                      onSelectSituationItem(
                        selectedSpot.place!,
                        "wildfire_open_burn",
                        selectedSpot.hotspot
                      )
                    }
                    className="w-full sm:w-auto min-h-[44px] h-auto px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-sm font-bold gap-1.5 cursor-pointer"
                  >
                    <Compass className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>เช็กทิศลมจุดนี้เทียบกับบ้าน</span>
                  </Button>
                ) : (
                  <span className="text-xs text-ink-muted">
                    จุดนี้อยู่นอกระยะ 50 กม. จากจุดกลางอำเภอในระบบ จึงใช้ดูทิศทางทั่วไปบนแผนที่
                  </span>
                )}
              </div>
            </Card>
          ) : filteredTotal === 0 ? (
            <Card className="bg-surface border border-border rounded-2xl p-4 text-sm text-ink-muted gap-1.5 ring-0">
              <p className="font-semibold text-ink">
                ยังไม่พบจุดความร้อนจากดาวเทียมในเงื่อนไขที่เลือก
              </p>
              <p className="text-xs leading-relaxed">
                หมายเหตุ: ดาวเทียมผ่านไทยเป็นรอบและมองไม่ทะลุหลังคาหรือเมฆหนา ห้ามถือว่าปลอดภัย — หากมีกลิ่นควันหรือพบข่าวจาก LINE ให้เปิดเครื่องมือตรวจข่าว LINE เพื่อเช็กทิศลมได้ทันที
              </p>
            </Card>
          ) : (
            <div className="px-4 py-3 rounded-xl bg-surface border border-border text-xs text-ink-muted leading-relaxed">
              แตะที่จุดสีแดง (&le; 6 ชม.) หรือสีส้ม (6–24 ชม.) บนแผนที่ เพื่อดูชื่ออำเภอ ระยะห่าง และเช็กทิศทางลมเทียบกับบ้าน
            </div>
          )}
        </div>
      ) : items.length === 0 ? (
        <Card className="bg-surface border border-border rounded-2xl p-5 text-sm text-ink-muted gap-2 ring-0">
          <p className="font-semibold text-ink">
            {firmsOk
              ? "ยังไม่พบจุดความร้อนจากดาวเทียม VIIRS ในช่วง 24 ชั่วโมงที่ผ่านมา"
              : "ยังไม่มีรายการจุดความร้อนให้แสดงในขณะนี้"}
          </p>
          <p>
            หมายเหตุ: ดาวเทียมผ่านไทยเป็นรอบและมองไม่ทะลุหลังคาโรงงานหรือเมฆหนา หากได้รับข้อความข่าวไฟไหม้ใน LINE ให้เปิดเครื่องมือตรวจข่าว LINE เพื่อคำนวณทิศลมได้ทันที
          </p>
        </Card>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => {
            const badge = previewBadge(item);
            return (
              <li key={item.place.amphoeCode}>
                <Card className="bg-surface border border-border hover:border-ink rounded-2xl p-4 gap-3 ring-0 transition-colors">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Flame
                          className={`w-4 h-4 shrink-0 ${
                            item.activeCount6h > 0 ? "text-primary" : "text-ink-muted"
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
                          จุดล่าสุด 6 ชม.: <strong className="text-ink">{item.activeCount6h}</strong>
                        </span>
                        <span>
                          6–24 ชม. ก่อน: <strong className="text-ink">{item.historicalCount24h}</strong>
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

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
                    <span className="text-xs text-ink-muted tabular-nums">
                      เวลาดาวเทียม: {formatThaiTime(item.latestAcqUtcIso)}
                    </span>
                    <Button
                      type="button"
                      onClick={() =>
                        onSelectSituationItem(item.place, "wildfire_open_burn", item.sampleHotspot)
                      }
                      className="min-h-[44px] h-auto px-3.5 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-sm font-semibold gap-1.5 cursor-pointer"
                    >
                      <Compass className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>เช็กทิศลมเทียบกับบ้าน + คู่มือ 1-2-3</span>
                    </Button>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      {/* Official Channels Directory */}
      <Card className="bg-surface border border-border rounded-2xl overflow-hidden py-0 gap-0 ring-0">
        <div className="px-4 py-3 border-b border-border bg-ground">
          <h3 className="text-base font-bold text-ink">ช่องทางประกาศทางการ (ตรวจสอบซ้ำได้โดยตรง)</h3>
        </div>
        <ul className="divide-y divide-border">
          {OFFICIAL_CHANNELS.map((ch) => (
            <li key={ch.id}>
              <a
                href={ch.url}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-muted/60 transition-colors"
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
      </Card>
    </div>
  );
}
