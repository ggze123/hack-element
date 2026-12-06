"use client";

import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Flame,
  Info,
  MapPin,
  RotateCcw,
  Satellite,
  Search,
  ShieldAlert,
} from "lucide-react";
import { motion } from "motion/react";
import { useMemo, useRef, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ShimmerButton } from "@/components/ui/shimmer-button";
import { Textarea } from "@/components/ui/textarea";
import {
  FIRMS_BLIND_SPOT_NOTICE,
  PLAYBOOKS,
  SIGNAL_MESSAGES,
  type FireType,
} from "@/data/playbooks";
import { SAMPLE_MESSAGES } from "@/data/sampleMessages";
import { extractIncidentFromText, type ExtractedIncident } from "@/lib/extractor/extractIncident";
import { getGeoIndex, searchPlaces } from "@/lib/geo";
import type { GeoPlace } from "@/lib/geo/types";
import type { FirmsCorroboration } from "@/lib/plume/plumeEngine";

interface PasteVerifyPanelProps {
  selectedPlace: GeoPlace | null;
  selectedFireType: FireType;
  lastExtraction: ExtractedIncident | null;
  firmsCorroboration: FirmsCorroboration | null;
  firmsLoading?: boolean;
  onExtractComplete: (result: ExtractedIncident) => void;
  onSelectIncidentPlace: (place: GeoPlace) => void;
  onSelectFireType: (fireType: FireType) => void;
  onResetIncident: () => void;
}

