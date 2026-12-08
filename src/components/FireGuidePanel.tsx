"use client";

import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Compass,
  Flame,
  Phone,
  ShieldCheck,
  Wind,
} from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  FIRE_GUIDE_INTRO,
  FIRE_TYPE_COMPARISON,
  PREPAREDNESS_CHECKLIST,
} from "@/data/fireGuide";
import { EMERGENCY_CONTACTS, PLAYBOOKS, type FireType } from "@/data/playbooks";
import type { GeoPlace } from "@/lib/geo/types";
import type { PlumeAssessment } from "@/lib/plume/plumeEngine";

interface FireGuidePanelProps {
  homePlace: GeoPlace | null;
  homeAmbientAssessment: PlumeAssessment;
  windLoading: boolean;
  onOpenWindTool: () => void;
  onOpenHomePicker: () => void;
}

const RESPONSE_TABS: readonly { id: FireType; label: string }[] = [
  { id: "chemical_industrial", label: "โรงงาน / สารเคมี" },
  { id: "wildfire_open_burn", label: "ไฟป่า / ฝุ่น PM2.5" },
  { id: "ambiguous_precautionary", label: "ทั่วไป / ยังไม่ทราบชนิด" },
];

export function FireGuidePanel({
  homePlace,
  homeAmbientAssessment,
  windLoading,
  onOpenWindTool,
  onOpenHomePicker,
}: FireGuidePanelProps) {
  const [selectedFireType, setSelectedFireType] = useState<FireType>("chemical_industrial");
  const playbook = PLAYBOOKS[selectedFireType];

  const handleJumpToResponse = (fireType: FireType) => {
    setSelectedFireType(fireType);
    const el = document.getElementById("fire-response-section");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <div className="space-y-6">
      {/* SECTION 1: อัคคีภัยคืออะไร */}
      <article className="bg-surface border border-border rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="space-y-3">
          <h1 className="text-2xl sm:text-3xl font-bold text-ink leading-tight">
            {FIRE_GUIDE_INTRO.titleTh}
          </h1>
          <p className="max-w-[68ch] text-base text-ink leading-relaxed">
            {FIRE_GUIDE_INTRO.leadTh}
          </p>
        </div>

        {/* Comparative Reference Ledger (Desktop Table + Mobile Stacked Rows) */}
        <div className="rounded-xl border border-border overflow-hidden">
          <div className="px-4 py-2.5 bg-ground border-b border-border flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-ink">
              จำแนกประเภทอัคคีภัยและลักษณะควันที่พบบ่อยในประเทศไทย
            </h2>
          </div>

          {/* Desktop Table */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-border bg-ground/60 text-xs font-bold text-ink-muted">
                  <th className="py-2.5 px-4">ประเภทเหตุ</th>
                  <th className="py-2.5 px-4">สาเหตุหลัก</th>
                  <th className="py-2.5 px-4">ความเสี่ยงจากควัน/ฝุ่น</th>
                  <th className="py-2.5 px-4 text-right">แนวทาง</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {FIRE_TYPE_COMPARISON.map((row) => (
                  <tr key={row.id} className="align-top hover:bg-ground/50 transition-colors">
                    <td className="py-3 px-4 font-bold text-ink">{row.nameTh}</td>
                    <td className="py-3 px-4 text-ink-muted leading-relaxed">{row.causeTh}</td>
                    <td className="py-3 px-4 text-ink leading-relaxed">{row.smokeRiskTh}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleJumpToResponse(row.linkedFireType)}
                        className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-bold text-primary hover:bg-accent cursor-pointer whitespace-nowrap"
                      >
                        <span>วิธีรับมือ</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Rows */}
          <ul className="sm:hidden divide-y divide-border">
            {FIRE_TYPE_COMPARISON.map((row) => (
              <li key={row.id} className="p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-base font-bold text-ink">{row.nameTh}</span>
                  <button
                    type="button"
                    onClick={() => handleJumpToResponse(row.linkedFireType)}
                    className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-bold text-primary bg-accent cursor-pointer shrink-0"
                  >
                    <span>วิธีรับมือ</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
                <p className="text-sm text-ink-muted leading-relaxed">
                  <strong className="text-ink">สาเหตุ:</strong> {row.causeTh}
                </p>
                <p className="text-sm text-ink leading-relaxed">
                  <strong className="text-ink">ควัน/ฝุ่น:</strong> {row.smokeRiskTh}
                </p>
              </li>
            ))}
          </ul>
        </div>

        {/* Smoke & Toxic Gas Truth Callout */}
        <div className="rounded-xl bg-danger-bg border border-danger-border p-3.5 flex items-start gap-2.5 text-sm text-danger">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed font-medium">{FIRE_GUIDE_INTRO.smokeTruthTh}</p>
        </div>
      </article>

      {/* SECTION 2: วิธีรับมือหากอยู่ในสถานการณ์ */}
      <article
        id="fire-response-section"
        className="bg-surface border border-border rounded-2xl p-5 sm:p-6 space-y-5 scroll-mt-20"
      >
        <div className="space-y-2">
          <h2 className="text-xl sm:text-2xl font-bold text-ink flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-primary shrink-0" aria-hidden="true" />
            <span>วิธีรับมือหากอยู่ในสถานการณ์</span>
          </h2>
          <p className="max-w-[68ch] text-base text-ink-muted leading-relaxed">
            เลือกประเภทเหตุการณ์ที่ใกล้เคียงเพื่อดูขั้นตอนปฏิบัติตัวเร่งด่วน 1-2-3 และข้อควรระวังเรื่องหน้ากาก
          </p>
        </div>

        {/* Segmented Fire Type Switcher */}
        <div
          role="group"
          aria-label="เลือกประเภทสถานการณ์อัคคีภัย"
          className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 p-1.5 rounded-xl bg-surface-muted border border-border"
        >
          {RESPONSE_TABS.map((tab) => {
            const active = selectedFireType === tab.id;
            return (
              <Button
                key={tab.id}
                type="button"
                variant="ghost"
                onClick={() => setSelectedFireType(tab.id)}
                className={`min-h-[44px] h-auto px-3 py-2 rounded-lg text-sm font-bold whitespace-normal cursor-pointer transition-colors ${
                  active
                    ? "bg-primary text-primary-foreground hover:bg-primary/90"
                    : "text-ink hover:bg-surface"
                }`}
              >
                <Flame className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{tab.label}</span>
              </Button>
            );
          })}
        </div>

        {/* 1-2-3 Steps */}
        <div className="space-y-3">
          <p className="text-sm font-semibold text-ink">{playbook.cautionNoteTh}</p>
          <ol className="rounded-xl border border-border bg-ground divide-y divide-border overflow-hidden">
            {playbook.stepsTh.map((step, idx) => (
              <li key={idx} className="p-4 text-base text-ink leading-relaxed">
                {step}
              </li>
            ))}
          </ol>

          <div className="px-4 py-3 rounded-xl bg-accent border border-primary/25 text-sm font-semibold text-accent-foreground">
            เรื่องหน้ากาก: {playbook.maskGuidanceTh}
          </div>
        </div>

        {/* Preparedness Checklist */}
        <div className="pt-4 border-t border-border space-y-2.5">
          <h3 className="text-base font-bold text-ink">การเตรียมความพร้อมล่วงหน้าในบ้าน</h3>
          <ul className="space-y-2">
            {PREPAREDNESS_CHECKLIST.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2.5 text-sm sm:text-base text-ink-muted leading-relaxed">
                <CheckCircle2 className="w-4 h-4 text-monitor shrink-0 mt-1" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Emergency Tap-to-Call Bar */}
        <div className="pt-4 border-t border-border space-y-2">
          <div className="text-xs font-bold text-ink-muted">
            สายด่วนฉุกเฉิน (กดโทรออกได้ทันที):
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
      </article>

      {/* Compact 1-Row Live Wind Micro-Bar */}
      <section
        aria-label="สรุปทิศลมรอบบ้านโดยย่อ"
        className="bg-surface border border-border rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-monitor-bg border border-monitor-border text-monitor flex items-center justify-center shrink-0">
            <Wind className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-ink">
                {homePlace ? `ทิศทางลมรอบ ${homePlace.nameTh}` : "วิดเจ็ตเช็กทิศทางลมรอบบ้าน"}
              </span>
              {homePlace && homeAmbientAssessment.plumeDirectionTh && (
                <Badge className="h-auto px-2 py-0.5 text-xs font-semibold bg-monitor-bg text-monitor border border-monitor-border tabular-nums">
                  ไปทิศ{homeAmbientAssessment.plumeDirectionTh} ·{" "}
                  {homeAmbientAssessment.windSpeedKmh?.toFixed(1) ?? "-"} กม./ชม.
                </Badge>
              )}
            </div>
            <p className="text-xs text-ink-muted leading-relaxed">
              {!homePlace
                ? "ยังไม่ได้ตั้งค่าพื้นที่บ้าน — ตั้งค่าเพื่อเช็กทิศควันและฝุ่นได้ทันที"
                : windLoading
                  ? "กำลังดึงความเร็วลมและทิศทางลมล่าสุด..."
                  : homeAmbientAssessment.reasonTh}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!homePlace && (
            <Button
              type="button"
              variant="outline"
              onClick={onOpenHomePicker}
              className="min-h-[44px] h-auto px-3.5 py-2 rounded-xl border-border bg-surface hover:bg-muted text-sm font-semibold text-ink cursor-pointer"
            >
              ตั้งพื้นที่บ้าน
            </Button>
          )}
          <Button
            type="button"
            onClick={onOpenWindTool}
            className="w-full sm:w-auto min-h-[44px] h-auto px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-sm font-bold gap-1.5 cursor-pointer"
          >
            <Compass className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>เปิดวิดเจ็ตเช็กทิศทางลม</span>
          </Button>
        </div>
      </section>
    </div>
  );
}
