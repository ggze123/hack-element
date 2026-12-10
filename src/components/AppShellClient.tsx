"use client";

import { MapPin, Sparkles } from "lucide-react";
import { BrandMark } from "./BrandMark";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { BottomNav, EmergencyCallButton, type MainTab } from "@/components/BottomNav";
import { TabTransition } from "@/components/TabTransition";
import { DailyNewsPanel } from "@/components/DailyNewsPanel";
import {
  computeFreshness,
  DataFreshnessBanner,
  useOnlineStatus,
} from "@/components/DataFreshnessBanner";
import { FireGuidePanel } from "@/components/FireGuidePanel";
import { HomePickerModal } from "@/components/HomePickerModal";
import { HomeStatusPanel } from "@/components/HomeStatusPanel";
import { NewsDetailSheet } from "@/components/NewsDetailSheet";
import { SituationFeedPanel } from "@/components/SituationFeedPanel";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ToolOverlaySheet } from "@/components/ToolOverlaySheet";
import type { ActiveTool } from "@/components/ToolsMenu";
import { CURATED_FIRE_NEWS, type NewsItem } from "@/data/fireNewsArchive";
import type { FireType } from "@/data/playbooks";
import { fetchThailandHotspots } from "@/lib/clients/firmsClient";
import { reverseGeocodePoint } from "@/lib/clients/geocodeClient";
import { fetchCommunityNews, fetchLiveFireNews } from "@/lib/clients/newsClient";
import {
  fetchLiveWind,
  fetchPm25History,
  fetchRegionalPm25,
  fetchRegularWindGrid,
  fetchThailandWindGrid,
  type Pm25HistorySnapshot,
  type RegionalPm25Snapshot,
} from "@/lib/clients/openMeteo";
import type { RegionalWindPoint, RegularWindGrid } from "@/lib/plume/windDisplay";
import type { ExtractedIncident } from "@/lib/extractor/extractIncident";
import { buildSituationFeed } from "@/lib/feed/situationFeed";
import { buildDemoData, getDemoDefaultHome, type DemoScenarioId } from "@/lib/demo/demoScenarios";
import { createExactHomePlace, findNearestPlace, getGeoIndex, isTambonCode } from "@/lib/geo";
import { isLikelyDesktopDevice } from "@/lib/geo/geolocationError";
import { useTambons } from "@/lib/geo/useTambons";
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

function formatMinutesAgo(iso: string | null, nowMs: number): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const minutes = Math.max(0, Math.round((nowMs - t) / 60000));
  if (minutes < 1) return "อัปเดตเมื่อสักครู่";
  if (minutes < 60) return `อัปเดต ${minutes} นาทีที่แล้ว`;
  return `อัปเดต ${Math.floor(minutes / 60)} ชม. ที่แล้ว`;
}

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

interface AppShellClientProps {
  /** Set only on the /demo page: every feed comes from this simulated scenario and nothing is saved. */
  demo?: { scenarioId: DemoScenarioId };
}

