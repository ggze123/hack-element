"use client";

import { List, RefreshCw } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import type { HotspotMapFilter } from "@/lib/plume/hotspotMapUtils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { SituationFeedItem } from "@/lib/feed/situationFeed";
import type { GeoPlace } from "@/lib/geo/types";
import type { FirmsHotspot } from "@/lib/plume/plumeEngine";

const DynamicHotspotMapCanvas = dynamic(() => import("./HotspotMapCanvas"), {
  ssr: false,
  loading: () => (
    <Skeleton className="w-full h-[340px] sm:h-[380px] rounded-xl bg-muted border border-border flex items-center justify-center text-sm text-ink-muted">
      กำลังโหลดแผนที่จุดความร้อน...
    </Skeleton>
  ),
});

interface LazyHotspotMapProps {
  hotspots: readonly FirmsHotspot[];
  situationItems: readonly SituationFeedItem[];
  homePlace: GeoPlace | null;
  timeFilter: HotspotMapFilter;
  selectedSpotKey: string | null;
  onSelectHotspot: (
    hotspot: FirmsHotspot,
    place: GeoPlace | null,
    groupItem: SituationFeedItem | null,
    spotKey: string
  ) => void;
  onSwitchToList: () => void;
}

export function LazyHotspotMap({
  hotspots,
  situationItems,
  homePlace,
  timeFilter,
  selectedSpotKey,
  onSelectHotspot,
  onSwitchToList,
}: LazyHotspotMapProps) {
  const cartoApiKey = process.env.NEXT_PUBLIC_CARTO_API_KEY?.trim() ?? "";
  const [tileFailed, setTileFailed] = useState(false);

  const handleTileError = useCallback(() => {
    setTileFailed(true);
  }, []);

  if (!cartoApiKey || tileFailed) {
    return (
      <div className="p-4 rounded-xl bg-ground border border-border text-sm text-ink-muted leading-relaxed space-y-3">
        <p>
          {!cartoApiKey
            ? "แผนที่พื้นหลังยังไม่เปิดใช้งาน (รอตั้งค่า Carto API Key) — สามารถสลับดูรายชื่ออำเภอที่พบจุดความร้อนได้ทันที"
            : "แผนที่พื้นหลังไม่พร้อมใช้งานชั่วคราว — สามารถดูรายชื่ออำเภอที่พบจุดความร้อนได้ทันที"}
        </p>
        <div className="flex flex-wrap gap-2">
          {cartoApiKey && tileFailed && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setTileFailed(false)}
              className="min-h-[42px] h-auto px-3.5 py-2 rounded-xl bg-surface border-border text-xs font-bold text-ink gap-1.5 hover:bg-muted cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>ลองโหลดแผนที่อีกครั้ง</span>
            </Button>
          )}
          <Button
            type="button"
            onClick={onSwitchToList}
            className="min-h-[42px] h-auto px-3.5 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold gap-1.5 cursor-pointer"
          >
            <List className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>ดูรายชื่ออำเภอ</span>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <DynamicHotspotMapCanvas
      hotspots={hotspots}
      situationItems={situationItems}
      homePlace={homePlace}
      timeFilter={timeFilter}
      selectedSpotKey={selectedSpotKey}
      onSelectHotspot={onSelectHotspot}
      cartoApiKey={cartoApiKey}
      onTileError={handleTileError}
    />
  );
}
