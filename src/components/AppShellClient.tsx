"use client";

import { Flame, MapPin, Newspaper } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { DailyNewsPanel } from "@/components/DailyNewsPanel";
import { FireGuidePanel } from "@/components/FireGuidePanel";
import { HomePickerModal } from "@/components/HomePickerModal";
import { NewsDetailSheet } from "@/components/NewsDetailSheet";
import { ToolOverlaySheet } from "@/components/ToolOverlaySheet";
import { ToolsMenu, type ActiveTool } from "@/components/ToolsMenu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CURATED_FIRE_NEWS, type NewsItem } from "@/data/fireNewsArchive";
import type { FireType } from "@/data/playbooks";
import { fetchThailandHotspots } from "@/lib/clients/firmsClient";
import { fetchLiveFireNews } from "@/lib/clients/newsClient";
import {
  fetchLiveWind,
  fetchRegionalPm25,
  type RegionalPm25Snapshot,
} from "@/lib/clients/openMeteo";
import type { ExtractedIncident } from "@/lib/extractor/extractIncident";
import { buildSituationFeed } from "@/lib/feed/situationFeed";
import { createExactHomePlace, findNearestPlace, getGeoIndex } from "@/lib/geo";
import type { GeoPlace } from "@/lib/geo/types";
import { mergeAndSortNews } from "@/lib/news/newsFilter";
import {
  bearingToThaiDirection8,
  evaluateAsymmetricFirms,
  evaluateHomeAmbient,
  evaluatePlumeExposure,
  PLUME_CONFIG,
  windFromToPlumeBearingDeg,
  type FirmsHotspot,
  type PlumeAssessment,
  type WindSnapshot,
} from "@/lib/plume/plumeEngine";
import { parseIncidentDeepLink } from "@/lib/share/lineShare";
import { clearHomeState, readHomeState, saveHomeState } from "@/lib/storage/homeStore";

type MainTab = "guide" | "news";

const DEFAULT_UNAVAILABLE_WIND: WindSnapshot = {
  windOk: false,
  windSpeedKmh: null,
  windDirectionFromDeg: null,
  observedAtIso: null,
};

function coordCacheKey(lat: number, lng: number): string {
  const round2 = (n: number) => {
    const r = Math.round(n * 100) / 100;
    return Object.is(r, -0) ? 0 : r;
  };
  return `${round2(lat).toFixed(2)},${round2(lng).toFixed(2)}`;
}

