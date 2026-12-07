"use client";

import {
  AlertTriangle,
  ArrowLeft,
  ClipboardPaste,
  Compass,
  Crosshair,
  Flame,
  FlaskConical,
  Home,
  MapPin,
  Plus,
  Power,
  RotateCcw,
  Satellite,
  Trash2,
  Wind,
  Wrench,
} from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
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
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { GlareHover } from "@/components/ui/glare-hover";
import { Input } from "@/components/ui/input";
import { NumberTicker } from "@/components/ui/number-ticker";
import { ProgressiveBlur } from "@/components/ui/progressive-blur";
import { ShimmerButton } from "@/components/ui/shimmer-button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { FireType } from "@/data/playbooks";
import { fetchThailandHotspots } from "@/lib/clients/firmsClient";
import type { RegionalPm25Snapshot } from "@/lib/clients/openMeteo";
import {
  buildPresetPatch,
  computeWindFromForPlumeAway,
  computeWindFromForPlumeToward,
  createSimHotspot,
  DEV_PRESETS,
  projectCoordinates,
  type DevPresetId,
  type SimHotspot,
} from "@/lib/dev/simPresets";
import type { ExtractedIncident } from "@/lib/extractor/extractIncident";
import { buildSituationFeed } from "@/lib/feed/situationFeed";
import {
  createExactHomePlace,
  findNearestPlace,
  getGeoIndex,
  resolveByCode,
  searchPlaces,
} from "@/lib/geo";
import type { GeoPlace } from "@/lib/geo/types";
import {
  bearingToThaiDirection8,
  evaluateAsymmetricFirms,
  evaluateHomeAmbient,
  evaluatePlumeExposure,
  haversineDistanceKm,
  windFromToPlumeBearingDeg,
  type FirmsHotspot,
  type PlumeAssessment,
  type WindSnapshot,
} from "@/lib/plume/plumeEngine";

type ActiveTab = "home" | "feed" | "verify";

const DISTANCE_CHOICES = [1.5, 4, 10, 20] as const;
const BEARING_CHOICES = [
  { deg: 0, label: "เหนือ (0°)" },
  { deg: 90, label: "ต.อ. (90°)" },
  { deg: 180, label: "ใต้ (180°)" },
  { deg: 270, label: "ต.ต. (270°)" },
] as const;
const FRP_CHOICES = [25, 85, 160] as const;

