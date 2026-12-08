"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useRef, type ReactNode } from "react";

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];
/** Only the first few blocks stagger; anything further down is off-screen anyway. */
const MAX_STAGGERED = 6;
const STAGGER_MS = 50;

/**
 * Blur-fade between main tabs: the old tab fades out quickly, then the new tab's
 * top-level blocks (cards, sections) rise out of a blur one after another, the same
 * feel as the Blur Fade used on the news rows. No animation on first load or when
 * the device asks for reduced motion.
 */
export function TabTransition({ tabKey, children }: { tabKey: string; children: ReactNode }) {
  const reduceMotion = useReducedMotion();
  // Tab last shown; a ref call for the same tab (first load, re-render) never animates.
  const shownTabRef = useRef<string | null>(null);

  const staggerBlocks = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node) return;
      const isSwitch = shownTabRef.current !== null && shownTabRef.current !== tabKey;
      shownTabRef.current = tabKey;
      if (!isSwitch || reduceMotion) return;
      // Animate the blocks of the panel: the wrapper's single child is the panel root.
      const root = node.childElementCount === 1 ? node.firstElementChild : node;
      const blocks = Array.from(root?.children ?? []).slice(0, MAX_STAGGERED);
      blocks.forEach((block, i) => {
        block.animate(
          [
            { opacity: 0, transform: "translateY(12px)", filter: "blur(6px)" },
            { opacity: 1, transform: "none", filter: "blur(0px)" },
          ],
          { duration: 380, delay: i * STAGGER_MS, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" }
        );
      });
    },
    [reduceMotion, tabKey]
  );

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={tabKey}
        ref={staggerBlocks}
        exit={{ opacity: 0, transition: { duration: reduceMotion ? 0 : 0.12, ease: EASE_OUT } }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