export function AppShellClient() {
  const searchParams = useSearchParams();
  const geo = useMemo(() => getGeoIndex(), []);

  const deepLinkIncident = useMemo(
    () => parseIncidentDeepLink(searchParams, geo),
    [searchParams, geo]
  );

  const [homePlace, setHomePlace] = useState<GeoPlace | null>(null);
  const [homeModalOpen, setHomeModalOpen] = useState(false);

  const [activeTab, setActiveTab] = useState<MainTab>("guide");
  const [activeTool, setActiveTool] = useState<ActiveTool>(
    deepLinkIncident ? "wind" : null
  );
  const [selectedArticle, setSelectedArticle] = useState<NewsItem | null>(null);

  // Incident state (from Deep Link, News detail, FIRMS feed, or LINE Verify)
  const [incidentPlace, setIncidentPlace] = useState<GeoPlace | null>(
    deepLinkIncident?.place ?? null
  );
  const [incidentHotspotCoords, setIncidentHotspotCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [incidentFireType, setIncidentFireType] = useState<FireType>(
    deepLinkIncident?.fireType ?? "chemical_industrial"
  );
  const [lastExtraction, setLastExtraction] = useState<ExtractedIncident | null>(null);
  const [dismissedDeepLinkBanner, setDismissedDeepLinkBanner] = useState(false);

  const deepLinkKey = deepLinkIncident
    ? `${deepLinkIncident.fireType}|${deepLinkIncident.place.code}|${deepLinkIncident.tsSec}`
    : "";
  const appliedDeepLinkKeyRef = useRef<string>(deepLinkKey);

  useEffect(() => {
    if (!deepLinkIncident || deepLinkKey === appliedDeepLinkKeyRef.current) return;
    appliedDeepLinkKeyRef.current = deepLinkKey;
    setIncidentPlace(deepLinkIncident.place);
    setIncidentFireType(deepLinkIncident.fireType);
    setIncidentHotspotCoords(null);
    setLastExtraction(null);
    setDismissedDeepLinkBanner(false);
    setActiveTool("wind");
  }, [deepLinkIncident, deepLinkKey]);

  // Live Wind & PM2.5
  const [homeWindState, setHomeWindState] = useState<{
    key: string;
    snapshot: WindSnapshot;
  } | null>(null);
  const [homeWindLoading, setHomeWindLoading] = useState(false);
  const [incidentWindState, setIncidentWindState] = useState<{
    key: string;
    snapshot: WindSnapshot;
  } | null>(null);
  const [incidentWindLoading, setIncidentWindLoading] = useState(false);
  const [pm25, setPm25] = useState<RegionalPm25Snapshot | null>(null);

  // NASA FIRMS hotspots
  const [hotspots, setHotspots] = useState<readonly FirmsHotspot[]>([]);
  const [firmsOk, setFirmsOk] = useState(false);
  const [firmsErrorCode, setFirmsErrorCode] = useState<string | undefined>(undefined);
  const [firmsCachedAtIso, setFirmsCachedAtIso] = useState<string | null>(null);
  const [firmsLoading, setFirmsLoading] = useState(true);

  // Hybrid Live + Curated Fire & Dust News
  const [liveNewsItems, setLiveNewsItems] = useState<readonly NewsItem[]>([]);
  const [newsOk, setNewsOk] = useState(true);
  const [newsLoading, setNewsLoading] = useState(true);

  const mountedRef = useRef(true);
  const firmsRequestSeqRef = useRef(0);
  const newsRequestSeqRef = useRef(0);
  const drawerSwitchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (drawerSwitchTimerRef.current) {
        clearTimeout(drawerSwitchTimerRef.current);
        drawerSwitchTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const saved = readHomeState(geo);
    setHomePlace(saved);
  }, [geo]);

  const loadFirms = useCallback(async () => {
    const seq = ++firmsRequestSeqRef.current;
    setFirmsLoading(true);
    const res = await fetchThailandHotspots();
    if (!mountedRef.current || seq !== firmsRequestSeqRef.current) return;
    setFirmsOk(res.firmsOk);
    setFirmsErrorCode(res.errorCode);
    setFirmsCachedAtIso(res.cachedAtIso);
    setHotspots(res.hotspots);
    setFirmsLoading(false);
  }, []);

  const loadNews = useCallback(async () => {
    const seq = ++newsRequestSeqRef.current;
    setNewsLoading(true);
    const res = await fetchLiveFireNews();
    if (!mountedRef.current || seq !== newsRequestSeqRef.current) return;
    setNewsOk(res.newsOk);
    setLiveNewsItems(res.items);
    setNewsLoading(false);
  }, []);

  useEffect(() => {
    void loadFirms();
    void loadNews();
  }, [loadFirms, loadNews]);

  const allNewsItems = useMemo(
    () => mergeAndSortNews(liveNewsItems, CURATED_FIRE_NEWS),
    [liveNewsItems]
  );

  const homeCoordKey = homePlace ? coordCacheKey(homePlace.lat, homePlace.lng) : null;
  const homeWind =
    homeCoordKey && homeWindState?.key === homeCoordKey
      ? homeWindState.snapshot
      : DEFAULT_UNAVAILABLE_WIND;
  const effectiveHomeWindLoading =
    Boolean(homePlace) && (homeWindLoading || homeWindState?.key !== homeCoordKey);

  useEffect(() => {
    if (!homePlace || !homeCoordKey) {
      setHomeWindState(null);
      setHomeWindLoading(false);
      setPm25(null);
      return;
    }
    let cancelled = false;
    setHomeWindLoading(true);
    setPm25(null);

    void fetchLiveWind(homePlace.lat, homePlace.lng).then((w) => {
      if (!cancelled) {
        setHomeWindState({ key: homeCoordKey, snapshot: w });
        setHomeWindLoading(false);
      }
    });

    void fetchRegionalPm25(homePlace.lat, homePlace.lng).then((aq) => {
      if (!cancelled) {
        setPm25(aq);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [homeCoordKey, homePlace]);

  const incidentTargetCoords = useMemo(() => {
    if (!incidentPlace) return null;
    return incidentHotspotCoords ?? { lat: incidentPlace.lat, lng: incidentPlace.lng };
  }, [incidentHotspotCoords, incidentPlace]);

  const incidentTargetCoordKey = incidentTargetCoords
    ? coordCacheKey(incidentTargetCoords.lat, incidentTargetCoords.lng)
    : null;
  const incidentWind =
    incidentTargetCoordKey && incidentWindState?.key === incidentTargetCoordKey
      ? incidentWindState.snapshot
      : DEFAULT_UNAVAILABLE_WIND;
  const effectiveIncidentWindLoading =
    Boolean(incidentTargetCoords) &&
    (incidentWindLoading || incidentWindState?.key !== incidentTargetCoordKey);

  useEffect(() => {
    if (!incidentTargetCoords || !incidentTargetCoordKey) {
      setIncidentWindState(null);
      setIncidentWindLoading(false);
      return;
    }
    let cancelled = false;
    setIncidentWindLoading(true);

    void fetchLiveWind(incidentTargetCoords.lat, incidentTargetCoords.lng).then((w) => {
      if (!cancelled) {
        setIncidentWindState({ key: incidentTargetCoordKey, snapshot: w });
        setIncidentWindLoading(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [incidentTargetCoordKey, incidentTargetCoords]);

  const handleSelectHome = (place: GeoPlace) => {
    saveHomeState(place);
    setHomePlace(place);
    setHomeModalOpen(false);
    if (place.coordSource === "pin") {
      toast.success(`ปักหมุดบ้านในเขต ${place.nameTh} แล้ว (เก็บเฉพาะในเครื่อง)`);
    } else if (place.coordSource === "gps" && place.accuracyMeters && place.accuracyMeters > 300) {
      toast.info(
        `ตั้งค่าบ้านใกล้ ${place.nameTh} (พิกัดเครือข่ายคลาดเคลื่อนราว ±${(place.accuracyMeters / 1000).toFixed(1)} กม.)`
      );
    } else if (place.coordSource === "gps") {
      toast.success(
        `ใช้พิกัด GPS ในเขต ${place.nameTh} แล้ว${place.accuracyMeters ? ` (±${place.accuracyMeters} ม.)` : ""}`
      );
    } else {
      toast.success(`ตั้งค่าพื้นที่บ้านเป็น ${place.nameTh} แล้ว`);
    }
  };

  const handleUpdateHomeCoords = useCallback(
    (lat: number, lng: number) => {
      const nearest = findNearestPlace(lat, lng, 50, geo);
      const pinned = nearest ? createExactHomePlace(nearest, lat, lng, "pin") : null;
      if (!pinned) {
        toast.error("กรุณาปักหมุดภายในพื้นที่ประเทศไทย");
        return;
      }
      saveHomeState(pinned);
      setHomePlace(pinned);
      toast.success(`บันทึกหมุดบ้านตรงตำแหน่งใหม่แล้ว (${pinned.nameTh} · เก็บเฉพาะในเครื่อง)`);
    },
    [geo]
  );

  const handleClearHome = () => {
    clearHomeState();
    setHomePlace(null);
    setHomeWindState(null);
    setPm25(null);
    setHomeModalOpen(false);
    toast.info("ล้างพื้นที่บ้านที่บันทึกไว้ในเครื่องแล้ว");
  };

  const handleExtractComplete = (result: ExtractedIncident) => {
    setLastExtraction(result);
    setIncidentFireType(result.fireType);
    setIncidentHotspotCoords(null);
    setDismissedDeepLinkBanner(true);
    setIncidentPlace(result.matchedPlace);
  };

  const handleSelectCandidatePlace = (place: GeoPlace) => {
    setIncidentPlace(place);
    setIncidentHotspotCoords(null);
    setDismissedDeepLinkBanner(true);
    setLastExtraction((prev) =>
      prev
        ? {
            ...prev,
            matchedPlace: place,
            needsDisambiguation: false,
            signalCodes: prev.signalCodes.filter(
              (code) => code !== "AMBIGUOUS_LOCATION" && code !== "MULTI_LOCATION_MENTION"
            ),
          }
        : null
    );
  };

  const handleManualSelectIncidentPlace = (place: GeoPlace) => {
    setIncidentPlace(place);
    setIncidentHotspotCoords(null);
    setLastExtraction(null);
    setDismissedDeepLinkBanner(true);
  };

  const handleSelectSituationItem = (
    place: GeoPlace,
    suggestedType: FireType,
    hotspot?: FirmsHotspot
  ) => {
    setIncidentPlace(place);
    setIncidentHotspotCoords(hotspot ? { lat: hotspot.lat, lng: hotspot.lng } : null);
    setIncidentFireType(suggestedType);
    setLastExtraction(null);
    setDismissedDeepLinkBanner(true);
    setActiveTool("wind");
  };

  const handleCheckWindFromNews = (place: GeoPlace, fireType: FireType) => {
    if (drawerSwitchTimerRef.current) {
      clearTimeout(drawerSwitchTimerRef.current);
      drawerSwitchTimerRef.current = null;
    }
    setSelectedArticle(null);
    setIncidentPlace(place);
    setIncidentHotspotCoords(null);
    setIncidentFireType(fireType);
    setLastExtraction(null);
    setDismissedDeepLinkBanner(true);

    const isMobileViewport =
      typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches;
    if (isMobileViewport) {
      drawerSwitchTimerRef.current = setTimeout(() => {
        drawerSwitchTimerRef.current = null;
        if (mountedRef.current) {
          setActiveTool("wind");
        }
      }, 180);
    } else {
      setActiveTool("wind");
    }
  };

  const homeAmbientAssessment = useMemo<PlumeAssessment>(() => {
    if (!homePlace) {
      return {
        state: "DATA_UNAVAILABLE",
        distanceKm: null,
        fireToHomeBearingDeg: null,
        plumeBearingDeg: null,
        plumeDirectionTh: null,
        windFromDeg: null,
        windSpeedKmh: null,
        angleDeltaDeg: null,
        coneHalfAngleDeg: null,
        isApproximation: false,
        reasonTh: "กรุณาตั้งค่าพื้นที่บ้านเพื่อเริ่มเช็กทิศทางลม",
      };
    }
    return evaluateHomeAmbient(
      { lat: homePlace.lat, lng: homePlace.lng, amphoeCode: homePlace.amphoeCode },
      homeWind,
      hotspots,
      firmsOk
    );
  }, [firmsOk, homePlace, homeWind, hotspots]);

  const incidentAssessment = useMemo<PlumeAssessment>(() => {
    if (!incidentPlace || !incidentTargetCoords) {
      return {
        state: "NO_NEARBY_HOTSPOT_DETECTED",
        distanceKm: null,
        fireToHomeBearingDeg: null,
        plumeBearingDeg: null,
        plumeDirectionTh: null,
        windFromDeg: null,
        windSpeedKmh: null,
        angleDeltaDeg: null,
        coneHalfAngleDeg: null,
        isApproximation: false,
        reasonTh: "วางข้อความข่าวไฟไหม้หรือเลือกพื้นที่เกิดเหตุเพื่อคำนวณทิศลม",
      };
    }

    const fireLevel = incidentHotspotCoords ? "alias" : incidentPlace.level;

    if (homePlace) {
      return evaluatePlumeExposure({
        fire: {
          lat: incidentTargetCoords.lat,
          lng: incidentTargetCoords.lng,
          level: fireLevel,
          amphoeCode: incidentPlace.amphoeCode,
        },
        home: {
          lat: homePlace.lat,
          lng: homePlace.lng,
          amphoeCode: homePlace.amphoeCode,
        },
        fireType: incidentFireType,
        wind: incidentWind,
      });
    }

    if (
      !incidentWind.windOk ||
      typeof incidentWind.windDirectionFromDeg !== "number" ||
      !Number.isFinite(incidentWind.windDirectionFromDeg) ||
      typeof incidentWind.windSpeedKmh !== "number" ||
      !Number.isFinite(incidentWind.windSpeedKmh)
    ) {
      return evaluatePlumeExposure({
        fire: {
          lat: incidentTargetCoords.lat,
          lng: incidentTargetCoords.lng,
          level: fireLevel,
        },
        home: { lat: incidentTargetCoords.lat, lng: incidentTargetCoords.lng },
        fireType: incidentFireType,
        wind: incidentWind,
      });
    }

    const plumeBearingDeg = windFromToPlumeBearingDeg(incidentWind.windDirectionFromDeg);
    const plumeDirectionTh = bearingToThaiDirection8(plumeBearingDeg);
    const normalizedWindFrom = ((incidentWind.windDirectionFromDeg % 360) + 360) % 360;
    const isCalm = incidentWind.windSpeedKmh < PLUME_CONFIG.CALM_WIND_KMH;
    return {
      state: isCalm ? "CALM_OR_NEAR_RADIAL_CAUTION" : "UNLOCATED_INCIDENT_WIND",
      distanceKm: null,
      fireToHomeBearingDeg: null,
      plumeBearingDeg,
      plumeDirectionTh,
      windFromDeg: normalizedWindFrom,
      windSpeedKmh: incidentWind.windSpeedKmh,
      angleDeltaDeg: null,
      coneHalfAngleDeg: fireLevel === "alias" ? 35 : 45,
      isApproximation: fireLevel === "amphoe",
      reasonTh: isCalm
        ? `จุดเกิดเหตุ ${incidentPlace.nameTh}: ลมอ่อน (${incidentWind.windSpeedKmh.toFixed(1)} กม./ชม.) ควันมีแนวโน้มลอยขังรอบจุดเกิดเหตุ — กรุณาเลือกพื้นที่บ้านด้านบนเพื่อเทียบระยะ`
        : `จุดเกิดเหตุ ${incidentPlace.nameTh}: ขณะนี้ควันพัดไปทางทิศ${plumeDirectionTh} (${incidentWind.windSpeedKmh.toFixed(1)} กม./ชม.) — กรุณาเลือกพื้นที่บ้านด้านบนเพื่อคำนวณว่าบ้านคุณอยู่ใต้ลมหรือไม่`,
    };
  }, [homePlace, incidentFireType, incidentHotspotCoords, incidentPlace, incidentTargetCoords, incidentWind]);

  const firmsCorroboration = useMemo(() => {
    if (!incidentTargetCoords) return null;
    return evaluateAsymmetricFirms(
      incidentFireType,
      incidentTargetCoords,
      hotspots,
      firmsOk
    );
  }, [firmsOk, hotspots, incidentFireType, incidentTargetCoords]);

  const incidentMapPlace = useMemo<GeoPlace | null>(() => {
    if (!incidentPlace) return null;
    if (!incidentHotspotCoords) return incidentPlace;
    return {
      ...incidentPlace,
      lat: incidentHotspotCoords.lat,
      lng: incidentHotspotCoords.lng,
      level: "alias",
    };
  }, [incidentHotspotCoords, incidentPlace]);

  const situationFeed = useMemo(
    () =>
      buildSituationFeed({
        hotspots,
        geoIndex: geo,
        home: homePlace,
        homeWind,
      }),
    [geo, homePlace, homeWind, hotspots]
  );

  const windSummaryText = homePlace
    ? homeAmbientAssessment.plumeDirectionTh
      ? `${homePlace.nameTh}: พัดไปทิศ${homeAmbientAssessment.plumeDirectionTh} (${homeAmbientAssessment.windSpeedKmh?.toFixed(1) ?? "-"} กม./ชม.)`
      : `เช็กทิศลมรอบ ${homePlace.nameTh}`
    : null;

  return (
    <div className="min-h-screen bg-ground pb-16">
      {/* Charcoal Masthead */}
      <header className="bg-shell text-white border-b border-shell-soft">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-primary text-white flex items-center justify-center shrink-0">
              <Flame className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-lg font-bold tracking-tight leading-none text-white">
                  ทันไฟ
                </span>
                <Badge className="h-auto px-2 py-0.5 text-xs font-bold bg-white/15 text-white border border-white/20 leading-none">
                  thunfire
                </Badge>
              </div>
              <div className="text-xs text-slate-300 truncate mt-0.5">
                <span className="sm:hidden">คู่มืออัคคีภัย · ข่าว · ทิศลม</span>
                <span className="hidden sm:inline">คู่มืออัคคีภัย · ข่าวไฟ-ฝุ่น · เช็กทิศลม</span>
              </div>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={() => setHomeModalOpen(true)}
            className="min-h-[44px] h-auto max-w-[175px] sm:max-w-[210px] px-3 py-1.5 rounded-xl bg-shell-soft hover:bg-[#3A4454] border-white/20 text-white text-left justify-start gap-2 cursor-pointer"
          >
            <MapPin className="w-4 h-4 text-[#FDBA74] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-xs font-bold text-white truncate">
                {homePlace ? homePlace.nameTh : "ตั้งค่าพื้นที่บ้าน"}
              </div>
              <div className="text-xs text-slate-300 leading-none mt-0.5">
                {homePlace ? "แตะเพื่อเปลี่ยน" : "ไม่ต้องสมัคร"}
              </div>
            </div>
          </Button>
        </div>
      </header>

      {/* Sticky 2-Tab + Top-Right Tools Menu Rail (matching user sketch) */}
      <Tabs
        value={activeTab}
        onValueChange={(value) => {
          setActiveTab(value as MainTab);
          if (typeof window !== "undefined") {
            window.scrollTo({ top: 0, behavior: "smooth" });
          }
        }}
        className="gap-0"
      >
        <nav
          aria-label="แถบเมนูหลัก"
          className="sticky top-0 z-40 bg-white border-b border-border"
        >
          <div className="max-w-3xl mx-auto px-4 py-2 flex items-center justify-between gap-2">
            <TabsList
              aria-label="หมวดเนื้อหาหลัก"
              className="h-auto! group-data-horizontal/tabs:h-auto! flex items-center gap-1.5 bg-ground border border-border p-1 rounded-xl"
            >
              <TabsTrigger
                value="guide"
                className="min-h-[42px] h-auto! px-3 sm:px-4 py-2 rounded-lg text-sm font-bold gap-1.5 cursor-pointer data-active:bg-primary data-active:text-white data-active:shadow-none text-ink hover:text-ink"
              >
                <Flame className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>อัคคีภัย</span>
              </TabsTrigger>

              <TabsTrigger
                value="news"
                className="min-h-[42px] h-auto! px-3 sm:px-4 py-2 rounded-lg text-sm font-bold gap-1.5 cursor-pointer data-active:bg-primary data-active:text-white data-active:shadow-none text-ink hover:text-ink"
              >
                <Newspaper className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>ข่าวประจำวัน</span>
              </TabsTrigger>
            </TabsList>

            <ToolsMenu
              homePlace={homePlace}
              windSummaryText={windSummaryText}
              activeHotspotAreas={situationFeed.length}
              firmsOk={firmsOk}
              onOpenTool={(tool) => setActiveTool(tool)}
              onOpenHomePicker={() => setHomeModalOpen(true)}
            />
          </div>
        </nav>

        <main className="max-w-3xl mx-auto w-full px-4 pt-5 sm:pt-6">
          <TabsContent value="guide" className="mt-0">
            <FireGuidePanel
              homePlace={homePlace}
              homeAmbientAssessment={homeAmbientAssessment}
              windLoading={effectiveHomeWindLoading}
              onOpenWindTool={() => setActiveTool("wind")}
              onOpenHomePicker={() => setHomeModalOpen(true)}
            />
          </TabsContent>

          <TabsContent value="news" className="mt-0">
            <DailyNewsPanel
              items={allNewsItems}
              newsLoading={newsLoading}
              newsOk={newsOk}
              onRefreshNews={() => void loadNews()}
              onSelectArticle={(article) => setSelectedArticle(article)}
              homePlace={homePlace}
              pm25={pm25}
              firmsOk={firmsOk}
              firmsLoading={firmsLoading}
              firmsAreaCount={situationFeed.length}
              onOpenWindTool={() => setActiveTool("wind")}
              onOpenFirmsTool={() => setActiveTool("firms")}
              onOpenLineVerifyTool={() => setActiveTool("line_verify")}
            />
          </TabsContent>
        </main>
      </Tabs>

      {/* Responsive News Detail Sheet */}
      <NewsDetailSheet
        article={selectedArticle}
        onClose={() => setSelectedArticle(null)}
        onCheckWindForPlace={handleCheckWindFromNews}
      />

      {/* Responsive Tool Overlay Sheet (Wind Widget, NASA FIRMS, LINE Verify) */}
      <ToolOverlaySheet
        activeTool={activeTool}
        onClose={() => setActiveTool(null)}
        onSwitchTool={(tool) => setActiveTool(tool)}
        homePlace={homePlace}
        onSelectHome={handleSelectHome}
        onUpdateHomeCoords={handleUpdateHomeCoords}
        incidentPlace={incidentPlace}
        incidentMapPlace={incidentMapPlace}
        incidentFireType={incidentFireType}
        onChangeFireType={(ft) => setIncidentFireType(ft)}
        homeAmbientAssessment={homeAmbientAssessment}
        incidentAssessment={incidentAssessment}
        homeWindLoading={effectiveHomeWindLoading}
        incidentWindLoading={effectiveIncidentWindLoading}
        homeWindObservedAtIso={homeWind.observedAtIso}
        incidentWindObservedAtIso={incidentWind.observedAtIso}
        hotspots={hotspots}
        firmsOk={firmsOk}
        firmsErrorCode={firmsErrorCode}
        firmsCachedAtIso={firmsCachedAtIso}
        firmsLoading={firmsLoading}
        situationFeed={situationFeed}
        onRefreshFirms={() => void loadFirms()}
        onSelectSituationItem={handleSelectSituationItem}
        lastExtraction={lastExtraction}
        firmsCorroboration={firmsCorroboration}
        onExtractComplete={handleExtractComplete}
        onSelectCandidatePlace={handleSelectCandidatePlace}
        onManualSelectIncidentPlace={handleManualSelectIncidentPlace}
        onResetIncident={() => {
          setLastExtraction(null);
          setIncidentPlace(null);
          setIncidentHotspotCoords(null);
          setDismissedDeepLinkBanner(true);
        }}
        staleDeepLinkAgeHours={
          deepLinkIncident?.isStale && !dismissedDeepLinkBanner
            ? deepLinkIncident.ageHours
            : null
        }
      />

      <HomePickerModal
        mode="modal"
        open={homeModalOpen}
        currentHome={homePlace}
        onSelectHome={handleSelectHome}
        onClearHome={handleClearHome}
        onClose={() => setHomeModalOpen(false)}
      />
    </div>
  );
}
