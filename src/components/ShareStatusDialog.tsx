"use client";

import { Download, MessageCircle, Share2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useIsDemoMode } from "@/lib/demo/DemoModeContext";
import { buildLineShareUrl } from "@/lib/share/lineShare";
import {
  buildStatusShareText,
  renderStatusCardPng,
  type StatusCardData,
} from "@/lib/share/statusCard";

interface ShareStatusDialogProps {
  open: boolean;
  onClose: () => void;
  /** Card content without the place-name choice; the dialog decides whether to include it. */
  data: Omit<StatusCardData, "placeName"> | null;
  placeName: string | null;
}

export function ShareStatusDialog({ open, onClose, data, placeName }: ShareStatusDialogProps) {
  const isDemo = useIsDemoMode();
  const [showPlace, setShowPlace] = useState(true);
  const [image, setImage] = useState<{ blob: Blob; url: string } | null>(null);
  const [failed, setFailed] = useState(false);

  const cardData = useMemo<StatusCardData | null>(
    () => (data ? { ...data, placeName: showPlace ? placeName : null, isDemo } : null),
    [data, placeName, showPlace, isDemo]
  );

  useEffect(() => {
    if (!open || !cardData) return;
    let cancelled = false;
    let url: string | null = null;
    setImage(null);
    setFailed(false);
    renderStatusCardPng(cardData)
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setImage({ blob, url });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [open, cardData]);

  const shareText = cardData ? buildStatusShareText(cardData) : "";
  const lineShareUrl = useMemo(() => {
    if (!shareText) return null;
    try {
      return buildLineShareUrl(shareText);
    } catch {
      return null;
    }
  }, [shareText]);
  const fileName = "thunfire-status.png";

  const handleShareImage = async () => {
    if (!image) return;
    const file = new File([image.blob], fileName, { type: "image/png" });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] })) {
      try {
        await nav.share({ files: [file], text: shareText, title: "สถานะรอบบ้านจากทันไฟ" });
      } catch {
        // User closed the share sheet
      }
      return;
    }
    handleDownload();
    toast.info("เครื่องนี้แชร์รูปตรง ๆ ไม่ได้ เลยบันทึกรูปไว้ให้แล้ว ส่งต่อในแชตได้เลย");
  };

  const handleDownload = () => {
    if (!image) return;
    const a = document.createElement("a");
    a.href = image.url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md bg-surface border-border text-ink rounded-3xl p-5 max-h-[90dvh] overflow-y-auto">
        <DialogHeader className="text-left">
          <DialogTitle className="text-lg font-bold text-ink">แชร์สถานะรอบบ้าน</DialogTitle>
          <DialogDescription className="text-sm text-ink-muted">
            ส่งให้ครอบครัวหรือเพื่อนบ้านดูในแชต รูปนี้ทำขึ้นในเครื่องคุณเอง ไม่ได้ส่งไปเก็บที่ไหน
          </DialogDescription>
        </DialogHeader>

        <div className="aspect-square w-full overflow-hidden rounded-2xl border border-border bg-muted">
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element -- local blob preview
            <img src={image.url} alt={shareText} className="w-full h-full object-cover" />
          ) : failed ? (
            <p className="p-6 text-sm text-ink-muted">สร้างรูปไม่สำเร็จ ใช้ปุ่มส่งข้อความทาง LINE แทนได้</p>
          ) : (
            <Skeleton className="w-full h-full rounded-none bg-muted" />
          )}
        </div>

        {placeName && (
          <label className="flex items-center justify-between gap-3 min-h-[44px] cursor-pointer">
            <span className="text-sm text-ink">แสดงชื่อพื้นที่ในรูป</span>
            <input
              type="checkbox"
              checked={showPlace}
              onChange={(e) => setShowPlace(e.target.checked)}
              className="w-5 h-5 accent-[var(--primary)] cursor-pointer"
            />
          </label>
        )}

        <div className="grid gap-2">
          <button
            type="button"
            onClick={() => void handleShareImage()}
            disabled={!image}
            className="min-h-[50px] rounded-2xl bg-primary text-primary-foreground font-semibold inline-flex items-center justify-center gap-2 cursor-pointer hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            <Share2 className="w-5 h-5" aria-hidden="true" />
            แชร์รูป
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleDownload}
              disabled={!image}
              className="min-h-[46px] rounded-2xl border border-border bg-surface text-ink font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer hover:bg-muted disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              บันทึกรูป
            </button>
            {lineShareUrl ? (
              <a
                href={lineShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[46px] rounded-2xl bg-[#04883A] hover:bg-[#037030] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <MessageCircle className="w-4 h-4" aria-hidden="true" />
                ส่งทาง LINE
              </a>
            ) : (
              <button
                type="button"
                disabled
                aria-disabled="true"
                className="min-h-[46px] rounded-2xl bg-[#04883A] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 opacity-50 cursor-not-allowed"
              >
                <MessageCircle className="w-4 h-4" aria-hidden="true" />
                ส่งทาง LINE
              </button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
