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
import { useMemo, useRef, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
  onSelectCandidatePlace?: (place: GeoPlace) => void;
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
  onSelectCandidatePlace,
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
      <Card className="bg-surface border border-border rounded-2xl p-4 sm:p-5 gap-4 ring-0">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-ink flex items-center gap-2">
            <ClipboardPaste className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
            <span>วางข้อความข่าวไฟไหม้จาก LINE เพื่อตรวจและเช็กทิศลม</span>
          </h2>
          <p className="text-sm text-ink-muted leading-relaxed">
            ระบบสกัดเฉพาะชื่อพื้นที่และประเภทไฟในเครื่องของคุณ แล้วล้างข้อความต้นฉบับออกทันที (ไม่เก็บข้อความและไม่ระบุชื่อเอกชนหรือนิติบุคคล)
          </p>
        </div>

        {/* 1-Tap Synthetic Trial Samples */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-ink-muted">
            ยังไม่เคยลอง? กดใช้ข้อความตัวอย่างสำหรับทดลอง (ปลอดชื่อเอกชนและนิติบุคคล 100%):
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {SAMPLE_MESSAGES.map((sample) => (
              <Button
                key={sample.id}
                type="button"
                variant="outline"
                onClick={() => runExtractionAndClear(sample.text, sample.badgeTh)}
                className="w-full min-h-[44px] h-auto px-3 py-2 rounded-xl border-border bg-ground hover:bg-muted justify-start text-left text-xs font-semibold text-ink whitespace-normal cursor-pointer"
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
            className="w-full p-3.5 rounded-xl bg-surface border-border text-base text-ink placeholder:text-ink-muted resize-y"
          />

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="submit"
              disabled={!draftText.trim()}
              className="flex-1 min-w-[190px] min-h-[46px] h-auto px-4 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-sm font-bold text-primary-foreground cursor-pointer disabled:opacity-40"
            >
              ตรวจข่าวและเช็กทิศลม
            </Button>
            {wasClearedEchoNotice && (
              <Button
                type="button"
                variant="outline"
                onClick={handleClearResult}
                className="min-h-[46px] h-auto px-3.5 py-2.5 rounded-xl border-border bg-surface text-ink font-semibold text-sm gap-1.5 hover:bg-muted cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>วางข้อความใหม่</span>
              </Button>
            )}
          </div>
        </form>

        {/* Zero-Echo Confirmation Status */}
        {wasClearedEchoNotice && (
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
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-surface border border-monitor-border text-monitor">
                  {usedSampleLabel}
                </span>
              )}
            </AlertDescription>
          </Alert>
        )}

        {/* 1-Tap Disambiguation Bar */}
        {lastExtraction?.needsDisambiguation && lastExtraction.candidatePlaces.length > 0 && (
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
                  onClick={() => (onSelectCandidatePlace ?? onSelectIncidentPlace)(cand)}
                  className={`w-full min-h-[44px] h-auto px-3 py-2 rounded-xl justify-start text-left text-sm font-semibold whitespace-normal cursor-pointer ${
                    selectedPlace?.code === cand.code
                      ? "bg-primary text-primary-foreground border-primary hover:bg-primary/90"
                      : "bg-surface text-ink border-border hover:bg-muted"
                  }`}
                >
                  {cand.fullLabelTh}
                </Button>
              ))}
            </div>
          </Alert>
        )}

        {/* 2-Tap Manual Fallback */}
        <div className="pt-3 border-t border-border space-y-3">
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
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl bg-surface border border-border text-base text-ink placeholder:text-ink-muted outline-none! focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25"
              />
            </div>

            {manualQuery.trim().length > 0 && (
              <div className="mt-1.5 rounded-xl border border-border bg-surface overflow-hidden">
                {manualResults.length === 0 ? (
                  <div className="px-3.5 py-2.5 text-sm text-ink-muted">
                    ไม่พบชื่อพื้นที่ที่ตรงกัน
                  </div>
                ) : (
                  <ul className="divide-y divide-border">
                    {manualResults.map((place) => (
                      <li key={place.code}>
                        <button
                          type="button"
                          onClick={() => {
                            setWasClearedEchoNotice(false);
                            setUsedSampleLabel(null);
                            onSelectIncidentPlace(place);
                            setManualQuery("");
                          }}
                          className="w-full min-h-[44px] px-3.5 py-2 text-left text-sm font-medium text-ink hover:bg-muted flex items-center justify-between gap-2 cursor-pointer"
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
                  className={`w-full min-h-[44px] h-auto px-3 py-2 rounded-xl text-xs font-bold justify-center gap-1.5 cursor-pointer ${
                    active
                      ? "bg-primary hover:bg-primary/90 text-primary-foreground border-primary"
                      : "bg-ground text-ink border-border hover:bg-muted"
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
              <MapPin className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
              <span>
                จุดเกิดเหตุที่ใช้อ้างอิง: <strong className="text-ink">{selectedPlace.fullLabelTh}</strong>
              </span>
            </div>
          )}
        </div>
      </Card>

      {/* Axis 1 Card: Rumor Signals & Asymmetric FIRMS Evidence */}
      {(lastExtraction || firmsCorroboration) && (
        <Card className="bg-surface border border-border rounded-2xl p-4 sm:p-5 gap-3.5 ring-0">
          <h3 className="text-base font-bold text-ink">
            สัญญาณความครบถ้วนของข้อความและหลักฐานดาวเทียม
          </h3>

          {dangerousAdviceTriggered && (
            <Alert className="p-3.5 rounded-xl bg-danger-bg border-danger-border text-ink">
              <ShieldAlert className="w-5 h-5 text-danger" aria-hidden="true" />
              <AlertTitle className="font-bold text-danger">
                {SIGNAL_MESSAGES.DANGEROUS_ADVICE_SIGNAL.labelTh}
              </AlertTitle>
              <AlertDescription className="text-sm text-ink mt-1">
                {SIGNAL_MESSAGES.DANGEROUS_ADVICE_SIGNAL.detailTh}
              </AlertDescription>
            </Alert>
          )}

          {lastExtraction && (
            <ul className="divide-y divide-border rounded-xl border border-border overflow-hidden">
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
                    <li key={code} className="px-3.5 py-2.5 flex items-start gap-2.5 bg-ground">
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
            <div className="p-3.5 rounded-xl bg-ground border border-border flex items-start gap-2.5 text-sm">
              <Satellite className="w-4 h-4 text-primary shrink-0 mt-0.5" aria-hidden="true" />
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
      )}
    </div>
  );
}
