export type GeolocationErrorCode = 1 | 2 | 3;

export interface DesktopDetectInput {
  readonly userAgent?: string;
  readonly maxTouchPoints?: number;
  readonly pointerCoarse?: boolean;
}

/**
 * Heuristic check for desktop/laptop browsers that lack hardware GPS and rely on Wi-Fi/ISP lookup.
 */
export function isLikelyDesktopDevice(env?: DesktopDetectInput): boolean {
  const ua =
    env?.userAgent ??
    (typeof navigator !== "undefined" ? navigator.userAgent : "");
  const maxTouchPoints =
    env?.maxTouchPoints ??
    (typeof navigator !== "undefined" ? navigator.maxTouchPoints ?? 0 : 0);
  const pointerCoarse =
    env?.pointerCoarse ??
    (typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(pointer: coarse)").matches
      : false);

  if (/Android|iPhone|iPad|iPod|CriOS|FxiOS|EdgiOS|Mobile/i.test(ua)) {
    return false;
  }
  // iPadOS Safari & Chrome often report "Macintosh" in desktop-site mode while having touch points > 1
  if (/Macintosh/i.test(ua) && maxTouchPoints > 1) {
    return false;
  }
  if (pointerCoarse) {
    return false;
  }
  return true;
}

export interface GeolocationErrorContext {
  readonly code?: number;
  readonly isSecureContext: boolean;
  readonly userAgent?: string;
  readonly maxTouchPoints?: number;
}

/**
 * Returns actionable Thai guidance when browser geolocation fails or is blocked by OS/browser settings.
 */
export function describeGeolocationError(input: GeolocationErrorContext): string {
  if (!input.isSecureContext) {
    return "เบราว์เซอร์บล็อกการหาตำแหน่งเพราะหน้าเว็บไม่ได้เปิดผ่าน HTTPS กรุณาเปิดผ่าน https:// หรือพิมพ์ชื่อซอย/ปักหมุดเองแทน";
  }

  const ua = input.userAgent ?? "";
  const isIpadOrIos =
    /iPad|iPhone|iPod|CriOS/i.test(ua) ||
    (/Macintosh/i.test(ua) && (input.maxTouchPoints ?? 0) > 1);

  if (input.code === 1) {
    if (/CriOS/i.test(ua)) {
      return "Chrome บน iPad/iPhone ยังไม่ได้รับสิทธิ์เข้าถึงตำแหน่งจากระบบ — เปิด การตั้งค่า > ความเป็นส่วนตัวและความปลอดภัย > บริการหาตำแหน่งที่ตั้ง > Chrome แล้วเลือก 'ในขณะที่ใช้งานแอป' และเปิด 'ตำแหน่งที่ตั้งจริง' จากนั้นลองใหม่ (หรือปักหมุดบนแผนที่แทนได้)";
    }
    if (isIpadOrIos) {
      return "iPad/iPhone ยังไม่ได้เปิดสิทธิ์ตำแหน่งให้เบราว์เซอร์นี้ — ตรวจที่ การตั้งค่า > ความเป็นส่วนตัวและความปลอดภัย > บริการหาตำแหน่งที่ตั้ง แล้วเปิด 'ตำแหน่งที่ตั้งจริง' หรือปักหมุดบนแผนที่แทนได้";
    }
    return "เบราว์เซอร์ยังไม่ได้รับอนุญาตให้ใช้ตำแหน่ง กดไอคอนตั้งค่าข้างช่อง URL เพื่ออนุญาต หรือพิมพ์ชื่อซอย/ปักหมุดบนแผนที่แทนได้";
  }

  if (input.code === 2) {
    return "เครื่องหาสัญญาณตำแหน่งไม่พบตอนนี้ ลองพิมพ์ชื่อซอย ตำบล หรือปักหมุดบนแผนที่แทนได้";
  }

  if (input.code === 3) {
    return "หาตำแหน่งใช้เวลานานเกินไป ลองกดใหม่อีกครั้ง หรือพิมพ์ชื่อซอย/ปักหมุดบนแผนที่แทนได้";
  }

  return "หาตำแหน่งไม่สำเร็จ ลองพิมพ์ชื่อซอย ตำบล หรือปักหมุดบนแผนที่แทนได้";
}
