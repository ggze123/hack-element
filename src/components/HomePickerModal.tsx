"use client";

import { Clock, Crosshair, Link2, Loader2, MapPin, Navigation, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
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
import {
  resolveShortMapsUrl,
  searchSoiPlaces,
  type SoiSearchCandidate,
} from "@/lib/clients/geocodeClient";
import { useIsDemoMode } from "@/lib/demo/DemoModeContext";
import { createExactHomePlace, findNearestPlace, getGeoIndex, resolveByCode, searchPlaces } from "@/lib/geo";
import { describeGeolocationError } from "@/lib/geo/geolocationError";
import { parseDirectLocationInput } from "@/lib/geo/parseDirectLocation";
import type { GeoPlace } from "@/lib/geo/types";
import { useTambons } from "@/lib/geo/useTambons";
import {
  clearRecentPlaces,
  readRecentPlaces,
  rememberRecentPlace,
  splitForHighlight,
} from "@/lib/storage/recentPlaces";

function Highlighted({ text, query }: { text: string; query: string }) {
  return (
    <>
      {splitForHighlight(text, query).map((part, i) =>
        part.match ? (
          <mark key={i} className="bg-transparent text-primary font-bold">
            {part.text}
          </mark>
        ) : (
          <span key={i}>{part.text}</span>
        )
      )}
    </>
  );
}

function PlaceRowText({ place, query }: { place: GeoPlace; query: string }) {
  const isZipQuery = /^\d{3,5}$/.test(query.trim());
  const isBangkok = place.provinceCode === "10";
  const prefix =
    place.level === "alias"
      ? ""
      : place.level === "tambon"
        ? isBangkok ? "แขวง" : "ต."
        : isBangkok ? "เขต" : "อ.";
  const parent = place.level === "amphoe" ? null : resolveByCode(place.amphoeCode);
  const parentLabel = parent ? `${isBangkok ? "เขต" : "อ."}${parent.nameTh}` : null;
  return (
    <div className="min-w-0 flex-1">
      <div className="text-[0.95rem] font-semibold text-ink truncate">
        {prefix}
        <Highlighted text={place.nameTh} query={isZipQuery ? "" : query} />
      </div>
      <div className="text-xs text-ink-muted tabular-nums truncate">
        {parentLabel ? `${place.level === "alias" ? "ย่านใน " : ""}${parentLabel} · ` : ""}
        {isBangkok ? "" : "จ."}
        {place.provinceTh} · <Highlighted text={place.zip} query={isZipQuery ? query : ""} />
      </div>
    </div>
  );
}

interface HomePickerModalProps {
  mode: "inline" | "modal" | "compact_banner";
  open?: boolean;
  currentHome: GeoPlace | null;
  onSelectHome: (place: GeoPlace) => void;
  onClearHome?: () => void;
  onClose?: () => void;
  onOpenMapPin?: () => void;
}

const STARTER_CODES = ["1103", "alias:map_ta_phut", "5007", "1047"] as const;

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

const STREET_HINT_REGEX =
  /(?:ซอย|ซ\.|ถนน|ถ\.|หมู่บ้าน|ม\.|คอนโด|แยก|ตลาด|วัด|รพ\.|โรงพยาบาล|โรงเรียน|soi|rd|road|\d)/i;

export function HomePickerModal({
  mode,
  open = true,
  currentHome,
  onSelectHome,
  onClearHome,
  onClose,
  onOpenMapPin,
}: HomePickerModalProps) {
  const geo = useMemo(() => getGeoIndex(), []);
  const isDemo = useIsDemoMode();
  const isMobile = useIsMobileViewport();
  const [query, setQuery] = useState("");
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [recentPlaces, setRecentPlaces] = useState<GeoPlace[]>([]);
  const [soiResults, setSoiResults] = useState<readonly SoiSearchCandidate[]>([]);
  const [soiLoading, setSoiLoading] = useState(false);
  const [soiError, setSoiError] = useState<string | null>(null);
  const [shortUrlBusy, setShortUrlBusy] = useState(false);
  const [manualSoiNonce, setManualSoiNonce] = useState(0);
  const tambons = useTambons(open);

  const mountedRef = useRef(true);
  const openRef = useRef(open);
  openRef.current = open;
  const gpsReqSeqRef = useRef(0);
  const shortUrlAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    const gpsSeqRef = gpsReqSeqRef;
    return () => {
      mountedRef.current = false;
      gpsSeqRef.current += 1;
      shortUrlAbortRef.current?.abort();
      shortUrlAbortRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!open) {
      gpsReqSeqRef.current += 1;
      shortUrlAbortRef.current?.abort();
      shortUrlAbortRef.current = null;
      setQuery("");
      setGpsBusy(false);
      setGpsStatus(null);
      setSoiResults([]);
      setSoiLoading(false);
      setSoiError(null);
      setShortUrlBusy(false);
      setManualSoiNonce(0);
    } else {
      setGpsStatus(null);
      // Re-read once subdistricts arrive so a recently picked ตำบล shows up too.
      setRecentPlaces(isDemo ? [] : readRecentPlaces(geo));
    }
  }, [open, geo, tambons, isDemo]);

  const selectPlace = (place: GeoPlace) => {
    gpsReqSeqRef.current += 1;
    shortUrlAbortRef.current?.abort();
    shortUrlAbortRef.current = null;
    if (!isDemo) {
      rememberRecentPlace(place.code);
    }
    onSelectHome(place);
  };

  const selectCoordinates = (
    lat: number,
    lng: number,
    coordSource: "geocode" | "pin",
    detailAddressTh: string | null = null
  ) => {
    const nearest = findNearestPlace(lat, lng, 50, geo, tambons);
    if (!nearest) {
      setGpsStatus("ตำแหน่งนี้อยู่นอกประเทศไทย ลองพิมพ์ชื่อซอย ตำบล หรืออำเภอแทน");
      return;
    }
    const exactHome =
      createExactHomePlace(nearest, lat, lng, coordSource, null, detailAddressTh) ?? nearest;
    selectPlace(exactHome);
  };

  const starterPlaces = useMemo(
    () =>
      STARTER_CODES.map((code) => resolveByCode(code, geo)).filter(
        (p): p is GeoPlace => p !== null
      ),
    [geo]
  );

  const trimmedQuery = query.trim();
  const directParsed = useMemo(() => parseDirectLocationInput(trimmedQuery), [trimmedQuery]);
  const isZipQuery = /^\d{3,5}$/.test(trimmedQuery);

  const results = useMemo(() => {
    if (!trimmedQuery || directParsed !== null) return [];
    return searchPlaces(trimmedQuery, 8, geo, tambons);
  }, [trimmedQuery, directParsed, geo, tambons]);

  const shouldAutoSearchSoi =
    trimmedQuery.length >= 3 &&
    directParsed === null &&
    !isZipQuery &&
    (results.length === 0 || STREET_HINT_REGEX.test(trimmedQuery));

  const canOfferManualSoiSearch =
    trimmedQuery.length >= 3 &&
    directParsed === null &&
    !isZipQuery &&
    !shouldAutoSearchSoi &&
    manualSoiNonce === 0;

  const nearLat = currentHome ? Math.round(currentHome.lat * 10) / 10 : null;
  const nearLng = currentHome ? Math.round(currentHome.lng * 10) / 10 : null;

  useEffect(() => {
    const shouldRun = shouldAutoSearchSoi || (manualSoiNonce > 0 && trimmedQuery.length >= 3 && directParsed === null && !isZipQuery);
    if (!open || !shouldRun) {
      setSoiResults([]);
      setSoiLoading(false);
      setSoiError(null);
      return;
    }

    const controller = new AbortController();
    const delayMs = manualSoiNonce > 0 ? 0 : 600;
    setSoiLoading(true);
    setSoiError(null);

    const near = nearLat !== null && nearLng !== null ? { lat: nearLat, lng: nearLng } : undefined;
    const timer = setTimeout(() => {
      void searchSoiPlaces(trimmedQuery, controller.signal, near)
        .then((res) => {
          if (controller.signal.aborted) return;
          setSoiResults(res.results);
          setSoiError(
            !res.ok && res.results.length === 0
              ? "ระบบค้นหาชื่อซอยชั่วคราวไม่ว่าง ใช้ตำบล/อำเภอหรือปักหมุดบนแผนที่แทนได้"
              : null
          );
          setSoiLoading(false);
        })
        .catch((err: unknown) => {
          if (err instanceof Error && err.name === "AbortError") return;
          setSoiResults([]);
          setSoiError("ค้นหาชื่อซอยไม่สำเร็จ ลองเลือกตำบลหรือปักหมุดบนแผนที่");
          setSoiLoading(false);
        });
    }, delayMs);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, trimmedQuery, directParsed, isZipQuery, shouldAutoSearchSoi, manualSoiNonce, nearLat, nearLng]);

  const handleResolveShortUrl = async () => {
    if (directParsed?.kind !== "short_maps_url" || shortUrlBusy) return;
    shortUrlAbortRef.current?.abort();
    const controller = new AbortController();
    shortUrlAbortRef.current = controller;
    setShortUrlBusy(true);
    setSoiError(null);
    const resolved = await resolveShortMapsUrl(directParsed.url, controller.signal);
    if (controller.signal.aborted || !mountedRef.current || !openRef.current) return;
    shortUrlAbortRef.current = null;
    setShortUrlBusy(false);
    if (resolved.ok && typeof resolved.lat === "number" && typeof resolved.lng === "number") {
      selectCoordinates(resolved.lat, resolved.lng, "geocode", null);
      return;
    }
    setSoiError(
      resolved.errorCode === "OUT_OF_THAILAND"
        ? "พิกัดในลิงก์นี้อยู่นอกประเทศไทย"
        : "แกะพิกัดจากลิงก์ย่อไม่สำเร็จ ลองก๊อปปี้ตัวเลขพิกัดจาก Google Maps หรือปักหมุดเองแทน"
    );
  };

  const handleUseGps = () => {
    setGpsStatus(null);
    if (typeof window !== "undefined" && !window.isSecureContext) {
      setGpsStatus(describeGeolocationError({ isSecureContext: false }));
      return;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsStatus("เครื่องนี้หาตำแหน่งไม่ได้ พิมพ์ชื่อซอย ตำบล อำเภอ หรือรหัสไปรษณีย์แทนได้เลย");
      return;
    }

    const seq = ++gpsReqSeqRef.current;
    setGpsBusy(true);

    const onSuccess = (pos: GeolocationPosition) => {
      if (!mountedRef.current || !openRef.current || seq !== gpsReqSeqRef.current) return;
      setGpsBusy(false);
      const nearest = findNearestPlace(pos.coords.latitude, pos.coords.longitude, 50, geo, tambons);
      if (!nearest) {
        setGpsStatus("ตำแหน่งของคุณอยู่นอกประเทศไทย พิมพ์ชื่อตำบลหรืออำเภอด้านล่างแทนได้เลย");
        return;
      }
      const exactHome =
        createExactHomePlace(
          nearest,
          pos.coords.latitude,
          pos.coords.longitude,
          "gps",
          pos.coords.accuracy
        ) ?? nearest;
      selectPlace(exactHome);
    };

    const reportError = (err: GeolocationPositionError) => {
      if (!mountedRef.current || !openRef.current || seq !== gpsReqSeqRef.current) return;
      setGpsBusy(false);
      setGpsStatus(
        describeGeolocationError({
          code: err.code,
          isSecureContext: typeof window !== "undefined" ? window.isSecureContext : true,
          userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "",
          maxTouchPoints: typeof navigator !== "undefined" ? navigator.maxTouchPoints ?? 0 : 0,
        })
      );
    };

    // Call getCurrentPosition synchronously inside click handler to preserve iOS/iPadOS user gesture.
    navigator.geolocation.getCurrentPosition(
      onSuccess,
      (err) => {
        if (!mountedRef.current || !openRef.current || seq !== gpsReqSeqRef.current) return;
        if (err.code === 2 || err.code === 3) {
          navigator.geolocation.getCurrentPosition(
            onSuccess,
            reportError,
            { enableHighAccuracy: false, timeout: 10000, maximumAge: 0 }
          );
          return;
        }
        reportError(err);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const directCoordsNearest = useMemo(
    () =>
      directParsed?.kind === "coords"
        ? findNearestPlace(directParsed.lat, directParsed.lng, 50, geo, tambons)
        : null,
    [directParsed, geo, tambons]
  );

  const handleQueryChange = (next: string) => {
    shortUrlAbortRef.current?.abort();
    shortUrlAbortRef.current = null;
    setShortUrlBusy(false);
    setQuery(next);
    setManualSoiNonce(0);
  };

  const modalTitle =
    mode === "compact_banner"
      ? "บ้านของคุณอยู่ที่ไหน"
      : "บ้านของคุณอยู่ที่ไหน";

  const showEmptyMessage =
    trimmedQuery.length > 0 &&
    directParsed === null &&
    results.length === 0 &&
    soiResults.length === 0 &&
    !soiLoading &&
    !soiError &&
    !canOfferManualSoiSearch;

  const pickerControls = (
    <div className="min-w-0 space-y-4">
      <div className="min-w-0 space-y-2.5">
        <div className="grid gap-2">
          <Button
            type="button"
            onClick={handleUseGps}
            disabled={gpsBusy}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-sm gap-2 cursor-pointer"
          >
            <Crosshair className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{gpsBusy ? "กำลังหาตำแหน่งของคุณ..." : "ใช้ตำแหน่งที่ฉันอยู่ตอนนี้"}</span>
          </Button>

          {onOpenMapPin && (
            <Button
              type="button"
              variant="outline"
              onClick={onOpenMapPin}
              className="w-full min-h-[44px] px-4 py-2 rounded-xl border-border bg-ground hover:bg-muted text-ink font-semibold text-sm gap-2 cursor-pointer"
            >
              <MapPin className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
              <span>ปักหมุดหน้าบ้านบนแผนที่</span>
            </Button>
          )}
        </div>

        {gpsStatus && (
          <Alert className="rounded-xl bg-caution-bg border-caution-border text-caution">
            <AlertDescription className="text-sm text-caution">{gpsStatus}</AlertDescription>
          </Alert>
        )}

        {mode === "modal" ? (
          <div className="min-w-0 space-y-1.5">
            <div className="flex items-end justify-between gap-2">
              <label htmlFor="home-place-command" className="block text-sm font-semibold text-ink">
                หรือพิมพ์ซอย ถนน ตำบล รหัสไปรษณีย์ หรือวางพิกัด
              </label>
              {trimmedQuery.length === 0 && recentPlaces.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (!isDemo) clearRecentPlaces();
                    setRecentPlaces([]);
                  }}
                  className="min-h-[36px] px-2 text-xs font-semibold text-ink-muted hover:text-ink underline underline-offset-4 cursor-pointer"
                >
                  ล้างที่ค้นล่าสุด
                </button>
              )}
            </div>
            <Command shouldFilter={false} className="w-full min-w-0 overflow-hidden text-ink rounded-2xl border border-border bg-surface [&:not(:has([cmdk-list]))_[data-slot=command-input-wrapper]]:border-b-0">
              <CommandInput
                id="home-place-command"
                value={query}
                onValueChange={handleQueryChange}
                showClear={query.length > 0}
                onClear={() => handleQueryChange("")}
                placeholder="เช่น ซอยลาดพร้าว 101, สุเทพ, 10540 หรือวางลิงก์ Maps"
                className="text-base"
              />
              {trimmedQuery.length > 0 ? (
                <CommandList className="max-h-72">
                  {directParsed?.kind === "coords" && (
                    <CommandGroup heading="พิกัดที่วาง (ไม่เสียโควตา)" className="p-1.5">
                      <CommandItem
                        value={`direct-${directParsed.lat}-${directParsed.lng}`}
                        onSelect={() => selectCoordinates(directParsed.lat, directParsed.lng, "geocode", null)}
                        className="min-h-[52px] w-full min-w-0 px-3 py-2 flex items-center gap-3 rounded-xl text-ink data-selected:bg-muted cursor-pointer"
                      >
                        <Navigation className="w-4 h-4 shrink-0 text-primary" aria-hidden="true" />
                        <div className="min-w-0 flex-1">
                          <div className="text-[0.95rem] font-semibold text-ink truncate">
                            ใช้พิกัดจาก{directParsed.sourceLabelTh}
                          </div>
                          <div className="text-xs text-ink-muted tabular-nums truncate">
                            {directCoordsNearest ? `ใกล้ ${directCoordsNearest.fullLabelTh} · ` : ""}
                            {directParsed.lat.toFixed(4)}, {directParsed.lng.toFixed(4)}
                          </div>
                        </div>
                        <Badge className="shrink-0 h-auto px-2.5 py-1 text-xs font-semibold border-transparent bg-primary text-primary-foreground">
                          เลือกจุดนี้
                        </Badge>
                      </CommandItem>
                    </CommandGroup>
                  )}

                  {directParsed?.kind === "short_maps_url" && (
                    <div className="p-2">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={shortUrlBusy}
                        onClick={() => void handleResolveShortUrl()}
                        className="w-full min-h-[46px] px-3 py-2 rounded-xl border-primary/40 bg-ground hover:bg-muted text-sm font-semibold text-ink gap-2 cursor-pointer"
                      >
                        {shortUrlBusy ? (
                          <Loader2 className="w-4 h-4 animate-spin text-primary shrink-0" aria-hidden="true" />
                        ) : (
                          <Link2 className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                        )}
                        <span>
                          {shortUrlBusy ? "กำลังแกะพิกัดจากลิงก์..." : "แกะพิกัดจากลิงก์ Google Maps นี้"}
                        </span>
                      </Button>
                    </div>
                  )}

                  {directParsed?.kind === "out_of_thailand" && (
                    <div className="px-4 py-3 text-sm text-caution">
                      พิกัดนี้อยู่นอกประเทศไทย กรุณาเลือกพื้นที่ภายในประเทศไทย
                    </div>
                  )}

                  {results.length > 0 && (
                    <CommandGroup heading="ตำบล / อำเภอ (ออฟไลน์)" className="p-1.5">
                      {results.map((place) => {
                        const isSelected = currentHome?.code === place.code && !currentHome.detailAddressTh;
                        return (
                          <CommandItem
                            key={place.code}
                            value={`${place.code}-${place.fullLabelTh}`}
                            onSelect={() => selectPlace(place)}
                            className="min-h-[52px] w-full min-w-0 px-3 py-2 flex items-center justify-between gap-3 rounded-xl text-ink data-selected:bg-muted cursor-pointer"
                          >
                            <PlaceRowText place={place} query={query} />
                            {isSelected && (
                              <Badge className="shrink-0 h-auto px-2.5 py-1 text-xs font-semibold border-transparent bg-primary text-primary-foreground">
                                กำลังใช้
                              </Badge>
                            )}
                          </CommandItem>
                        );
                      })}
                    </CommandGroup>
                  )}

                  {soiLoading && (
                    <div className="px-4 py-3 flex items-center gap-2 text-sm text-ink-muted">
                      <Loader2 className="w-4 h-4 animate-spin text-primary shrink-0" aria-hidden="true" />
                      <span>กำลังค้นหาซอย / ถนน / สถานที่...</span>
                    </div>
                  )}

                  {!soiLoading && soiResults.length > 0 && (
                    <CommandGroup heading="ซอย / ถนน / สถานที่" className="p-1.5">
                      {soiResults.map((item) => (
                        <CommandItem
                          key={item.id}
                          value={`soi-${item.id}-${item.labelTh}`}
                          onSelect={() => selectCoordinates(item.lat, item.lng, "geocode", item.labelTh)}
                          className="min-h-[52px] w-full min-w-0 px-3 py-2 flex items-center gap-3 rounded-xl text-ink data-selected:bg-muted cursor-pointer"
                        >
                          <MapPin className="w-4 h-4 shrink-0 text-primary" aria-hidden="true" />
                          <div className="min-w-0 flex-1">
                            <div className="text-[0.95rem] font-semibold text-ink truncate">
                              {item.labelTh}
                            </div>
                            <div className="text-xs text-ink-muted truncate">
                              {item.sublabelTh || `${item.lat.toFixed(4)}, ${item.lng.toFixed(4)}`}
                            </div>
                          </div>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  )}

                  {!soiLoading && soiError && (
                    <div className="px-4 py-2.5 text-xs text-caution">{soiError}</div>
                  )}

                  {canOfferManualSoiSearch && (
                    <div className="p-2 border-t border-border">
                      <button
                        type="button"
                        onClick={() => setManualSoiNonce((n) => n + 1)}
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl text-sm font-semibold text-primary hover:bg-muted inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>ค้นหาซอย / ถนนชื่อ &ldquo;{trimmedQuery}&rdquo; เพิ่มเติม</span>
                      </button>
                    </div>
                  )}

                  {showEmptyMessage && (
                    <div className="px-4 py-3 text-sm text-ink-muted text-left">
                      ไม่เจอชื่อนี้ ลองพิมพ์ชื่อซอย ถนน ตำบล รหัสไปรษณีย์ 5 หลัก หรือวางพิกัดจาก Google Maps
                    </div>
                  )}
                </CommandList>
              ) : (
                recentPlaces.length > 0 && (
                  <CommandList className="max-h-64">
                    <CommandGroup heading="ค้นล่าสุด" className="p-1.5">
                      {recentPlaces.map((place) => (
                        <CommandItem
                          key={place.code}
                          value={`recent-${place.code}`}
                          onSelect={() => selectPlace(place)}
                          className="min-h-[52px] w-full min-w-0 px-3 py-2 flex items-center gap-3 rounded-xl text-ink data-selected:bg-muted cursor-pointer"
                        >
                          <Clock className="w-4 h-4 shrink-0 text-ink-muted" aria-hidden="true" />
                          <PlaceRowText place={place} query="" />
                          {currentHome?.code === place.code && !currentHome.detailAddressTh && (
                            <Badge className="shrink-0 h-auto px-2.5 py-1 text-xs font-semibold border-transparent bg-primary text-primary-foreground">
                              กำลังใช้
                            </Badge>
                          )}
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                )
              )}
            </Command>
          </div>
        ) : (
          <div className="relative min-w-0">
            <label htmlFor="home-place-search" className="block text-sm font-semibold text-ink mb-1.5">
              หรือพิมพ์ซอย ถนน ตำบล รหัสไปรษณีย์ หรือวางพิกัด
            </label>
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-ink-muted absolute left-3.5 pointer-events-none" aria-hidden="true" />
              <input
                id="home-place-search"
                type="text"
                value={query}
                onChange={(e) => handleQueryChange(e.target.value)}
                autoComplete="off"
                placeholder="เช่น ซอยลาดพร้าว 101, สุเทพ, 10540 หรือวางลิงก์ Maps"
                className="w-full min-h-[46px] pl-10 pr-10 py-2.5 rounded-xl bg-surface border border-border text-base text-ink placeholder:text-ink-muted outline-none! focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => handleQueryChange("")}
                  aria-label="ล้างคำค้นหา"
                  className="absolute right-1.5 min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-ink-muted hover:text-ink cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>

            {trimmedQuery.length > 0 && (
              <div className="mt-2 rounded-xl border border-border bg-surface overflow-hidden divide-y divide-border">
                {directParsed?.kind === "coords" && (
                  <button
                    type="button"
                    onClick={() => selectCoordinates(directParsed.lat, directParsed.lng, "geocode", null)}
                    className="w-full min-h-[52px] px-4 py-2.5 text-left flex items-center justify-between gap-3 hover:bg-muted cursor-pointer transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-ink truncate">
                        ใช้พิกัดจาก{directParsed.sourceLabelTh}
                      </div>
                      <div className="text-xs text-ink-muted tabular-nums truncate">
                        {directCoordsNearest ? `ใกล้ ${directCoordsNearest.fullLabelTh} · ` : ""}
                        {directParsed.lat.toFixed(4)}, {directParsed.lng.toFixed(4)}
                      </div>
                    </div>
                    <Badge className="shrink-0 h-auto px-2.5 py-1 text-xs font-semibold border-transparent bg-primary text-primary-foreground">
                      เลือกจุดนี้
                    </Badge>
                  </button>
                )}

                {directParsed?.kind === "short_maps_url" && (
                  <div className="p-2.5">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={shortUrlBusy}
                      onClick={() => void handleResolveShortUrl()}
                      className="w-full min-h-[44px] rounded-xl border-primary/40 bg-ground hover:bg-muted text-sm font-semibold text-ink gap-2 cursor-pointer"
                    >
                      {shortUrlBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin text-primary shrink-0" aria-hidden="true" />
                      ) : (
                        <Link2 className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                      )}
                      <span>
                        {shortUrlBusy ? "กำลังแกะพิกัดจากลิงก์..." : "แกะพิกัดจากลิงก์ Google Maps นี้"}
                      </span>
                    </Button>
                  </div>
                )}

                {directParsed?.kind === "out_of_thailand" && (
                  <div className="px-4 py-3 text-sm text-caution">
                    พิกัดนี้อยู่นอกประเทศไทย กรุณาเลือกพื้นที่ภายในประเทศไทย
                  </div>
                )}

                {results.length > 0 && (
                  <ul className="divide-y divide-border" aria-label="ผลค้นหาพื้นที่ออฟไลน์">
                    {results.map((place) => {
                      const isSelected = currentHome?.code === place.code && !currentHome.detailAddressTh;
                      return (
                        <li key={place.code}>
                          <button
                            type="button"
                            onClick={() => selectPlace(place)}
                            className="w-full min-h-[48px] px-4 py-2.5 text-left flex items-center justify-between gap-3 hover:bg-muted cursor-pointer transition-colors"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-semibold text-ink truncate">
                                {place.fullLabelTh}
                              </div>
                              <div className="text-xs text-ink-muted tabular-nums">
                                รหัสไปรษณีย์ {place.zip} ·{" "}
                                {place.level === "alias"
                                  ? "ย่านในอำเภอ"
                                  : place.level === "tambon"
                                    ? place.provinceCode === "10" ? "กลางแขวง" : "กลางตำบล"
                                    : "กลางอำเภอ"}
                              </div>
                            </div>
                            <Badge
                              className={`shrink-0 h-auto px-2.5 py-1 text-xs font-semibold border-transparent ${
                                isSelected
                                  ? "bg-primary text-primary-foreground"
                                  : "bg-muted text-ink"
                              }`}
                            >
                              {isSelected ? "กำลังใช้" : "เลือก"}
                            </Badge>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {soiLoading && (
                  <div className="px-4 py-3 flex items-center gap-2 text-sm text-ink-muted">
                    <Loader2 className="w-4 h-4 animate-spin text-primary shrink-0" aria-hidden="true" />
                    <span>กำลังค้นหาซอย / ถนน / สถานที่...</span>
                  </div>
                )}

                {!soiLoading && soiResults.length > 0 && (
                  <ul className="divide-y divide-border" aria-label="ผลค้นหาระดับซอยและถนน">
                    {soiResults.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => selectCoordinates(item.lat, item.lng, "geocode", item.labelTh)}
                          className="w-full min-h-[48px] px-4 py-2.5 text-left flex items-center justify-between gap-3 hover:bg-muted cursor-pointer transition-colors"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-semibold text-ink truncate">
                              {item.labelTh}
                            </div>
                            <div className="text-xs text-ink-muted truncate">
                              {item.sublabelTh || `${item.lat.toFixed(4)}, ${item.lng.toFixed(4)}`}
                            </div>
                          </div>
                          <Badge className="shrink-0 h-auto px-2.5 py-1 text-xs font-semibold border-transparent bg-muted text-ink">
                            เลือกซอยนี้
                          </Badge>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                {!soiLoading && soiError && (
                  <div className="px-4 py-2.5 text-xs text-caution">{soiError}</div>
                )}

                {canOfferManualSoiSearch && (
                  <button
                    type="button"
                    onClick={() => setManualSoiNonce((n) => n + 1)}
                    className="w-full min-h-[44px] px-4 py-2 text-sm font-semibold text-primary hover:bg-muted inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>ค้นหาซอย / ถนนชื่อ &ldquo;{trimmedQuery}&rdquo; เพิ่มเติม</span>
                  </button>
                )}

                {showEmptyMessage && (
                  <div className="px-4 py-3 text-sm text-ink-muted">
                    ไม่เจอชื่อนี้ ลองพิมพ์ชื่อซอย ถนน ตำบล รหัสไปรษณีย์ 5 หลัก หรือวางพิกัดจาก Google Maps
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Quick-Pick Popular Zones */}
      <div className="min-w-0 space-y-2">
        <div className="text-xs font-semibold text-ink-muted">พื้นที่ที่คนเลือกบ่อย (แตะเพื่อเลือกได้เลย)</div>
        <div className="flex flex-wrap gap-2">
          {starterPlaces.map((place) => (
            <Button
              key={place.code}
              type="button"
              variant="outline"
              onClick={() => selectPlace(place)}
              className="min-h-[44px] h-auto max-w-full px-3 py-2 rounded-xl border-border bg-ground hover:bg-muted text-sm font-medium text-ink gap-1.5 cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
              <span className="truncate">{place.nameTh}</span>
            </Button>
          ))}
        </div>
      </div>

      {mode === "modal" && currentHome && onClearHome && (
        <div className="pt-3 border-t border-border flex justify-end">
          <Button
            type="button"
            variant="ghost"
            onClick={onClearHome}
            className="min-h-[44px] h-auto px-3 py-2 rounded-xl text-xs font-semibold text-ink-muted hover:text-danger hover:bg-danger-bg cursor-pointer"
          >
            ลบบ้านที่บันทึกไว้ในเครื่องนี้
          </Button>
        </div>
      )}
    </div>
  );

  if (mode === "modal") {
    if (isMobile) {
      return (
        <Drawer
          open={open}
          repositionInputs={false}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) onClose?.();
          }}
        >
          <DrawerContent className="bg-surface border-t border-border text-ink max-h-[88dvh] overflow-hidden *:min-w-0">
            <DrawerHeader className="shrink-0 px-4 pt-3 pb-2 flex-row items-start justify-between gap-3 text-left! min-w-0">
              <div className="min-w-0 flex-1 space-y-1">
                <DrawerTitle className="text-lg font-bold text-ink">{modalTitle}</DrawerTitle>
                <DrawerDescription className="text-sm text-ink-muted leading-relaxed">
                  ไม่ต้องสมัคร ที่อยู่บ้านเก็บไว้ในเครื่องนี้เท่านั้น ไม่ส่งไปที่อื่น
                </DrawerDescription>
              </div>
              {onClose && (
                <DrawerClose asChild>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onClose}
                    aria-label="ปิดหน้าเลือกบ้าน"
                    className="min-h-[44px] min-w-[44px] shrink-0 rounded-xl border-border bg-surface text-ink hover:bg-muted cursor-pointer"
                  >
                    <X className="w-5 h-5" aria-hidden="true" />
                  </Button>
                </DrawerClose>
              )}
            </DrawerHeader>
            <div className="min-w-0 min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-1 *:min-w-0">
              {pickerControls}
            </div>
          </DrawerContent>
        </Drawer>
      );
    }

    return (
      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) onClose?.();
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="w-[calc(100vw-1.5rem)] max-w-lg sm:max-w-lg min-w-0 overflow-x-hidden bg-surface border-border text-ink max-h-[88dvh] overflow-y-auto p-4 sm:p-5 rounded-2xl *:min-w-0"
        >
          <DialogHeader className="flex-row items-start justify-between gap-3 text-left min-w-0">
            <div className="min-w-0 flex-1 space-y-1">
              <DialogTitle className="text-lg font-bold text-ink">{modalTitle}</DialogTitle>
              <DialogDescription className="text-sm text-ink-muted leading-relaxed">
                ไม่ต้องสมัคร ที่อยู่บ้านเก็บไว้ในเครื่องนี้เท่านั้น ไม่ส่งไปที่อื่น
              </DialogDescription>
            </div>
            {onClose && (
              <DialogClose asChild>
                <Button
                  type="button"
                  variant="outline"
                  onClick={onClose}
                  aria-label="ปิดหน้าเลือกบ้าน"
                  className="min-h-[44px] min-w-[44px] shrink-0 rounded-xl border-border bg-surface text-ink hover:bg-muted cursor-pointer"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </Button>
              </DialogClose>
            )}
          </DialogHeader>
          {pickerControls}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Card className="bg-surface border border-border rounded-2xl p-4 sm:p-5 gap-4 ring-0">
      <div>
        <h2 className="text-lg font-bold text-ink">{modalTitle}</h2>
        <p className="mt-1 text-sm text-ink-muted leading-relaxed">
          ไม่ต้องสมัคร ที่อยู่บ้านเก็บไว้ในเครื่องนี้เท่านั้น ไม่ส่งไปที่อื่น
        </p>
      </div>
      {pickerControls}
    </Card>
  );
}
