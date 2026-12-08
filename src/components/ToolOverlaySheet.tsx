"use client";

import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Map as MapIcon,
  RotateCcw,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { HomePickerModal } from "@/components/HomePickerModal";
import { LazyPlumeMap } from "@/components/LazyPlumeMap";
import { PasteVerifyPanel } from "@/components/PasteVerifyPanel";
import { PlaybookAndShare } from "@/components/PlaybookAndShare";
import { SituationFeedPanel } from "@/components/SituationFeedPanel";
import type { ActiveTool } from "@/components/ToolsMenu";
import { VerdictAndCompass } from "@/components/VerdictAndCompass";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import type { FireType } from "@/data/playbooks";
import type { ExtractedIncident } from "@/lib/extractor/extractIncident";
import type { SituationFeedItem } from "@/lib/feed/situationFeed";
import type { GeoPlace } from "@/lib/geo/types";
import type {
  FirmsCorroboration,
  FirmsHotspot,
  PlumeAssessment,
} from "@/lib/plume/plumeEngine";

interface ToolOverlaySheetProps {
  activeTool: ActiveTool;
  onClose: () => void;
  onSwitchTool: (tool: Exclude<ActiveTool, null>) => void;
  homePlace: GeoPlace | null;
  onSelectHome: (place: GeoPlace) => void;
  onUpdateHomeCoords: (lat: number, lng: number) => void;
  incidentPlace: GeoPlace | null;
  incidentMapPlace: GeoPlace | null;
  incidentFireType: FireType;
  onChangeFireType: (ft: FireType) => void;
  homeAmbientAssessment: PlumeAssessment;
  incidentAssessment: PlumeAssessment;
  homeWindLoading: boolean;
  incidentWindLoading: boolean;
  homeWindObservedAtIso: string | null;
  incidentWindObservedAtIso: string | null;
  hotspots: readonly FirmsHotspot[];
  firmsOk: boolean;
  firmsErrorCode?: string;
  firmsCachedAtIso: string | null;
  firmsLoading: boolean;
  situationFeed: readonly SituationFeedItem[];
  onRefreshFirms: () => void;
  onSelectSituationItem: (place: GeoPlace, suggestedType: FireType, hotspot?: FirmsHotspot) => void;
  lastExtraction: ExtractedIncident | null;
  firmsCorroboration: FirmsCorroboration | null;
  onExtractComplete: (result: ExtractedIncident) => void;
  onSelectCandidatePlace: (place: GeoPlace) => void;
  onManualSelectIncidentPlace: (place: GeoPlace) => void;
  onResetIncident: () => void;
  staleDeepLinkAgeHours: number | null;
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

const TOOL_META: Record<Exclude<ActiveTool, null>, { title: string; subtitle: string }> = {
  wind: {
    title: "วิดเจ็ตเช็กทิศทางลมและกรวยควัน",
    subtitle: "คำนวณทิศลมจริงจาก Open-Meteo เทียบกับตำแหน่งบ้านของคุณ",
  },
  firms: {
    title: "จุดความร้อนดาวเทียม NASA FIRMS",
    subtitle: "ข้อมูล VIIRS 24 ชม. จัดกลุ่มระดับอำเภอ ปลอดชื่อเอกชนและนิติบุคคล 100%",
  },
  line_verify: {
    title: "ตรวจข้อความข่าวส่งต่อจาก LINE",
    subtitle: "สกัดเฉพาะพื้นที่และประเภทไฟในเครื่อง แล้วล้างข้อความต้นฉบับทันที",
  },
};

export function ToolOverlaySheet({
  activeTool,
  onClose,
  homePlace,
  onSelectHome,
  onUpdateHomeCoords,
  incidentPlace,
  incidentMapPlace,
  incidentFireType,
  onChangeFireType,
  homeAmbientAssessment,
  incidentAssessment,
  homeWindLoading,
  incidentWindLoading,
  homeWindObservedAtIso,
  incidentWindObservedAtIso,
  hotspots,
  firmsOk,
  firmsErrorCode,
  firmsCachedAtIso,
  firmsLoading,
  situationFeed,
  onRefreshFirms,
  onSelectSituationItem,
  lastExtraction,
  firmsCorroboration,
  onExtractComplete,
  onSelectCandidatePlace,
  onManualSelectIncidentPlace,
  onResetIncident,
  staleDeepLinkAgeHours,
}: ToolOverlaySheetProps) {
  const isMobile = useIsMobileViewport();
  const [mapExpanded, setMapExpanded] = useState(false);

  useEffect(() => {
    setMapExpanded(false);
  }, [activeTool, incidentPlace?.code]);

  const isOpen = Boolean(activeTool);
  const meta = activeTool ? TOOL_META[activeTool] : TOOL_META.wind;
  const isIncidentActive = Boolean(incidentPlace);

  const renderCollapsibleMap = (isIncident: boolean) => {
    if (!homePlace && !incidentMapPlace) return null;
    return (
      <div className="space-y-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => setMapExpanded((prev) => !prev)}
          className="w-full min-h-[44px] h-auto px-4 py-2 rounded-xl border-border bg-surface hover:bg-muted text-ink font-bold text-sm justify-between cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <MapIcon className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            <span>{mapExpanded ? "ซ่อนแผนที่ทิศลม" : "เปิดดูแผนที่ทิศลมและจุดความร้อน"}</span>
          </span>
          {mapExpanded ? (
            <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
        </Button>

        {mapExpanded && (
          <LazyPlumeMap
            homePlace={homePlace}
            incidentPlace={isIncident ? incidentMapPlace : null}
            assessment={isIncident ? incidentAssessment : homeAmbientAssessment}
            hotspots={hotspots}
            fireType={isIncident ? incidentFireType : "wildfire_open_burn"}
            windLoading={isIncident ? incidentWindLoading : homeWindLoading}
            onUpdateHomeCoords={onUpdateHomeCoords}
          />
        )}
      </div>
    );
  };

  const content = activeTool ? (
    <div className="space-y-4">
      {staleDeepLinkAgeHours !== null && (
        <Alert className="p-3.5 rounded-xl bg-caution-bg border-caution-border text-sm text-ink">
          <AlertTriangle className="w-5 h-5 text-caution" aria-hidden="true" />
          <AlertDescription className="text-ink">
            <strong className="text-caution">
              ลิงก์นี้ถูกแชร์เมื่อ {staleDeepLinkAgeHours} ชั่วโมงก่อน
            </strong>{" "}
            — ทิศลมด้านล่างเป็นข้อมูลล่าสุดขณะนี้ กรุณาตรวจสอบประกาศ ปภ. 1784 ควบคู่ด้วย
          </AlertDescription>
        </Alert>
      )}

      {!homePlace && (
        <HomePickerModal
          mode="compact_banner"
          currentHome={homePlace}
          onSelectHome={onSelectHome}
        />
      )}

      {activeTool === "wind" && (
        <>
          {isIncidentActive && incidentPlace ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-ink-muted">
                  กำลังเทียบจุดเกิดเหตุ: <strong className="text-ink">{incidentPlace.fullLabelTh}</strong>
                </span>
                {homePlace && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onResetIncident}
                    className="min-h-[38px] h-auto px-3 py-1.5 rounded-lg border-border bg-surface hover:bg-muted text-xs font-semibold text-ink gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>กลับไปดูลมรอบบ้านฉัน</span>
                  </Button>
                )}
              </div>

              <VerdictAndCompass
                mode="incident_check"
                homePlace={homePlace}
                incidentPlace={incidentMapPlace}
                assessment={incidentAssessment}
                windLoading={incidentWindLoading}
                windObservedAtIso={incidentWindObservedAtIso}
              />

              {renderCollapsibleMap(true)}

              <PlaybookAndShare
                fireType={incidentFireType}
                incidentPlace={incidentPlace}
                assessment={incidentAssessment}
                windLoading={incidentWindLoading}
                onChangeFireType={onChangeFireType}
              />
            </>
          ) : (
            homePlace && (
              <>
                <VerdictAndCompass
                  mode="home_ambient"
                  homePlace={homePlace}
                  incidentPlace={null}
                  assessment={homeAmbientAssessment}
                  windLoading={homeWindLoading}
                  windObservedAtIso={homeWindObservedAtIso}
                />
                {renderCollapsibleMap(false)}
              </>
            )
          )}
        </>
      )}

      {activeTool === "firms" && (
        <SituationFeedPanel
          items={situationFeed}
          hotspots={hotspots}
          firmsOk={firmsOk}
          firmsErrorCode={firmsErrorCode}
          firmsCachedAtIso={firmsCachedAtIso}
          firmsLoading={firmsLoading}
          homePlace={homePlace}
          onRefreshFirms={onRefreshFirms}
          onSelectSituationItem={onSelectSituationItem}
        />
      )}

      {activeTool === "line_verify" && (
        <>
          <PasteVerifyPanel
            selectedPlace={incidentPlace}
            selectedFireType={incidentFireType}
            lastExtraction={lastExtraction}
            firmsCorroboration={firmsCorroboration}
            firmsLoading={firmsLoading}
            onExtractComplete={onExtractComplete}
            onSelectCandidatePlace={onSelectCandidatePlace}
            onSelectIncidentPlace={onManualSelectIncidentPlace}
            onSelectFireType={onChangeFireType}
            onResetIncident={onResetIncident}
          />

          {incidentPlace && (
            <>
              <VerdictAndCompass
                mode="incident_check"
                homePlace={homePlace}
                incidentPlace={incidentMapPlace}
                assessment={incidentAssessment}
                windLoading={incidentWindLoading}
                windObservedAtIso={incidentWindObservedAtIso}
              />

              {renderCollapsibleMap(true)}

              <PlaybookAndShare
                fireType={incidentFireType}
                incidentPlace={incidentPlace}
                assessment={incidentAssessment}
                windLoading={incidentWindLoading}
                onChangeFireType={onChangeFireType}
              />
            </>
          )}
        </>
      )}
    </div>
  ) : null;

