"use client";

import { useEffect } from "react";

/** Overshooting ease: the button springs a little past full size on release. */
const SPRING_EASE = "cubic-bezier(0.34, 1.56, 0.64, 1)";
const PRESSABLE = "button, [role='button'], [role='tab'], [data-press]";

/**
 * Gives every button a tactile press: it shrinks while held and springs back on release.
 * Elements marked `data-ripple` also get a ripple spreading from the touch point
 * (the Magic UI Ripple Button technique). Uses the Web Animations API on the standalone
 * `scale` property, so it never fights the Tailwind transition or transform classes.
 * Skipped entirely when the device asks for reduced motion.
 */
export function PressFeedback() {
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const held = new Map<HTMLElement, Animation>();

    const targetOf = (event: Event): HTMLElement | null => {
      const el = (event.target as Element | null)?.closest?.(PRESSABLE);
      if (!(el instanceof HTMLElement)) return null;
      if (el.matches(":disabled, [aria-disabled='true'], [data-no-press]")) return null;
      return el;
    };

    const ripple = (el: HTMLElement, event: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height);
      const dot = document.createElement("span");
      dot.setAttribute("aria-hidden", "true");
      Object.assign(dot.style, {
        position: "absolute",
        left: `${event.clientX - rect.left - size / 2}px`,
        top: `${event.clientY - rect.top - size / 2}px`,
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: "9999px",
        background: "currentColor",
        opacity: "0",
        pointerEvents: "none",
      });
      el.appendChild(dot);
      dot
        .animate(
          [
            { transform: "scale(0)", opacity: 0.28 },
            { transform: "scale(2.4)", opacity: 0 },
          ],
          { duration: 600, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
        )
        .finished.finally(() => dot.remove());
    };

    const onDown = (event: PointerEvent) => {
      if (reduced.matches || event.button !== 0) return;
      const el = targetOf(event);
      if (!el) return;
      held.get(el)?.cancel();
      held.set(
        el,
        el.animate([{ scale: "1" }, { scale: "0.96" }], {
          duration: 90,
          easing: "ease-out",
          fill: "forwards",
        })
      );
      if (el.hasAttribute("data-ripple")) ripple(el, event);
    };

    const release = () => {
      for (const [el, pressAnim] of held) {
        pressAnim.cancel();
        el.animate([{ scale: "0.96" }, { scale: "1" }], { duration: 420, easing: SPRING_EASE });
      }
      held.clear();
    };

    document.addEventListener("pointerdown", onDown, { passive: true });
    document.addEventListener("pointerup", release, { passive: true });
    document.addEventListener("pointercancel", release, { passive: true });
    window.addEventListener("blur", release);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("pointerup", release);
      document.removeEventListener("pointercancel", release);
      window.removeEventListener("blur", release);
      release();
    };
  }, []);

  return null;
}
