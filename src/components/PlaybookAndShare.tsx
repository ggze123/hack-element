"use client";

import {
  Check,
  Copy,
  Flame,
  Phone,
  Send,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EMERGENCY_CONTACTS, PLAYBOOKS, type FireType } from "@/data/playbooks";
import { DEMO_SHARE_PREFIX, useIsDemoMode } from "@/lib/demo/DemoModeContext";
import type { GeoPlace } from "@/lib/geo/types";
import type { PlumeAssessment } from "@/lib/plume/plumeEngine";
import {
  buildIncidentDeepLink,
  buildLineShareText,
  buildLineShareUrl,
  copyTextWithFallback,
} from "@/lib/share/lineShare";

interface PlaybookAndShareProps {
  fireType: FireType;
  incidentPlace: GeoPlace | null;
  assessment: PlumeAssessment;
  windLoading?: boolean;
  onChangeFireType: (nextType: FireType) => void;
}

export function PlaybookAndShare({
  fireType,
  incidentPlace,
  assessment,
  windLoading = false,
  onChangeFireType,
}: PlaybookAndShareProps) {
  const isDemo = useIsDemoMode();
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [clientOrigin, setClientOrigin] = useState<string>("https://thunfire.vercel.app");
  const [clientTimestampSec, setClientTimestampSec] = useState<number>(0);
  const playbook = PLAYBOOKS[fireType];

  useEffect(() => {
    setClientOrigin(window.location.origin);
    setClientTimestampSec(Math.floor(Date.now() / 1000));
  }, [incidentPlace?.code, fireType]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const shareData =
    !windLoading && incidentPlace && clientTimestampSec > 0
      ? (() => {
          try {
            const deepLink = buildIncidentDeepLink(
              clientOrigin,
              fireType,
              incidentPlace.code,
              clientTimestampSec
            );
            const baseText = buildLineShareText({
              fireType,
              incidentPlace,
              assessment,
              deepLink,
              checkedAtIso: new Date(clientTimestampSec * 1000).toISOString(),
            });
            const text = isDemo ? `${DEMO_SHARE_PREFIX}\n${baseText}` : baseText;
            return {
              text,
              lineUrl: buildLineShareUrl(text),
            };
          } catch {
            return null;
          }
        })()
      : null;

  const handleCopy = async () => {
    if (!shareData) return;
    const ok = await copyTextWithFallback(shareData.text);
    if (ok) {
      setCopied(true);
      toast.success("คัดลอกข้อความแล้ว วางใน LINE ได้เลย");
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2500);
    } else {
      toast.error("คัดลอกไม่สำเร็จ กดค้างที่ข้อความด้านล่างเพื่อคัดลอกเอง");
    }
  };

  return (
    <div className="space-y-4">
      <Card className="bg-surface border border-border rounded-2xl p-4 sm:p-5 gap-4 ring-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-ink flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
            <span>{playbook.titleTh}</span>
          </h3>
        </div>

        {fireType === "ambiguous_precautionary" && (
          <div className="px-3 py-2 rounded-xl bg-caution-bg border border-caution-border text-xs font-semibold text-caution">
            ตอนนี้ยังไม่รู้ว่าอะไรไหม้ จึงแนะนำแบบระวังสูงสุดไว้ก่อน ถ้ารู้แล้ว แตะเลือกด้านล่าง
          </div>
        )}

        {/* 1-Tap Switcher: Chemical/Industrial <-> Wildfire/Open Burn */}
        <div
          role="group"
          aria-label="เลือกประเภทไฟไหม้"
          className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-surface-muted border border-border"
        >
          {(
            [
              {
                id: "chemical_industrial",
                label: "ไฟไหม้โรงงาน / สารเคมี",
                active: fireType === "chemical_industrial",
                activeCls: "bg-[#A8231A] text-white",
              },
              {
                id: "wildfire_open_burn",
                label: "ไฟป่า / การเผา",
                active: fireType === "wildfire_open_burn",
                activeCls: "bg-[#1F6B45] text-white",
              },
            ] as const
          ).map((item) => (
            <Button
              key={item.id}
              type="button"
              variant="ghost"
              onClick={() => onChangeFireType(item.id)}
              className={`min-h-[44px] h-auto px-3 py-2 rounded-lg text-xs sm:text-sm font-bold whitespace-normal cursor-pointer transition-colors ${
                item.active
                  ? `${item.activeCls} hover:opacity-95`
                  : "text-ink hover:bg-surface"
              }`}
            >
              <span className="inline-flex items-center justify-center gap-1.5">
                <Flame className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </span>
            </Button>
          ))}
        </div>

        <div className="space-y-4">
          <p className="text-sm text-ink-muted leading-relaxed">{playbook.cautionNoteTh}</p>

          <Accordion
            type="multiple"
            defaultValue={["step-0", "step-1", "step-2"]}
            className="rounded-xl border border-border bg-ground divide-y divide-border overflow-hidden"
          >
            {playbook.stepsTh.map((step, idx) => {
              const firstBreak = step.indexOf("—");
              const title =
                firstBreak > 0 ? step.slice(0, firstBreak).trim() : `ขั้นตอนที่ ${idx + 1}`;
              return (
                <AccordionItem key={idx} value={`step-${idx}`} className="border-none px-3.5">
                  <AccordionTrigger className="min-h-[44px] py-3 text-sm font-bold text-ink hover:no-underline cursor-pointer">
                    <span>{title}</span>
                  </AccordionTrigger>
                  <AccordionContent className="pb-3.5 text-sm text-ink leading-relaxed">
                    {step}
                  </AccordionContent>
                </AccordionItem>
              );
            })}
          </Accordion>

          <div className="px-3.5 py-2.5 rounded-xl bg-accent border border-primary/25 text-xs font-semibold text-accent-foreground">
            หน้ากากช่วยได้แค่ไหน: {playbook.maskGuidanceTh}
          </div>
        </div>

        {/* Emergency Tap-to-Call Buttons */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-ink-muted">
            เบอร์ฉุกเฉิน (แตะเพื่อโทรได้เลย):
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {EMERGENCY_CONTACTS.map((contact) => (
              <a
                key={contact.number}
                href={`tel:${contact.number}`}
                className="min-h-[46px] px-3 py-2 rounded-xl border border-danger-border bg-danger-bg hover:bg-danger-bg text-danger font-bold text-sm flex items-center justify-center gap-2 transition-colors"
              >
                <Phone className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="tabular-nums">{contact.labelTh}</span>
              </a>
            ))}
          </div>
        </div>
      </Card>

      {/* LINE Share + Deep Link Block */}
      {incidentPlace && windLoading ? (
        <Card className="bg-surface border border-border rounded-2xl p-4 sm:p-5 gap-2 ring-0">
          <h3 className="text-base font-bold text-ink">
            แชร์สรุปเข้ากลุ่ม LINE ครอบครัว
          </h3>
          <p className="text-xs text-ink-muted">
            กำลังโหลดข้อมูลลม เพื่อเตรียมข้อความแชร์...
          </p>
        </Card>
      ) : (
        shareData && (
          <Card className="bg-surface border border-border rounded-2xl p-4 sm:p-5 gap-3 ring-0">
            <div>
              <h3 className="text-base font-bold text-ink">
                ส่งเตือนครอบครัวทาง LINE (ญาติเปิดลิงก์แล้วเช็กบ้านตัวเองได้)
              </h3>
              <p className="mt-1 text-xs text-ink-muted">
                ข้อความนี้ไม่มีที่อยู่บ้านของคุณ และไม่ระบุชื่อบริษัทหรือเอกชน
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <a
                href={shareData.lineUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[#04883A] hover:bg-[#037030] text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Send className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>ส่งทาง LINE</span>
              </a>

              <Button
                type="button"
                variant="outline"
                onClick={handleCopy}
                className="min-h-[48px] h-auto px-4 py-2.5 rounded-xl border-border bg-surface hover:bg-muted text-ink font-bold text-sm gap-2 cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-monitor shrink-0" aria-hidden="true" />
                    <span>คัดลอกข้อความแล้ว</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>คัดลอกข้อความ</span>
                  </>
                )}
              </Button>
            </div>

            <pre className="p-3 rounded-xl bg-ground border border-border text-xs text-ink-muted whitespace-pre-wrap break-words [overflow-wrap:anywhere] font-sans leading-relaxed">
              {shareData.text}
            </pre>
          </Card>
        )
      )}
    </div>
  );
}
