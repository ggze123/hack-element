"use client";

import { RefreshCw } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import type { HotspotMapFilter } from "@/lib/plume/hotspotMapUtils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { SituationFeedItem } from "@/lib/feed/situationFeed";
import type { GeoPlace } from "@/lib/geo/types";
import type { FirmsHotspot, WindSnapshot } from "@/lib/plume/plumeEngine";
import type { RegionalWindPoint, RegularWindGrid } from "@/lib/plume/windDisplay";

const DynamicHotspotMapCanvas = dynamic(() => import("./HotspotMapCanvas"), {
  ssr: false,
  loading: () => (
    <Skeleton className="w-full h-[340px] sm:h-[380px] rounded-xl bg-muted border border-border flex items-center justify-center text-sm text-ink-muted">
      กำลังโหลดแผนที่...
    </Skeleton>
  ),
});

interface LazyHotspotMapProps {
  hotspots: readonly FirmsHotspot[];
  situationItems: readonly SituationFeedItem[];
  homePlace: GeoPlace | null;
  homeWind?: WindSnapshot | null;
  regionalWindGrid?: readonly RegionalWindPoint[];
  regularWindGrid?: RegularWindGrid | null;
  timeFilter: HotspotMapFilter;
  selectedSpotKey: string | null;
  onSelectHotspot: (
    hotspot: FirmsHotspot,
    place: GeoPlace | null,
    groupItem: SituationFeedItem | null,
    spotKey: string
  ) => void;
}

export function LazyHotspotMap({
  hotspots,
  situationItems,
  homePlace,
  homeWind,
  regionalWindGrid,
  regularWindGrid,
  timeFilter,
  selectedSpotKey,
  onSelectHotspot,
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
            ? "ตอนนี้ยังเปิดแผนที่ไม่ได้ ลองกลับมาดูใหม่อีกครั้งภายหลัง"
            : "แผนที่โหลดไม่ขึ้นชั่วคราว ลองโหลดอีกครั้ง"}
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
        </div>
      </div>
    );
  }

  return (
    <DynamicHotspotMapCanvas
      hotspots={hotspots}
      situationItems={situationItems}
      homePlace={homePlace}
      homeWind={homeWind}
      regionalWindGrid={regionalWindGrid}
      regularWindGrid={regularWindGrid}
      timeFilter={timeFilter}
      selectedSpotKey={selectedSpotKey}
      onSelectHotspot={onSelectHotspot}
      cartoApiKey={cartoApiKey}
      onTileError={handleTileError}
    />
  );
}
