"use client";

import {
  AlertTriangle,
  ClipboardPaste,
  Flame,
  Home,
  MapPin,
  Satellite,
  Wind,
} from "lucide-react";
import { motion } from "motion/react";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { HomePickerModal } from "@/components/HomePickerModal";
import { LazyPlumeMap } from "@/components/LazyPlumeMap";
import { PasteVerifyPanel } from "@/components/PasteVerifyPanel";
import { PlaybookAndShare } from "@/components/PlaybookAndShare";
import { SituationFeedPanel } from "@/components/SituationFeedPanel";
import { VerdictAndCompass } from "@/components/VerdictAndCompass";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { BlurFade } from "@/components/ui/blur-fade";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { GlareHover } from "@/components/ui/glare-hover";
import { NumberTicker } from "@/components/ui/number-ticker";
import { ProgressiveBlur } from "@/components/ui/progressive-blur";
import { ScrollProgress } from "@/components/ui/scroll-progress";
import { ShimmerButton } from "@/components/ui/shimmer-button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { FireType } from "@/data/playbooks";
import { fetchThailandHotspots } from "@/lib/clients/firmsClient";
import {
  fetchLiveWind,
  fetchRegionalPm25,
  type RegionalPm25Snapshot,
} from "@/lib/clients/openMeteo";
import type { ExtractedIncident } from "@/lib/extractor/extractIncident";
import { buildSituationFeed } from "@/lib/feed/situationFeed";
import { createExactHomePlace, findNearestPlace, getGeoIndex } from "@/lib/geo";
import type { GeoPlace } from "@/lib/geo/types";
import {
  bearingToThaiDirection8,
  evaluateAsymmetricFirms,
  evaluateHomeAmbient,
  evaluatePlumeExposure,
  windFromToPlumeBearingDeg,
  type FirmsHotspot,
  type PlumeAssessment,
  type WindSnapshot,
} from "@/lib/plume/plumeEngine";
import { parseIncidentDeepLink } from "@/lib/share/lineShare";
import { clearHomeState, readHomeState, saveHomeState } from "@/lib/storage/homeStore";

type ActiveTab = "home" | "feed" | "verify";

const DEFAULT_UNAVAILABLE_WIND: WindSnapshot = {
  windOk: false,
  windSpeedKmh: null,
  windDirectionFromDeg: null,
  observedAtIso: null,
};

