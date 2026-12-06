export const CHEMICAL_KEYWORDS = [
  "สารเคมี",
  "โรงงาน",
  "โกดัง",
  "นิคม",
  "ถังแก๊ส",
  "ระเบิด",
  "ควันดำ",
  "เม็ดโฟม",
  "พลาสติก",
  "กลิ่นฉุน",
  "แสบตา",
  "กากอันตราย",
] as const;

export const WILDFIRE_KEYWORDS = [
  "ไฟป่า",
  "เผาอ้อย",
  "เผาตอซัง",
  "เผาหญ้า",
  "เผาโล่ง",
  "ดอย",
  "แนวกันไฟ",
  "จุดความร้อน",
] as const;

/**
 * Strict timestamp evidence: calendar dates or numeric times only.
 * Explicitly excludes vague words like "วันนี้", "เมื่อกี้", "ด่วน".
 */
export const TIMESTAMP_PATTERNS: readonly RegExp[] = [
  /\d{1,2}\s*(?:ม\.ค\.|ก\.พ\.|มี\.ค\.|เม\.ย\.|พ\.ค\.|มิ\.ย\.|ก\.ค\.|ส\.ค\.|ก\.ย\.|ต\.ค\.|พ\.ย\.|ธ\.ค\.|มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม)/i,
  /\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?/,
  /(?:เวลา\s*)?\d{1,2}[:.]\d{2}\s*น\.?/i,
];

export const CHAIN_SHARE_PATTERNS = /แชร์ต่อ|ส่งต่อด่วน|รีบแชร์|บอกต่อด่วน|เตือนภัยด่วน/i;

export const OFFICIAL_REF_PATTERNS = /ปภ\.?|1784|199|กรมควบคุมมลพิษ|GISTDA|กรมอุตุ/i;

export const DANGEROUS_ADVICE_PATTERNS = /ผ้าชุบน้ำ|N95/i;

export const URL_STRIP_REGEX = /(?:https?:\/\/\S+|fb\.watch\/\S+|www\.\S+|line\.me\/\S+)/gi;
