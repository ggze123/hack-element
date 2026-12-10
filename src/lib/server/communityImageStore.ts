import { randomUUID } from "node:crypto";
import {
  COMMUNITY_IMAGE_PATH_REGEX,
  type CommunityImageRef,
} from "@/lib/community/communityPost";
import {
  getSupabaseAdmin,
  getSupabaseStorageBucket,
} from "@/lib/server/supabaseAdmin";

export const MAX_COMMUNITY_IMAGE_BYTES = 1_500_000;

export type DetectedImageMime = "image/webp" | "image/jpeg" | "image/png";

const MIME_EXTENSIONS: Record<DetectedImageMime, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
};

/** Inspects actual file magic bytes instead of trusting client Content-Type headers. */
export function detectImageMimeFromMagicBytes(bytes: Uint8Array): DetectedImageMime | null {
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  return null;
}

export function isValidCommunityImagePath(path: string): boolean {
  return (
    typeof path === "string" &&
    !path.startsWith("/") &&
    !path.includes("..") &&
    COMMUNITY_IMAGE_PATH_REGEX.test(path)
  );
}

export type UploadCommunityImageResult =
  | { readonly ok: true; readonly image: CommunityImageRef }
  | { readonly ok: false; readonly status: number; readonly messageTh: string };

function formatBangkokYearMonth(nowMs: number): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date(nowMs));
  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  return `${year}-${month}`;
}

export async function uploadCommunityImage(
  bytes: Uint8Array,
  nowMs: number = Date.now()
): Promise<UploadCommunityImageResult> {
  if (bytes.byteLength === 0) {
    return { ok: false, status: 400, messageTh: "ยังไม่ได้เลือกไฟล์รูปภาพ" };
  }
  if (bytes.byteLength > MAX_COMMUNITY_IMAGE_BYTES) {
    return {
      ok: false,
      status: 413,
      messageTh: "ไฟล์รูปใหญ่เกิน 1.5 MB กรุณาลองเลือกรูปอื่นหรือย่อขนาดลง",
    };
  }
  const mime = detectImageMimeFromMagicBytes(bytes);
  if (!mime) {
    return {
      ok: false,
      status: 415,
      messageTh: "รองรับเฉพาะไฟล์รูปภาพ JPG, PNG หรือ WebP เท่านั้น",
    };
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return {
      ok: false,
      status: 503,
      messageTh: "ระบบอัปโหลดรูปยังไม่เปิดใช้ (ยังไม่ได้ตั้งค่า Supabase)",
    };
  }

  const bucket = getSupabaseStorageBucket();
  const path = `posts/${formatBangkokYearMonth(nowMs)}/${randomUUID()}.${MIME_EXTENSIONS[mime]}`;

  try {
    const { error } = await supabase.storage.from(bucket).upload(path, bytes, {
      contentType: mime,
      cacheControl: "31536000",
      upsert: false,
    });
    if (error) {
      return {
        ok: false,
        status: 502,
        messageTh: "อัปโหลดรูปขึ้นระบบไม่สำเร็จ ลองใหม่อีกครั้ง",
      };
    }
    const { data } = supabase.storage.from(bucket).getPublicUrl(path);
    return {
      ok: true,
      image: { url: data.publicUrl, path },
    };
  } catch {
    return {
      ok: false,
      status: 502,
      messageTh: "อัปโหลดรูปขึ้นระบบไม่สำเร็จ ลองใหม่อีกครั้ง",
    };
  }
}

export async function deleteCommunityImages(paths: readonly string[]): Promise<void> {
  const validPaths = [...new Set(paths.filter(isValidCommunityImagePath))];
  if (validPaths.length === 0) return;
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  try {
    await supabase.storage.from(getSupabaseStorageBucket()).remove(validPaths);
  } catch {
    // Best-effort cleanup so a storage error does not leave a deleted post stuck.
  }
}
