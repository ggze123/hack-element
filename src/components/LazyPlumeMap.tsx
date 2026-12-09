"use client";

import { Map as MapIcon, RefreshCw } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { FireType } from "@/data/playbooks";
import type { GeoPlace } from "@/lib/geo/types";
import type { FirmsHotspot, PlumeAssessment } from "@/lib/plume/plumeEngine";
import type { RegionalWindPoint, RegularWindGrid } from "@/lib/plume/windDisplay";

const DynamicPlumeMapCanvas = dynamic(() => import("./PlumeMapCanvas"), {
  ssr: false,
  loading: () => (
    <Skeleton className="w-full h-[320px] rounded-xl bg-muted border border-border flex items-center justify-center text-sm text-ink-muted">
      กำลังโหลดแผนที่...
    </Skeleton>
  ),
});

interface LazyPlumeMapProps {
  homePlace: GeoPlace | null;
  incidentPlace: GeoPlace | null;
  assessment: PlumeAssessment;
  hotspots: readonly FirmsHotspot[];
  fireType?: FireType;
  windLoading?: boolean;
  regionalWindGrid?: readonly RegionalWindPoint[];
  regularWindGrid?: RegularWindGrid | null;
  onUpdateHomeCoords?: (lat: number, lng: number) => void;
  firePickMode?: boolean;
  onPickFirePoint?: (lat: number, lng: number) => void;
  showHistoricalHotspots?: boolean;
  autoPinEditNonce?: number;
}

function getCoordSourceBadge(homePlace: GeoPlace): { label: string; className: string } {
  if (homePlace.coordSource === "pin") {
    return {
      label: "ตำแหน่งที่คุณปักเอง",
      className: "bg-monitor-bg text-monitor border-monitor-border",
    };
  }
  if (homePlace.coordSource === "gps") {
    if (homePlace.accuracyMeters && homePlace.accuracyMeters > 300) {
      return {
        label: `ตำแหน่งโดยประมาณ (คลาดได้ราว ${(homePlace.accuracyMeters / 1000).toFixed(1)} กม.)`,
        className: "bg-caution-bg text-caution border-caution-border",
      };
    }
    return {
      label: "ตำแหน่งจาก GPS",
      className: "bg-monitor-bg text-monitor border-monitor-border",
    };
  }
  const centreOf =
    homePlace.level === "tambon" ? (homePlace.provinceCode === "10" ? "แขวง" : "ตำบล") : "อำเภอ";
  return {
    label: `จุดกลาง${centreOf} (ลากหมุดไปที่บ้านจริงได้)`,
    className: "bg-caution-bg text-caution border-caution-border",
  };
}

export function LazyPlumeMap({
  homePlace,
  incidentPlace,
  assessment,
  hotspots,
  fireType,
  windLoading,
  regionalWindGrid,
  regularWindGrid,
  onUpdateHomeCoords,
  firePickMode,
  onPickFirePoint,
  showHistoricalHotspots,
  autoPinEditNonce = 0,
}: LazyPlumeMapProps) {
  const cartoApiKey = process.env.NEXT_PUBLIC_CARTO_API_KEY?.trim() ?? "";
  const [tileFailed, setTileFailed] = useState(false);

  const handleTileError = useCallback(() => {
    setTileFailed(true);
  }, []);

  if (!homePlace && !incidentPlace && !autoPinEditNonce) {
    return null;
  }

  const coordBadge = homePlace ? getCoordSourceBadge(homePlace) : null;

  return (
    <Card className="bg-surface border border-border rounded-2xl p-4 sm:p-5 gap-3 ring-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-bold text-ink flex items-center gap-2">
          <MapIcon className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
          <span>แผนที่: ควันลอยไปทางไหน ห่างบ้านเท่าไร</span>
        </h3>
        {coordBadge && (
          <Badge className={`h-auto px-2.5 py-0.5 text-xs font-semibold ${coordBadge.className}`}>
            {coordBadge.label}
          </Badge>
        )}
      </div>

      {!cartoApiKey || tileFailed ? (
        <div className="p-3.5 rounded-xl bg-ground border border-border text-sm text-ink-muted leading-relaxed flex flex-wrap items-center justify-between gap-3">
          <span>
            {!cartoApiKey
              ? "ตอนนี้ยังเปิดแผนที่ไม่ได้ ดูทิศควันและระยะห่างจากลูกศรด้านบนได้เหมือนกัน"
              : "แผนที่โหลดไม่ขึ้นชั่วคราว ดูทิศควันจากลูกศรด้านบนได้"}
          </span>
          {cartoApiKey && tileFailed && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setTileFailed(false)}
              className="min-h-[44px] h-auto px-3.5 py-2 rounded-xl bg-surface border-border text-xs font-bold text-ink gap-1.5 hover:bg-muted cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>ลองโหลดแผนที่อีกครั้ง</span>
            </Button>
          )}
        </div>
      ) : (
        <DynamicPlumeMapCanvas
          homePlace={homePlace}
          incidentPlace={incidentPlace}
          assessment={assessment}
          hotspots={hotspots}
          fireType={fireType}
          windLoading={windLoading}
          regionalWindGrid={regionalWindGrid}
          regularWindGrid={regularWindGrid}
          cartoApiKey={cartoApiKey}
          onTileError={handleTileError}
          onUpdateHomeCoords={onUpdateHomeCoords}
          firePickMode={firePickMode}
          onPickFirePoint={onPickFirePoint}
          showHistoricalHotspots={showHistoricalHotspots}
          autoPinEditNonce={autoPinEditNonce}
        />
      )}
    </Card>
  );
}
