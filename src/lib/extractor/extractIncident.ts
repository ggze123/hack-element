import {
  CHAIN_SHARE_PATTERNS,
  CHEMICAL_KEYWORDS,
  DANGEROUS_ADVICE_PATTERNS,
  OFFICIAL_REF_PATTERNS,
  TIMESTAMP_PATTERNS,
  URL_STRIP_REGEX,
  WILDFIRE_KEYWORDS,
} from "@/data/keywords";
import type { FireType, MessageSignalCode } from "@/data/playbooks";
import type { GeoIndex, GeoPlace } from "@/lib/geo/types";

export interface ExtractedIncident {
  readonly fireType: FireType;
  readonly matchedPlace: GeoPlace | null;
  readonly candidatePlaces: readonly GeoPlace[];
  readonly signalCodes: readonly MessageSignalCode[];
  readonly strippedUrlCount: number;
  readonly needsManualLocation: boolean;
  readonly needsDisambiguation: boolean;
}

const EXPLICIT_MUANG_REGEX = /(?:อ\.|อำเภอ)\s*เมือง/;
const ZIP_CODE_REGEX = /\b(\d{5})\b/g;

function countKeywordHits(text: string, keywords: readonly string[]): number {
  let count = 0;
  for (const kw of keywords) {
    if (text.includes(kw)) count += 1;
  }
  return count;
}

function classifyFireType(text: string): FireType {
  const chemHits = countKeywordHits(text, CHEMICAL_KEYWORDS);
  const wildHits = countKeywordHits(text, WILDFIRE_KEYWORDS);

  // Chemical wins whenever chemical + wildfire keywords appear together (precautionary max)
  if (chemHits > 0) {
    return "chemical_industrial";
  }
  if (wildHits > 0) {
    return "wildfire_open_burn";
  }
  return "ambiguous_precautionary";
}

function dedupePlacesByAmphoe(places: GeoPlace[]): GeoPlace[] {
  const byAmphoe = new Map<string, GeoPlace>();
  for (const place of places) {
    const existing = byAmphoe.get(place.amphoeCode);
    if (!existing) {
      byAmphoe.set(place.amphoeCode, place);
    } else if (existing.level === "amphoe" && place.level === "alias") {
      // Alias gives finer landmark precision within the exact same amphoe
      byAmphoe.set(place.amphoeCode, place);
    }
  }
  return Array.from(byAmphoe.values());
}

function findProvinceHints(text: string, geoIndex: GeoIndex): string[] {
  const matched: string[] = [];
  for (const [provinceCode, amphoes] of geoIndex.amphoesByProvinceCode.entries()) {
    const provinceTh = amphoes[0]?.provinceTh;
    if (!provinceTh) continue;
    const altNames =
      provinceTh === "กรุงเทพมหานคร"
        ? ["กรุงเทพมหานคร", "กรุงเทพฯ", "กรุงเทพ", "กทม"]
        : [provinceTh];
    if (altNames.some((n) => text.includes(n))) {
      matched.push(provinceCode);
    }
  }
  return matched;
}

function groupPlacesByNameLongestFirst(geoIndex: GeoIndex): [string, GeoPlace[]][] {
  const byName = new Map<string, GeoPlace[]>();
  for (const place of geoIndex.places) {
    const list = byName.get(place.nameTh);
    if (list) {
      list.push(place);
    } else {
      byName.set(place.nameTh, [place]);
    }
  }
  return Array.from(byName.entries()).sort((a, b) => b[0].length - a[0].length);
}

