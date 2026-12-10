const MAX_LONGEST_EDGE = 1280;
const ENCODE_QUALITY = 0.82;
const DIRECT_ACCEPT_BYTES = 1_400_000;
const SUPPORTED_DIRECT_TYPES = new Set(["image/webp", "image/jpeg", "image/png"]);

export interface CompressedImageResult {
  readonly file: File;
  readonly originalBytes: number;
  readonly compressedBytes: number;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function decodeImageDimensions(file: File): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file);
    return {
      width: bitmap.width,
      height: bitmap.height,
      draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
      cleanup: () => bitmap.close(),
    };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("IMAGE_DECODE_FAILED"));
      el.src = objectUrl;
    });
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

/**
 * Resizes an image so its longest edge is <= 1280px and encodes as WebP (~150-250 KB),
 * falling back to JPEG if WebP encoding is unavailable.
 */
export async function compressImageForUpload(file: File): Promise<CompressedImageResult> {
  const originalBytes = file.size;
  if (typeof document === "undefined") {
    return { file, originalBytes, compressedBytes: originalBytes };
  }

  const decoded = await decodeImageDimensions(file);
  try {
    const longest = Math.max(decoded.width, decoded.height);
    const scale = longest > MAX_LONGEST_EDGE ? MAX_LONGEST_EDGE / longest : 1;
    const targetWidth = Math.max(1, Math.round(decoded.width * scale));
    const targetHeight = Math.max(1, Math.round(decoded.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return { file, originalBytes, compressedBytes: originalBytes };
    }
    decoded.draw(ctx, targetWidth, targetHeight);

    let blob = await canvasToBlob(canvas, "image/webp", ENCODE_QUALITY);
    let ext = "webp";
    if (!blob || blob.type !== "image/webp") {
      blob = await canvasToBlob(canvas, "image/jpeg", ENCODE_QUALITY);
      ext = "jpg";
    }
    if (!blob) {
      return { file, originalBytes, compressedBytes: originalBytes };
    }

    if (
      scale === 1 &&
      blob.size >= originalBytes &&
      originalBytes <= DIRECT_ACCEPT_BYTES &&
      SUPPORTED_DIRECT_TYPES.has(file.type)
    ) {
      return { file, originalBytes, compressedBytes: originalBytes };
    }

    const baseName = file.name.replace(/\.[^.]+$/, "") || "photo";
    const compressedFile = new File([blob], `${baseName}.${ext}`, {
      type: blob.type || (ext === "webp" ? "image/webp" : "image/jpeg"),
    });
    return {
      file: compressedFile,
      originalBytes,
      compressedBytes: compressedFile.size,
    };
  } finally {
    decoded.cleanup();
  }
}
