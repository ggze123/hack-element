"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

const REVEAL_MS = 450;

/**
 * Switches between the light and dark theme. The new theme spreads out from the button
 * as a growing circle (Magic UI Animated Theme Toggler technique, View Transitions API).
 * Browsers without View Transitions, and devices asking for reduced motion, switch instantly.
 * Renders a neutral placeholder until mounted.
 */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const busyRef = useRef(false);

  useEffect(() => setMounted(true), []);

  const isDark = mounted && resolvedTheme === "dark";
  const label = isDark ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด";

  const toggle = () => {
    const next = isDark ? "light" : "dark";
    const root = document.documentElement;
    const apply = () => {
      // Flip the class now so the view transition snapshots the new theme;
      // next-themes then persists the choice and re-applies the same class.
      root.classList.toggle("dark", next === "dark");
      root.style.colorScheme = next;
      setTheme(next);
    };

    const button = buttonRef.current;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!button || reduced || typeof document.startViewTransition !== "function") {
      apply();
      return;
    }
    if (busyRef.current) return;
    busyRef.current = true;

    const { left, top, width, height } = button.getBoundingClientRect();
    const x = left + width / 2;
    const y = top + height / 2;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const radius = Math.hypot(Math.max(x, w - x), Math.max(y, h - y));
    // Percent units, measured against the snapshot box, stay correct on fractional display scaling.
    const at = `${(x / w) * 100}% ${(y / h) * 100}%`;
    const radiusPct = (radius / (Math.hypot(w, h) / Math.SQRT2)) * 100;

    root.dataset.themeReveal = "active";
    // Start fully clipped so the new theme never flashes before the animation begins.
    root.style.setProperty("--theme-reveal-from", `circle(0% at ${at})`);
    const transition = document.startViewTransition(() => flushSync(apply));
    transition.ready
      .then(() => {
        root.animate(
          { clipPath: [`circle(0% at ${at})`, `circle(${radiusPct}% at ${at})`] },
          {
            duration: REVEAL_MS,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            fill: "forwards",
            pseudoElement: "::view-transition-new(root)",
          }
        );
      })
      .catch(() => {});
    transition.finished
      .finally(() => {
        delete root.dataset.themeReveal;
        root.style.removeProperty("--theme-reveal-from");
        busyRef.current = false;
      })
      .catch(() => {});
  };

  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className={`inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-full border border-border bg-surface text-ink hover:bg-muted transition-colors duration-150 cursor-pointer ${className}`}
    >
      {mounted ? (
        <span
          key={isDark ? "sun" : "moon"}
          className="inline-flex animate-in spin-in-90 fade-in-0 zoom-in-75 duration-300"
        >
          {isDark ? (
            <Sun className="w-5 h-5" aria-hidden="true" />
          ) : (
            <Moon className="w-5 h-5" aria-hidden="true" />
          )}
        </span>
      ) : (
        <span className="w-5 h-5" aria-hidden="true" />
      )}
    </button>
  );
}