export function AppShellClient({ demo }: AppShellClientProps = {}) {
  const searchParams = useSearchParams();
  const geo = useMemo(() => getGeoIndex(), []);
  const isDemo = Boolean(demo);
  const demoScenarioId = demo?.scenarioId ?? null;
  const [demoEpochMs] = useState(() => Date.now());

  const [homePlace, setHomePlace] = useState<GeoPlace | null>(null);
  const [homeModalOpen, setHomeModalOpen] = useState(false);
  const [mapPinRequestNonce, setMapPinRequestNonce] = useState(0);

  // A shared link can point at a subdistrict; also keep subdistricts ready when selecting or updating home coords.
  const tambons = useTambons(
    Boolean(homePlace) || homeModalOpen || isTambonCode(searchParams.get("l") ?? "")
  );
  const deepLinkIncident = useMemo(
    () => parseIncidentDeepLink(searchParams, geo, Date.now(), tambons),
    [searchParams, geo, tambons]
  );

  const [activeTab, setActiveTab] = useState<MainTab>("home");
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
  const [pm25History, setPm25History] = useState<Pm25HistorySnapshot | null>(null);
  const [pm25HistoryLoading, setPm25HistoryLoading] = useState(false);
  const [regionalWindGrid, setRegionalWindGrid] = useState<readonly RegionalWindPoint[]>([]);
  const [regularWindGrid, setRegularWindGrid] = useState<RegularWindGrid | null>(null);
  const [lastLoadedAtMs, setLastLoadedAtMs] = useState<number | null>(null);
  const online = useOnlineStatus();

  // NASA FIRMS hotspots
  const [hotspots, setHotspots] = useState<readonly FirmsHotspot[]>([]);
  const [firmsOk, setFirmsOk] = useState(false);
  const [firmsErrorCode, setFirmsErrorCode] = useState<string | undefined>(undefined);
  const [firmsCachedAtIso, setFirmsCachedAtIso] = useState<string | null>(null);
  const [firmsLoading, setFirmsLoading] = useState(true);

  // Hybrid Live + Curated Fire & Dust News
  const [liveNewsItems, setLiveNewsItems] = useState<readonly NewsItem[]>([]);
  const [communityNewsItems, setCommunityNewsItems] = useState<readonly NewsItem[]>([]);
  const [newsOk, setNewsOk] = useState(true);
  const [newsLoading, setNewsLoading] = useState(true);
  const [newsMeta, setNewsMeta] = useState<{ aiMode?: string; fetchedAtIso: string | null }>({
    fetchedAtIso: null,
  });
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const mountedRef = useRef(true);
  const firmsRequestSeqRef = useRef(0);
  const newsRequestSeqRef = useRef(0);
  const reverseHomeSeqRef = useRef(0);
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
    // The demo never reads or writes the visitor's real saved home.
    setHomePlace(isDemo ? getDemoDefaultHome(geo) : readHomeState(geo));
  }, [geo, isDemo]);

  // Demo feeds are laid out around the demo home (or the default one after it is cleared).
  const demoAnchor = homePlace ?? (isDemo ? getDemoDefaultHome(geo) : null);
  const demoData = useMemo(
    () =>
      demoScenarioId && demoAnchor
        ? buildDemoData(demoScenarioId, demoAnchor, geo, demoEpochMs)
        : null,
    // Rebuild only when the scenario or the home position changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [demoScenarioId, demoAnchor?.lat, demoAnchor?.lng, geo, demoEpochMs]
  );

  const loadFirms = useCallback(async () => {
    const seq = ++firmsRequestSeqRef.current;
    setFirmsLoading(true);
    const res = demoData
      ? {
          firmsOk: demoData.firmsOk,
          errorCode: demoData.firmsOk ? undefined : "DEMO_OUTAGE",
          cachedAtIso: null,
          hotspots: demoData.hotspots,
        }
      : await fetchThailandHotspots();
    if (!mountedRef.current || seq !== firmsRequestSeqRef.current) return;
    setFirmsOk(res.firmsOk);
    setFirmsErrorCode(res.errorCode);
    setFirmsCachedAtIso(res.cachedAtIso);
    setHotspots(res.hotspots);
    setFirmsLoading(false);
    if (res.firmsOk) setLastLoadedAtMs(Date.now());
  }, [demoData]);

  const loadNews = useCallback(async () => {
    const seq = ++newsRequestSeqRef.current;
    setNewsLoading(true);
    const [res, community] = await Promise.all([fetchLiveFireNews(), fetchCommunityNews()]);
    if (!mountedRef.current || seq !== newsRequestSeqRef.current) return;
    setCommunityNewsItems(community);
    setNewsOk(res.newsOk);
    setLiveNewsItems(res.items);
    setNewsMeta({ aiMode: res.aiMode, fetchedAtIso: res.newsOk ? res.fetchedAtIso : null });
    setNowMs(Date.now());
    setNewsLoading(false);
  }, []);

  useEffect(() => {
    void loadFirms();
  }, [loadFirms]);

  useEffect(() => {
    void loadNews();
  }, [loadNews]);

  const wasOnlineRef = useRef(true);
  useEffect(() => {
    if (online && !wasOnlineRef.current) {
      void loadFirms();
      void loadNews();
    }
    wasOnlineRef.current = online;
  }, [online, loadFirms, loadNews]);

  const allNewsItems = useMemo(
    () => mergeAndSortNews([...communityNewsItems, ...liveNewsItems], CURATED_FIRE_NEWS),
    [communityNewsItems, liveNewsItems]
  );

  const homeCoordKey = homePlace ? coordCacheKey(homePlace.lat, homePlace.lng) : null;
  const homeLat = homePlace?.lat ?? null;
  const homeLng = homePlace?.lng ?? null;
  const homeWind =
    homeCoordKey && homeWindState?.key === homeCoordKey
      ? homeWindState.snapshot
      : DEFAULT_UNAVAILABLE_WIND;
  const effectiveHomeWindLoading =
    Boolean(homePlace) && (homeWindLoading || homeWindState?.key !== homeCoordKey);

  useEffect(() => {
    if (homeLat === null || homeLng === null || !homeCoordKey) {
      setHomeWindState(null);
      setHomeWindLoading(false);
      setPm25(null);
      setPm25History(null);
      setPm25HistoryLoading(false);
      return;
    }
    if (demoData) {
      setHomeWindState({ key: homeCoordKey, snapshot: demoData.wind });
      setHomeWindLoading(false);
      setPm25(demoData.pm25);
      setPm25History(demoData.pm25History);
      setPm25HistoryLoading(false);
      return;
    }
    let cancelled = false;
    setHomeWindLoading(true);
    setPm25(null);
    setPm25HistoryLoading(true);

    void fetchPm25History(homeLat, homeLng).then((history) => {
      if (!cancelled) {
        setPm25History(history);
        setPm25HistoryLoading(false);
      }
    });

    void fetchLiveWind(homeLat, homeLng).then((w) => {
      if (!cancelled) {
        setHomeWindState({ key: homeCoordKey, snapshot: w });
        setHomeWindLoading(false);
      }
    });

    void fetchRegionalPm25(homeLat, homeLng).then((aq) => {
      if (!cancelled) {
        setPm25(aq);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [homeCoordKey, homeLat, homeLng, demoData]);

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
    if (demoData) {
      setIncidentWindState({ key: incidentTargetCoordKey, snapshot: demoData.wind });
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
  }, [incidentTargetCoordKey, incidentTargetCoords, demoData]);

  useEffect(() => {
    if (demoData) {
      setRegularWindGrid(null);
      setRegionalWindGrid(demoData.regionalWindGrid);
      return;
    }
    if (
      activeTab !== "map" &&
      activeTool !== "firms" &&
      activeTool !== "wind" &&
      activeTool !== "line_verify"
    ) {
      return;
    }

    let cancelled = false;
    void fetchRegularWindGrid().then((gridRes) => {
      if (cancelled) return;
      if (gridRes.ok && gridRes.grid) {
        setRegularWindGrid(gridRes.grid);
        return;
      }
      void fetchThailandWindGrid().then((fallbackRes) => {
        if (!cancelled && fallbackRes.ok) {
          setRegionalWindGrid(fallbackRes.points);
        }
      });
    });
    return () => {
      cancelled = true;
    };
  }, [activeTab, activeTool, demoData]);

  const enrichHomeAddressInBackground = useCallback(
    (place: GeoPlace) => {
      const seq = ++reverseHomeSeqRef.current;
      if (isDemo || place.detailAddressTh) return;
      if (place.coordSource !== "gps" && place.coordSource !== "pin" && place.coordSource !== "geocode") {
        return;
      }
      void reverseGeocodePoint(place.lat, place.lng).then((detailAddressTh) => {
        if (!mountedRef.current || seq !== reverseHomeSeqRef.current || !detailAddressTh) return;
        setHomePlace((prev) => {
          if (!prev || prev.lat !== place.lat || prev.lng !== place.lng) return prev;
          const updated: GeoPlace = { ...prev, detailAddressTh };
          saveHomeState(updated);
          return updated;
        });
      });
    },
    [isDemo]
  );

  const openWindMapForPin = useCallback(() => {
    if (drawerSwitchTimerRef.current) {
      clearTimeout(drawerSwitchTimerRef.current);
      drawerSwitchTimerRef.current = null;
    }
    setHomeModalOpen(false);
    setMapPinRequestNonce((n) => n + 1);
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
  }, []);

  const handleSelectHome = (place: GeoPlace) => {
    ++reverseHomeSeqRef.current;
    if (!isDemo) saveHomeState(place);
    setHomePlace(place);
    setHomeModalOpen(false);
    enrichHomeAddressInBackground(place);

    const displayLabel = place.detailAddressTh || place.nameTh;
    if (isDemo) {
      toast.success(`ย้ายบ้านจำลองไปที่ ${displayLabel} แล้ว (โหมดทดลองไม่บันทึกอะไรไว้)`);
    } else if (place.coordSource === "geocode") {
      toast.success(`บันทึกบ้านที่ ${displayLabel} แล้ว (เก็บไว้ในเครื่องนี้เท่านั้น)`);
    } else if (place.coordSource === "pin") {
      toast.success(`บันทึกบ้านที่ ${displayLabel} แล้ว (เก็บไว้ในเครื่องนี้เท่านั้น)`);
    } else if (place.coordSource === "gps") {
      if (isLikelyDesktopDevice()) {
        toast.info(
          `ตั้งตำแหน่งจาก Wi-Fi/เครือข่ายที่ ${displayLabel} (คอมพิวเตอร์ไม่มี GPS อาจคลาดหลายกม.)`,
          {
            duration: 7000,
            action: { label: "ไม่ตรง? ปักหมุดเอง", onClick: openWindMapForPin },
          }
        );
      } else if (place.accuracyMeters && place.accuracyMeters > 300) {
        toast.info(
          `ตั้งบ้านใกล้ ${displayLabel} แล้ว (ตำแหน่งอาจคลาดได้ราว ${(place.accuracyMeters / 1000).toFixed(1)} กม.)`,
          {
            action: { label: "แก้หมุด", onClick: openWindMapForPin },
          }
        );
      } else {
        toast.success(
          `ใช้ตำแหน่งตอนนี้ที่ ${displayLabel} แล้ว${place.accuracyMeters ? ` (คลาดได้ราว ${place.accuracyMeters} ม.)` : ""}`,
          {
            action: { label: "แก้หมุด", onClick: openWindMapForPin },
          }
        );
      }
    } else {
      toast.success(`ตั้งบ้านเป็น ${displayLabel} แล้ว`);
    }
  };

  const handleUpdateHomeCoords = useCallback(
    (lat: number, lng: number) => {
      ++reverseHomeSeqRef.current;
      const nearest = findNearestPlace(lat, lng, 50, geo, tambons);
      const pinned = nearest ? createExactHomePlace(nearest, lat, lng, "pin") : null;
      if (!pinned) {
        toast.error("เลือกได้เฉพาะจุดในประเทศไทย");
        return;
      }
      if (!isDemo) saveHomeState(pinned);
      setHomePlace(pinned);
      enrichHomeAddressInBackground(pinned);
      toast.success(
        isDemo
          ? `ย้ายหมุดบ้านจำลองแล้ว (${pinned.nameTh})`
          : `ย้ายหมุดบ้านแล้ว (${pinned.nameTh} · เก็บไว้ในเครื่องนี้เท่านั้น)`
      );
    },
    [enrichHomeAddressInBackground, geo, isDemo, tambons]
  );

  const handleClearHome = () => {
    ++reverseHomeSeqRef.current;
    if (!isDemo) clearHomeState();
    setHomePlace(null);
    setHomeWindState(null);
    setPm25(null);
    setHomeModalOpen(false);
    toast.info(isDemo ? "ลบบ้านจำลองแล้ว" : "ลบบ้านที่บันทึกไว้ในเครื่องนี้แล้ว");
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
        reasonTh: "เลือกบ้านของคุณก่อน แล้วจะเห็นว่าลมพัดควันไปทางไหน",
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
        reasonTh: "วางข้อความข่าวไฟไหม้ หรือเลือกที่เกิดเหตุ แล้วจะบอกว่าควันลอยไปทางไหน",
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
      coneHalfAngleDeg: PLUME_CONFIG.CONE_HALF_ANGLE_DEG[fireLevel],
      isApproximation: fireLevel === "amphoe",
      reasonTh: isCalm
        ? `ที่เกิดเหตุ ${incidentPlace.nameTh}: ลมแทบไม่พัด (${incidentWind.windSpeedKmh.toFixed(1)} กม./ชม.) ควันจะลอยค้างรอบ ๆ จุดนั้น เลือกบ้านของคุณด้านบนเพื่อดูว่าห่างแค่ไหน`
        : `ที่เกิดเหตุ ${incidentPlace.nameTh}: ตอนนี้ลมพัดควันไปทางทิศ${plumeDirectionTh} (${incidentWind.windSpeedKmh.toFixed(1)} กม./ชม.) เลือกบ้านของคุณด้านบน แล้วจะบอกว่าควันมาทางบ้านคุณไหม`,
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
        limit: 1000,
      }),
    [geo, homePlace, homeWind, hotspots]
  );

  const changeTab = (tab: MainTab) => {
    setActiveTab(tab);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const newsUpdatedText = formatMinutesAgo(newsMeta.fetchedAtIso, nowMs);
  const newsIsAi = newsMeta.aiMode === "gemini" || newsMeta.aiMode === "gemini_cached";

  return (
    <div className="min-h-screen bg-ground pb-[calc(168px+env(safe-area-inset-bottom))]">
      <header className="max-w-3xl mx-auto px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-1 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandMark className="w-10 h-10 shrink-0" />
          <div className="min-w-0">
            <div className="text-xl font-bold tracking-tight leading-none text-ink">ทันไฟ</div>
            <div className="text-xs text-ink-muted truncate mt-1">เช็กไฟไหม้และควันรอบบ้าน</div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setHomeModalOpen(true)}
            aria-label={
              homePlace
                ? `บ้านของคุณ: ${homePlace.detailAddressTh || homePlace.nameTh} แตะเพื่อเปลี่ยน`
                : "เลือกบ้านของคุณ"
            }
            className="min-h-[44px] max-w-[165px] sm:max-w-[240px] pl-3 pr-3.5 rounded-full border border-border bg-surface text-ink inline-flex items-center gap-1.5 hover:bg-muted transition-colors duration-150 cursor-pointer"
          >
            <MapPin className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            <span className="text-sm font-semibold truncate">
              {homePlace ? homePlace.detailAddressTh || homePlace.nameTh : "เลือกบ้าน"}
            </span>
          </button>
          <ThemeToggle />
        </div>
      </header>

      <main className="max-w-3xl mx-auto w-full px-4 pt-3 sm:pt-4">
        <DataFreshnessBanner
          state={computeFreshness({
            online,
            lastLoadedAtMs,
            dataLoading: firmsLoading,
            dataFailed: !firmsOk,
            nowMs,
          })}
          onRetry={() => {
            void loadFirms();
            void loadNews();
          }}
        />

        <TabTransition tabKey={activeTab}>
        {activeTab === "home" && (
          <HomeStatusPanel
            homePlace={homePlace}
            assessment={homeAmbientAssessment}
            windLoading={effectiveHomeWindLoading}
            windObservedAtIso={homeWind.observedAtIso}
            pm25={pm25}
            pm25History={pm25History}
            pm25HistoryLoading={pm25HistoryLoading}
            hotspots={hotspots}
            firmsOk={firmsOk}
            firmsLoading={firmsLoading}
            situationFeed={situationFeed}
            geo={geo}
            latestNews={allNewsItems}
            newsLoading={newsLoading}
            onOpenHomePicker={() => setHomeModalOpen(true)}
            onOpenWindTool={() => setActiveTool("wind")}
            onOpenMapTab={() => changeTab("map")}
            onOpenNewsTab={() => changeTab("news")}
            onSelectArticle={(article) => setSelectedArticle(article)}
          />
        )}

        {activeTab === "map" && (
          <SituationFeedPanel
            items={situationFeed}
            hotspots={hotspots}
            firmsOk={firmsOk}
            firmsErrorCode={firmsErrorCode}
            firmsCachedAtIso={firmsCachedAtIso}
            firmsLoading={firmsLoading}
            homePlace={homePlace}
            homeWind={homeWind}
            regionalWindGrid={regionalWindGrid}
            regularWindGrid={regularWindGrid}
            onRefreshFirms={() => void loadFirms()}
            onSelectSituationItem={handleSelectSituationItem}
          />
        )}

        {activeTab === "news" && (
          <div className="space-y-3">
            {(newsUpdatedText || newsIsAi) && (
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
                {newsIsAi && (
                  <span className="inline-flex items-center gap-1 font-semibold text-ink">
                    <Sparkles className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                    AI สรุปข่าวใหม่ให้ทุก 30 นาที
                  </span>
                )}
                {newsUpdatedText && <span className="tabular-nums">{newsUpdatedText}</span>}
              </p>
            )}
            <DailyNewsPanel
              items={allNewsItems}
              newsLoading={newsLoading}
              newsOk={newsOk}
              onRefreshNews={() => void loadNews()}
              onSelectArticle={(article) => setSelectedArticle(article)}
              onOpenLineVerifyTool={() => setActiveTool("line_verify")}
            />
          </div>
        )}

        {activeTab === "guide" && (
          <FireGuidePanel
            homePlace={homePlace}
            homeAmbientAssessment={homeAmbientAssessment}
            windLoading={effectiveHomeWindLoading}
            onOpenWindTool={() => setActiveTool("wind")}
            onOpenHomePicker={() => setHomeModalOpen(true)}
          />
        )}
        </TabTransition>
      </main>

      <EmergencyCallButton />
      <BottomNav activeTab={activeTab} onChange={changeTab} />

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
        homeWindForecast={homeWind.forecastSlots ?? []}
        incidentWindForecast={incidentWind.forecastSlots ?? []}
        homeWind={homeWind}
        regionalWindGrid={regionalWindGrid}
        regularWindGrid={regularWindGrid}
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
        autoPinEditNonce={mapPinRequestNonce}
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
        onOpenMapPin={() => {
          openWindMapForPin();
          toast.info("แตะจุดหน้าบ้านบนแผนที่ หรือลากหมุด 'บ้าน' แล้วกดบันทึก (ซูมได้ถึง 100 ม.)");
        }}
      />
    </div>
  );
}
