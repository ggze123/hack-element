"use client";

import {
  Check,
  Copy,
  Flame,
  Phone,
  Send,
  ShieldCheck,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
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
  onChangeFireType: (nextType: FireType) => void;
}

export function PlaybookAndShare({
  fireType,
  incidentPlace,
  assessment,
  onChangeFireType,
}: PlaybookAndShareProps) {
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [clientOrigin, setClientOrigin] = useState<string>("https://thanfai.vercel.app");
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
    incidentPlace && clientTimestampSec > 0
      ? (() => {
          const deepLink = buildIncidentDeepLink(
            clientOrigin,
            fireType,
            incidentPlace.code,
            clientTimestampSec
          );
          const text = buildLineShareText({
            fireType,
            incidentPlace,
            assessment,
            deepLink,
            checkedAtIso: new Date(clientTimestampSec * 1000).toISOString(),
          });
          return {
            text,
            lineUrl: buildLineShareUrl(text),
          };
        })()
      : null;

  const handleCopy = async () => {
    if (!shareData) return;
    const ok = await copyTextWithFallback(shareData.text);
    if (ok) {
      setCopied(true);
      toast.success("คัดลอกข้อความสรุปเข้า LINE แล้ว");
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2500);
    } else {
      toast.error("คัดลอกอัตโนมัติไม่สำเร็จ กรุณาคัดลอกจากกล่องด้านล่าง");
    }
  };

  return (
    <div className="space-y-4">
      {/* 1-2-3 Safety Playbook with 1-Tap Switcher + shadcn Accordion */}
      <Card className="ember-glass rounded-2xl p-4 sm:p-5 gap-4 ring-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-ink flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-amber-400 shrink-0" aria-hidden="true" />
            <span>{playbook.titleTh}</span>
          </h3>
        </div>

        {/* 1-Tap Switcher: Chemical/Industrial <-> Wildfire/Open Burn (gliding FLIP pill) */}
        <div
          role="group"
          aria-label="สลับประเภทไฟใน 1 แตะ"
          className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-white/6 border border-white/12"
        >
          {(
            [
              {
                id: "chemical_industrial",
                label: "ไฟไหม้โรงงาน / สารเคมี",
                active: fireType !== "wildfire_open_burn",
                pillCls: "bg-red-600 border border-red-500",
                textActiveCls: "text-white dark:text-white",
              },
              {
                id: "wildfire_open_burn",
                label: "ไฟป่า / เผาโล่ง",
                active: fireType === "wildfire_open_burn",
                pillCls: "bg-amber-500 border border-amber-400",
                textActiveCls: "text-slate-950 dark:text-slate-950",
              },
            ] as const
          ).map((item) => (
            <Button
              key={item.id}
              type="button"
              variant="ghost"
              onClick={() => onChangeFireType(item.id)}
              className={`relative overflow-hidden min-h-[44px] h-auto px-3 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-normal cursor-pointer bg-transparent! dark:bg-transparent! hover:bg-transparent! transition-colors active:scale-[0.985] ${
                item.active ? item.textActiveCls : "text-ink hover:text-white"
              }`}
            >
              {item.active && (
                <motion.span
                  layoutId="fire-type-pill"
                  transition={{ type: "spring", stiffness: 260, damping: 28, mass: 0.9 }}
                  className={`absolute inset-0 rounded-xl ${item.pillCls}`}
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10 inline-flex items-center justify-center gap-1.5">
                <Flame className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </span>
            </Button>
          ))}
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={fireType === "wildfire_open_burn" ? "wildfire" : "chemical"}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-4"
          >
            <p className="text-sm text-ink-muted leading-relaxed">{playbook.cautionNoteTh}</p>

            <Accordion
              type="multiple"
              defaultValue={["step-0", "step-1", "step-2"]}
              className="rounded-xl border border-white/12 bg-white/4 divide-y divide-white/10 overflow-hidden"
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
                    <AccordionContent className="pb-3.5 text-sm text-ink/90 leading-relaxed">
                      {step}
                    </AccordionContent>
                  </AccordionItem>
                );
              })}
            </Accordion>

            <div className="px-3.5 py-2.5 rounded-xl bg-white/6 border border-white/12 text-xs font-semibold text-ink">
              เรื่องหน้ากาก: {playbook.maskGuidanceTh}
            </div>
          </motion.div>
        </AnimatePresence>

        {/* Emergency Tap-to-Call Buttons (Explicit numbers) */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-ink-muted">
            สายด่วนฉุกเฉิน (กดโทรออกได้ทันที):
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {EMERGENCY_CONTACTS.map((contact) => (
              <a
                key={contact.number}
                href={`tel:${contact.number}`}
                className="min-h-[46px] px-3 py-2 rounded-xl border border-danger-border bg-danger-bg hover:bg-red-900/55 text-danger font-bold text-sm flex items-center justify-center gap-2 transition-all active:scale-[0.985]"
              >
                <Phone className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="tabular-nums">{contact.labelTh}</span>
              </a>
            ))}
          </div>
        </div>
      </Card>

      {/* LINE Share + Deep Link Block */}
      {shareData && (
        <Card className="ember-glass rounded-2xl p-4 sm:p-5 gap-3 ring-0">
          <div>
            <h3 className="text-base font-bold text-ink">
              แชร์สรุปเข้ากลุ่ม LINE ครอบครัว (ญาติเปิดลิงก์เช็กบ้านตัวเองได้ทันที)
            </h3>
            <p className="mt-1 text-xs text-ink-muted">
              ข้อความสร้างจากเทมเพลตมาตรฐานเท่านั้น ไม่มีชื่อบริษัทและไม่ส่งพิกัดบ้านของคุณไปในลิงก์
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <a
              href={shareData.lineUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[#06C755] hover:bg-[#05b34c] text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition-all active:scale-[0.985]"
            >
              <Send className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>แชร์สรุปเข้ากลุ่ม LINE</span>
            </a>

            <Button
              type="button"
              variant="outline"
              onClick={handleCopy}
              className="min-h-[48px] h-auto px-4 py-2.5 rounded-xl border-white/15 bg-white/8 hover:bg-white/14 text-ink font-bold text-sm gap-2 cursor-pointer transition-transform active:scale-[0.985]"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-monitor shrink-0" aria-hidden="true" />
                  <span>คัดลอกข้อความแล้ว</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>คัดลอกข้อความสำรอง</span>
                </>
              )}
            </Button>
          </div>

          <pre className="p-3 rounded-xl bg-[#0B1018]/90 border border-white/12 text-xs text-ink-muted whitespace-pre-wrap break-words [overflow-wrap:anywhere] font-sans leading-relaxed">
            {shareData.text}
          </pre>
        </Card>
      )}
    </div>
  );
}