export function DevSandboxClient() {
  const geo = useMemo(() => getGeoIndex(), []);
  const defaultHome = useMemo(
    () => resolveByCode("1101", geo) ?? geo.amphoes[0],
    [geo]
  );

  // Isolated Dev State (never touches production localStorage)
  const [devHome, setDevHome] = useState<GeoPlace>(defaultHome);
  const [activeTab, setActiveTab] = useState<ActiveTab>("home");
  const [homeModalOpen, setHomeModalOpen] = useState(false);

  const [simHotspots, setSimHotspots] = useState<SimHotspot[]>([]);
  const [mergeLiveFirms, setMergeLiveFirms] = useState(false);
  const [liveHotspots, setLiveHotspots] = useState<readonly FirmsHotspot[]>([]);
  const [liveLoading, setLiveLoading] = useState(false);

  const [windFromDeg, setWindFromDeg] = useState(180);
  const [windSpeedKmh, setWindSpeedKmh] = useState(8.5);
  const [windOk, setWindOk] = useState(true);
  const [firmsOk, setFirmsOk] = useState(true);
  const [aqOk, setAqOk] = useState(true);
  const [pm25Value, setPm25Value] = useState(28);
  const [simulateStaleLink, setSimulateStaleLink] = useState(false);
  const [observedAtIso, setObservedAtIso] = useState<string | null>(null);

  const [firePickMode, setFirePickMode] = useState(false);
  const [spawnDistKm, setSpawnDistKm] = useState<number>(4);
  const [spawnBearingDeg, setSpawnBearingDeg] = useState<number>(0);
  const [spawnAgeTier, setSpawnAgeTier] = useState<"active_6h" | "historical_24h">("active_6h");
  const [spawnConf, setSpawnConf] = useState<"h" | "n" | "l">("h");
  const [spawnFrp, setSpawnFrp] = useState<number>(85);
  const [districtQuery, setDistrictQuery] = useState("");

  const [incidentPlace, setIncidentPlace] = useState<GeoPlace | null>(null);
  const [incidentHotspotCoords, setIncidentHotspotCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [incidentFireType, setIncidentFireType] = useState<FireType>("ambiguous_precautionary");
  const [lastExtraction, setLastExtraction] = useState<ExtractedIncident | null>(null);

  useEffect(() => {
    setObservedAtIso(new Date().toISOString());
  }, []);

  const refreshLiveFirms = useCallback(async () => {
    setLiveLoading(true);
    const res = await fetchThailandHotspots();
    if (res.firmsOk) {
      setLiveHotspots(res.hotspots);
      toast.success(`ดึงจุดดาวเทียมจริง ${res.hotspots.length} จุดมารวมกับจุดจำลองแล้ว`);
    } else {
      toast.error(`ดึงจุดดาวเทียมจริงไม่สำเร็จ (${res.errorCode ?? "ERR"})`);
    }
    setLiveLoading(false);
  }, []);

  const handleToggleMergeLiveFirms = () => {
    const next = !mergeLiveFirms;
    setMergeLiveFirms(next);
    if (next && liveHotspots.length === 0) {
      void refreshLiveFirms();
    }
  };

  const effectiveHotspots = useMemo<readonly FirmsHotspot[]>(() => {
    if (!firmsOk) return [];
    return mergeLiveFirms ? [...simHotspots, ...liveHotspots] : simHotspots;
  }, [firmsOk, liveHotspots, mergeLiveFirms, simHotspots]);

  const simWind = useMemo<WindSnapshot>(
    () => ({
      windOk,
      windSpeedKmh: windOk ? windSpeedKmh : null,
      windDirectionFromDeg: windOk ? windFromDeg : null,
      observedAtIso,
    }),
    [observedAtIso, windFromDeg, windOk, windSpeedKmh]
  );

  const simPm25 = useMemo<RegionalPm25Snapshot>(
    () => ({
      aqOk,
      pm25: aqOk ? pm25Value : null,
      observedAtIso,
    }),
    [aqOk, observedAtIso, pm25Value]
  );

  const homeAmbientAssessment = useMemo<PlumeAssessment>(
    () =>
      evaluateHomeAmbient(
        { lat: devHome.lat, lng: devHome.lng, amphoeCode: devHome.amphoeCode },
        simWind,
        effectiveHotspots,
        firmsOk
      ),
    [devHome.amphoeCode, devHome.lat, devHome.lng, effectiveHotspots, firmsOk, simWind]
  );

  const incidentTargetCoords = useMemo(() => {
    if (!incidentPlace) return null;
    return incidentHotspotCoords ?? { lat: incidentPlace.lat, lng: incidentPlace.lng };
  }, [incidentHotspotCoords, incidentPlace]);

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

  const incidentAssessment = useMemo<PlumeAssessment>(() => {
    if (!incidentPlace || !incidentTargetCoords) {
      return homeAmbientAssessment;
    }
    return evaluatePlumeExposure({
      fire: {
        lat: incidentTargetCoords.lat,
        lng: incidentTargetCoords.lng,
        level: incidentHotspotCoords ? "alias" : incidentPlace.level,
        amphoeCode: incidentPlace.amphoeCode,
      },
      home: {
        lat: devHome.lat,
        lng: devHome.lng,
        amphoeCode: devHome.amphoeCode,
      },
      fireType: incidentFireType,
      wind: simWind,
    });
  }, [devHome.amphoeCode, devHome.lat, devHome.lng, homeAmbientAssessment, incidentFireType, incidentHotspotCoords, incidentPlace, incidentTargetCoords, simWind]);

  const firmsCorroboration = useMemo(() => {
    if (!incidentTargetCoords) return null;
    return evaluateAsymmetricFirms(
      incidentFireType,
      incidentTargetCoords,
      effectiveHotspots,
      firmsOk
    );
  }, [effectiveHotspots, firmsOk, incidentFireType, incidentTargetCoords]);

  const situationFeed = useMemo(
    () =>
      buildSituationFeed({
        hotspots: effectiveHotspots,
        geoIndex: geo,
        home: devHome,
        homeWind: simWind,
        limit: 30,
      }),
    [devHome, effectiveHotspots, geo, simWind]
  );

  const districtMatches = useMemo(() => {
    if (!districtQuery.trim()) return [];
    return searchPlaces(districtQuery, 5, geo);
  }, [districtQuery, geo]);

  const plumeBearingDeg = windFromToPlumeBearingDeg(windFromDeg);
  const plumeDirectionTh = bearingToThaiDirection8(plumeBearingDeg);

  const switchTab = (tab: ActiveTab) => {
    setActiveTab(tab);
  };

  const applyPreset = (presetId: DevPresetId) => {
    const patch = buildPresetPatch(presetId, devHome, geo);
    setSimHotspots(patch.hotspots);
    setWindFromDeg(patch.windFromDeg);
    setWindSpeedKmh(patch.windSpeedKmh);
    setWindOk(patch.windOk);
    setFirmsOk(patch.firmsOk);
    setAqOk(patch.aqOk);
    setPm25Value(patch.pm25Value);
    setSimulateStaleLink(patch.simulateStaleLink);
    setObservedAtIso(new Date().toISOString());

    if (patch.incidentPlace !== undefined) {
      setIncidentPlace(patch.incidentPlace);
      setIncidentHotspotCoords(null);
    }
    if (patch.incidentFireType !== undefined) {
      setIncidentFireType(patch.incidentFireType);
    }
    if (patch.activeTab) {
      setActiveTab(patch.activeTab);
    }
    setLastExtraction(null);
    if (presetId !== "clear_all") {
      setFirePickMode(false);
    }

    const label =
      DEV_PRESETS.find((p) => p.id === presetId)?.titleTh ?? "รีเซ็ตค่าปกติ";
    toast.success(`ใช้ชุดจำลอง "${label}" แล้ว`);
  };

  const handleToggleFirePickMode = () => {
    const next = !firePickMode;
    setFirePickMode(next);
    if (next && activeTab === "feed") {
      setActiveTab("home");
    }
  };

  const handlePickFirePoint = useCallback(
    (lat: number, lng: number) => {
      const nearest = findNearestPlace(lat, lng, 50, geo);
      const hs = createSimHotspot({
        lat,
        lng,
        frp: spawnFrp,
        confidence: spawnConf,
        ageTier: spawnAgeTier,
        labelTh: nearest ? `ใกล้ ${nearest.nameTh}` : "จุดที่จิ้มบนแผนที่",
      });
      setSimHotspots((prev) => [hs, ...prev]);
      setFirmsOk(true);
      setObservedAtIso(new Date().toISOString());
      const distKm = haversineDistanceKm(devHome.lat, devHome.lng, lat, lng);
      toast.success(
        `วางจุดไฟจำลองแล้ว (${nearest ? nearest.nameTh : "บนแผนที่"} · ห่าง ${distKm.toFixed(1)} กม.)`
      );
    },
    [devHome.lat, devHome.lng, geo, spawnAgeTier, spawnConf, spawnFrp]
  );

  const handleSpawnRadialHotspot = () => {
    const pos = projectCoordinates(
      devHome.lat,
      devHome.lng,
      spawnBearingDeg,
      spawnDistKm
    );
    const dirLabel = bearingToThaiDirection8(spawnBearingDeg);
    const hs = createSimHotspot({
      lat: pos.lat,
      lng: pos.lng,
      frp: spawnFrp,
      confidence: spawnConf,
      ageTier: spawnAgeTier,
      labelTh: `ทิศ${dirLabel} ${spawnDistKm} กม.`,
    });
    setSimHotspots((prev) => [hs, ...prev]);
    setFirmsOk(true);
    setObservedAtIso(new Date().toISOString());
    toast.success(`วางจุดไฟจำลองที่ทิศ${dirLabel} (${spawnDistKm} กม.) แล้ว`);
  };

  const handleSpawnAtDistrict = (place: GeoPlace) => {
    const hs = createSimHotspot({
      lat: place.lat,
      lng: place.lng,
      frp: spawnFrp,
      confidence: spawnConf,
      ageTier: spawnAgeTier,
      labelTh: place.fullLabelTh,
    });
    setSimHotspots((prev) => [hs, ...prev]);
    setFirmsOk(true);
    setDistrictQuery("");
    setObservedAtIso(new Date().toISOString());
    toast.success(`วางจุดไฟจำลองที่ ${place.fullLabelTh} แล้ว`);
  };

  const handleAimWind = (towardHome: boolean) => {
    const target =
      activeTab === "verify" && incidentPlace
        ? { lat: incidentPlace.lat, lng: incidentPlace.lng }
        : simHotspots.find((h) => h.ageTier === "active_6h" && h.confidence !== "l") ??
          effectiveHotspots.find((h) => h.ageTier === "active_6h" && h.confidence !== "l");

    if (!target) {
      toast.info("ยังไม่มีจุดไฟจำลองที่ใช้งานได้ — ลองวางจุดไฟก่อนหันทิศลมครับ");
      return;
    }

    const nextDeg = towardHome
      ? computeWindFromForPlumeToward(target.lat, target.lng, devHome.lat, devHome.lng)
      : computeWindFromForPlumeAway(target.lat, target.lng, devHome.lat, devHome.lng);

    setWindOk(true);
    setWindFromDeg(nextDeg);
    if (windSpeedKmh < 5) {
      setWindSpeedKmh(12.5);
    }
    setObservedAtIso(new Date().toISOString());
    toast.success(
      towardHome
        ? `ปรับลมให้พัดควันเข้าบ้าน (${nextDeg}°)`
        : `ปรับลมให้พัดควันออกห่างบ้าน (${nextDeg}°)`
    );
  };

  const handleUpdateDevHomeCoords = useCallback(
    (lat: number, lng: number) => {
      const nearest = findNearestPlace(lat, lng, 50, geo);
      const pinned = nearest ? createExactHomePlace(nearest, lat, lng, "pin") : null;
      if (!pinned) {
        toast.error("กรุณาปักหมุดภายในพื้นที่ประเทศไทย");
        return;
      }
      setDevHome(pinned);
      toast.success(`ย้ายหมุดบ้านจำลองไป ${pinned.nameTh} แล้ว (เฉพาะโหมด Dev)`);
    },
    [geo]
  );

  const activeInspection =
    activeTab === "verify" && incidentPlace ? incidentAssessment : homeAmbientAssessment;

  const activeHotspotCount = homeAmbientAssessment.activeHotspotCountInWatchRadius ?? 0;

  return (
    <div className="min-h-screen pb-20">
      {/* Top Isolated Dev Banner */}
      <div className="sticky top-0 z-40 bg-[#1B130B]/92 backdrop-blur-md border-b border-amber-400/35 text-amber-100">
        <div className="max-w-7xl mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
              <FlaskConical className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-amber-100">
                DEV SANDBOX · โหมดจำลองทดสอบระบบ (ไม่ใช่เหตุไฟไหม้จริง)
              </span>
              <Badge className="h-auto px-2 py-0.5 text-xs font-bold bg-orange-500/25 text-amber-200 border border-amber-400/40 tabular-nums">
                จุดจำลอง {simHotspots.length} จุด
              </Badge>
            </div>
          </div>

          <Link
            href="/"
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/18 border border-white/15 text-xs sm:text-sm font-bold text-ink inline-flex items-center gap-1.5 transition-colors shrink-0"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>กลับหน้าจริง (/)</span>
          </Link>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 pt-4 grid grid-cols-1 lg:grid-cols-[410px_minmax(0,1fr)] gap-5 items-start">
        {/* LEFT COLUMN: DEV CONTROLS */}
        <Card className="ember-glass rounded-2xl p-4 gap-4 ring-0 lg:sticky lg:top-[68px] lg:max-h-[calc(100dvh-88px)] lg:overflow-y-auto min-w-0">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/12">
            <h1 className="text-base font-bold text-ink flex items-center gap-2">
              <Wrench className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
              <span>แผงควบคุมการจำลอง</span>
            </h1>
            <Button
              type="button"
              variant="outline"
              onClick={() => applyPreset("clear_all")}
              className="min-h-[44px] h-auto px-3 py-1.5 rounded-xl border-white/15 bg-white/8 hover:bg-white/14 text-xs font-bold text-ink gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>รีเซ็ตทั้งหมด</span>
            </Button>
          </div>

          {/* 1. Scenario Presets */}
          <section className="space-y-2">
            <h2 className="text-sm font-bold text-ink">1. ชุดจำลองสถานการณ์ด่วน</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2">
              {DEV_PRESETS.map((preset) => {
                const toneCls =
                  preset.tone === "danger"
                    ? "border-red-400/35 bg-red-950/35 hover:bg-red-950/55"
                    : preset.tone === "caution"
                      ? "border-amber-400/35 bg-amber-950/35 hover:bg-amber-950/55"
                      : preset.tone === "monitor"
                        ? "border-teal-400/35 bg-teal-950/35 hover:bg-teal-950/55"
                        : "border-white/15 bg-white/6 hover:bg-white/12";
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant="outline"
                    onClick={() => applyPreset(preset.id)}
                    className={`min-h-[48px] h-auto w-full px-3 py-2 rounded-xl border text-left flex-col items-start justify-center gap-0.5 cursor-pointer whitespace-normal ${toneCls}`}
                  >
                    <span className="text-xs font-bold text-ink leading-snug">
                      {preset.titleTh}
                    </span>
                    <span className="text-[11px] text-ink-muted leading-snug">
                      {preset.subtitleTh}
                    </span>
                  </Button>
                );
              })}
            </div>
          </section>

          {/* 2. Fire Hotspot Spawner */}
          <section className="space-y-2.5 pt-2 border-t border-white/12">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-ink flex items-center gap-1.5">
                <Flame className="w-4 h-4 text-orange-400 shrink-0" aria-hidden="true" />
                <span>2. เพิ่มจุดไฟไหม้จำลอง</span>
              </h2>
              <Badge className="h-auto px-2 py-0.5 text-xs bg-white/10 text-ink-muted border border-white/15 tabular-nums">
                {simHotspots.length} จุด
              </Badge>
            </div>

            <Button
              type="button"
              variant={firePickMode ? "default" : "outline"}
              onClick={handleToggleFirePickMode}
              className={`min-h-[44px] h-auto w-full px-3 py-2 rounded-xl text-xs sm:text-sm font-bold gap-2 cursor-pointer ${
                firePickMode
                  ? "bg-orange-600 hover:bg-orange-500 border border-orange-400 text-white"
                  : "bg-white/8 hover:bg-white/14 border-white/18 text-ink"
              }`}
            >
              <Crosshair className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {firePickMode
                  ? "กำลังเปิดโหมดจิ้มแผนที่ (แตะเพื่อหยุด)"
                  : "จิ้มบนแผนที่เพื่อวางจุดไฟ"}
              </span>
            </Button>

            {/* Radial Spawn Builder */}
            <div className="rounded-xl bg-white/5 border border-white/10 p-3 space-y-2.5">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-ink-muted">ระยะห่างจากบ้านจำลอง</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {DISTANCE_CHOICES.map((d) => (
                    <Button
                      key={d}
                      type="button"
                      variant="outline"
                      onClick={() => setSpawnDistKm(d)}
                      className={`min-h-[38px] h-auto px-1.5 py-1 rounded-lg text-xs font-bold tabular-nums cursor-pointer ${
                        spawnDistKm === d
                          ? "bg-orange-600 text-white border-orange-500"
                          : "bg-white/6 text-ink border-white/12 hover:bg-white/12"
                      }`}
                    >
                      {d} กม.
                    </Button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <div className="text-xs font-semibold text-ink-muted">ทิศทางที่เกิดไฟ</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {BEARING_CHOICES.map((b) => (
                    <Button
                      key={b.deg}
                      type="button"
                      variant="outline"
                      onClick={() => setSpawnBearingDeg(b.deg)}
                      className={`min-h-[38px] h-auto px-1 py-1 rounded-lg text-[11px] font-bold tabular-nums cursor-pointer ${
                        spawnBearingDeg === b.deg
                          ? "bg-orange-600 text-white border-orange-500"
                          : "bg-white/6 text-ink border-white/12 hover:bg-white/12"
                      }`}
                    >
                      {b.label}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-ink-muted">ช่วงเวลาจุดความร้อน</div>
                  <div className="grid grid-cols-2 gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setSpawnAgeTier("active_6h")}
                      className={`min-h-[38px] h-auto px-1.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                        spawnAgeTier === "active_6h"
                          ? "bg-amber-500 text-slate-950 border-amber-400"
                          : "bg-white/6 text-ink border-white/12"
                      }`}
                    >
                      &lt;= 6 ชม.
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setSpawnAgeTier("historical_24h")}
                      className={`min-h-[38px] h-auto px-1.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                        spawnAgeTier === "historical_24h"
                          ? "bg-amber-500 text-slate-950 border-amber-400"
                          : "bg-white/6 text-ink border-white/12"
                      }`}
                    >
                      6–24 ชม.
                    </Button>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-xs font-semibold text-ink-muted">ความมั่นใจ / FRP</div>
                  <div className="grid grid-cols-3 gap-1">
                    {(["h", "n", "l"] as const).map((c) => (
                      <Button
                        key={c}
                        type="button"
                        variant="outline"
                        onClick={() => setSpawnConf(c)}
                        className={`min-h-[38px] h-auto px-1 py-1 rounded-lg text-[11px] font-bold uppercase cursor-pointer ${
                          spawnConf === c
                            ? "bg-amber-500 text-slate-950 border-amber-400"
                            : "bg-white/6 text-ink border-white/12"
                        }`}
                      >
                        {c}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {FRP_CHOICES.map((frp) => (
                  <Button
                    key={frp}
                    type="button"
                    variant="outline"
                    onClick={() => setSpawnFrp(frp)}
                    className={`min-h-[36px] h-auto px-1.5 py-1 rounded-lg text-xs font-bold tabular-nums cursor-pointer ${
                      spawnFrp === frp
                        ? "bg-white/20 text-amber-200 border-amber-400/50"
                        : "bg-white/6 text-ink-muted border-white/10"
                    }`}
                  >
                    {frp} MW
                  </Button>
                ))}
              </div>

              <Button
                type="button"
                onClick={handleSpawnRadialHotspot}
                className="min-h-[44px] h-auto w-full px-3 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-xs sm:text-sm font-bold text-white gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>วางจุดไฟรอบบ้าน</span>
              </Button>
            </div>

            {/* District Search Spawn */}
            <div className="space-y-1.5">
              <Input
                type="text"
                value={districtQuery}
                onChange={(e) => setDistrictQuery(e.target.value)}
                placeholder="หรือพิมพ์ชื่ออำเภอ/เขต เพื่อวางจุดไฟที่นั่น..."
                className="min-h-[44px] bg-white/8 border-white/15 text-sm text-ink placeholder:text-ink-muted rounded-xl"
              />
              {districtMatches.length > 0 && (
                <div className="rounded-xl bg-[#0D1520] border border-white/15 p-1.5 space-y-1">
                  {districtMatches.map((place) => (
                    <button
                      key={place.code}
                      type="button"
                      onClick={() => handleSpawnAtDistrict(place)}
                      className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-left flex items-center justify-between gap-2 text-xs text-ink cursor-pointer"
                    >
                      <span className="truncate font-medium">{place.fullLabelTh}</span>
                      <span className="text-amber-300 font-bold shrink-0">+ วางจุดไฟ</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Merge real FIRMS */}
            <Button
              type="button"
              variant="outline"
              onClick={handleToggleMergeLiveFirms}
              disabled={liveLoading}
              className={`min-h-[44px] h-auto w-full px-3 py-2 rounded-xl text-xs font-bold gap-2 cursor-pointer ${
                mergeLiveFirms
                  ? "bg-teal-950/60 border-teal-400/50 text-teal-200"
                  : "bg-white/6 border-white/12 text-ink-muted hover:text-ink"
              }`}
            >
              <Satellite className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {liveLoading
                  ? "กำลังโหลดจุด NASA FIRMS จริง..."
                  : mergeLiveFirms
                    ? `รวมจุด NASA FIRMS จริงอยู่ (${liveHotspots.length} จุด)`
                    : "รวมจุดไฟสดจาก NASA FIRMS จริงด้วย"}
              </span>
            </Button>

            {/* Active Sim Hotspots List */}
            {simHotspots.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-ink-muted">
                    จุดจำลองที่วางอยู่ ({simHotspots.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setSimHotspots([])}
                    className="text-xs font-semibold text-red-300 hover:text-red-200 underline cursor-pointer"
                  >
                    ล้างจุดไฟทั้งหมด
                  </button>
                </div>
                <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                  {simHotspots.map((hs) => {
                    const distKm = haversineDistanceKm(devHome.lat, devHome.lng, hs.lat, hs.lng);
                    return (
                      <div
                        key={hs.id}
                        className="rounded-xl bg-white/6 border border-white/10 px-2.5 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-ink truncate">
                            {hs.labelTh ?? `${hs.lat.toFixed(3)}, ${hs.lng.toFixed(3)}`}
                          </div>
                          <div className="text-[11px] text-ink-muted tabular-nums">
                            {distKm.toFixed(1)} กม. · FRP {hs.frp} · {hs.ageTier === "active_6h" ? "<=6ชม." : "ย้อนหลัง"} · {hs.confidence.toUpperCase()}
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() =>
                            setSimHotspots((prev) => prev.filter((item) => item.id !== hs.id))
                          }
                          aria-label="ลบจุดไฟจำลอง"
                          className="min-h-[38px] min-w-[38px] p-1.5 rounded-lg text-ink-muted hover:text-red-300 hover:bg-red-950/50 shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* 3. Wind & PM2.5 Controls */}
          <section className="space-y-2.5 pt-2 border-t border-white/12">
            <h2 className="text-sm font-bold text-ink flex items-center gap-1.5">
              <Wind className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
              <span>3. ตัวจำลองทิศลมและความเร็วลม</span>
            </h2>

            <div className="rounded-xl bg-white/5 border border-white/10 p-3 space-y-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="text-ink-muted font-semibold">ลมพัดมาจาก</span>
                  <span className="font-bold text-ink tabular-nums">
                    {windFromDeg}° (ควันพัดไปทาง{plumeDirectionTh} {plumeBearingDeg}°)
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={359}
                  step={1}
                  value={windFromDeg}
                  aria-label="จำลององศาทิศลม"
                  onChange={(e) => {
                    setWindOk(true);
                    setWindFromDeg(Number(e.target.value));
                  }}
                  className="w-full accent-orange-500 h-2 cursor-pointer"
                />
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleAimWind(true)}
                    className="min-h-[40px] h-auto px-2 py-1.5 rounded-xl bg-red-950/40 hover:bg-red-950/65 border-red-400/35 text-xs font-bold text-red-200 cursor-pointer"
                  >
                    หันควันเข้าบ้าน
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleAimWind(false)}
                    className="min-h-[40px] h-auto px-2 py-1.5 rounded-xl bg-teal-950/40 hover:bg-teal-950/65 border-teal-400/35 text-xs font-bold text-teal-200 cursor-pointer"
                  >
                    หันควันหนีบ้าน
                  </Button>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="text-ink-muted font-semibold">ความเร็วลม</span>
                  <span className="font-bold text-ink tabular-nums">
                    {windSpeedKmh.toFixed(1)} กม./ชม.{" "}
                    {windSpeedKmh < 5 ? "(ลมอ่อน · ควันขัง)" : ""}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={40}
                  step={0.5}
                  value={windSpeedKmh}
                  aria-label="จำลองความเร็วลม"
                  onChange={(e) => {
                    setWindOk(true);
                    setWindSpeedKmh(Number(e.target.value));
                  }}
                  className="w-full accent-orange-500 h-2 cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="text-ink-muted font-semibold">ฝุ่นพื้นหลัง PM2.5</span>
                  <span className="font-bold text-ink tabular-nums">{pm25Value} µg/m³</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={250}
                  step={1}
                  value={pm25Value}
                  aria-label="จำลองค่าฝุ่น PM2.5"
                  onChange={(e) => {
                    setAqOk(true);
                    setPm25Value(Number(e.target.value));
                  }}
                  className="w-full accent-orange-500 h-2 cursor-pointer"
                />
              </div>
            </div>
          </section>

          {/* 4. Fault Injection */}
          <section className="space-y-2 pt-2 border-t border-white/12">
            <h2 className="text-sm font-bold text-ink flex items-center gap-1.5">
              <Power className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
              <span>4. จำลองระบบล่ม / Edge Cases</span>
            </h2>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setFirmsOk((v) => !v)}
                className={`min-h-[44px] h-auto px-2.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  firmsOk
                    ? "bg-white/6 border-white/15 text-ink"
                    : "bg-red-950/60 border-red-400/50 text-red-200"
                }`}
              >
                FIRMS: {firmsOk ? "ปกติ" : "จำลองล่ม"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setWindOk((v) => !v)}
                className={`min-h-[44px] h-auto px-2.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  windOk
                    ? "bg-white/6 border-white/15 text-ink"
                    : "bg-red-950/60 border-red-400/50 text-red-200"
                }`}
              >
                ทิศลม: {windOk ? "ปกติ" : "จำลองล่ม"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAqOk((v) => !v)}
                className={`min-h-[44px] h-auto px-2.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  aqOk
                    ? "bg-white/6 border-white/15 text-ink"
                    : "bg-amber-950/60 border-amber-400/50 text-amber-200"
                }`}
              >
                PM2.5: {aqOk ? "ปกติ" : "ไม่พร้อม"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setSimulateStaleLink((v) => !v)}
                className={`min-h-[44px] h-auto px-2.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  simulateStaleLink
                    ? "bg-amber-950/60 border-amber-400/50 text-amber-200"
                    : "bg-white/6 border-white/15 text-ink"
                }`}
              >
                ลิงก์เก่า &gt;6ชม.: {simulateStaleLink ? "เปิด" : "ปิด"}
              </Button>
            </div>
          </section>

          {/* 5. Engine Inspector */}
          <details className="pt-2 border-t border-white/12 text-xs">
            <summary className="cursor-pointer font-bold text-ink-muted hover:text-ink py-1">
              ดูค่าคำนวณดิบจาก Plume Engine ({activeInspection.state})
            </summary>
            <pre className="mt-2 p-2.5 rounded-xl bg-black/45 border border-white/10 text-[11px] text-amber-100/90 overflow-x-auto tabular-nums">
              {JSON.stringify(
                {
                  mode: activeTab === "verify" && incidentPlace ? "incident_check" : "home_ambient",
                  state: activeInspection.state,
                  distanceKm:
                    activeInspection.distanceKm !== null
                      ? Number(activeInspection.distanceKm.toFixed(2))
                      : null,
                  windFromDeg: activeInspection.windFromDeg,
                  windSpeedKmh: activeInspection.windSpeedKmh,
                  plumeBearingDeg: activeInspection.plumeBearingDeg,
                  fireToHomeBearingDeg:
                    activeInspection.fireToHomeBearingDeg !== null
                      ? Number(activeInspection.fireToHomeBearingDeg.toFixed(1))
                      : null,
                  angleDeltaDeg:
                    activeInspection.angleDeltaDeg !== null
                      ? Number(activeInspection.angleDeltaDeg.toFixed(1))
                      : null,
                  coneHalfAngleDeg: activeInspection.coneHalfAngleDeg,
                  activeHotspotCountInWatchRadius: activeHotspotCount,
                  feedItemCount: situationFeed.length,
                  firmsCorroboration: firmsCorroboration?.status ?? null,
                },
                null,
                2
              )}
            </pre>
          </details>
        </Card>

        {/* RIGHT COLUMN: LIVE INTERACTIVE PREVIEW */}
        <div className="min-w-0 space-y-4">
          <Tabs
            value={activeTab}
            onValueChange={(v) => switchTab(v as ActiveTab)}
            className="gap-4"
          >
            {/* Preview Shell Header */}
            <div className="ember-glass rounded-2xl p-3 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-orange-500/20 border border-orange-400/40 text-orange-400 flex items-center justify-center shrink-0">
                    <Compass className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-base font-bold text-ink">ทันไฟ · ตัวอย่างทดสอบ</span>
                      <Badge className="h-auto px-2 py-0.5 text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-400/35">
                        Dev Mode
                      </Badge>
                    </div>
                    <div className="text-xs text-ink-muted truncate">
                      ใช้เอนจินคำนวณและ UI ชุดเดียวกับหน้าจริง 100%
                    </div>
                  </div>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setHomeModalOpen(true)}
                  className="min-h-[44px] h-auto max-w-[185px] px-3 py-1.5 rounded-xl bg-white/8 hover:bg-white/14 border-white/18 text-left justify-start gap-2 cursor-pointer"
                >
                  <MapPin className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-ink truncate">{devHome.nameTh}</div>
                    <div className="text-[11px] text-ink-muted leading-none mt-0.5">
                      เปลี่ยนบ้านจำลอง
                    </div>
                  </div>
                </Button>
              </div>

              <TabsList
                aria-label="แท็บทดสอบระบบ"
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
                          layoutId="dev-nav-pill"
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

            {simulateStaleLink && (
              <Alert className="p-3.5 rounded-2xl bg-caution-bg border-caution-border text-sm text-ink">
                <AlertTriangle className="w-5 h-5 text-caution" aria-hidden="true" />
                <AlertDescription className="text-ink">
                  <strong className="text-caution">
                    [จำลอง] ลิงก์นี้ถูกแชร์เมื่อ 8 ชั่วโมงก่อน
                  </strong>{" "}
                  — ทิศลมด้านล่างเป็นค่าจำลองล่าสุด กรุณาตรวจสอบประกาศ ปภ. 1784 ควบคู่ด้วย
                </AlertDescription>
              </Alert>
            )}

            {/* TAB 1: HOME AMBIENT SIMULATION */}
            <TabsContent value="home" className="space-y-4 mt-0">
              <VerdictAndCompass
                mode="home_ambient"
                homePlace={devHome}
                incidentPlace={null}
                assessment={homeAmbientAssessment}
                windLoading={false}
                windObservedAtIso={observedAtIso}
              />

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
                      <span>จุดจำลอง/ดาวเทียมรอบบ้าน (25 กม.)</span>
                    </div>
                    <div className="text-sm font-bold text-ink tabular-nums">
                      {!firmsOk ? (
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
                      <span>ฝุ่นพื้นหลังจำลอง (~45 กม.)</span>
                    </div>
                    <div className="text-sm font-bold text-ink tabular-nums">
                      {simPm25.aqOk && simPm25.pm25 !== null ? (
                        <>
                          <NumberTicker
                            value={simPm25.pm25}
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
                      ทดสอบวางข่าวไฟไหม้จาก LINE
                    </div>
                    <p className="text-sm text-ink-muted">
                      ทดสอบคัดกรองข่าวลือ เช็กทิศควันเทียบกับบ้านจำลอง และสลับคู่มือ 1-2-3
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
                    ไปหน้าตรวจข่าว LINE
                  </ShimmerButton>
                </Card>
              </GlareHover>

              <LazyPlumeMap
                homePlace={devHome}
                incidentPlace={null}
                assessment={homeAmbientAssessment}
                hotspots={effectiveHotspots}
                fireType="wildfire_open_burn"
                onUpdateHomeCoords={handleUpdateDevHomeCoords}
                firePickMode={firePickMode}
                onPickFirePoint={handlePickFirePoint}
                showHistoricalHotspots
              />
            </TabsContent>

            {/* TAB 2: SIMULATED HOTSPOT FEED */}
            <TabsContent value="feed" className="mt-0">
              <SituationFeedPanel
                items={situationFeed}
                hotspots={effectiveHotspots}
                firmsOk={firmsOk}
                firmsErrorCode={firmsOk ? undefined : "SIMULATED_API_OUTAGE"}
                firmsCachedAtIso={observedAtIso}
                firmsLoading={liveLoading}
                homePlace={devHome}
                onRefreshFirms={() => {
                  if (mergeLiveFirms) {
                    void refreshLiveFirms();
                  } else {
                    setObservedAtIso(new Date().toISOString());
                    toast.info("อัปเดตเวลาจำลองของฟีดแล้ว");
                  }
                }}
                onSelectSituationItem={(place, suggestedType, hotspot) => {
                  setIncidentPlace(place);
                  setIncidentHotspotCoords(
                    hotspot ? { lat: hotspot.lat, lng: hotspot.lng } : null
                  );
                  setIncidentFireType(suggestedType);
                  setLastExtraction(null);
                  setActiveTab("verify");
                }}
              />
            </TabsContent>

            {/* TAB 3: LINE VERIFY & PLAYBOOK SIMULATION */}
            <TabsContent value="verify" className="space-y-4 mt-0">
              <PasteVerifyPanel
                selectedPlace={incidentPlace}
                selectedFireType={incidentFireType}
                lastExtraction={lastExtraction}
                firmsCorroboration={firmsCorroboration}
                firmsLoading={liveLoading}
                onExtractComplete={(res) => {
                  setLastExtraction(res);
                  setIncidentFireType(res.fireType);
                  setIncidentHotspotCoords(null);
                  setIncidentPlace(res.matchedPlace);
                }}
                onSelectCandidatePlace={(place) => {
                  setIncidentPlace(place);
                  setIncidentHotspotCoords(null);
                  setLastExtraction((prev) =>
                    prev
                      ? {
                          ...prev,
                          matchedPlace: place,
                          needsDisambiguation: false,
                          signalCodes: prev.signalCodes.filter(
                            (code) =>
                              code !== "AMBIGUOUS_LOCATION" &&
                              code !== "MULTI_LOCATION_MENTION"
                          ),
                        }
                      : null
                  );
                }}
                onSelectIncidentPlace={(place) => {
                  setIncidentPlace(place);
                  setIncidentHotspotCoords(null);
                  setLastExtraction(null);
                }}
                onSelectFireType={(ft) => setIncidentFireType(ft)}
                onResetIncident={() => {
                  setLastExtraction(null);
                  setIncidentPlace(null);
                  setIncidentHotspotCoords(null);
                }}
              />

              {incidentPlace && (
                <>
                  <VerdictAndCompass
                    mode="incident_check"
                    homePlace={devHome}
                    incidentPlace={incidentMapPlace}
                    assessment={incidentAssessment}
                    windLoading={false}
                    windObservedAtIso={observedAtIso}
                  />

                  <PlaybookAndShare
                    fireType={incidentFireType}
                    incidentPlace={incidentPlace}
                    assessment={incidentAssessment}
                    onChangeFireType={(ft) => setIncidentFireType(ft)}
                  />

                  <LazyPlumeMap
                    homePlace={devHome}
                    incidentPlace={incidentMapPlace}
                    assessment={incidentAssessment}
                    hotspots={effectiveHotspots}
                    fireType={incidentFireType}
                    onUpdateHomeCoords={handleUpdateDevHomeCoords}
                    firePickMode={firePickMode}
                    onPickFirePoint={handlePickFirePoint}
                    showHistoricalHotspots
                  />
                </>
              )}
            </TabsContent>
          </Tabs>
        </div>
      </div>

      {homeModalOpen && (
        <HomePickerModal
          mode="modal"
          currentHome={devHome}
          onSelectHome={(place) => {
            setDevHome(place);
            setHomeModalOpen(false);
            toast.success(`เปลี่ยนบ้านจำลองเป็น ${place.nameTh} แล้ว (เฉพาะโหมด Dev)`);
          }}
          onClearHome={() => {
            setDevHome(defaultHome);
            setHomeModalOpen(false);
            toast.info("รีเซ็ตบ้านจำลองกลับเป็นเมืองสมุทรปราการ");
          }}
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