export function PasteVerifyPanel({
  selectedPlace,
  selectedFireType,
  lastExtraction,
  firmsCorroboration,
  firmsLoading = false,
  onExtractComplete,
  onSelectIncidentPlace,
  onSelectFireType,
  onResetIncident,
}: PasteVerifyPanelProps) {
  const geo = useMemo(() => getGeoIndex(), []);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [draftText, setDraftText] = useState("");
  const [wasClearedEchoNotice, setWasClearedEchoNotice] = useState(false);
  const [usedSampleLabel, setUsedSampleLabel] = useState<string | null>(null);
  const [manualQuery, setManualQuery] = useState("");

  const manualResults = useMemo(() => {
    const trimmed = manualQuery.trim();
    if (!trimmed) return [];
    return searchPlaces(trimmed, 6, geo);
  }, [manualQuery, geo]);

  const runExtractionAndClear = (textToParse: string, sampleLabel: string | null) => {
    if (!textToParse.trim()) return;
    const result = extractIncidentFromText(textToParse, geo);

    // Zero-Echo Guarantee: clear raw text immediately from state AND DOM
    setDraftText("");
    if (textareaRef.current) {
      textareaRef.current.value = "";
    }
    setWasClearedEchoNotice(true);
    setUsedSampleLabel(sampleLabel);
    onExtractComplete(result);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runExtractionAndClear(draftText, null);
  };

  const handleClearResult = () => {
    setDraftText("");
    if (textareaRef.current) {
      textareaRef.current.value = "";
    }
    setWasClearedEchoNotice(false);
    setUsedSampleLabel(null);
    onResetIncident();
  };

  const dangerousAdviceTriggered = Boolean(
    lastExtraction?.signalCodes.includes("DANGEROUS_ADVICE_SIGNAL")
  );

  return (
    <div className="space-y-4">
      {/* Paste Box + Zero-Echo Compliance + Synthetic Trial Chips */}
      <Card className="ember-glass rounded-2xl p-4 sm:p-5 gap-4 ring-0">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-ink flex items-center gap-2">
            <ClipboardPaste className="w-5 h-5 text-amber-400 shrink-0" aria-hidden="true" />
            <span>วางข้อความข่าวไฟไหม้จาก LINE เพื่อตรวจและเช็กทิศลม</span>
          </h2>
          <p className="text-sm text-ink-muted leading-relaxed">
            ระบบสกัดเฉพาะชื่อพื้นที่และประเภทไฟในเครื่องของคุณ แล้วล้างข้อความต้นฉบับออกทันที (ไม่เก็บข้อความและไม่แสดงชื่อบริษัท)
          </p>
        </div>

        {/* 1-Tap Synthetic Trial Samples */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-ink-muted">
            ยังไม่เคยลอง? กดใช้ข้อความตัวอย่างสำหรับทดลอง (ปลอดชื่อบริษัท 100%):
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {SAMPLE_MESSAGES.map((sample) => (
              <Button
                key={sample.id}
                type="button"
                variant="outline"
                onClick={() => runExtractionAndClear(sample.text, sample.badgeTh)}
                className="ember-interactive w-full min-h-[44px] h-auto px-3 py-2 rounded-xl border-white/15 bg-white/6 hover:bg-white/12 justify-start text-left text-xs font-semibold text-ink whitespace-normal cursor-pointer active:scale-[0.98]"
              >
                {sample.labelTh}
              </Button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <label htmlFor="line-news-input" className="block text-sm font-semibold text-ink">
            วางข้อความข่าวจากแชต LINE หรือเลือกพื้นที่ด้านล่างเองใน 2 แตะ
          </label>
          <Textarea
            ref={textareaRef}
            id="line-news-input"
            rows={3}
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            placeholder="วางข้อความข่าวที่นี่ เช่น ไฟไหม้โกดังสารเคมีแถวบางพลี ควันดำมาก..."
            className="w-full p-3.5 rounded-xl bg-white/6 border-white/15 text-base text-ink placeholder:text-ink-muted resize-y"
          />

          <div className="flex flex-wrap items-center gap-2">
            <ShimmerButton
              type="submit"
              disabled={!draftText.trim()}
              background="linear-gradient(135deg, #EA580C 0%, #C2410C 100%)"
              shimmerColor="#FDE68A"
              borderRadius="12px"
              className="flex-1 min-w-[190px] min-h-[46px] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40 disabled:saturate-50 disabled:cursor-not-allowed"
            >
              ตรวจข่าวและเช็กทิศลม
            </ShimmerButton>
            {wasClearedEchoNotice && (
              <Button
                type="button"
                variant="outline"
                onClick={handleClearResult}
                className="min-h-[46px] h-auto px-3.5 py-2.5 rounded-xl border-white/15 bg-white/8 text-ink font-semibold text-sm gap-1.5 hover:bg-white/14 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>วางข้อความใหม่</span>
              </Button>
            )}
          </div>
        </form>

        {/* Zero-Echo Confirmation Status */}
        {wasClearedEchoNotice && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          >
            <Alert
              role="status"
              className="px-3.5 py-2.5 rounded-xl bg-monitor-bg border-monitor-border text-sm text-monitor"
            >
              <CheckCircle2 className="w-4 h-4 text-monitor" aria-hidden="true" />
              <AlertDescription className="flex flex-wrap items-center justify-between gap-2 text-monitor">
                <span className="font-semibold">
                  ตรวจข้อความแล้ว — ล้างข้อความต้นฉบับออกจากหน้าจอเรียบร้อย
                </span>
                {usedSampleLabel && (
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-white/10 border border-monitor-border text-ink">
                    {usedSampleLabel}
                  </span>
                )}
              </AlertDescription>
            </Alert>
          </motion.div>
        )}

        {/* 1-Tap Disambiguation Bar (e.g., อ.เมือง or multi-location) */}
        {lastExtraction?.needsDisambiguation && lastExtraction.candidatePlaces.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          >
            <Alert className="p-3.5 rounded-xl bg-caution-bg border-caution-border space-y-2.5 block">
              <div className="flex items-start gap-2 text-sm font-bold text-caution">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  พบชื่อพื้นที่กำกวมหรือมากกว่า 1 แห่ง — แตะเลือกจุดเกิดเหตุจริง 1 แห่ง:
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
                {lastExtraction.candidatePlaces.map((cand) => (
                  <Button
                    key={cand.code}
                    type="button"
                    variant={selectedPlace?.code === cand.code ? "default" : "outline"}
                    onClick={() => onSelectIncidentPlace(cand)}
                    className={`w-full min-h-[44px] h-auto px-3 py-2 rounded-xl justify-start text-left text-sm font-semibold whitespace-normal cursor-pointer active:scale-[0.98] ${
                      selectedPlace?.code === cand.code
                        ? "bg-orange-600 text-white border-orange-500 hover:bg-orange-500"
                        : "bg-white/8 text-ink border-white/15 hover:bg-white/14"
                    }`}
                  >
                    {cand.fullLabelTh}
                  </Button>
                ))}
              </div>
            </Alert>
          </motion.div>
        )}

        {/* 2-Tap Manual Fallback (Always reachable: Pick Place + Pick Fire Type) */}
        <div className="pt-3 border-t border-white/12 space-y-3">
          <div className="text-sm font-bold text-ink">
            เลือกพื้นที่เกิดเหตุ + ประเภทไฟเอง (กรณีข่าวเป็นลิงก์หรือรูปภาพ)
          </div>

          <div className="relative">
            <label htmlFor="incident-place-search" className="sr-only">
              ค้นหาพื้นที่เกิดเหตุ
            </label>
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-ink-muted absolute left-3.5 pointer-events-none" aria-hidden="true" />
              <input
                id="incident-place-search"
                type="text"
                value={manualQuery}
                onChange={(e) => setManualQuery(e.target.value)}
                autoComplete="off"
                placeholder={
                  selectedPlace
                    ? `เลือกอยู่: ${selectedPlace.nameTh} (พิมพ์เพื่อเปลี่ยน)`
                    : "พิมพ์อำเภอ โซนนิคม หรือรหัสไปรษณีย์"
                }
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl bg-white/6 border border-white/15 text-sm text-ink placeholder:text-ink-muted outline-none! focus-visible:border-amber-400 focus-visible:ring-2 focus-visible:ring-amber-400/45"
              />
            </div>

            {manualQuery.trim().length > 0 && (
              <div className="mt-1.5 rounded-xl border border-white/15 bg-[#101722] overflow-hidden">
                {manualResults.length === 0 ? (
                  <div className="px-3.5 py-2.5 text-sm text-ink-muted">
                    ไม่พบชื่อพื้นที่ที่ตรงกัน
                  </div>
                ) : (
                  <ul className="divide-y divide-white/10">
                    {manualResults.map((place) => (
                      <li key={place.code}>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectIncidentPlace(place);
                            setManualQuery("");
                          }}
                          className="w-full min-h-[44px] px-3.5 py-2 text-left text-sm font-medium text-ink hover:bg-white/8 flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span>{place.fullLabelTh}</span>
                          <span className="text-xs text-ink-muted tabular-nums">{place.zip}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(
              [
                "chemical_industrial",
                "wildfire_open_burn",
                "ambiguous_precautionary",
              ] as const satisfies readonly FireType[]
            ).map((ft) => {
              const active = selectedFireType === ft;
              return (
                <Button
                  key={ft}
                  type="button"
                  variant={active ? "default" : "outline"}
                  onClick={() => onSelectFireType(ft)}
                  className={`ember-interactive w-full min-h-[44px] h-auto px-3 py-2 rounded-xl text-xs font-bold justify-center gap-1.5 cursor-pointer active:scale-[0.98] ${
                    active
                      ? "bg-orange-600 hover:bg-orange-500 text-white border-orange-500"
                      : "bg-white/6 text-ink border-white/15 hover:bg-white/12"
                  }`}
                >
                  <Flame className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{PLAYBOOKS[ft].shortLabelTh}</span>
                </Button>
              );
            })}
          </div>

          {selectedPlace && (
            <div className="text-xs text-ink-muted flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
              <span>
                จุดเกิดเหตุที่ใช้อ้างอิง: <strong className="text-ink">{selectedPlace.fullLabelTh}</strong>
              </span>
            </div>
          )}
        </div>
      </Card>

      {/* Axis 1 Card: Rumor Signals & Asymmetric FIRMS Evidence */}
      {(lastExtraction || firmsCorroboration) && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        >
          <Card className="ember-glass rounded-2xl p-4 sm:p-5 gap-3.5 ring-0">
          <h3 className="text-base font-bold text-ink">
            แกนที่ 1: สัญญาณความครบถ้วนของข้อความและหลักฐานดาวเทียม
          </h3>

          {dangerousAdviceTriggered && (
            <Alert className="p-3.5 rounded-xl bg-danger-bg border-danger-border text-ink">
              <ShieldAlert className="w-5 h-5 text-danger" aria-hidden="true" />
              <AlertTitle className="font-bold text-danger">
                {SIGNAL_MESSAGES.DANGEROUS_ADVICE_SIGNAL.labelTh}
              </AlertTitle>
              <AlertDescription className="text-sm text-ink/90 mt-1">
                {SIGNAL_MESSAGES.DANGEROUS_ADVICE_SIGNAL.detailTh}
              </AlertDescription>
            </Alert>
          )}

          {lastExtraction && (
            <ul className="divide-y divide-white/10 rounded-xl border border-white/12 overflow-hidden">
              {lastExtraction.signalCodes
                .filter((code) => code !== "DANGEROUS_ADVICE_SIGNAL")
                .map((code) => {
                  const sig = SIGNAL_MESSAGES[code];
                  const Icon =
                    sig.severity === "danger"
                      ? AlertOctagon
                      : sig.severity === "warn"
                        ? AlertTriangle
                        : Info;
                  const iconColor =
                    sig.severity === "danger"
                      ? "text-danger"
                      : sig.severity === "warn"
                        ? "text-caution"
                        : "text-monitor";

                  return (
                    <li key={code} className="px-3.5 py-2.5 flex items-start gap-2.5 bg-white/4">
                      <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${iconColor}`} aria-hidden="true" />
                      <div className="min-w-0 text-sm">
                        <div className="font-semibold text-ink">{sig.labelTh}</div>
                        <div className="text-xs text-ink-muted leading-relaxed">{sig.detailTh}</div>
                      </div>
                    </li>
                  );
                })}
            </ul>
          )}

          {lastExtraction && lastExtraction.strippedUrlCount > 0 && (
            <div className="text-xs text-ink-muted">
              ลบลิงก์ภายนอกออกอัตโนมัติ {lastExtraction.strippedUrlCount} ลิงก์โดยไม่ดึงข้อมูลจากเว็บต้นทาง
            </div>
          )}

          {firmsCorroboration && (
            <div className="p-3.5 rounded-xl bg-white/6 border border-white/12 flex items-start gap-2.5 text-sm">
              <Satellite className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="min-w-0 space-y-1">
                <div className="font-bold text-ink">
                  ผลเทียบจุดความร้อน NASA FIRMS (รัศมี 10 กม.):{" "}
                  {firmsLoading
                    ? "กำลังตรวจสอบข้อมูลดาวเทียม..."
                    : firmsCorroboration.status === "DETECTED_ACTIVE_HOTSPOT"
                      ? `พบ ${firmsCorroboration.activeCount6h} จุดล่าสุด (<= 6 ชม.)`
                      : firmsCorroboration.status === "UNAVAILABLE"
                        ? "เชื่อมต่อข้อมูลดาวเทียมไม่สำเร็จ"
                        : "ยังไม่พบจุดความร้อนล่าสุด"}
                </div>
                <p className="text-xs text-ink-muted leading-relaxed">
                  {firmsLoading
                    ? "รอผลยืนยันจาก /api/firms สักครู่ (ระหว่างนี้ดูทิศลมและคู่มือ 1-2-3 ด้านล่างได้เลย)"
                    : firmsCorroboration.status === "DETECTED_ACTIVE_HOTSPOT" &&
                        firmsCorroboration.nearestActiveKm !== null
                      ? `จุดที่ใกล้ที่สุดห่างราว ${firmsCorroboration.nearestActiveKm.toFixed(1)} กม. (ใช้เป็นหลักฐานยืนยันเสริมเท่านั้น ไม่ใช้ฟันธงสาเหตุ)`
                      : FIRMS_BLIND_SPOT_NOTICE}
                </p>
              </div>
            </div>
          )}
          </Card>
        </motion.div>
      )}
    </div>
  );
}
