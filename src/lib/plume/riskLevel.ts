import { PLUME_CONFIG, type PlumeExposureState } from "@/lib/plume/plumeEngine";

export type RiskLevel = 1 | 2 | 3 | 4;
export type RiskTone = "monitor" | "caution" | "danger" | "neutral";

/** Labels for the four steps of the home risk meter, lowest first. */
export const RISK_STEP_LABELS = ["ต่ำ", "เฝ้าระวัง", "ระวังมาก", "สูง"] as const;

export interface HomeRiskSummary {
  /** null when the risk cannot be assessed (for example wind data failed to load). */
  readonly level: RiskLevel | null;
  readonly tone: RiskTone;
  /** Short label for the chip, e.g. "ความเสี่ยงต่ำ". */
  readonly label: string;
  /** One-line verdict shown as the hero heading. Never claims the area is safe. */
  readonly headline: string;
}

/**
 * Maps a home plume assessment state to the four-step risk meter used on the home screen.
 * "ต่ำ" means no hotspot was detected nearby, not that the area is safe; the reason text
 * from the plume engine keeps the satellite caveat.
 */
export function summarizeHomeRisk(
  state: PlumeExposureState,
  options: { readonly hotspotDataOk?: boolean; readonly windSpeedKmh?: number | null } = {}
): HomeRiskSummary {
  // When the satellite feed failed, "no hotspot nearby" only means nothing was checked.
  if (options.hotspotDataOk === false && state === "NO_NEARBY_HOTSPOT_DETECTED") {
    return {
      level: null,
      tone: "neutral",
      label: "ยังบอกไม่ได้",
      headline: "ยังเช็กสัญญาณไฟไหม้รอบบ้านไม่ได้ อย่าเพิ่งวางใจ",
    };
  }
  switch (state) {
    case "NO_NEARBY_HOTSPOT_DETECTED":
      return {
        level: 1,
        tone: "monitor",
        label: "ความเสี่ยงต่ำ",
        headline: "ยังไม่พบสัญญาณไฟไหม้ใกล้บ้านคุณ",
      };
    case "OUT_OF_RANGE_MONITOR":
      return {
        level: 1,
        tone: "monitor",
        label: "ความเสี่ยงต่ำ",
        headline: "มีสัญญาณไฟไหม้ แต่อยู่ไกลจากบ้านคุณ",
      };
    case "UPWIND_MONITOR":
      return {
        level: 2,
        tone: "caution",
        label: "เฝ้าระวัง",
        headline: "มีสัญญาณไฟไหม้ใกล้บ้าน แต่ลมพัดควันไปทางอื่น",
      };
    case "CALM_OR_NEAR_RADIAL_CAUTION": {
      const isActuallyCalm =
        typeof options.windSpeedKmh !== "number" ||
        !Number.isFinite(options.windSpeedKmh) ||
        options.windSpeedKmh < PLUME_CONFIG.CALM_WIND_KMH;
      return {
        level: 3,
        tone: "caution",
        label: "ระวังมาก",
        headline: isActuallyCalm
          ? "ลมแทบไม่พัด ควันอาจลอยค้างรอบบ้าน"
          : "ไฟไหม้อยู่ใกล้บ้าน ควันอาจกระจายมาได้ทุกทาง",
      };
    }
    case "DOWNWIND_HIGH_RISK":
      return {
        level: 4,
        tone: "danger",
        label: "ความเสี่ยงสูง",
        headline: "ลมกำลังพัดควันมาทางบ้านคุณ",
      };
    case "UNLOCATED_INCIDENT_WIND":
    case "DATA_UNAVAILABLE":
      return {
        level: null,
        tone: "neutral",
        label: "ยังบอกไม่ได้",
        headline: "ยังโหลดข้อมูลลมไม่ได้ อย่าเพิ่งวางใจ",
      };
  }
}

export type Pm25Band = "good" | "moderate" | "sensitive" | "unhealthy";

/** Thai PM2.5 bands (µg/m³, 24-hour standard 37.5). */
export function pm25Band(value: number): Pm25Band {
  if (value <= 25) return "good";
  if (value <= 37.5) return "moderate";
  if (value <= 75) return "sensitive";
  return "unhealthy";
}

export const PM25_BAND_LABEL: Record<Pm25Band, string> = {
  good: "ดี",
  moderate: "ปานกลาง",
  sensitive: "เริ่มมีผลต่อสุขภาพ",
  unhealthy: "มีผลต่อสุขภาพ",
};

export const PM25_STANDARD_UGM3 = 37.5;
