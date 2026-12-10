"use client";

import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  Flame,
  Phone,
  ShieldCheck,
  Wind,
} from "lucide-react";
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type Variants,
} from "motion/react";
import {
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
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

type GuideTopicId = "understand" | "respond" | "prepare";

interface GuideTopicMeta {
  readonly id: GuideTopicId;
  readonly titleTh: string;
  readonly Icon: typeof Flame;
}

const GUIDE_TOPICS: ReadonlyArray<GuideTopicMeta> = [
  {
    id: "understand",
    titleTh: "รู้จักควันไฟ",
    Icon: Flame,
  },
  {
    id: "respond",
    titleTh: "วิธีรับมือ 1-2-3",
    Icon: ShieldCheck,
  },
  {
    id: "prepare",
    titleTh: "เตรียมพร้อม & ฉุกเฉิน",
    Icon: Phone,
  },
];

const RESPONSE_TABS: readonly { id: FireType; label: string }[] = [
  { id: "chemical_industrial", label: "โรงงาน / สารเคมี" },
  { id: "wildfire_open_burn", label: "ไฟป่า / ฝุ่น PM2.5" },
  { id: "ambiguous_precautionary", label: "ยังไม่รู้ว่าอะไรไหม้" },
];

const DECK_VARIANTS: Variants = {
  enter: (dir: number) => ({
    opacity: 0,
    x: dir * 28,
    rotate: dir * 1.2,
  }),
  center: {
    opacity: 1,
    x: 0,
    rotate: 0,
  },
  exit: (dir: number) => ({
    opacity: 0,
    x: dir * -28,
    rotate: dir * -1.2,
  }),
};

const REDUCED_DECK_VARIANTS: Variants = {
  enter: { opacity: 0 },
  center: { opacity: 1 },
  exit: { opacity: 0 },
};

const NON_DRAG_SELECTOR = "button, a, input, textarea, select, table, [data-no-drag]";

interface DeckCardSurfaceProps {
  topicId: GuideTopicId;
  prefersReducedMotion: boolean;
  onSwipe: (delta: 1 | -1) => void;
  children: ReactNode;
}

function DeckCardSurface({
  topicId,
  prefersReducedMotion,
  onSwipe,
  children,
}: DeckCardSurfaceProps) {
  const dragX = useMotionValue(0);
  const dragRotate = useTransform(dragX, [-180, 0, 180], [-5, 0, 5]);
  const dragStateRef = useRef<{
    tracking: boolean;
    lockedHorizontal: boolean;
    startX: number;
    startY: number;
    pointerId: number | null;
  }>({
    tracking: false,
    lockedHorizontal: false,
    startX: 0,
    startY: 0,
    pointerId: null,
  });

  const resetDragTracking = () => {
    dragStateRef.current.tracking = false;
    dragStateRef.current.lockedHorizontal = false;
    dragStateRef.current.pointerId = null;
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (prefersReducedMotion) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest(NON_DRAG_SELECTOR)) return;

    dragStateRef.current = {
      tracking: true,
      lockedHorizontal: false,
      startX: e.clientX,
      startY: e.clientY,
      pointerId: e.pointerId,
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType === "mouse") {
      const rect = e.currentTarget.getBoundingClientRect();
      e.currentTarget.style.setProperty("--mx", `${e.clientX - rect.left}px`);
      e.currentTarget.style.setProperty("--my", `${e.clientY - rect.top}px`);
    }

    const drag = dragStateRef.current;
    if (!drag.tracking || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;

    if (!drag.lockedHorizontal) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        resetDragTracking();
        return;
      }
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        drag.lockedHorizontal = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore environments that do not support pointer capture
        }
      }
    }

    if (drag.lockedHorizontal) {
      dragX.set(Math.max(-180, Math.min(180, dx)));
    }
  };

  const handlePointerFinish = (e: ReactPointerEvent<HTMLElement>) => {
    const drag = dragStateRef.current;
    if (!drag.tracking || drag.pointerId !== e.pointerId) return;

    const wasLocked = drag.lockedHorizontal;
    const dx = e.clientX - drag.startX;
    resetDragTracking();

    if (!wasLocked) return;

    if (dx < -65) {
      dragX.set(0);
      onSwipe(1);
      return;
    }

    if (dx > 65) {
      dragX.set(0);
      onSwipe(-1);
      return;
    }

    animate(dragX, 0, { type: "spring", stiffness: 420, damping: 32 });
  };

  return (
    <motion.article
      id={`guide-panel-${topicId}`}
      role="tabpanel"
      aria-labelledby={`guide-tab-${topicId}`}
      style={prefersReducedMotion ? undefined : { x: dragX, rotate: dragRotate }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerFinish}
      onPointerCancel={handlePointerFinish}
      className={`guide-beam-shell rounded-2xl border border-border bg-surface p-5 sm:p-6 overflow-hidden touch-pan-y select-none ${
        prefersReducedMotion ? "" : "cursor-grab active:cursor-grabbing"
      }`}
    >
      <div className="guide-beam-ring" aria-hidden="true" />
      <div className="guide-spotlight-overlay" aria-hidden="true" />

      <div className="relative z-10 space-y-5">{children}</div>
    </motion.article>
  );
}

