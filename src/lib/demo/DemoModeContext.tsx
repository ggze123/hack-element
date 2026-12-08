"use client";

import { createContext, useContext } from "react";

/** True inside the /demo page, where every figure is simulated. Share features use it to label output. */
const DemoModeContext = createContext(false);

export const DemoModeProvider = DemoModeContext.Provider;

export function useIsDemoMode(): boolean {
  return useContext(DemoModeContext);
}

/** Put in front of any text shared out of the demo, so a simulated alert is never passed on as real. */
export const DEMO_SHARE_PREFIX = "[ทันไฟ โหมดทดลอง · ข้อมูลจำลอง ไม่ใช่เหตุการณ์จริง]";
