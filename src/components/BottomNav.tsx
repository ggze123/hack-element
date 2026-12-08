"use client";

import { BookOpen, House, Map, Newspaper, Phone, X } from "lucide-react";
import { useState } from "react";

export type MainTab = "home" | "map" | "news" | "guide";

const TABS: ReadonlyArray<{ id: MainTab; label: string; Icon: typeof House }> = [
  { id: "home", label: "บ้านฉัน", Icon: House },
  { id: "map", label: "แผนที่", Icon: Map },
  { id: "news", label: "ข่าว", Icon: Newspaper },
  { id: "guide", label: "คู่มือ", Icon: BookOpen },
];

const EMERGENCY_NUMBERS = [
  { number: "199", label: "แจ้งเหตุเพลิงไหม้" },
  { number: "1669", label: "เจ็บป่วยฉุกเฉิน" },
  { number: "1784", label: "ปภ. สาธารณภัย" },
] as const;

export function BottomNav({
  activeTab,
  onChange,
}: {
  activeTab: MainTab;
  onChange: (tab: MainTab) => void;
}) {
  return (
    <nav
      aria-label="เมนูหลัก"
      className="fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-md rounded-[24px] bg-shell shadow-[0_12px_32px_-12px_rgba(0,0,0,0.45)] dark:border dark:border-shell-soft"
    >
      <ul className="grid grid-cols-4 px-1.5">
        {TABS.map(({ id, label, Icon }) => {
          const active = id === activeTab;
          return (
            <li key={id}>
              <button
                type="button"
                onClick={() => onChange(id)}
                aria-current={active ? "page" : undefined}
                className={`relative w-full min-h-[64px] flex flex-col items-center justify-center gap-1 text-xs cursor-pointer transition-colors duration-150 ${
                  active ? "text-on-shell font-semibold" : "text-on-shell-muted hover:text-on-shell"
                }`}
              >
                <Icon className="w-[22px] h-[22px]" aria-hidden="true" strokeWidth={active ? 2.3 : 1.9} />
                <span>{label}</span>
                {active && (
                  <span className="absolute top-1.5 h-1 w-5 rounded-full bg-primary" aria-hidden="true" />
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Floating emergency-call button that stays above the bottom nav on every tab. */
export function EmergencyCallButton() {
  const [open, setOpen] = useState(false);

  return (
    <div className="fixed right-4 z-50 bottom-[calc(92px+env(safe-area-inset-bottom))] flex flex-col items-end gap-2">
      {open && (
        <ul
          id="emergency-numbers"
          aria-label="เบอร์โทรฉุกเฉิน"
          className="bg-surface border border-border rounded-2xl p-1.5 shadow-lg min-w-[230px]"
        >
          {EMERGENCY_NUMBERS.map((e) => (
            <li key={e.number}>
              <a
                href={`tel:${e.number}`}
                className="flex items-center justify-between gap-3 min-h-[48px] px-3 rounded-xl hover:bg-danger-bg"
              >
                <span className="text-sm text-ink">{e.label}</span>
                <span className="text-lg font-bold text-danger tabular-nums">{e.number}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="emergency-numbers"
        className="min-h-[48px] px-4 rounded-full bg-danger-solid text-white font-bold flex items-center gap-1.5 shadow-lg cursor-pointer active:scale-95 transition-transform duration-150"
      >
        {open ? (
          <X className="w-5 h-5" aria-hidden="true" />
        ) : (
          <Phone className="w-5 h-5" aria-hidden="true" />
        )}
        <span>{open ? "ปิด" : "โทรฉุกเฉิน"}</span>
      </button>
    </div>
  );
}
