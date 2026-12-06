"use client";

import { Map as MapIcon, RefreshCw } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { GeoPlace } from "@/lib/geo/types";
import type { FirmsHotspot, PlumeAssessment } from "@/lib/plume/plumeEngine";

const DynamicPlumeMapCanvas = dynamic(() => import("./PlumeMapCanvas"), {
  ssr: false,
  loading: () => (
    <Skeleton className="w-full h-[320px] rounded-xl bg-white/10 border border-white/12 flex items-center justify-center text-sm text-ink-muted">
      กำลังโหลดแผนที่...
    </Skeleton>
  ),
});

interface LazyPlumeMapProps {
  homePlace: GeoPlace | null;
  incidentPlace: GeoPlace | null;
  assessment: PlumeAssessment;
  hotspots: readonly FirmsHotspot[];
  onUpdateHomeCoords?: (lat: number, lng: number) => void;
}

function getCoordSourceBadge(homePlace: GeoPlace): { label: string; className: string } {
  if (homePlace.coordSource === "pin") {
    return {
      label: "หมุดที่คุณปักเอง",
      className: "bg-monitor-bg text-monitor border-monitor-border",
    };
  }
  if (homePlace.coordSource === "gps") {
    if (homePlace.accuracyMeters && homePlace.accuracyMeters > 300) {
      return {
        label: `พิกัดเครือข่าย (±${(homePlace.accuracyMeters / 1000).toFixed(1)} กม.)`,
        className: "bg-caution-bg text-caution border-caution-border",
      };
    }
    return {
      label: "พิกัด GPS",
      className: "bg-monitor-bg text-monitor border-monitor-border",
    };
  }
  return {
    label: "พิกัดกลางอำเภอ (ย้ายหมุดได้)",
    className: "bg-caution-bg text-caution border-caution-border",
  };
}

export function LazyPlumeMap({
  homePlace,
  incidentPlace,
  assessment,
  hotspots,
  onUpdateHomeCoords,
}: LazyPlumeMapProps) {
  const cartoApiKey = process.env.NEXT_PUBLIC_CARTO_API_KEY?.trim() ?? "";
  const [tileFailed, setTileFailed] = useState(false);

  const handleTileError = useCallback(() => {
    setTileFailed(true);
  }, []);

  if (!homePlace && !incidentPlace) {
    return null;
  }

  const coordBadge = homePlace ? getCoordSourceBadge(homePlace) : null;

  return (
    <Card className="ember-glass rounded-2xl p-4 sm:p-5 gap-3 ring-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-bold text-ink flex items-center gap-2">
          <MapIcon className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
          <span>แผนที่ระยะห่างและกรวยทิศทางควัน</span>
        </h3>
        {coordBadge && (
          <Badge className={`h-auto px-2.5 py-0.5 text-xs font-semibold ${coordBadge.className}`}>
            {coordBadge.label}
          </Badge>
        )}
      </div>

      {!cartoApiKey || tileFailed ? (
        <div className="p-3.5 rounded-xl bg-white/6 border border-white/12 text-sm text-ink-muted leading-relaxed flex flex-wrap items-center justify-between gap-3">
          <span>
            {!cartoApiKey
              ? "แผนที่พื้นหลังยังไม่เปิดใช้งาน (รอตั้งค่า Carto API Key) — สามารถดูทิศทางควันและระยะห่างจากเข็มทิศด้านบนได้ครบถ้วน"
              : "แผนที่พื้นหลังไม่พร้อมใช้งานชั่วคราว — ดูทิศควันจากเข็มทิศด้านบนได้ทันที"}
          </span>
          {cartoApiKey && tileFailed && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setTileFailed(false)}
              className="min-h-[44px] h-auto px-3.5 py-2 rounded-xl bg-white/8 border-white/15 text-xs font-bold text-ink gap-1.5 hover:bg-white/14 cursor-pointer"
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
          cartoApiKey={cartoApiKey}
          onTileError={handleTileError}
          onUpdateHomeCoords={onUpdateHomeCoords}
        />
      )}
    </Card>
  );
}
