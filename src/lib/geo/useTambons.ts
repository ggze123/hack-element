"use client";

import { useEffect, useSyncExternalStore } from "react";
import { getLoadedTambons, loadTambons, subscribeTambons, type TambonIndex } from "@/lib/geo";

/**
 * Starts loading the subdistrict list once `enabled` is true and re-renders when it arrives.
 * Until then (or if loading fails) search simply covers districts and zones.
 */
export function useTambons(enabled = true): TambonIndex | null {
  const tambons = useSyncExternalStore(subscribeTambons, getLoadedTambons, () => null);

  useEffect(() => {
    if (enabled && !tambons) {
      loadTambons().catch(() => {
        // Offline or chunk failed: district search keeps working; the next open retries.
      });
    }
  }, [enabled, tambons]);

  return tambons;
}
