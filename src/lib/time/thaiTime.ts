const BANGKOK = "Asia/Bangkok";

function bangkokParts(iso: string): { day: string; hour: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: BANGKOK,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return { day: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) };
}

/** The hour as Thai people say it: ตี 3, 9 โมง, บ่าย 3, 5 โมงเย็น, 3 ทุ่ม. */
export function spokenThaiHour(iso: string): string {
  const h = bangkokParts(iso).hour;
  if (h === 0) return "เที่ยงคืน";
  if (h <= 5) return `ตี ${h}`;
  if (h <= 11) return `${h} โมง`;
  if (h === 12) return "เที่ยง";
  if (h <= 15) return `บ่าย ${h - 12}`;
  if (h <= 18) return `${h - 12} โมงเย็น`;
  return `${h - 18} ทุ่ม`;
}

/** "วันนี้" / "เมื่อวาน" / "" (older) for `iso`, judged against `nowIso` in Bangkok time. */
export function thaiDayWord(iso: string, nowIso: string): string {
  const day = bangkokParts(iso).day;
  const today = bangkokParts(nowIso).day;
  if (day === today) return "วันนี้";
  const yesterday = bangkokParts(new Date(new Date(nowIso).getTime() - 86_400_000).toISOString()).day;
  return day === yesterday ? "เมื่อวาน" : "";
}
