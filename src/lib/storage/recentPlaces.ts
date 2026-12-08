import { getGeoIndex, resolveByCode } from "@/lib/geo";
import type { GeoIndex, GeoPlace } from "@/lib/geo/types";

/** Recently picked places, kept only on this device (codes only, no coordinates). */
export const RECENT_PLACES_STORAGE_KEY = "thunfire_recent_places_v1";
export const MAX_RECENT_PLACES = 5;

function readCodes(): string[] {
  try {
    if (typeof window === "undefined") return [];
    const raw = window.localStorage.getItem(RECENT_PLACES_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((c): c is string => typeof c === "string" && c.length > 0).slice(0, MAX_RECENT_PLACES);
  } catch {
    return [];
  }
}

export function readRecentPlaces(geoIndex: GeoIndex = getGeoIndex()): GeoPlace[] {
  return readCodes()
    .map((code) => resolveByCode(code, geoIndex))
    .filter((p): p is GeoPlace => p !== null);
}

/** Moves the code to the front, dropping duplicates and anything past the limit. */
export function rememberRecentPlace(code: string): void {
  try {
    if (typeof window === "undefined" || !code) return;
    const next = [code, ...readCodes().filter((c) => c !== code)].slice(0, MAX_RECENT_PLACES);
    window.localStorage.setItem(RECENT_PLACES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or LINE WebView SecurityError
  }
}

export function clearRecentPlaces(): void {
  try {
    if (typeof window !== "undefined") window.localStorage.removeItem(RECENT_PLACES_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

/**
 * Splits `text` around the first case-insensitive occurrence of `query` so the match can be
 * highlighted. Returns a single unmatched part when there is no match.
 */
export function splitForHighlight(text: string, query: string): { text: string; match: boolean }[] {
  const q = query.trim().toLowerCase();
  if (!q) return [{ text, match: false }];
  const idx = text.toLowerCase().indexOf(q);
  if (idx < 0) return [{ text, match: false }];
  const parts = [
    { text: text.slice(0, idx), match: false },
    { text: text.slice(idx, idx + q.length), match: true },
    { text: text.slice(idx + q.length), match: false },
  ];
  return parts.filter((p) => p.text.length > 0);
}
