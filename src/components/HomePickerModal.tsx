"use client";

import { Crosshair, MapPin, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Command,
  CommandEmpty,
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
import { createExactHomePlace, findNearestPlace, getGeoIndex, resolveByCode, searchPlaces } from "@/lib/geo";
import type { GeoPlace } from "@/lib/geo/types";

interface HomePickerModalProps {
  mode: "inline" | "modal" | "compact_banner";
  open?: boolean;
  currentHome: GeoPlace | null;
  onSelectHome: (place: GeoPlace) => void;
  onClearHome?: () => void;
  onClose?: () => void;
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

export function HomePickerModal({
  mode,
  open = true,
  currentHome,
  onSelectHome,
  onClearHome,
  onClose,
}: HomePickerModalProps) {
  const geo = useMemo(() => getGeoIndex(), []);
  const isMobile = useIsMobileViewport();
  const [query, setQuery] = useState("");
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [gpsBusy, setGpsBusy] = useState(false);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setGpsStatus(null);
    }
  }, [open]);

  const starterPlaces = useMemo(
    () =>
      STARTER_CODES.map((code) => resolveByCode(code, geo)).filter(
        (p): p is GeoPlace => p !== null
      ),
    [geo]
  );

  const results = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) return [];
    return searchPlaces(trimmed, 8, geo);
  }, [query, geo]);

  const handleUseGps = () => {
    setGpsStatus(null);
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsStatus("อุปกรณ์นี้ไม่รองรับ GPS — กรุณาพิมพ์ชื่ออำเภอหรือรหัสไปรษณีย์แทน");
      return;
    }

    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsBusy(false);
        const nearest = findNearestPlace(pos.coords.latitude, pos.coords.longitude, 50, geo);
        if (!nearest) {
          setGpsStatus("พิกัดอยู่นอกพื้นที่ให้บริการในประเทศไทย — กรุณาเลือกอำเภอด้วยตนเอง");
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
        onSelectHome(exactHome);
      },
      () => {
        setGpsBusy(false);
        setGpsStatus("ไม่ได้รับอนุญาตให้เข้าถึงตำแหน่ง — กรุณาพิมพ์ชื่ออำเภอหรือรหัสไปรษณีย์ด้านล่าง");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
    );
  };

  const modalTitle =
    mode === "compact_banner"
      ? "ตั้งค่าพื้นที่บ้านของคุณเพื่อเทียบทิศลม"
      : "เลือกพื้นที่บ้านหรือจุดที่ต้องการเฝ้าระวัง";

  const pickerControls = (
    <div className="min-w-0 space-y-4">
      <div className="min-w-0 space-y-2.5">
        <Button
          type="button"
          onClick={handleUseGps}
          disabled={gpsBusy}
          className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-primary hover:bg-[#9A3412] text-white font-semibold text-sm gap-2 cursor-pointer"
        >
          <Crosshair className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{gpsBusy ? "กำลังหาอำเภอใกล้พิกัด..." : "ใช้ตำแหน่ง GPS ตอนนี้ (หาอำเภออัตโนมัติ)"}</span>
        </Button>

        {gpsStatus && (
          <Alert className="rounded-xl bg-caution-bg border-caution-border text-caution">
            <AlertDescription className="text-sm text-caution">{gpsStatus}</AlertDescription>
          </Alert>
        )}

        {mode === "modal" ? (
          <div className="min-w-0 space-y-1.5">
            <label htmlFor="home-place-command" className="block text-sm font-semibold text-ink">
              หรือพิมพ์ชื่ออำเภอ / เขต กทม. / โซนนิคม / รหัสไปรษณีย์ 5 หลัก
            </label>
            <Command shouldFilter={false} className="w-full min-w-0 text-ink">
              <CommandInput
                id="home-place-command"
                value={query}
                onValueChange={setQuery}
                showClear={query.length > 0}
                onClear={() => setQuery("")}
                placeholder="เช่น บางพลี, มาบตาพุด, แม่ริม หรือ 10540"
              />
              {query.trim().length > 0 && (
                <CommandList className="max-h-60">
                  <CommandEmpty className="px-4 py-3 text-sm text-ink-muted text-left">
                    ไม่พบพื้นที่ที่ตรงกับคำค้น ลองพิมพ์เฉพาะชื่ออำเภอหรือรหัสไปรษณีย์ 5 หลัก
                  </CommandEmpty>
                  {results.length > 0 && (
                    <CommandGroup className="p-1.5 space-y-1">
                      {results.map((place) => {
                        const isSelected = currentHome?.code === place.code;
                        return (
                          <CommandItem
                            key={place.code}
                            value={`${place.code}-${place.fullLabelTh}`}
                            onSelect={() => onSelectHome(place)}
                            className="min-h-[48px] w-full min-w-0 px-3 py-2.5 flex items-center justify-between gap-3 rounded-lg text-ink data-selected:bg-muted cursor-pointer"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-semibold text-ink truncate">
                                {place.fullLabelTh}
                              </div>
                              <div className="text-xs text-ink-muted tabular-nums">
                                รหัสไปรษณีย์ {place.zip} ·{" "}
                                {place.level === "alias" ? "จุดพื้นที่เฉพาะ" : "จุดกลางอำเภอ"}
                              </div>
                            </div>
                            <Badge
                              className={`shrink-0 h-auto px-2.5 py-1 text-xs font-semibold border-transparent ${
                                isSelected
                                  ? "bg-primary text-white"
                                  : "bg-muted text-ink"
                              }`}
                            >
                              {isSelected ? "กำลังใช้" : "เลือก"}
                            </Badge>
                          </CommandItem>
                        );
                      })}
                    </CommandGroup>
                  )}
                </CommandList>
              )}
            </Command>
          </div>
        ) : (
          <div className="relative min-w-0">
            <label htmlFor="home-place-search" className="block text-sm font-semibold text-ink mb-1.5">
              หรือพิมพ์ชื่ออำเภอ / เขต กทม. / โซนนิคม / รหัสไปรษณีย์ 5 หลัก
            </label>
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-ink-muted absolute left-3.5 pointer-events-none" aria-hidden="true" />
              <input
                id="home-place-search"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoComplete="off"
                placeholder="เช่น บางพลี, มาบตาพุด, แม่ริม หรือ 10540"
                className="w-full min-h-[46px] pl-10 pr-10 py-2.5 rounded-xl bg-white border border-border text-base text-ink placeholder:text-ink-muted outline-none! focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="ล้างคำค้นหา"
                  className="absolute right-1.5 min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-ink-muted hover:text-ink cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>

            {query.trim().length > 0 && (
              <div className="mt-2 rounded-xl border border-border bg-white overflow-hidden">
                {results.length === 0 ? (
                  <div className="px-4 py-3 text-sm text-ink-muted">
                    ไม่พบพื้นที่ที่ตรงกับคำค้น ลองพิมพ์เฉพาะชื่ออำเภอหรือรหัสไปรษณีย์ 5 หลัก
                  </div>
                ) : (
                  <ul className="divide-y divide-border" aria-label="ผลค้นหาพื้นที่">
                    {results.map((place) => {
                      const isSelected = currentHome?.code === place.code;
                      return (
                        <li key={place.code}>
                          <button
                            type="button"
                            onClick={() => onSelectHome(place)}
                            className="w-full min-h-[48px] px-4 py-2.5 text-left flex items-center justify-between gap-3 hover:bg-muted cursor-pointer transition-colors"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-semibold text-ink truncate">
                                {place.fullLabelTh}
                              </div>
                              <div className="text-xs text-ink-muted tabular-nums">
                                รหัสไปรษณีย์ {place.zip} ·{" "}
                                {place.level === "alias" ? "จุดพื้นที่เฉพาะ" : "จุดกลางอำเภอ"}
                              </div>
                            </div>
                            <Badge
                              className={`shrink-0 h-auto px-2.5 py-1 text-xs font-semibold border-transparent ${
                                isSelected
                                  ? "bg-primary text-white"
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
              </div>
            )}
          </div>
        )}
      </div>

      {/* Quick-Pick Popular Zones */}
      <div className="min-w-0 space-y-2">
        <div className="text-xs font-semibold text-ink-muted">พื้นที่เฝ้าระวังยอดนิยม (แตะเพื่อเริ่มทันที)</div>
        <div className="flex flex-wrap gap-2">
          {starterPlaces.map((place) => (
            <Button
              key={place.code}
              type="button"
              variant="outline"
              onClick={() => onSelectHome(place)}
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
            ล้างพื้นที่บ้านที่บันทึกไว้ในเครื่อง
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
          <DrawerContent className="bg-white border-t border-border text-ink max-h-[88dvh] overflow-hidden *:min-w-0">
            <DrawerHeader className="shrink-0 px-4 pt-3 pb-2 flex-row items-start justify-between gap-3 text-left! min-w-0">
              <div className="min-w-0 flex-1 space-y-1">
                <DrawerTitle className="text-lg font-bold text-ink">{modalTitle}</DrawerTitle>
                <DrawerDescription className="text-sm text-ink-muted leading-relaxed">
                  เก็บข้อมูลเฉพาะในเครื่องของคุณ (Zero-Login) ไม่ส่งพิกัดบ้านขึ้นเซิร์ฟเวอร์
                </DrawerDescription>
              </div>
              {onClose && (
                <DrawerClose asChild>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onClose}
                    aria-label="ปิดหน้าเลือกพื้นที่บ้าน"
                    className="min-h-[44px] min-w-[44px] shrink-0 rounded-xl border-border bg-white text-ink hover:bg-muted cursor-pointer"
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
          className="w-[calc(100vw-1.5rem)] max-w-lg sm:max-w-lg min-w-0 overflow-x-hidden bg-white border-border text-ink max-h-[88dvh] overflow-y-auto p-4 sm:p-5 rounded-2xl *:min-w-0"
        >
          <DialogHeader className="flex-row items-start justify-between gap-3 text-left min-w-0">
            <div className="min-w-0 flex-1 space-y-1">
              <DialogTitle className="text-lg font-bold text-ink">{modalTitle}</DialogTitle>
              <DialogDescription className="text-sm text-ink-muted leading-relaxed">
                เก็บข้อมูลเฉพาะในเครื่องของคุณ (Zero-Login) ไม่ส่งพิกัดบ้านขึ้นเซิร์ฟเวอร์
              </DialogDescription>
            </div>
            {onClose && (
              <DialogClose asChild>
                <Button
                  type="button"
                  variant="outline"
                  onClick={onClose}
                  aria-label="ปิดหน้าเลือกพื้นที่บ้าน"
                  className="min-h-[44px] min-w-[44px] shrink-0 rounded-xl border-border bg-white text-ink hover:bg-muted cursor-pointer"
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
    <Card className="bg-white border border-border rounded-2xl p-4 sm:p-5 gap-4 ring-0">
      <div>
        <h2 className="text-lg font-bold text-ink">{modalTitle}</h2>
        <p className="mt-1 text-sm text-ink-muted leading-relaxed">
          เก็บข้อมูลเฉพาะในเครื่องของคุณ (Zero-Login) ไม่ส่งพิกัดบ้านขึ้นเซิร์ฟเวอร์
        </p>
      </div>
      {pickerControls}
    </Card>
  );
}