  if (isMobile) {
    return (
      <Drawer
        open={isOpen}
        repositionInputs={false}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <DrawerContent className="bg-ground border-t border-border text-ink max-h-[90dvh] overflow-hidden *:min-w-0">
          <DrawerHeader className="shrink-0 px-4 pt-3 pb-2.5 flex-row items-start justify-between gap-3 text-left! min-w-0 bg-surface border-b border-border">
            <div className="min-w-0 flex-1 space-y-0.5">
              <DrawerTitle className="text-lg font-bold text-ink">{meta.title}</DrawerTitle>
              <DrawerDescription className="text-xs text-ink-muted">{meta.subtitle}</DrawerDescription>
            </div>
            <DrawerClose asChild>
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                aria-label="ปิดหน้าต่างเครื่องมือ"
                className="min-h-[44px] min-w-[44px] shrink-0 rounded-xl border-border bg-surface text-ink hover:bg-muted cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </Button>
            </DrawerClose>
          </DrawerHeader>
          <div className="min-w-0 min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-4 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            {content}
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
        className="w-[calc(100vw-2rem)] max-w-2xl sm:max-w-2xl min-w-0 bg-ground border-border text-ink max-h-[88dvh] overflow-y-auto p-5 sm:p-6 rounded-2xl *:min-w-0"
      >
        <DialogHeader className="flex-row items-start justify-between gap-3 text-left min-w-0 pb-3 border-b border-border">
          <div className="min-w-0 flex-1 space-y-1">
            <DialogTitle className="text-xl font-bold text-ink">{meta.title}</DialogTitle>
            <DialogDescription className="text-sm text-ink-muted">{meta.subtitle}</DialogDescription>
          </div>
          <DialogClose asChild>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              aria-label="ปิดหน้าต่างเครื่องมือ"
              className="min-h-[44px] min-w-[44px] shrink-0 rounded-xl border-border bg-surface text-ink hover:bg-muted cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </Button>
          </DialogClose>
        </DialogHeader>
        {content}
      </DialogContent>
    </Dialog>
  );
}
