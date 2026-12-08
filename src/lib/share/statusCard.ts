import type { RiskLevel, RiskTone } from "@/lib/plume/riskLevel";

export interface StatusCardData {
  /** District name, or null when the user chose to hide it. */
  readonly placeName: string | null;
  readonly level: RiskLevel | null;
  readonly tone: RiskTone;
  readonly levelLabel: string;
  readonly headline: string;
  readonly pm25: number | null;
  readonly pm25Label: string | null;
  readonly nearestKm: number | null;
  readonly checkedAtIso: string;
  readonly siteUrl: string;
  /** True when made in the demo: the card and text then say the figures are simulated. */
  readonly isDemo?: boolean;
}

export const DEMO_CARD_LABEL = "โหมดทดลอง · ข้อมูลจำลอง ไม่ใช่เหตุการณ์จริง";

const TONE_BG: Record<RiskTone, string> = {
  monitor: "#1F6B45",
  caution: "#9A560C",
  danger: "#A8231A",
  neutral: "#4A3B33",
};

export function formatCardTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("th-TH", {
    timeZone: "Asia/Bangkok",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

/** Plain-text version of the card, used for LINE text sharing and as the share-sheet caption. */
export function buildStatusShareText(data: StatusCardData): string {
  const where = data.placeName ? `รอบบ้าน (${data.placeName})` : "รอบบ้าน";
  const levelPart = data.level !== null ? `ระดับ ${data.level}/4 ${data.levelLabel}` : data.levelLabel;
  const lines = [
    ...(data.isDemo ? [`[${DEMO_CARD_LABEL}]`] : []),
    `[ทันไฟ] สถานะ${where} ${formatCardTime(data.checkedAtIso)} น.`,
    `${levelPart}: ${data.headline}`,
  ];
  const facts: string[] = [];
  if (data.pm25 !== null) facts.push(`PM2.5 ${Math.round(data.pm25)} µg/m³${data.pm25Label ? ` (${data.pm25Label})` : ""}`);
  if (data.nearestKm !== null) facts.push(`สัญญาณไฟไหม้ใกล้บ้านสุด ${Math.round(data.nearestKm)} กม.`);
  if (facts.length > 0) lines.push(facts.join(" · "));
  lines.push(`เช็กบ้านคุณได้ที่ ${data.siteUrl}`);
  return lines.join("\n");
}

type Measure = (text: string) => number;

/** Splits text into lines no wider than maxWidth. Thai has no spaces, so it breaks on word segments. */
export function wrapText(text: string, maxWidth: number, measure: Measure): string[] {
  const segments: string[] = [];
  const Segmenter = (Intl as unknown as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
  if (Segmenter) {
    for (const s of new Segmenter("th", { granularity: "word" }).segment(text)) segments.push(s.segment);
  } else {
    segments.push(...Array.from(text));
  }

  const lines: string[] = [];
  let current = "";
  for (const seg of segments) {
    const next = current + seg;
    if (measure(next) <= maxWidth || current.length === 0) {
      current = next;
    } else {
      lines.push(current.trimEnd());
      current = seg.trimStart();
    }
  }
  if (current.trim().length > 0) lines.push(current.trimEnd());
  return lines;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Draws a 1080×1080 status card and returns it as a PNG blob. Browser only. */
export async function renderStatusCardPng(data: StatusCardData): Promise<Blob> {
  const size = 1080;
  const pad = 88;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is not available");

  const family = getComputedStyle(document.body).fontFamily || "sans-serif";
  try {
    await Promise.all([
      document.fonts.load(`700 80px ${family}`, "ทันไฟ"),
      document.fonts.load(`400 40px ${family}`, "ทันไฟ"),
    ]);
  } catch {
    // Fall back to whatever font is available
  }
  const font = (weight: number, px: number) => `${weight} ${px}px ${family}`;

  ctx.fillStyle = TONE_BG[data.tone];
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = "rgba(255,255,255,0.07)";
  ctx.beginPath();
  ctx.arc(size - 120, 140, 300, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#FFFFFF";
  ctx.textBaseline = "alphabetic";

  ctx.font = font(700, 44);
  ctx.fillText("ทันไฟ", pad, pad + 40);
  ctx.font = font(400, 34);
  ctx.globalAlpha = 0.85;
  const time = `${formatCardTime(data.checkedAtIso)} น.`;
  ctx.fillText(time, size - pad - ctx.measureText(time).width, pad + 38);
  ctx.globalAlpha = 1;

  if (data.isDemo) {
    ctx.font = font(700, 30);
    const tagW = ctx.measureText(DEMO_CARD_LABEL).width + 48;
    ctx.fillStyle = "#FDE68A";
    ctx.beginPath();
    ctx.roundRect(pad, pad + 84, tagW, 58, 29);
    ctx.fill();
    ctx.fillStyle = "#3B2A05";
    ctx.fillText(DEMO_CARD_LABEL, pad + 24, pad + 124);
    ctx.fillStyle = "#FFFFFF";
  }

  let y = 330;
  ctx.font = font(400, 40);
  ctx.globalAlpha = 0.9;
  ctx.fillText(data.placeName ? `สถานะรอบบ้าน · ${data.placeName}` : "สถานะรอบบ้าน", pad, y);
  ctx.globalAlpha = 1;

  y += 104;
  ctx.font = font(700, 92);
  const levelText = data.level !== null ? data.levelLabel : "ยังบอกไม่ได้";
  ctx.fillText(levelText, pad, y);

  y += 78;
  ctx.font = font(500, 46);
  for (const line of wrapText(data.headline, size - pad * 2, (t) => ctx.measureText(t).width).slice(0, 2)) {
    ctx.fillText(line, pad, y);
    y += 62;
  }

  if (data.level !== null) {
    const segW = (size - pad * 2 - 3 * 14) / 4;
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i < data.level ? "#FFFFFF" : "rgba(255,255,255,0.25)";
      roundRect(ctx, pad + i * (segW + 14), 700, segW, 16, 8);
      ctx.fill();
    }
    ctx.fillStyle = "#FFFFFF";
  }

  const stats: { value: string; label: string }[] = [];
  if (data.pm25 !== null) {
    stats.push({ value: String(Math.round(data.pm25)), label: `PM2.5${data.pm25Label ? ` · ${data.pm25Label}` : ""}` });
  }
  if (data.nearestKm !== null) {
    stats.push({ value: `${Math.round(data.nearestKm)} กม.`, label: "สัญญาณไฟไหม้ใกล้สุด" });
  }
  stats.forEach((s, i) => {
    const x = pad + i * 440;
    ctx.font = font(700, 76);
    ctx.fillText(s.value, x, 850);
    ctx.font = font(400, 32);
    ctx.globalAlpha = 0.85;
    ctx.fillText(s.label, x, 900);
    ctx.globalAlpha = 1;
  });

  // Footer: disclaimer on its own line(s), site address on the line below, so they never overlap.
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  ctx.fillRect(pad, 932, size - pad * 2, 2);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = font(400, 28);
  ctx.globalAlpha = 0.85;
  let footY = 978;
  const disclaimer = "ข้อมูลจากดาวเทียมและค่าคาดการณ์ ใช้เตือนเบื้องต้น ไม่ได้รับรองว่าปลอดภัย";
  for (const line of wrapText(disclaimer, size - pad * 2, (t) => ctx.measureText(t).width).slice(0, 2)) {
    ctx.fillText(line, pad, footY);
    footY += 38;
  }
  ctx.globalAlpha = 1;
  ctx.font = font(700, 28);
  const host = data.siteUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");
  ctx.fillText(host, pad, footY + 2);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("toBlob failed"))), "image/png");
  });
}