function collectLocationMatches(
  sanitizedText: string,
  geoIndex: GeoIndex
): { places: GeoPlace[]; ambiguousMuangWithoutProvince: boolean } {
  const provinceHints = findProvinceHints(sanitizedText, geoIndex);
  const matched: GeoPlace[] = [];
  const groupedNames = groupPlacesByNameLongestFirst(geoIndex);

  // Track unmatched remainder so shorter substrings inside a longer match aren't double-counted,
  // while collecting ALL provinces sharing a duplicate district name (e.g. จอมทอง, เฉลิมพระเกียรติ).
  let searchPool = sanitizedText;

  for (const [nameTh, group] of groupedNames) {
    if (nameTh === "เมือง") {
      continue;
    }

    const khetTargets = group.filter((p) => p.prefixTh === "เขต");
    const amphoeTargets = group.filter((p) => p.prefixTh === "อำเภอ");
    const prefixedKhet = `เขต${nameTh}`;
    const prefixedAmpShort = `อ.${nameTh}`;
    const prefixedAmpLong = `อำเภอ${nameTh}`;

    if (khetTargets.length > 0 && searchPool.includes(prefixedKhet)) {
      matched.push(...khetTargets);
      searchPool = searchPool.replaceAll(prefixedKhet, " ");
      continue;
    }

    if (
      amphoeTargets.length > 0 &&
      (searchPool.includes(prefixedAmpLong) || searchPool.includes(prefixedAmpShort))
    ) {
      matched.push(...amphoeTargets);
      searchPool = searchPool.replaceAll(prefixedAmpLong, " ").replaceAll(prefixedAmpShort, " ");
      continue;
    }

    if (searchPool.includes(nameTh)) {
      if (nameTh.length <= 3) {
        // Short 2-3 char Thai district names (คง, สอง, ลอง, พาน, ปาย, ฝาง, ...) require explicit prefix OR province context
        const provScoped = group.filter((p) => provinceHints.includes(p.provinceCode));
        if (provScoped.length > 0) {
          matched.push(...provScoped);
          searchPool = searchPool.replaceAll(nameTh, " ");
        }
      } else {
        matched.push(...group);
        searchPool = searchPool.replaceAll(nameTh, " ");
      }
    }
  }

  // Fallback check: 5-digit postal code mentions
  for (const match of sanitizedText.matchAll(ZIP_CODE_REGEX)) {
    const zip = match[1];
    for (const amphoe of geoIndex.amphoes) {
      if (amphoe.zips.includes(zip)) {
        matched.push(amphoe);
      }
    }
  }

  // Handle "อ.เมือง" / "อำเภอเมือง" on remaining unmatched pool (works with or without trailing spaces)
  let ambiguousMuangWithoutProvince = false;
  if (EXPLICIT_MUANG_REGEX.test(searchPool)) {
    if (provinceHints.length === 1) {
      const targetCode = `${provinceHints[0]}01`;
      const provMuang = geoIndex.byCode.get(targetCode);
      if (provMuang) {
        matched.push(provMuang);
      }
    } else if (provinceHints.length === 0) {
      ambiguousMuangWithoutProvince = true;
      const defaultMuangCodes = ["1101", "5001", "2101", "2001", "1301", "1201"];
      for (const code of defaultMuangCodes) {
        const p = geoIndex.byCode.get(code);
        if (p) matched.push(p);
      }
    }
  }

  // Filter out province-mismatched amphoes if explicit province hint(s) exist and matched >= 1 inside those provinces
  let collapsed = dedupePlacesByAmphoe(matched);
  if (provinceHints.length > 0 && !ambiguousMuangWithoutProvince) {
    const scoped = collapsed.filter((p) => provinceHints.includes(p.provinceCode));
    if (scoped.length > 0) {
      collapsed = scoped;
    }
  }

  return {
    places: collapsed,
    ambiguousMuangWithoutProvince,
  };
}

/**
 * Deterministically extracts allowlisted incident structure from pasted LINE text.
 * Never returns, echoes, stores, or logs rawText.
 */
export function extractIncidentFromText(rawText: string, geoIndex: GeoIndex): ExtractedIncident {
  const urlMatches = rawText.match(URL_STRIP_REGEX);
  const strippedUrlCount = urlMatches ? urlMatches.length : 0;

  const withoutUrls = rawText.replace(URL_STRIP_REGEX, " ").replace(/\s+/g, " ").trim();
  const thaiCharsCount = (withoutUrls.match(/[\u0E00-\u0E7F]/g) ?? []).length;

  if (strippedUrlCount > 0 && thaiCharsCount < 4) {
    return {
      fireType: "ambiguous_precautionary",
      matchedPlace: null,
      candidatePlaces: [],
      signalCodes: ["URL_ONLY_INPUT", "NO_TIMESTAMP", "NO_OFFICIAL_SOURCE"],
      strippedUrlCount,
      needsManualLocation: true,
      needsDisambiguation: false,
    };
  }

  const fireType = classifyFireType(withoutUrls);
  const { places, ambiguousMuangWithoutProvince } = collectLocationMatches(withoutUrls, geoIndex);

  const signalCodes: MessageSignalCode[] = [];
  const hasTimestamp = TIMESTAMP_PATTERNS.some((re) => re.test(withoutUrls));
  signalCodes.push(hasTimestamp ? "HAS_TIMESTAMP" : "NO_TIMESTAMP");

  if (CHAIN_SHARE_PATTERNS.test(withoutUrls)) {
    signalCodes.push("CHAIN_SHARE_LANGUAGE");
  }

  signalCodes.push(OFFICIAL_REF_PATTERNS.test(withoutUrls) ? "HAS_OFFICIAL_SOURCE" : "NO_OFFICIAL_SOURCE");

  if (fireType !== "wildfire_open_burn" && DANGEROUS_ADVICE_PATTERNS.test(withoutUrls)) {
    signalCodes.push("DANGEROUS_ADVICE_SIGNAL");
  }

  let matchedPlace: GeoPlace | null = null;
  let candidatePlaces: readonly GeoPlace[] = [];
  let needsDisambiguation = false;
  let needsManualLocation = false;

  if (ambiguousMuangWithoutProvince) {
    needsDisambiguation = true;
    candidatePlaces = places.slice(0, 6);
    signalCodes.push("AMBIGUOUS_LOCATION");
  } else if (places.length === 1) {
    matchedPlace = places[0];
  } else if (places.length > 1) {
    needsDisambiguation = true;
    candidatePlaces = places.slice(0, 6);
    const uniqueNamesCount = new Set(places.map((p) => p.nameTh)).size;
    signalCodes.push(uniqueNamesCount === 1 ? "AMBIGUOUS_LOCATION" : "MULTI_LOCATION_MENTION");
  } else {
    needsManualLocation = true;
  }

  return {
    fireType,
    matchedPlace,
    candidatePlaces,
    signalCodes,
    strippedUrlCount,
    needsManualLocation,
    needsDisambiguation,
  };
}