export function AppShellClient() {
  const searchParams = useSearchParams();
  const geo = useMemo(() => getGeoIndex(), []);

  const deepLinkIncident = useMemo(
    () => parseIncidentDeepLink(searchParams, geo),
    [searchParams, geo]
  );

  const [homePlace, setHomePlace] = useState<GeoPlace | null>(null);
  const [homeHydrated, setHomeHydrated] = useState(false);
  const [homeModalOpen, setHomeModalOpen] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>(
    deepLinkIncident ? "verify" : "home"
  );

  // Incident state (from LINE paste, Feed selection, manual fallback, or Deep Link)
  const [incidentPlace, setIncidentPlace] = useState<GeoPlace | null>(
    deepLinkIncident?.place ?? null
  );
  const [incidentFireType, setIncidentFireType] = useState<FireType>(
    deepLinkIncident?.fireType ?? "chemical_industrial"
  );
  const [lastExtraction, setLastExtraction] = useState<ExtractedIncident | null>(null);

  // Live Wind & Non-Blocking PM2.5
  const [homeWind, setHomeWind] = useState<WindSnapshot>(DEFAULT_UNAVAILABLE_WIND);
  const [homeWindLoading, setHomeWindLoading] = useState(false);
  const [incidentWind, setIncidentWind] = useState<WindSnapshot>(DEFAULT_UNAVAILABLE_WIND);
  const [incidentWindLoading, setIncidentWindLoading] = useState(false);
  const [pm25, setPm25] = useState<RegionalPm25Snapshot | null>(null);

  // NASA FIRMS hotspots
  const [hotspots, setHotspots] = useState<readonly FirmsHotspot[]>([]);
  const [firmsOk, setFirmsOk] = useState(false);
  const [firmsErrorCode, setFirmsErrorCode] = useState<string | undefined>(undefined);
  const [firmsCachedAtIso, setFirmsCachedAtIso] = useState<string | null>(null);
  const [firmsLoading, setFirmsLoading] = useState(true);

  useEffect(() => {
    const saved = readHomeState(geo);
    setHomePlace(saved);
    setHomeHydrated(true);
  }, [geo]);

  const loadFirms = useCallback(async () => {
    setFirmsLoading(true);
    const res = await fetchThailandHotspots();
    setFirmsOk(res.firmsOk);
    setFirmsErrorCode(res.errorCode);
    setFirmsCachedAtIso(res.cachedAtIso);
    setHotspots(res.hotspots);
    setFirmsLoading(false);
  }, []);

  useEffect(() => {
    void loadFirms();
  }, [loadFirms]);

  // Fetch wind & progressive PM2.5 when Home place changes
  useEffect(() => {
    if (!homePlace) return;
    let cancelled = false;
    setHomeWindLoading(true);
    setPm25(null);

    void fetchLiveWind(homePlace.lat, homePlace.lng).then((w) => {
      if (!cancelled) {
        setHomeWind(w);
        setHomeWindLoading(false);
      }
    });

    // Non-blocking background regional PM2.5
    void fetchRegionalPm25(homePlace.lat, homePlace.lng).then((aq) => {
      if (!cancelled) {
        setPm25(aq);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [homePlace]);

  // Fetch wind for incident target (critical for Cold-Start Deep Link when homePlace is empty)
  useEffect(() => {
    if (!incidentPlace) return;
    let cancelled = false;
    setIncidentWindLoading(true);

    void fetchLiveWind(incidentPlace.lat, incidentPlace.lng).then((w) => {
      if (!cancelled) {
        setIncidentWind(w);
        setIncidentWindLoading(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [incidentPlace]);

  const handleSelectHome = (place: GeoPlace) => {
    saveHomeState(place);
    setHomePlace(place);
    setHomeModalOpen(false);
    if (place.coordSource === "pin") {
      toast.success(`ปักหมุดบ้านในเขต ${place.nameTh} แล้ว (เก็บเฉพาะในเครื่อง)`);
    } else if (place.coordSource === "gps" && place.accuracyMeters && place.accuracyMeters > 300) {
      toast.info(
        `ตั้งค่าบ้านใกล้ ${place.nameTh} (พิกัดเครือข่ายคลาดเคลื่อนราว ±${(place.accuracyMeters / 1000).toFixed(1)} กม. — กด "ย้ายหมุดบ้าน" บนแผนที่เพื่อปรับให้ตรงจุดได้)`
      );
    } else if (place.coordSource === "gps") {
      toast.success(
        `ใช้พิกัด GPS ในเขต ${place.nameTh} แล้ว${place.accuracyMeters ? ` (±${place.accuracyMeters} ม.)` : ""}`
      );
    } else {
      toast.success(
        `ตั้งค่าพื้นที่บ้านเป็น ${place.nameTh} แล้ว (แตะ "ย้ายหมุดบ้าน" บนแผนที่เพื่อปรับพิกัดได้)`
      );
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
    setHomeWind(DEFAULT_UNAVAILABLE_WIND);
    setPm25(null);
    setHomeModalOpen(false);
    toast.info("ล้างพื้นที่บ้านที่บันทึกไว้ในเครื่องแล้ว");
  };

  const handleExtractComplete = (result: ExtractedIncident) => {
    setLastExtraction(result);
    setIncidentFireType(result.fireType);
    // Always sync incidentPlace (clears any previous incident when new input lacks a clear location)
    setIncidentPlace(result.matchedPlace);
  };

  const switchTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleSelectSituationItem = (place: GeoPlace, suggestedType: FireType) => {
    setIncidentPlace(place);
    setIncidentFireType(suggestedType);
    setLastExtraction(null);
    switchTab("verify");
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
        reasonTh: "กรุณาเลือกพื้นที่บ้านของคุณเพื่อเริ่มเช็กทิศลม",
      };
    }
    return evaluateHomeAmbient(
      { lat: homePlace.lat, lng: homePlace.lng, amphoeCode: homePlace.amphoeCode },
      homeWind,
      hotspots,
      firmsOk
    );
  }, [firmsOk, homePlace, homeWind, hotspots]);

  // For incident view: compare incident -> home when home exists; otherwise show incident-only wind (Cold-Start Deep Link)
  const incidentAssessment = useMemo<PlumeAssessment>(() => {
    if (!incidentPlace) {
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
        reasonTh: "วางข้อความข่าวไฟไหม้หรือเลือกพื้นที่เกิดเหตุด้านบนเพื่อคำนวณทิศลม",
      };
    }

    if (homePlace) {
      return evaluatePlumeExposure({
        fire: {
          lat: incidentPlace.lat,
          lng: incidentPlace.lng,
          level: incidentPlace.level,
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

    // Cold-start Deep Link Inversion: show incident wind & direction immediately without blocking
    if (
      !incidentWind.windOk ||
      typeof incidentWind.windDirectionFromDeg !== "number" ||
      typeof incidentWind.windSpeedKmh !== "number"
    ) {
      return evaluatePlumeExposure({
        fire: {
          lat: incidentPlace.lat,
          lng: incidentPlace.lng,
          level: incidentPlace.level,
        },
        home: { lat: incidentPlace.lat, lng: incidentPlace.lng },
        fireType: incidentFireType,
        wind: incidentWind,
      });
    }

    const plumeBearingDeg = windFromToPlumeBearingDeg(incidentWind.windDirectionFromDeg);
    const plumeDirectionTh = bearingToThaiDirection8(plumeBearingDeg);
    return {
      state:
        incidentWind.windSpeedKmh < 5
          ? "CALM_OR_NEAR_RADIAL_CAUTION"
          : "OUT_OF_RANGE_MONITOR",
      distanceKm: null,
      fireToHomeBearingDeg: null,
      plumeBearingDeg,
      plumeDirectionTh,
      windFromDeg: incidentWind.windDirectionFromDeg,
      windSpeedKmh: incidentWind.windSpeedKmh,
      angleDeltaDeg: null,
      coneHalfAngleDeg: incidentPlace.level === "alias" ? 35 : 45,
      isApproximation: incidentPlace.level === "amphoe",
      reasonTh:
        incidentWind.windSpeedKmh < 5
          ? `จุดเกิดเหตุ ${incidentPlace.nameTh}: ลมอ่อน (${incidentWind.windSpeedKmh.toFixed(1)} กม./ชม.) ควันมีแนวโน้มลอยขังรอบจุดเกิดเหตุ — กรุณาเลือกพื้นที่บ้านด้านบนเพื่อเทียบระยะ`
          : `จุดเกิดเหตุ ${incidentPlace.nameTh}: ขณะนี้ควันพัดไปทางทิศ${plumeDirectionTh} (${incidentWind.windSpeedKmh.toFixed(1)} กม./ชม.) — กรุณาเลือกพื้นที่บ้านด้านบนเพื่อคำนวณว่าบ้านคุณอยู่ใต้ลมหรือไม่`,
    };
  }, [homePlace, incidentFireType, incidentPlace, incidentWind]);

  const firmsCorroboration = useMemo(() => {
    if (!incidentPlace) return null;
    return evaluateAsymmetricFirms(
      incidentFireType,
      { lat: incidentPlace.lat, lng: incidentPlace.lng },
      hotspots,
      firmsOk
    );
  }, [firmsOk, hotspots, incidentFireType, incidentPlace]);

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

  const showColdStartBanner = Boolean(homeHydrated && !homePlace && deepLinkIncident);
  const showOnboardingPicker = Boolean(homeHydrated && !homePlace && !deepLinkIncident && activeTab === "home");
  const activeHotspotCount = homeAmbientAssessment.activeHotspotCountInWatchRadius ?? 0;

  return (
    <div className="min-h-screen pb-20">
      {/* Hairline Magic UI Scroll Progress */}
      <ScrollProgress className="fixed inset-x-0 top-0 z-50 h-[2px] origin-left bg-linear-to-r from-amber-400 via-orange-500 to-red-600" />

      <Tabs
        value={activeTab}
        onValueChange={(value) => switchTab(value as ActiveTab)}
        className="gap-0"
      >
        {/* Sticky Smoked Ember Glass Header */}
        <header className="sticky top-0 z-40 bg-[#0A0E14]/82 backdrop-blur-md text-white border-b border-white/12">
          <div className="max-w-2xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-orange-500/20 border border-orange-400/40 text-orange-400 flex items-center justify-center shrink-0">
                <Flame className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-lg font-bold tracking-tight leading-none text-ink">ทันไฟ</span>
                  <Badge className="h-auto px-2 py-0.5 text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-400/35 leading-none">
                    ไทฟัน
                  </Badge>
                  {firmsOk && (
                    <span
                      className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-full bg-white/8 border border-white/12 text-ink-muted"
                      title="เชื่อมต่อข้อมูลดาวเทียม NASA FIRMS แล้ว"
                    >
                      <span className="relative flex h-2 w-2" aria-hidden="true">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-65" />
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                      </span>
                      <span className="sm:hidden">สด</span>
                      <span className="hidden sm:inline">FIRMS สด</span>
                    </span>
                  )}
                </div>
                <div className="text-xs text-ink-muted truncate mt-0.5">
                  <span className="sm:hidden">เช็กทิศควัน · คู่มือ 1-2-3</span>
                  <span className="hidden sm:inline">เช็กทิศควัน · ข่าวจุดความร้อน · คู่มือ 1-2-3</span>
                </div>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              onClick={() => setHomeModalOpen(true)}
              className="min-h-[44px] h-auto max-w-[162px] sm:max-w-[195px] px-3 py-1.5 rounded-xl bg-white/8 hover:bg-white/14 border-white/18 text-left justify-start gap-2 cursor-pointer transition-transform active:scale-[0.98]"
            >
              <MapPin className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-ink truncate">
                  {homePlace ? homePlace.nameTh : "ตั้งค่าพื้นที่บ้าน"}
                </div>
                <div className="text-[11px] text-ink-muted leading-none mt-0.5">
                  {homePlace ? "แตะเพื่อเปลี่ยน" : "ไม่ต้องสมัคร"}
                </div>
              </div>
            </Button>
          </div>

          {/* 3-Tab Operational Navigation Bar (shadcn TabsList + gliding active pill) */}
          <div className="max-w-2xl mx-auto px-4 pb-2.5">
            <TabsList
              aria-label="เมนูหลัก"
              className="w-full h-auto! group-data-horizontal/tabs:h-auto! grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-white/6 border border-white/12"
            >
              {(
                [
                  { id: "home", label: "รอบบ้านฉัน", Icon: Home },
                  { id: "feed", label: "จุดความร้อน", Icon: Satellite },
                  { id: "verify", label: "วางข่าว LINE", Icon: ClipboardPaste },
                ] as const
              ).map(({ id, label, Icon }) => {
                const isActive = activeTab === id;
                return (
                  <TabsTrigger
                    key={id}
                    value={id}
                    className={`relative overflow-hidden min-h-[44px] h-auto! px-1.5 sm:px-3 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer bg-transparent! dark:bg-transparent! data-active:bg-transparent! dark:data-active:bg-transparent! data-active:border-transparent dark:data-active:border-transparent transition-colors ${
                      isActive ? "text-white dark:text-white" : "text-ink-muted hover:text-ink"
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="active-nav-pill"
                        transition={{ type: "spring", stiffness: 260, damping: 28, mass: 0.9 }}
                        className="absolute inset-0 rounded-xl bg-orange-600 border border-orange-500"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10 inline-flex items-center justify-center gap-1.5">
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{label}</span>
                    </span>
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </div>
        </header>

        <main className="max-w-2xl mx-auto w-full px-4 pt-4 space-y-4">
          {/* Stale Deep Link Warning (> 6h) */}
          {deepLinkIncident?.isStale && (
            <Alert className="p-3.5 rounded-2xl bg-caution-bg border-caution-border text-sm text-ink">
              <AlertTriangle className="w-5 h-5 text-caution" aria-hidden="true" />
              <AlertDescription className="text-ink">
                <strong className="text-caution">
                  ลิงก์นี้ถูกแชร์เมื่อ {deepLinkIncident.ageHours} ชั่วโมงก่อน
                </strong>{" "}
                — ทิศลมด้านล่างเป็นข้อมูลล่าสุดขณะนี้ กรุณาตรวจสอบประกาศ ปภ. 1784 ควบคู่ด้วย
              </AlertDescription>
            </Alert>
          )}

          {/* Cold-Start Deep Link Non-Blocking Home Bar */}
          {showColdStartBanner && (
            <HomePickerModal
              mode="compact_banner"
              currentHome={homePlace}
              onSelectHome={handleSelectHome}
            />
          )}

          {/* TAB 1: HOME MONITORING (CUJ 1 & CUJ 2) */}
          <TabsContent value="home" className="space-y-4 mt-0">
            {showOnboardingPicker ? (
              <HomePickerModal
                mode="inline"
                currentHome={homePlace}
                onSelectHome={handleSelectHome}
              />
            ) : homePlace ? (
              <>
                <BlurFade delay={0.02} duration={0.42} offset={10} blur="6px">
                  <VerdictAndCompass
                    mode="home_ambient"
                    homePlace={homePlace}
                    incidentPlace={null}
                    assessment={homeAmbientAssessment}
                    windLoading={homeWindLoading}
                    windObservedAtIso={homeWind.observedAtIso}
                  />
                </BlurFade>

                {/* Split Telemetry Strip: FIRMS (10m edge cache) + Regional PM2.5 (non-blocking) */}
                <BlurFade delay={0.09} duration={0.42} offset={10} blur="6px">
                  <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <GlareHover
                      width="100%"
                      background="transparent"
                      color="#FDE68A"
                      opacity={0.13}
                      duration={680}
                      className="block! w-full h-full rounded-2xl cursor-default"
                    >
                      <Card className="ember-glass ember-interactive w-full h-full rounded-2xl p-3.5 gap-1 ring-0">
                        <div className="text-xs font-semibold text-ink-muted flex items-center gap-1.5">
                          <Satellite className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                          <span>ดาวเทียม NASA FIRMS รอบบ้าน (25 กม.)</span>
                        </div>
                        <div className="text-sm font-bold text-ink tabular-nums">
                          {firmsLoading ? (
                            "กำลังตรวจสอบจุดความร้อน..."
                          ) : !firmsOk ? (
                            "โหลดข้อมูลดาวเทียมไม่สำเร็จ (ห้ามถือว่าปลอดภัย)"
                          ) : activeHotspotCount > 0 ? (
                            <>
                              พบ{" "}
                              <NumberTicker
                                value={activeHotspotCount}
                                className="text-amber-300 font-bold tracking-normal"
                              />{" "}
                              จุดล่าสุด (&lt;= 6 ชม.)
                            </>
                          ) : (
                            "ยังไม่พบจุดความร้อน 6 ชม. รอบบ้าน"
                          )}
                        </div>
                      </Card>
                    </GlareHover>

                    <GlareHover
                      width="100%"
                      background="transparent"
                      color="#FDE68A"
                      opacity={0.13}
                      duration={680}
                      className="block! w-full h-full rounded-2xl cursor-default"
                    >
                      <Card className="ember-glass ember-interactive w-full h-full rounded-2xl p-3.5 gap-1 ring-0">
                        <div className="text-xs font-semibold text-ink-muted flex items-center gap-1.5">
                          <Wind className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                          <span>ฝุ่นพื้นหลังระดับพื้นที่ (~45 กม.)</span>
                        </div>
                        <div className="text-sm font-bold text-ink tabular-nums">
                          {pm25 === null ? (
                            "กำลังโหลดค่าฝุ่นพื้นหลัง..."
                          ) : pm25.aqOk && pm25.pm25 !== null ? (
                            <>
                              <NumberTicker
                                value={pm25.pm25}
                                decimalPlaces={1}
                                className="text-ink font-bold tracking-normal"
                              />{" "}
                              µg/m³ (ไม่ใช่ก๊าซพิษ)
                            </>
                          ) : (
                            "ข้อมูลฝุ่นพื้นหลังไม่พร้อมใช้งาน"
                          )}
                        </div>
                      </Card>
                    </GlareHover>
                  </section>
                </BlurFade>

                {/* Primary CTA into LINE Verify */}
                <BlurFade delay={0.15} duration={0.42} offset={10} blur="6px">
                  <GlareHover
                    width="100%"
                    background="transparent"
                    color="#FDE68A"
                    opacity={0.13}
                    duration={680}
                    className="block! w-full rounded-2xl cursor-default"
                  >
                    <Card className="ember-glass ember-interactive w-full rounded-2xl p-4 flex-col sm:flex-row sm:items-center justify-between gap-3 ring-0">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="text-base font-bold text-ink">
                          ได้ข่าวไฟไหม้ส่งต่อมาในกลุ่ม LINE?
                        </div>
                        <p className="text-sm text-ink-muted">
                          วางข้อความเพื่อตรวจสัญญาณข่าวลือ ทิศควันเทียบกับบ้าน และคู่มือ 1-2-3 ทันที
                        </p>
                      </div>
                      <ShimmerButton
                        type="button"
                        onClick={() => switchTab("verify")}
                        background="linear-gradient(135deg, #EA580C 0%, #C2410C 100%)"
                        shimmerColor="#FDE68A"
                        borderRadius="12px"
                        className="w-full sm:w-auto min-h-[46px] px-4 py-2.5 text-sm font-bold text-white shrink-0 active:scale-[0.98]"
                      >
                        วางข่าว LINE เลย
                      </ShimmerButton>
                    </Card>
                  </GlareHover>
                </BlurFade>

                <BlurFade delay={0.21} duration={0.42} offset={10} blur="6px">
                  <LazyPlumeMap
                    homePlace={homePlace}
                    incidentPlace={null}
                    assessment={homeAmbientAssessment}
                    hotspots={hotspots}
                    onUpdateHomeCoords={handleUpdateHomeCoords}
                  />
                </BlurFade>
              </>
            ) : null}
          </TabsContent>

          {/* TAB 2: HYBRID HOTSPOT SITUATION FEED */}
          <TabsContent value="feed" className="mt-0">
            <BlurFade key="tab-feed-blur" duration={0.38} offset={10} blur="6px">
              <SituationFeedPanel
                items={situationFeed}
                firmsOk={firmsOk}
                firmsErrorCode={firmsErrorCode}
                firmsCachedAtIso={firmsCachedAtIso}
                firmsLoading={firmsLoading}
                homePlace={homePlace}
                onRefreshFirms={() => void loadFirms()}
                onSelectSituationItem={handleSelectSituationItem}
              />
            </BlurFade>
          </TabsContent>

          {/* TAB 3: LINE PASTE & RUMOR CHECK + PLAYBOOK + SHARE (CUJ 3 & CUJ 4) */}
          <TabsContent value="verify" className="space-y-4 mt-0">
            <BlurFade
              key="tab-verify-blur"
              duration={0.38}
              offset={10}
              blur="6px"
              className="space-y-4"
            >
            {/* When arriving via Deep Link or Situation Feed without pasted text, show Verdict + Compass + Playbook FIRST */}
            {incidentPlace && !lastExtraction ? (
              <>
                <VerdictAndCompass
                  mode="incident_check"
                  homePlace={homePlace}
                  incidentPlace={incidentPlace}
                  assessment={incidentAssessment}
                  windLoading={incidentWindLoading}
                  windObservedAtIso={incidentWind.observedAtIso}
                />

                <PlaybookAndShare
                  fireType={incidentFireType}
                  incidentPlace={incidentPlace}
                  assessment={incidentAssessment}
                  onChangeFireType={(ft) => setIncidentFireType(ft)}
                />

                <LazyPlumeMap
                  homePlace={homePlace}
                  incidentPlace={incidentPlace}
                  assessment={incidentAssessment}
                  hotspots={hotspots}
                  onUpdateHomeCoords={handleUpdateHomeCoords}
                />

                <PasteVerifyPanel
                  selectedPlace={incidentPlace}
                  selectedFireType={incidentFireType}
                  lastExtraction={lastExtraction}
                  firmsCorroboration={firmsCorroboration}
                  firmsLoading={firmsLoading}
                  onExtractComplete={handleExtractComplete}
                  onSelectIncidentPlace={(place) => setIncidentPlace(place)}
                  onSelectFireType={(ft) => setIncidentFireType(ft)}
                  onResetIncident={() => {
                    setLastExtraction(null);
                    setIncidentPlace(null);
                  }}
                />
              </>
            ) : (
              <>
                <PasteVerifyPanel
                  selectedPlace={incidentPlace}
                  selectedFireType={incidentFireType}
                  lastExtraction={lastExtraction}
                  firmsCorroboration={firmsCorroboration}
                  firmsLoading={firmsLoading}
                  onExtractComplete={handleExtractComplete}
                  onSelectIncidentPlace={(place) => setIncidentPlace(place)}
                  onSelectFireType={(ft) => setIncidentFireType(ft)}
                  onResetIncident={() => {
                    setLastExtraction(null);
                    setIncidentPlace(null);
                  }}
                />

                {incidentPlace && (
                  <>
                    <VerdictAndCompass
                      mode="incident_check"
                      homePlace={homePlace}
                      incidentPlace={incidentPlace}
                      assessment={incidentAssessment}
                      windLoading={incidentWindLoading}
                      windObservedAtIso={incidentWind.observedAtIso}
                    />

                    <PlaybookAndShare
                      fireType={incidentFireType}
                      incidentPlace={incidentPlace}
                      assessment={incidentAssessment}
                      onChangeFireType={(ft) => setIncidentFireType(ft)}
                    />

                    <LazyPlumeMap
                      homePlace={homePlace}
                      incidentPlace={incidentPlace}
                      assessment={incidentAssessment}
                      hotspots={hotspots}
                      onUpdateHomeCoords={handleUpdateHomeCoords}
                    />
                  </>
                )}
              </>
            )}
            </BlurFade>
          </TabsContent>
        </main>
      </Tabs>

      {homeModalOpen && (
        <HomePickerModal
          mode="modal"
          currentHome={homePlace}
          onSelectHome={handleSelectHome}
          onClearHome={handleClearHome}
          onClose={() => setHomeModalOpen(false)}
        />
      )}

      <ProgressiveBlur
        position="bottom"
        height="64px"
        blurLevels={[0.5, 1, 2, 4, 8, 12]}
        className="fixed inset-x-0 bottom-0 z-30 pointer-events-none"
      />
    </div>
  );
}
