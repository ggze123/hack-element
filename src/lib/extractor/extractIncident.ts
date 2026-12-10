import {
  CHAIN_SHARE_PATTERNS,
  CHEMICAL_KEYWORDS,
  DANGEROUS_ADVICE_PATTERNS,
  OFFICIAL_REF_PATTERNS,
  SOCIAL_MENTION_REGEX,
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
const THAI_PHONE_REGEX = /(?:^|[^\d])0\d{1,2}[-\s]?\d{3}[-\s]?\d{3,4}(?=$|[^\d])/g;
const HOUSE_OR_SOI_NUM_REGEX = /(?:บ้านเลขที่|เลขที่|ซอย|ซ\.|หมู่ที่|หมู่)\s*\d+(?:[/-]\d+)*/g;
const ZIP_CODE_REGEX = /(?:^|[^\d-])(\d{5})(?=$|[^\d-])/g;
const EXPLICIT_ZIP_PREFIX_REGEX = /(?:รหัสไปรษณีย์|ไปรษณีย์|ปณ\.?|zip)\s*:?\s*$/i;
const NON_ZIP_QUANTITY_PREFIX_REGEX =
  /(?:เสียหาย|มูลค่า|กว่า|ราว|ประมาณ|จำนวน|ถึง|เกิน|ราคา|เงิน|พื้นที่|เนื้อที่|อพยพ|ประชาชน|ผู้ป่วย|บาดเจ็บ|ถัง|ขนาด|เบอร์|โทร|เลขที่)\s*$/;
const NON_ZIP_UNIT_SUFFIX_REGEX =
  /^\s*(?:บาท|ไร่|งาน|ตร\.?ว\.?|ตร\.?ม\.?|ตาราง|เมตร|กม\.?|กิโล|ลิตร|ตัน|กก\.?|กรัม|คน|ราย|ครัวเรือน|หลัง|คัน|ถัง|กล่อง|ชิ้น|ชุด|เครื่อง|ขวด|ปี|วัน|ชั่วโมง|ชม\.|นาที|วินาที|ครั้ง|รอบ|ล้าน|แสน|หมื่น|พัน|%)/;

/**
 * 4+ char Thai amphoe names that frequently appear inside everyday Thai words or news prose.
 * Require explicit admin prefix (อ./อำเภอ/เขต) or matching province context to avoid false hits.
 */
const COMMON_WORD_AMPHOE_NAMES = new Set([
  "สังคม",
  "ชนบท",
  "สตึก",
  "เพ็ญ",
  "เสนา",
  "วัฒนา",
  "จะนะ",
  "สารภี",
  "พนม",
  "ไชโย",
  "สีดา",
  "มะขาม",
  "พร้าว",
  "อุทัย",
  "เมือง",
]);

/**
 * Short province names that appear verbatim inside everyday Thai words/prose
 * (e.g. "มากเลย", "แพร่กระจาย", "ตากแดด", "น่านฟ้า"). Require จ./จังหวัด/เมือง context.
 */
const AMBIGUOUS_COMMON_WORD_PROVINCES = new Set(["เลย", "แพร่", "ตาก", "น่าน"]);

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripExplicitProvinces(text: string, geoIndex: GeoIndex): string {
  let out = text.replace(
    /(?:จ\.|จังหวัด)\s*(?:กรุงเทพมหานคร|กรุงเทพฯ|กรุงเทพ|กทม\.?)/g,
    " "
  );
  for (const provinceTh of geoIndex.provinceNames) {
    const re = new RegExp(`(?:จ\\.|จังหวัด)\\s*${escapeRegExp(provinceTh)}`, "g");
    out = out.replace(re, " ");
  }
  return out;
}

function maskNonAmphoeProvinceNames(text: string, geoIndex: GeoIndex): string {
  let out = text.replace(/กรุงเทพมหานคร|กรุงเทพฯ|กรุงเทพ|กทม\.?/g, " ");
  const sortedProvinces = [...geoIndex.provinceNames].sort((a, b) => b.length - a.length);
  for (const provinceTh of sortedProvinces) {
    // พระนครศรีอยุธยา is both province 14 and amphoe 1401; only strip when prefixed with จ./จังหวัด
    if (provinceTh === "พระนครศรีอยุธยา") continue;
    out = out.replaceAll(provinceTh, " ");
  }
  return out;
}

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
    if (AMBIGUOUS_COMMON_WORD_PROVINCES.has(provinceTh)) {
      const explicitRe = new RegExp(`(?:จ\\.|จังหวัด|เมือง)\\s*${escapeRegExp(provinceTh)}`);
      if (explicitRe.test(text)) {
        matched.push(provinceCode);
      }
      continue;
    }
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

  // Strip explicit "จ.<province>" mentions first so province names like จ.พระนครศรีอยุธยา or จ.อุทัยธานี
  // never hijack district matching (e.g. อ.อุทัย or อ.พระนครศรีอยุธยา).
  let searchPool = stripExplicitProvinces(sanitizedText, geoIndex);

  const matchGroup = (nameTh: string, group: GeoPlace[]) => {
    if (nameTh === "เมือง") return;

    const khetTargets = group.filter((p) => p.prefixTh === "เขต");
    const amphoeTargets = group.filter((p) => p.prefixTh === "อำเภอ");
    const prefixedKhet = `เขต${nameTh}`;
    const prefixedAmpShort = `อ.${nameTh}`;
    const prefixedAmpLong = `อำเภอ${nameTh}`;

    if (khetTargets.length > 0 && searchPool.includes(prefixedKhet)) {
      const scopedKhet = khetTargets.filter((p) => provinceHints.includes(p.provinceCode));
      matched.push(...(scopedKhet.length > 0 ? scopedKhet : khetTargets));
      searchPool = searchPool.replaceAll(prefixedKhet, " ");
      return;
    }

    if (
      amphoeTargets.length > 0 &&
      (searchPool.includes(prefixedAmpLong) || searchPool.includes(prefixedAmpShort))
    ) {
      const scopedAmp = amphoeTargets.filter((p) => provinceHints.includes(p.provinceCode));
      matched.push(...(scopedAmp.length > 0 ? scopedAmp : amphoeTargets));
      searchPool = searchPool.replaceAll(prefixedAmpLong, " ").replaceAll(prefixedAmpShort, " ");
      return;
    }

    if (searchPool.includes(nameTh)) {
      if (nameTh.length <= 3 || COMMON_WORD_AMPHOE_NAMES.has(nameTh)) {
        const provScoped = group.filter((p) => provinceHints.includes(p.provinceCode));
        if (provScoped.length > 0) {
          matched.push(...provScoped);
          searchPool = searchPool.replaceAll(nameTh, " ");
        }
      } else {
        const provScoped = group.filter((p) => provinceHints.includes(p.provinceCode));
        matched.push(...(provScoped.length > 0 ? provScoped : group));
        searchPool = searchPool.replaceAll(nameTh, " ");
      }
    }
  };

  // Pass 1: match "เมือง..." districts and districts containing a province name (e.g. ตากใบ, บ้านตาก, ศรีเชียงใหม่)
  // BEFORE masking bare province names so province-substring masking never destroys them.
  const isPass1Name = (nameTh: string) =>
    nameTh !== "เมือง" &&
    (nameTh.startsWith("เมือง") ||
      geoIndex.provinceNames.some((prov) => prov !== nameTh && nameTh.includes(prov)));

  for (const [nameTh, group] of groupedNames) {
    if (isPass1Name(nameTh)) {
      matchGroup(nameTh, group);
    }
  }

  // Mask bare province names (except พระนครศรีอยุธยา) so อุทัยธานี/หนองบัวลำภู don't match อ.อุทัย/อ.หนองบัว
  searchPool = maskNonAmphoeProvinceNames(searchPool, geoIndex);

  // Pass 2: match remaining districts & aliases longest-first
  for (const [nameTh, group] of groupedNames) {
    if (!isPass1Name(nameTh)) {
      matchGroup(nameTh, group);
    }
  }

  // Postal code matching (guard against phone numbers and 5-digit monetary/area amounts)
  const textWithoutPhones = sanitizedText.replace(THAI_PHONE_REGEX, " ");
  for (const match of textWithoutPhones.matchAll(ZIP_CODE_REGEX)) {
    const zip = match[1];
    const matchStart = (match.index ?? 0) + match[0].indexOf(zip);
    const before = textWithoutPhones.slice(Math.max(0, matchStart - 30), matchStart);
    const after = textWithoutPhones.slice(matchStart + zip.length, matchStart + zip.length + 24);
    const hasExplicitZipCue = EXPLICIT_ZIP_PREFIX_REGEX.test(before);

    if (!hasExplicitZipCue) {
      if (matched.length > 0) continue;
      if (NON_ZIP_QUANTITY_PREFIX_REGEX.test(before) || NON_ZIP_UNIT_SUFFIX_REGEX.test(after)) {
        continue;
      }
    }

    for (const amphoe of geoIndex.amphoes) {
      if (amphoe.zips.includes(zip)) {
        matched.push(amphoe);
      }
    }
  }

  // Handle "อ.เมือง" / "อำเภอเมือง" on remaining unmatched pool (Bangkok has no อ.เมือง)
  let ambiguousMuangWithoutProvince = false;
  const nonBkkProvinceHints = provinceHints.filter((code) => code !== "10");
  if (EXPLICIT_MUANG_REGEX.test(searchPool)) {
    if (nonBkkProvinceHints.length === 1) {
      const targetCode = `${nonBkkProvinceHints[0]}01`;
      const provMuang = geoIndex.byCode.get(targetCode);
      if (provMuang) {
        matched.push(provMuang);
      }
    } else if (nonBkkProvinceHints.length > 1) {
      ambiguousMuangWithoutProvince = true;
      for (const provCode of nonBkkProvinceHints) {
        const provMuang = geoIndex.byCode.get(`${provCode}01`);
        if (provMuang) matched.push(provMuang);
      }
    } else {
      ambiguousMuangWithoutProvince = true;
      const defaultMuangCodes = ["1101", "5001", "2101", "2001", "1301", "1201"];
      for (const code of defaultMuangCodes) {
        const p = geoIndex.byCode.get(code);
        if (p) matched.push(p);
      }
    }
  }

  return {
    places: dedupePlacesByAmphoe(matched),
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

  // Strip URLs, @mentions, and '#' prefixes from hashtags (preserving hashtag Thai text)
  const withoutUrls = rawText
    .replace(URL_STRIP_REGEX, " ")
    .replace(SOCIAL_MENTION_REGEX, " ")
    .replace(/#/g, " ")
    .replace(/\s+/g, " ")
    .trim();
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

  // Strip phone & house/soi numbers before checking timestamp/hotline signals
  const signalText = withoutUrls
    .replace(THAI_PHONE_REGEX, " ")
    .replace(HOUSE_OR_SOI_NUM_REGEX, " ");

  const signalCodes: MessageSignalCode[] = [];
  const hasTimestamp = TIMESTAMP_PATTERNS.some((re) => re.test(signalText));
  signalCodes.push(hasTimestamp ? "HAS_TIMESTAMP" : "NO_TIMESTAMP");

  if (CHAIN_SHARE_PATTERNS.test(withoutUrls)) {
    signalCodes.push("CHAIN_SHARE_LANGUAGE");
  }

  signalCodes.push(OFFICIAL_REF_PATTERNS.test(signalText) ? "HAS_OFFICIAL_SOURCE" : "NO_OFFICIAL_SOURCE");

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
