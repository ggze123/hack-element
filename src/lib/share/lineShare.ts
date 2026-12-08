import type { FireType } from "@/data/playbooks";
import { assertNoForbiddenEntities } from "@/lib/compliance/forbiddenGuard";
import { getGeoIndex, getLoadedTambons, resolveByCode, type TambonIndex } from "@/lib/geo";
import type { GeoIndex, GeoPlace } from "@/lib/geo/types";
import type { PlumeAssessment } from "@/lib/plume/plumeEngine";

export interface DeepLinkIncident {
  readonly fireType: FireType;
  readonly place: GeoPlace;
  readonly tsSec: number;
  readonly isStale: boolean;
  readonly ageHours: number;
}

const FIRE_TYPE_TO_CODE: Readonly<Record<FireType, "c" | "w" | "a">> = {
  chemical_industrial: "c",
  wildfire_open_burn: "w",
  ambiguous_precautionary: "a",
};

const CODE_TO_FIRE_TYPE: Readonly<Record<string, FireType>> = {
  c: "chemical_industrial",
  w: "wildfire_open_burn",
  a: "ambiguous_precautionary",
};

const MAX_FUTURE_SKEW_SEC = 300;
const STALE_AFTER_SEC = 6 * 3600;
const MAX_LINE_ENCODED_BYTES = 1500;

export function buildIncidentDeepLink(
  origin: string,
  fireType: FireType,
  placeCode: string,
  tsSec: number = Math.floor(Date.now() / 1000)
): string {
  const cleanOrigin = origin.replace(/\/+$/, "");
  const params = new URLSearchParams({
    t: FIRE_TYPE_TO_CODE[fireType],
    l: placeCode,
    ts: String(Math.floor(tsSec)),
  });
  return `${cleanOrigin}/?${params.toString()}`;
}

export function parseIncidentDeepLink(
  searchParams: Pick<URLSearchParams, "get">,
  geoIndex: GeoIndex = getGeoIndex(),
  nowMs: number = Date.now(),
  tambons: TambonIndex | null = getLoadedTambons()
): DeepLinkIncident | null {
  const tParam = searchParams.get("t");
  const lParam = searchParams.get("l");
  const tsParam = searchParams.get("ts");

  if (!tParam || !lParam || !tsParam) {
    return null;
  }

  const fireType = CODE_TO_FIRE_TYPE[tParam];
  if (!fireType) {
    return null;
  }

  const place = resolveByCode(lParam, geoIndex, tambons);
  if (!place) {
    return null;
  }

  const tsSec = Number(tsParam);
  if (!Number.isInteger(tsSec) || tsSec <= 0) {
    return null;
  }

  const nowSec = Math.floor(nowMs / 1000);
  if (tsSec > nowSec + MAX_FUTURE_SKEW_SEC) {
    return null;
  }

  const ageSec = Math.max(0, nowSec - tsSec);
  const ageHours = Math.floor(ageSec / 3600);

  return {
    fireType,
    place,
    tsSec,
    isStale: ageSec > STALE_AFTER_SEC,
    ageHours,
  };
}

function formatBangkokTimeHHMM(isoString: string): string {
  try {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return "--:--";
    const formatter = new Intl.DateTimeFormat("th-TH", {
      timeZone: "Asia/Bangkok",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    return formatter.format(date);
  } catch {
    return "--:--";
  }
}

export function buildLineShareText(params: {
  fireType: FireType;
  incidentPlace: GeoPlace;
  assessment: PlumeAssessment;
  deepLink: string;
  checkedAtIso?: string;
}): string {
  const { fireType, incidentPlace, assessment, deepLink, checkedAtIso = new Date().toISOString() } = params;
  const windPhrase = assessment.plumeDirectionTh
    ? `ควันไปทิศ${assessment.plumeDirectionTh}`
    : "รอเช็กทิศลม";
  const timePhrase = formatBangkokTimeHHMM(checkedAtIso);
  const fireShortTag =
    fireType === "wildfire_open_burn"
      ? "เตือนไฟป่า"
      : fireType === "chemical_industrial"
        ? "เตือนไฟไหม้สารเคมี"
        : "เตือนควันไฟ";
  const cautionHint =
    fireType === "wildfire_open_burn"
      ? "ปิดห้อง/ใส่ N95 นอกบ้าน"
      : "ปิดประตูหน้าต่าง (N95 กันก๊าซพิษไม่ได้)";

  const formatMsg = (placeLabel: string, hint: string) =>
    [
      `[ทันไฟ] ${fireShortTag} ${placeLabel}`,
      `${timePhrase} น. ${windPhrase} · ${hint}`,
      `ปภ.1784/199 เช็กบ้านคุณ: ${deepLink}`,
    ].join("\n");

  let text = formatMsg(incidentPlace.fullLabelTh, cautionHint);
  if (encodeURIComponent(text).length > MAX_LINE_ENCODED_BYTES) {
    const compactHint =
      fireType === "wildfire_open_burn" ? "ปิดห้อง/N95" : "ปิดห้อง (N95 ไม่กันก๊าซ)";
    text = formatMsg(incidentPlace.nameTh, compactHint);
  }

  assertNoForbiddenEntities(text);

  if (encodeURIComponent(text).length > MAX_LINE_ENCODED_BYTES) {
    throw new Error("LINE share message exceeds 1500 encoded bytes budget.");
  }

  return text;
}

export function buildLineShareUrl(shareText: string): string {
  assertNoForbiddenEntities(shareText);
  return `https://line.me/R/msg/text/?${encodeURIComponent(shareText)}`;
}

export async function copyTextWithFallback(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand('copy') fallback for LINE WebView / HTTP contexts
  }

  try {
    if (typeof document === "undefined") {
      return false;
    }
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