export function FireGuidePanel({
  homePlace,
  homeAmbientAssessment,
  windLoading,
  onOpenWindTool,
  onOpenHomePicker,
}: FireGuidePanelProps) {
  const [activeTopic, setActiveTopic] = useState<GuideTopicId>("understand");
  const [direction, setDirection] = useState<1 | -1>(1);
  const [selectedFireType, setSelectedFireType] = useState<FireType>("chemical_industrial");
  const prefersReducedMotion = Boolean(useReducedMotion());
  const topRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Record<GuideTopicId, HTMLButtonElement | null>>({
    understand: null,
    respond: null,
    prepare: null,
  });

  const playbook = PLAYBOOKS[selectedFireType];
  const activeIdx = GUIDE_TOPICS.findIndex((t) => t.id === activeTopic);
  const prevTopic = activeIdx > 0 ? GUIDE_TOPICS[activeIdx - 1] : null;
  const nextTopic = activeIdx < GUIDE_TOPICS.length - 1 ? GUIDE_TOPICS[activeIdx + 1] : null;

  const selectTopic = (
    topicId: GuideTopicId,
    opts?: { scrollTop?: boolean; dir?: 1 | -1 },
  ) => {
    const nextIdx = GUIDE_TOPICS.findIndex((t) => t.id === topicId);
    const computedDir: 1 | -1 = opts?.dir ?? (nextIdx >= activeIdx ? 1 : -1);
    setDirection(computedDir);
    setActiveTopic(topicId);

    if (opts?.scrollTop && topRef.current) {
      topRef.current.scrollIntoView({
        behavior: prefersReducedMotion ? "auto" : "smooth",
        block: "start",
      });
    }
  };

  const cycleTopic = (delta: 1 | -1) => {
    const count = GUIDE_TOPICS.length;
    const nextIdx = (activeIdx + delta + count) % count;
    const target = GUIDE_TOPICS[nextIdx];
    if (!target) return;
    selectTopic(target.id, { dir: delta });
  };

  const handleJumpToResponse = (fireType: FireType) => {
    setSelectedFireType(fireType);
    selectTopic("respond", { scrollTop: true, dir: 1 });
  };

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let targetIdx: number | null = null;
    let dir: 1 | -1 = 1;

    if (e.key === "ArrowRight") {
      targetIdx = (idx + 1) % GUIDE_TOPICS.length;
      dir = 1;
    } else if (e.key === "ArrowLeft") {
      targetIdx = (idx - 1 + GUIDE_TOPICS.length) % GUIDE_TOPICS.length;
      dir = -1;
    } else if (e.key === "Home") {
      targetIdx = 0;
      dir = -1;
    } else if (e.key === "End") {
      targetIdx = GUIDE_TOPICS.length - 1;
      dir = 1;
    }

    if (targetIdx === null) return;
    e.preventDefault();
    const targetTopic = GUIDE_TOPICS[targetIdx];
    selectTopic(targetTopic.id, { dir });
    tabRefs.current[targetTopic.id]?.focus();
  };

  const renderTopicHeader = (headingText: string, subtitleNode?: ReactNode) => (
    <div className="space-y-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="text-xl sm:text-2xl font-bold text-ink leading-tight">
          {headingText}
        </h2>
        <span className="inline-flex items-center text-xs font-semibold tabular-nums px-2.5 py-1 rounded-full bg-surface-muted text-ink-muted border border-border shrink-0">
          <span>
            การ์ด {activeIdx + 1} / {GUIDE_TOPICS.length}
          </span>
          <span className="hidden sm:inline">&nbsp;· ปัดซ้าย-ขวาได้</span>
        </span>
      </div>
      {subtitleNode}
    </div>
  );

  const renderCardPager = () => (
    <div className="pt-4 border-t border-border flex items-center justify-between gap-2">
      {prevTopic ? (
        <Button
          type="button"
          variant="outline"
          onClick={() => selectTopic(prevTopic.id, { scrollTop: true, dir: -1 })}
          className="min-h-[44px] h-auto px-3 py-2 rounded-xl border-border bg-ground hover:bg-muted text-xs sm:text-sm font-semibold text-ink gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{prevTopic.titleTh}</span>
        </Button>
      ) : (
        <span />
      )}
      {nextTopic && (
        <Button
          type="button"
          variant="outline"
          onClick={() => selectTopic(nextTopic.id, { scrollTop: true, dir: 1 })}
          className="min-h-[44px] h-auto px-3 py-2 rounded-xl border-border bg-ground hover:bg-muted text-xs sm:text-sm font-semibold text-ink gap-1.5 cursor-pointer ml-auto"
        >
          <span className="truncate">ถัดไป: {nextTopic.titleTh}</span>
          <ArrowRight className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
        </Button>
      )}
    </div>
  );

  return (
    <div ref={topRef} className="space-y-4 scroll-mt-20">
      {/* Top Header Bar */}
      <div className="px-1 space-y-1">
        <h1 className="text-xl sm:text-2xl font-bold text-ink leading-tight">
          คู่มือรู้ทันควันไฟและการรับมือ
        </h1>
        <p className="text-xs sm:text-sm text-ink-muted">
          แตะเลือกหัวข้อด้านบน หรือปัดซ้าย-ขวาบนการ์ดเพื่อสลับหน้า
        </p>
      </div>

      {/* Sliding Segmented Pill Topic Switcher */}
      <div
        role="tablist"
        aria-label="หัวข้อคู่มือรับมือไฟไหม้"
        className="grid grid-cols-3 gap-1 p-1.5 rounded-2xl border border-border bg-surface-muted"
      >
        {GUIDE_TOPICS.map((topic, idx) => {
          const active = activeTopic === topic.id;
          const TopicIcon = topic.Icon;
          return (
            <div key={topic.id} className="relative">
              {active && (
                <motion.span
                  layoutId="guide-topic-active"
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.08 }
                      : { type: "spring", stiffness: 420, damping: 32 }
                  }
                  className="absolute inset-0 rounded-xl bg-surface border border-border/90 shadow-xs"
                  aria-hidden="true"
                />
              )}
              <button
                ref={(el) => {
                  tabRefs.current[topic.id] = el;
                }}
                id={`guide-tab-${topic.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`guide-panel-${topic.id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => selectTopic(topic.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`relative z-10 w-full min-h-[46px] px-2.5 sm:px-3.5 py-2 rounded-xl flex items-center justify-center sm:justify-start gap-2 text-left cursor-pointer transition-colors duration-150 ${
                  active
                    ? "text-ink font-bold"
                    : "text-ink-muted hover:text-ink font-medium"
                }`}
              >
                <TopicIcon
                  className={
                    active
                      ? "w-4 h-4 shrink-0 text-primary"
                      : "w-4 h-4 shrink-0 text-ink-muted"
                  }
                  strokeWidth={active ? 2.3 : 1.9}
                  aria-hidden="true"
                />
                <span className="text-xs sm:text-sm truncate">{topic.titleTh}</span>
              </button>
            </div>
          );
        })}
      </div>

      {/* 3D Stacked Card Deck Container (depth sheets sit underneath active card) */}
      <div className="guide-deck-viewport relative pb-3">
        {/* Draggable Active Front Card */}
        <AnimatePresence mode="wait" custom={direction} initial={false}>
          <motion.div
            key={activeTopic}
            custom={direction}
            variants={prefersReducedMotion ? REDUCED_DECK_VARIANTS : DECK_VARIANTS}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{
              duration: prefersReducedMotion ? 0.08 : 0.18,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="relative z-20"
          >
            <DeckCardSurface
              topicId={activeTopic}
              prefersReducedMotion={prefersReducedMotion}
              onSwipe={cycleTopic}
            >
              {activeTopic === "understand" && (
                <>
                  {renderTopicHeader(
                    FIRE_GUIDE_INTRO.titleTh,
                    <p className="max-w-[68ch] text-base text-ink leading-relaxed">
                      {FIRE_GUIDE_INTRO.leadTh}
                    </p>,
                  )}

                  <div className="rounded-xl border border-border overflow-hidden">
                    <div className="px-4 py-2.5 bg-ground border-b border-border flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-ink">
                        ไฟไหม้ที่เจอบ่อยในไทย และควันแต่ละแบบอันตรายอย่างไร
                      </h3>
                    </div>

                    <div className="hidden sm:block overflow-x-auto">
                      <table className="w-full text-left border-collapse text-sm">
                        <thead>
                          <tr className="border-b border-border bg-ground/60 text-xs font-bold text-ink-muted">
                            <th className="py-2.5 px-4">ไฟไหม้แบบไหน</th>
                            <th className="py-2.5 px-4">มักเกิดจาก</th>
                            <th className="py-2.5 px-4">ควันอันตรายอย่างไร</th>
                            <th className="py-2.5 px-4 text-right">ทำอย่างไร</th>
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
                            <strong className="text-ink">มักเกิดจาก:</strong> {row.causeTh}
                          </p>
                          <p className="text-sm text-ink leading-relaxed">
                            <strong className="text-ink">อันตรายจากควัน:</strong> {row.smokeRiskTh}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-xl bg-danger-bg border border-danger-border p-3.5 flex items-start gap-2.5 text-sm text-danger">
                    <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                    <p className="leading-relaxed font-medium">{FIRE_GUIDE_INTRO.smokeTruthTh}</p>
                  </div>

                  {renderCardPager()}
                </>
              )}

              {activeTopic === "respond" && (
                <>
                  {renderTopicHeader(
                    "ถ้าเจอไฟไหม้หรือควัน ทำอย่างไร",
                    <p className="max-w-[68ch] text-base text-ink-muted leading-relaxed">
                      เลือกแบบที่ใกล้เคียงที่สุด แล้วทำตาม 3 ขั้นนี้ พร้อมดูว่าหน้ากากช่วยได้แค่ไหน
                    </p>,
                  )}

                  <div
                    role="group"
                    aria-label="เลือกประเภทไฟไหม้"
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
                      หน้ากากช่วยได้แค่ไหน: {playbook.maskGuidanceTh}
                    </div>
                  </div>

                  {renderCardPager()}
                </>
              )}

              {activeTopic === "prepare" && (
                <>
                  <div className="space-y-3">
                    {renderTopicHeader("เตรียมไว้ก่อนเกิดเหตุ")}
                    <ul className="space-y-2.5">
                      {PREPAREDNESS_CHECKLIST.map((item, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2.5 text-sm sm:text-base text-ink leading-relaxed"
                        >
                          <CheckCircle2 className="w-4 h-4 text-monitor shrink-0 mt-1" aria-hidden="true" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="pt-4 border-t border-border space-y-2.5">
                    <h3 className="text-sm font-bold text-ink">เบอร์ฉุกเฉิน (แตะเพื่อโทรได้เลย)</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {EMERGENCY_CONTACTS.map((contact) => (
                        <a
                          key={contact.number}
                          href={`tel:${contact.number}`}
                          className="min-h-[46px] px-3 py-2 rounded-xl border border-danger-border bg-danger-bg hover:opacity-90 text-danger font-bold text-sm flex items-center justify-center gap-2 transition-opacity"
                        >
                          <Phone className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span className="tabular-nums">{contact.labelTh}</span>
                        </a>
                      ))}
                    </div>
                  </div>

                  <section
                    aria-label="ลมรอบบ้านตอนนี้"
                    className="rounded-xl bg-ground border border-border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-monitor-bg border border-monitor-border text-monitor flex items-center justify-center shrink-0">
                        <Wind className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-ink">
                            {homePlace ? `ลมรอบ ${homePlace.nameTh} ตอนนี้` : "เช็กลมรอบบ้าน"}
                          </span>
                          {homePlace && homeAmbientAssessment.plumeDirectionTh && (
                            <Badge className="h-auto px-2 py-0.5 text-xs font-semibold bg-monitor-bg text-monitor border border-monitor-border tabular-nums">
                              ควันลอยไปทิศ{homeAmbientAssessment.plumeDirectionTh} ·{" "}
                              {homeAmbientAssessment.windSpeedKmh?.toFixed(1) ?? "-"} กม./ชม.
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-ink-muted leading-relaxed">
                          {!homePlace
                            ? "ยังไม่ได้เลือกบ้าน เลือกก่อนแล้วจะเห็นว่าควันลอยไปทางไหน"
                            : windLoading
                              ? "กำลังโหลดข้อมูลลม..."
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
                          เลือกบ้าน
                        </Button>
                      )}
                      <Button
                        type="button"
                        onClick={onOpenWindTool}
                        className="w-full sm:w-auto min-h-[44px] h-auto px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-sm font-bold gap-1.5 cursor-pointer"
                      >
                        <Compass className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>ดูทิศลมแบบละเอียด</span>
                      </Button>
                    </div>
                  </section>

                  {renderCardPager()}
                </>
              )}
            </DeckCardSurface>
          </motion.div>
        </AnimatePresence>

        {/* Bottom-peeking 3D Back-Card Depth Layers */}
        <div
          aria-hidden="true"
          className="pointer-events-none relative z-10 mx-3 h-3 -mt-1.5 rounded-b-2xl border border-t-0 border-border bg-surface/90 shadow-xs"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none relative z-0 mx-6 h-2.5 -mt-1 rounded-b-2xl border border-t-0 border-border bg-surface-muted/80"
        />
      </div>
    </div>
  );
}
