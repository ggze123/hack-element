"use client";

import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CloudDownload,
  ExternalLink,
  Eye,
  ImagePlus,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { BrandMark } from "@/components/BrandMark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { NewsItem } from "@/data/fireNewsArchive";
import {
  COMMUNITY_GROUP,
  COMMUNITY_MAX_IMAGES,
  COMMUNITY_TEXT_MAX,
  type CommunityImageRef,
} from "@/lib/community/communityPost";
import { compressImageForUpload } from "@/lib/community/imageCompress";
import type { ApifySyncSummary } from "@/lib/server/apifyGroupSync";
import type { CommunityDraft } from "@/lib/server/communityStore";

const CODE_KEY = "thunfire_submit_code";
const LOCK_UNTIL_KEY = "thunfire_submit_lock_until";
const POLL_INTERVAL_MS = 3500;
const MAX_POLL_ATTEMPTS = 60;

interface LockoutFields {
  locked?: boolean;
  lockedUntilMs?: number;
  retryAfterSec?: number;
  remainingAttempts?: number;
}

interface ApiResult extends LockoutFields {
  ok: boolean;
  messageTh?: string;
  item?: NewsItem;
  removedCount?: number;
}

interface AdminQueueResponse extends LockoutFields {
  ok: boolean;
  messageTh?: string;
  pending?: CommunityDraft[];
  approved?: Array<{ item: NewsItem }>;
}

interface ApifySyncResponse extends LockoutFields {
  ok: boolean;
  status?: string;
  runId?: string;
  messageTh?: string;
  summary?: ApifySyncSummary;
}

function formatLockoutCountdown(remainingMs: number): string {
  const totalSec = Math.max(1, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

interface DraftEditState {
  text: string;
  postUrl: string;
  images: CommunityImageRef[];
  uploading: boolean;
  busy: "approve" | "reject" | null;
  error: string | null;
}

async function callCommunityJson<T>(
  method: "POST" | "PATCH" | "DELETE",
  body: Record<string, unknown>,
  url = "/api/community"
): Promise<T & { ok: boolean; messageTh?: string }> {
  try {
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = (await res.json()) as T & { ok?: boolean; messageTh?: string };
    return res.ok
      ? ({ ...json, ok: true } as T & { ok: boolean; messageTh?: string })
      : ({
          ...json,
          ok: false,
          messageTh: json.messageTh ?? "เกิดข้อผิดพลาด ลองใหม่อีกครั้ง",
        } as T & { ok: boolean; messageTh?: string });
  } catch {
    return {
      ok: false,
      messageTh: "เชื่อมต่อไม่ได้ เช็กอินเทอร์เน็ตแล้วลองใหม่",
    } as T & { ok: boolean; messageTh?: string };
  }
}

async function uploadImageFile(
  file: File,
  submitCode: string
): Promise<
  | { ok: true; image: CommunityImageRef }
  | ({ ok: false; messageTh: string } & LockoutFields)
> {
  try {
    const { file: compressed } = await compressImageForUpload(file);
    const form = new FormData();
    form.append("file", compressed);
    const res = await fetch("/api/community/images", {
      method: "POST",
      headers: { "x-submit-code": submitCode.trim() },
      body: form,
    });
    const json = (await res.json()) as {
      ok?: boolean;
      image?: CommunityImageRef;
      messageTh?: string;
    } & LockoutFields;
    if (!res.ok || !json.ok || !json.image) {
      return {
        ok: false,
        messageTh: json.messageTh ?? "อัปโหลดรูปไม่สำเร็จ",
        locked: json.locked,
        lockedUntilMs: json.lockedUntilMs,
        retryAfterSec: json.retryAfterSec,
      };
    }
    return { ok: true, image: json.image };
  } catch {
    return { ok: false, messageTh: "เตรียมหรืออัปโหลดรูปไม่สำเร็จ ลองเลือกรูปอื่น" };
  }
}

function ImageAttachmentGrid({
  images,
  disabled,
  uploading,
  onSelectFiles,
  onRemoveImage,
}: {
  images: readonly CommunityImageRef[];
  disabled: boolean;
  uploading: boolean;
  onSelectFiles: (files: FileList | null) => void;
  onRemoveImage: (path: string) => void;
}) {
  const inputId = useId();
  const remaining = COMMUNITY_MAX_IMAGES - images.length;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={inputId} className="text-sm font-semibold text-ink">
          รูปภาพประกอบ <span className="font-normal text-ink-muted">(ไม่บังคับ · สูงสุด {COMMUNITY_MAX_IMAGES} รูป)</span>
        </label>
        {remaining > 0 && (
          <label
            htmlFor={inputId}
            className={`min-h-[40px] px-3 py-1.5 rounded-xl border border-border bg-ground hover:bg-muted text-xs font-bold text-ink inline-flex items-center gap-1.5 cursor-pointer ${
              disabled || uploading ? "opacity-50 pointer-events-none" : ""
            }`}
          >
            {uploading ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <ImagePlus className="w-4 h-4 text-primary" aria-hidden="true" />
            )}
            <span>{uploading ? "กำลังย่อและอัปโหลด…" : "เพิ่มรูปภาพ"}</span>
          </label>
        )}
        <input
          id={inputId}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          disabled={disabled || uploading || remaining <= 0}
          onChange={(e) => {
            onSelectFiles(e.target.files);
            e.target.value = "";
          }}
          className="sr-only"
        />
      </div>

      <p className="text-xs text-caution bg-caution-bg border border-caution-border rounded-lg px-2.5 py-1.5">
        ตรวจรูปก่อนอัปโหลดทุกครั้ง: ห้ามลงรูปที่เห็นป้ายชื่อโรงงาน/บริษัท ทะเบียนรถ หรือใบหน้าบุคคลชัดเจน
      </p>

      {images.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {images.map((img, idx) => (
            <div key={img.path} className="relative aspect-[4/3] rounded-xl overflow-hidden border border-border bg-ground">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={img.url}
                alt={`รูปประกอบ ${idx + 1}`}
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                disabled={disabled}
                onClick={() => onRemoveImage(img.path)}
                aria-label={`ลบรูปที่ ${idx + 1}`}
                className="absolute top-1.5 right-1.5 min-h-[32px] min-w-[32px] rounded-full bg-shell/85 text-on-shell hover:bg-danger-solid hover:text-white inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function PreviewCard({ item }: { item: NewsItem }) {
  return (
    <article className="bg-surface border border-border rounded-2xl p-4 space-y-2.5">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-full bg-primary text-primary-foreground px-2.5 py-0.5 font-bold">ล่าสุด</span>
        <span className="rounded-full border border-border bg-ground px-2 py-0.5 font-semibold inline-flex items-center gap-1">
          <Users className="w-3 h-3 text-primary" aria-hidden="true" />
          ข่าวจากอาสาในพื้นที่
        </span>
        <span className="font-semibold text-ink-muted">
          {item.displayDateTh} · {item.placeLabelTh}
        </span>
      </div>
      <h3 className="text-lg font-bold text-ink leading-snug">{item.titleTh}</h3>
      <p className="text-sm text-ink-muted leading-relaxed">{item.summaryTh}</p>
      {item.imageUrls && item.imageUrls.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {item.imageUrls.map((url, idx) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={url}
              src={url}
              alt={`ตัวอย่างรูป ${idx + 1}`}
              className="w-full aspect-[4/3] object-cover rounded-lg border border-border"
            />
          ))}
        </div>
      )}
      <p className="text-xs text-ink-muted pt-2 border-t border-border">ที่มา: {item.sourceNameTh}</p>
    </article>
  );
}

/** Page where admins post news with photos, sync Facebook group posts via Apify, and moderate the queue. */
export function CommunitySubmitClient() {
  const ids = { code: useId(), text: useId(), url: useId(), maxPosts: useId() };
  const [code, setCode] = useState("");
  const [text, setText] = useState("");
  const [postUrl, setPostUrl] = useState("");
  const [manualImages, setManualImages] = useState<CommunityImageRef[]>([]);
  const [manualUploading, setManualUploading] = useState(false);
  const [busy, setBusy] = useState<"preview" | "post" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ item: NewsItem; removedCount: number } | null>(null);

  const [posted, setPosted] = useState<readonly NewsItem[]>([]);
  const [pending, setPending] = useState<readonly CommunityDraft[]>([]);
  const [draftEdits, setDraftEdits] = useState<Record<string, DraftEditState>>({});
  const [queueLoading, setQueueLoading] = useState(false);
  const [queueAuthorized, setQueueAuthorized] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [syncState, setSyncState] = useState<"idle" | "starting" | "polling" | "latest">("idle");
  const [maxPostsInput, setMaxPostsInput] = useState("10");
  const [syncStatusLabel, setSyncStatusLabel] = useState<string | null>(null);
  const [syncSummary, setSyncSummary] = useState<ApifySyncSummary | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lockedUntilMs, setLockedUntilMs] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const isLocked = lockedUntilMs !== null && lockedUntilMs > nowMs;

  const handleLockoutResponse = useCallback((res: LockoutFields) => {
    if (!res.locked) return;
    const now = Date.now();
    const until =
      typeof res.lockedUntilMs === "number" && res.lockedUntilMs > now
        ? res.lockedUntilMs
        : typeof res.retryAfterSec === "number" && res.retryAfterSec > 0
          ? now + res.retryAfterSec * 1000
          : now + 15 * 60 * 1000;
    setLockedUntilMs(until);
    setNowMs(now);
    setQueueAuthorized(false);
    try {
      localStorage.setItem(LOCK_UNTIL_KEY, String(until));
      sessionStorage.removeItem(CODE_KEY);
    } catch {
      // Ignore storage errors in restricted webviews.
    }
  }, []);

  useEffect(() => {
    if (lockedUntilMs === null) return;
    const tick = () => {
      const now = Date.now();
      setNowMs(now);
      if (now >= lockedUntilMs) {
        setLockedUntilMs(null);
        try {
          localStorage.removeItem(LOCK_UNTIL_KEY);
        } catch {
          // Ignore storage errors.
        }
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [lockedUntilMs]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
    };
  }, []);

  const syncDraftEditsFromPending = useCallback((drafts: readonly CommunityDraft[]) => {
    setDraftEdits((prev) => {
      const next: Record<string, DraftEditState> = {};
      for (const d of drafts) {
        const existing = prev[d.id];
        next[d.id] = existing ?? {
          text: d.draftText,
          postUrl: d.sourceUrl ?? "",
          images: [...d.images],
          uploading: false,
          busy: null,
          error: null,
        };
      }
      return next;
    });
  }, []);

  const loadPublicPosted = useCallback(async () => {
    try {
      const res = await fetch("/api/community", { cache: "no-store" });
      const json = (await res.json()) as { items?: NewsItem[] };
      if (!mountedRef.current) return;
      setPosted(Array.isArray(json.items) ? json.items : []);
    } catch {
      if (mountedRef.current) setPosted([]);
    }
  }, []);

  const loadAdminQueue = useCallback(
    async (submitCode: string, quiet = false) => {
      const trimmed = submitCode.trim();
      if (!trimmed) {
        await loadPublicPosted();
        return;
      }
      setQueueLoading(true);
      try {
        const res = await fetch("/api/community?scope=admin", {
          cache: "no-store",
          headers: { "x-submit-code": trimmed },
        });
        const json = (await res.json()) as AdminQueueResponse;
        if (!mountedRef.current) return;
        if (!res.ok || !json.ok) {
          setQueueAuthorized(false);
          handleLockoutResponse(json);
          if (!quiet) toast.error(json.messageTh ?? "โหลดคิวข่าวไม่สำเร็จ");
          await loadPublicPosted();
          return;
        }
        sessionStorage.setItem(CODE_KEY, trimmed);
        setQueueAuthorized(true);
        const nextPending = Array.isArray(json.pending) ? json.pending : [];
        const nextApproved = Array.isArray(json.approved) ? json.approved.map((a) => a.item) : [];
        setPending(nextPending);
        setPosted(nextApproved);
        syncDraftEditsFromPending(nextPending);
      } catch {
        if (!mountedRef.current) return;
        if (!quiet) toast.error("โหลดคิวข่าวไม่สำเร็จ");
      } finally {
        if (mountedRef.current) setQueueLoading(false);
      }
    },
    [handleLockoutResponse, loadPublicPosted, syncDraftEditsFromPending]
  );

  useEffect(() => {
    let activelyLocked = false;
    try {
      const rawLock = localStorage.getItem(LOCK_UNTIL_KEY);
      const parsedLock = rawLock ? Number(rawLock) : 0;
      if (Number.isFinite(parsedLock) && parsedLock > Date.now()) {
        activelyLocked = true;
        setLockedUntilMs(parsedLock);
        setNowMs(Date.now());
      } else if (rawLock) {
        localStorage.removeItem(LOCK_UNTIL_KEY);
      }
    } catch {
      // Ignore storage errors.
    }

    const saved = sessionStorage.getItem(CODE_KEY) ?? "";
    setCode(saved);
    if (saved.trim() && !activelyLocked) {
      void loadAdminQueue(saved, true);
    } else {
      void loadPublicPosted();
    }
  }, [loadAdminQueue, loadPublicPosted]);

  const handleManualImageUpload = async (files: FileList | null) => {
    if (!files || files.length === 0 || isLocked) return;
    if (!code.trim()) {
      setError("ใส่รหัสสำหรับส่งข่าวก่อนอัปโหลดรูป");
      return;
    }
    const available = COMMUNITY_MAX_IMAGES - manualImages.length;
    const selected = Array.from(files).slice(0, available);
    if (selected.length === 0) return;

    setError(null);
    setManualUploading(true);
    for (const file of selected) {
      const uploaded = await uploadImageFile(file, code);
      if (!mountedRef.current) return;
      if (!uploaded.ok) {
        handleLockoutResponse(uploaded);
        toast.error(uploaded.messageTh);
        break;
      }
      setManualImages((prev) =>
        prev.length < COMMUNITY_MAX_IMAGES ? [...prev, uploaded.image] : prev
      );
      setPreview(null);
    }
    if (mountedRef.current) setManualUploading(false);
  };

  const handleRemoveManualImage = async (path: string) => {
    setManualImages((prev) => prev.filter((img) => img.path !== path));
    setPreview(null);
    if (code.trim() && !isLocked) {
      await callCommunityJson("DELETE", { code, path }, "/api/community/images");
    }
  };

  const send = async (mode: "preview" | "post") => {
    setError(null);
    if (isLocked) return;
    if (!code.trim()) {
      setError("ใส่รหัสสำหรับส่งข่าวก่อน (ทีมทันไฟให้ไว้)");
      return;
    }
    setBusy(mode);
    const res = await callCommunityJson<ApiResult>("POST", {
      code,
      text,
      postUrl,
      images: manualImages,
      preview: mode === "preview",
    });
    setBusy(null);
    if (!res.ok || !res.item) {
      handleLockoutResponse(res);
      setError(res.messageTh ?? "ส่งไม่สำเร็จ ลองใหม่อีกครั้ง");
      return;
    }
    sessionStorage.setItem(CODE_KEY, code.trim());
    if (mode === "preview") {
      setPreview({ item: res.item, removedCount: res.removedCount ?? 0 });
      return;
    }
    toast.success("ลงข่าวแล้ว จะขึ้นหน้าข่าวสารภายในราว 1 นาที");
    setText("");
    setPostUrl("");
    setManualImages([]);
    setPreview(null);
    setPosted((prev) => [res.item as NewsItem, ...prev]);
  };

  const remove = async (id: string) => {
    setConfirmDeleteId(null);
    if (isLocked) return;
    const res = await callCommunityJson<ApiResult>("DELETE", { code, id });
    if (!res.ok) {
      handleLockoutResponse(res);
      toast.error(res.messageTh ?? "ลบไม่สำเร็จ");
      return;
    }
    toast.success("ลบข่าวแล้ว จะหายจากหน้าข่าวสารภายในราว 1 นาที");
    setPosted((prev) => prev.filter((p) => p.id !== id));
  };

  const pollApifyRun = useCallback(
    async (runId: string, submitCode: string, attempt: number) => {
      if (!mountedRef.current) return;
      if (attempt >= MAX_POLL_ATTEMPTS) {
        setSyncState("idle");
        setSyncStatusLabel(null);
        setSyncError("Apify ใช้เวลานานเกินไป สามารถกด 'นำเข้าจากรอบล่าสุด' ได้ในอีกสักครู่");
        return;
      }

      try {
        const res = await fetch(`/api/apify/sync?runId=${encodeURIComponent(runId)}`, {
          cache: "no-store",
          headers: { "x-submit-code": submitCode },
        });
        const json = (await res.json()) as ApifySyncResponse;
        if (!mountedRef.current) return;

        if (!res.ok || !json.ok) {
          setSyncState("idle");
          setSyncStatusLabel(null);
          handleLockoutResponse(json);
          setSyncError(json.messageTh ?? "ดึงข้อมูลจาก Apify ไม่สำเร็จ");
          return;
        }

        if (json.status === "READY" || json.status === "RUNNING") {
          setSyncStatusLabel(`กำลังดึงโพสต์จากกลุ่ม (${json.status})… รอบที่ ${attempt + 1}`);
          pollTimerRef.current = setTimeout(() => {
            void pollApifyRun(runId, submitCode, attempt + 1);
          }, POLL_INTERVAL_MS);
          return;
        }

        setSyncState("idle");
        setSyncStatusLabel(null);
        if (json.summary) {
          setSyncSummary(json.summary);
          toast.success(`นำเข้าเข้าคิวรออนุมัติแล้ว ${json.summary.imported} ข่าว`);
        }
        await loadAdminQueue(submitCode, true);
      } catch {
        if (!mountedRef.current) return;
        setSyncState("idle");
        setSyncStatusLabel(null);
        setSyncError("เชื่อมต่อเช็กสถานะ Apify ไม่สำเร็จ");
      }
    },
    [handleLockoutResponse, loadAdminQueue]
  );

  const startApifySync = async (mode: "run" | "latest") => {
    setSyncError(null);
    setSyncSummary(null);
    if (isLocked) return;
    if (!code.trim()) {
      setSyncError("ใส่รหัสสำหรับส่งข่าวก่อนสั่งดึงโพสต์");
      return;
    }
    const parsedMaxPosts = Number(maxPostsInput.trim());
    if (!Number.isInteger(parsedMaxPosts) || parsedMaxPosts < 1 || parsedMaxPosts > 50) {
      setSyncError("กรุณาใส่จำนวนโพสต์เป็นตัวเลข 1 ถึง 50");
      return;
    }
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }

    const trimmedCode = code.trim();
    sessionStorage.setItem(CODE_KEY, trimmedCode);
    setSyncState(mode === "run" ? "starting" : "latest");
    setSyncStatusLabel(
      mode === "run"
        ? `กำลังสั่งรัน Apify (ดึง ${parsedMaxPosts} โพสต์ล่าสุด)…`
        : `กำลังนำเข้าสูงสุด ${parsedMaxPosts} โพสต์จากรอบล่าสุดของ Apify…`
    );

    const res = await callCommunityJson<ApifySyncResponse>(
      "POST",
      { code: trimmedCode, mode, maxPosts: parsedMaxPosts },
      "/api/apify/sync"
    );
    if (!mountedRef.current) return;

    if (!res.ok) {
      setSyncState("idle");
      setSyncStatusLabel(null);
      handleLockoutResponse(res);
      setSyncError(res.messageTh ?? "สั่งดึงโพสต์ไม่สำเร็จ");
      return;
    }

    if (mode === "latest" || res.status === "SUCCEEDED") {
      setSyncState("idle");
      setSyncStatusLabel(null);
      if (res.summary) {
        setSyncSummary(res.summary);
        toast.success(`นำเข้าเข้าคิวรออนุมัติแล้ว ${res.summary.imported} ข่าว`);
      }
      await loadAdminQueue(trimmedCode, true);
      return;
    }

    if (res.runId) {
      setSyncState("polling");
      setSyncStatusLabel("เริ่มดึงโพสต์แล้ว กำลังรอผลจาก Apify…");
      pollTimerRef.current = setTimeout(() => {
        void pollApifyRun(res.runId!, trimmedCode, 0);
      }, POLL_INTERVAL_MS);
    } else {
      setSyncState("idle");
      setSyncStatusLabel(null);
    }
  };

  const updateDraftField = (id: string, patch: Partial<DraftEditState>) => {
    setDraftEdits((prev) => {
      const current = prev[id];
      if (!current) return prev;
      return { ...prev, [id]: { ...current, ...patch } };
    });
  };

  const handleDraftImageUpload = async (draftId: string, files: FileList | null) => {
    if (!files || files.length === 0 || isLocked) return;
    if (!code.trim()) {
      toast.error("ใส่รหัสสำหรับส่งข่าวก่อนอัปโหลดรูป");
      return;
    }
    const current = draftEdits[draftId];
    if (!current) return;
    const available = COMMUNITY_MAX_IMAGES - current.images.length;
    const selected = Array.from(files).slice(0, available);
    if (selected.length === 0) return;

    updateDraftField(draftId, { uploading: true, error: null });
    let nextImages = [...current.images];
    for (const file of selected) {
      const uploaded = await uploadImageFile(file, code);
      if (!mountedRef.current) return;
      if (!uploaded.ok) {
        handleLockoutResponse(uploaded);
        toast.error(uploaded.messageTh);
        break;
      }
      if (nextImages.length < COMMUNITY_MAX_IMAGES) {
        nextImages = [...nextImages, uploaded.image];
      }
    }
    if (mountedRef.current) {
      updateDraftField(draftId, { images: nextImages, uploading: false });
    }
  };

  const handleRemoveDraftImage = async (draftId: string, path: string) => {
    const current = draftEdits[draftId];
    if (!current) return;
    updateDraftField(draftId, {
      images: current.images.filter((img) => img.path !== path),
    });
    if (code.trim() && !isLocked) {
      await callCommunityJson("DELETE", { code, path }, "/api/community/images");
    }
  };

  const approveDraft = async (draftId: string) => {
    const edit = draftEdits[draftId];
    if (!edit || isLocked) return;
    if (!code.trim()) {
      updateDraftField(draftId, { error: "ใส่รหัสสำหรับส่งข่าวก่อนอนุมัติ" });
      return;
    }
    updateDraftField(draftId, { busy: "approve", error: null });
    const res = await callCommunityJson<ApiResult>("PATCH", {
      code,
      action: "approve",
      id: draftId,
      text: edit.text,
      postUrl: edit.postUrl,
      images: edit.images,
    });
    if (!mountedRef.current) return;
    if (!res.ok || !res.item) {
      handleLockoutResponse(res);
      updateDraftField(draftId, {
        busy: null,
        error: res.messageTh ?? "อนุมัติไม่สำเร็จ",
      });
      return;
    }
    toast.success("อนุมัติและลงข่าวแล้ว จะขึ้นหน้าข่าวสารภายในราว 1 นาที");
    setPending((prev) => prev.filter((p) => p.id !== draftId));
    setPosted((prev) => [res.item as NewsItem, ...prev]);
  };

  const rejectDraft = async (draftId: string) => {
    if (isLocked) return;
    if (!code.trim()) {
      updateDraftField(draftId, { error: "ใส่รหัสสำหรับส่งข่าวก่อนปฏิเสธ" });
      return;
    }
    updateDraftField(draftId, { busy: "reject", error: null });
    const res = await callCommunityJson<ApiResult>("PATCH", {
      code,
      action: "reject",
      id: draftId,
    });
    if (!mountedRef.current) return;
    if (!res.ok) {
      handleLockoutResponse(res);
      updateDraftField(draftId, {
        busy: null,
        error: res.messageTh ?? "ปฏิเสธไม่สำเร็จ",
      });
      return;
    }
    toast.success("ปฏิเสธข่าวแล้ว และจะไม่ดึงโพสต์เดิมซ้ำ");
    setPending((prev) => prev.filter((p) => p.id !== draftId));
  };

  return (
    <div className="min-h-screen bg-ground pb-16">
      <header className="max-w-2xl mx-auto px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 flex items-center gap-2.5">
        <BrandMark className="w-10 h-10 shrink-0" />
        <div className="min-w-0">
          <div className="text-xl font-bold leading-none text-ink">ทันไฟ</div>
          <div className="text-xs text-ink-muted mt-1">ส่งข่าวและตรวจคิวจาก{COMMUNITY_GROUP.nameTh}</div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 pt-3 space-y-5">
        {/* Shared Admin Passcode */}
        <section className="bg-surface border border-border rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="space-y-1.5">
            <label htmlFor={ids.code} className="text-sm font-semibold text-ink">
              รหัสสำหรับส่งข่าว
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                id={ids.code}
                type="password"
                autoComplete="off"
                disabled={isLocked}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="min-h-[44px] text-base flex-1"
              />
              <Button
                type="button"
                variant="outline"
                disabled={isLocked || queueLoading || !code.trim()}
                onClick={() => void loadAdminQueue(code)}
                className="min-h-[44px] px-4 gap-1.5 shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${queueLoading ? "animate-spin" : ""}`} aria-hidden="true" />
                <span>{queueAuthorized ? "รีเฟรชคิว" : "เปิดดูคิวรออนุมัติ"}</span>
              </Button>
            </div>
            <p className="text-xs text-ink-muted">ทีมทันไฟให้รหัสนี้กับแอดมินกลุ่มเท่านั้น อย่าโพสต์รหัสในกลุ่ม</p>
            {isLocked && lockedUntilMs !== null && (
              <div
                role="alert"
                className="rounded-xl bg-danger-bg border border-danger-border px-3 py-2.5 text-sm font-semibold text-danger flex items-center gap-2"
              >
                <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="tabular-nums">
                  ระบบล็อกการส่งชั่วคราว เนื่องจากใส่รหัสผิดครบ 3 ครั้ง — ลองใหม่ได้ใน{" "}
                  {formatLockoutCountdown(lockedUntilMs - nowMs)} นาที
                </span>
              </div>
            )}
          </div>
        </section>

        {/* Apify Facebook Group Sync */}
        <section className="bg-surface border border-border rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-ink">ดึงโพสต์จากกลุ่ม Facebook (Apify)</h2>
            <p className="text-sm text-ink-muted leading-relaxed">
              ระบบคัดเฉพาะโพสต์เกี่ยวกับไฟไหม้/ฝุ่น กันโพสต์ซ้ำ ลบเบอร์โทร/ไลน์ และให้ AI ช่วยสรุปตัดชื่อบริษัทก่อนเข้าคิวรออนุมัติ (ไม่ดูดรูปจาก Facebook)
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor={ids.maxPosts} className="text-sm font-semibold text-ink">
              จำนวนโพสต์ที่ต้องการดึง <span className="font-normal text-ink-muted">(1–50 โพสต์)</span>
            </label>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <Input
                id={ids.maxPosts}
                type="number"
                inputMode="numeric"
                min={1}
                max={50}
                step={1}
                disabled={isLocked || syncState !== "idle"}
                value={maxPostsInput}
                onChange={(e) => {
                  setMaxPostsInput(e.target.value);
                  setSyncError(null);
                }}
                className="min-h-[44px] w-full sm:w-36 text-base tabular-nums"
              />
              <p className="text-xs text-ink-muted">
                {(() => {
                  const n = Number(maxPostsInput.trim());
                  return Number.isInteger(n) && n >= 1 && n <= 50
                    ? `ประมาณ ~$${(n * 0.005).toFixed(2)} ต่อรอบ (เครดิตฟรี $5/เดือน)`
                    : "กรุณาระบุเลขจำนวนเต็ม 1 ถึง 50";
                })()}
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <Button
              type="button"
              disabled={isLocked || syncState !== "idle"}
              onClick={() => void startApifySync("run")}
              className="min-h-[48px] flex-1 gap-1.5 font-bold cursor-pointer"
            >
              {syncState === "starting" || syncState === "polling" ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <CloudDownload className="w-4 h-4" aria-hidden="true" />
              )}
              <span>ดึงโพสต์ใหม่จากกลุ่ม</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={isLocked || syncState !== "idle"}
              onClick={() => void startApifySync("latest")}
              className="min-h-[48px] flex-1 gap-1.5 cursor-pointer"
            >
              {syncState === "latest" ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
              )}
              <span>นำเข้าจากรอบล่าสุด</span>
            </Button>
          </div>

          {syncStatusLabel && (
            <p aria-live="polite" className="text-sm font-medium text-ink bg-ground border border-border rounded-xl px-3 py-2 flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-primary shrink-0" aria-hidden="true" />
              <span>{syncStatusLabel}</span>
            </p>
          )}

          {syncError && (
            <p role="alert" className="text-sm font-semibold text-danger">
              {syncError}
            </p>
          )}

          {syncSummary && (
            <div className="rounded-xl border border-monitor-border bg-monitor-bg text-monitor p-3 text-xs sm:text-sm space-y-1">
              <p className="font-bold">
                ผลรอบล่าสุด: ดึง {syncSummary.fetched} โพสต์ · เข้าคิวใหม่ {syncSummary.imported} ข่าว
              </p>
              <p>
                ข้ามที่ไม่เกี่ยว {syncSummary.irrelevant} · ซ้ำ {syncSummary.duplicate} · ติดป้ายเตือนคำต้องห้าม{" "}
                {syncSummary.flagged} · {syncSummary.aiUsed ? "Gemini ช่วยสรุปและปิดชื่อบริษัทแล้ว" : "ไม่ได้ใช้ AI (ตรวจด้วยตัวกรองพื้นฐาน)"}
              </p>
            </div>
          )}
        </section>

        {/* Pending Queue */}
        {(queueAuthorized || pending.length > 0) && (
          <section className="space-y-3" aria-labelledby="pending-heading">
            <div className="flex items-center justify-between gap-2">
              <h2 id="pending-heading" className="text-lg font-bold text-ink">
                คิวรออนุมัติ ({pending.length})
              </h2>
            </div>

            {pending.length === 0 ? (
              <p className="text-sm text-ink-muted bg-surface border border-border rounded-2xl p-4">
                ไม่มีโพสต์รออนุมัติในคิวตอนนี้
              </p>
            ) : (
              <ul className="space-y-3">
                {pending.map((draft) => {
                  const edit = draftEdits[draft.id] ?? {
                    text: draft.draftText,
                    postUrl: draft.sourceUrl ?? "",
                    images: [...draft.images],
                    uploading: false,
                    busy: null,
                    error: null,
                  };
                  const isBusy = edit.busy !== null;
                  return (
                    <li
                      key={draft.id}
                      className="bg-surface border border-border rounded-2xl p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="rounded-full border border-border bg-ground px-2.5 py-0.5 font-semibold text-ink">
                          จากกลุ่ม Facebook
                        </span>
                        {draft.aiEnriched && (
                          <span className="rounded-full border border-border bg-ground px-2.5 py-0.5 font-semibold text-ink inline-flex items-center gap-1">
                            <Sparkles className="w-3 h-3 text-primary" aria-hidden="true" />
                            สรุปโดย AI
                          </span>
                        )}
                        {draft.complianceFlagged && (
                          <span className="rounded-full bg-danger-solid text-white px-2.5 py-0.5 font-bold inline-flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                            ต้องแก้คำต้องห้าม
                          </span>
                        )}
                        <span className="text-ink-muted font-semibold">
                          {draft.displayDateTh} · {draft.placeLabelTh}
                        </span>
                      </div>

                      {draft.complianceFlagged && draft.flagReasonTh && (
                        <div className="rounded-xl bg-danger-bg border border-danger-border px-3 py-2 text-xs font-semibold text-danger">
                          {draft.flagReasonTh}
                        </div>
                      )}

                      <Textarea
                        aria-label={`แก้ไขข้อความข่าว ${draft.titleTh}`}
                        value={edit.text}
                        maxLength={COMMUNITY_TEXT_MAX}
                        rows={5}
                        disabled={isBusy}
                        onChange={(e) =>
                          updateDraftField(draft.id, { text: e.target.value, error: null })
                        }
                        className="text-sm sm:text-base leading-relaxed"
                      />

                      <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                        <Input
                          type="url"
                          inputMode="url"
                          aria-label={`ลิงก์โพสต์ต้นทาง ${draft.titleTh}`}
                          value={edit.postUrl}
                          disabled={isBusy}
                          onChange={(e) =>
                            updateDraftField(draft.id, { postUrl: e.target.value, error: null })
                          }
                          placeholder="https://www.facebook.com/groups/…"
                          className="min-h-[44px] text-sm flex-1"
                        />
                        {edit.postUrl && (
                          <a
                            href={edit.postUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[44px] px-3 py-2 rounded-xl border border-border bg-ground hover:bg-muted text-xs font-semibold text-ink inline-flex items-center justify-center gap-1.5 shrink-0"
                          >
                            <span>ดูโพสต์ต้นทาง</span>
                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          </a>
                        )}
                      </div>

                      <ImageAttachmentGrid
                        images={edit.images}
                        disabled={isLocked || isBusy}
                        uploading={edit.uploading}
                        onSelectFiles={(files) => void handleDraftImageUpload(draft.id, files)}
                        onRemoveImage={(path) => void handleRemoveDraftImage(draft.id, path)}
                      />

                      {edit.error && (
                        <p role="alert" className="text-sm font-semibold text-danger">
                          {edit.error}
                        </p>
                      )}

                      <div className="flex flex-col sm:flex-row gap-2 pt-1">
                        <Button
                          type="button"
                          disabled={isLocked || isBusy || edit.uploading}
                          onClick={() => void approveDraft(draft.id)}
                          className="min-h-[44px] flex-1 gap-1.5 font-bold cursor-pointer"
                        >
                          {edit.busy === "approve" ? (
                            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <Check className="w-4 h-4" aria-hidden="true" />
                          )}
                          <span>อนุมัติและลงข่าว</span>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          disabled={isLocked || isBusy || edit.uploading}
                          onClick={() => void rejectDraft(draft.id)}
                          className="min-h-[44px] sm:w-36 gap-1.5 text-danger hover:text-danger cursor-pointer"
                        >
                          {edit.busy === "reject" ? (
                            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <X className="w-4 h-4" aria-hidden="true" />
                          )}
                          <span>ปฏิเสธ</span>
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        {/* Manual Post Form */}
        <section className="bg-surface border border-border rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-ink">ลงข่าวไฟไหม้ในหน้าข่าวสาร</h1>
            <p className="text-sm text-ink-muted leading-relaxed">
              วางข้อความโพสต์จากกลุ่มหรือเขียนเอง พร้อมแนบรูปได้สูงสุด {COMMUNITY_MAX_IMAGES} รูป ข่าวจะขึ้นในแท็บข่าวสารพร้อมชื่อกลุ่มเป็นที่มา
            </p>
          </div>

          <div className="rounded-xl border border-monitor-border bg-monitor-bg text-monitor p-3 text-sm leading-relaxed flex gap-2">
            <ShieldCheck className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <p>
              ระบบลบเบอร์โทร อีเมล ไอดีไลน์ การแท็กชื่อคน บ้านเลขที่ ลิงก์อื่น และอีโมจิออกให้อัตโนมัติ
              ถ้ามีชื่อบริษัท ห้าง แบรนด์ หรือเรื่องคดี ระบบจะไม่ลงข่าวและบอกให้แก้ก่อน
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor={ids.text} className="text-sm font-semibold text-ink">
              ข้อความโพสต์
            </label>
            <Textarea
              id={ids.text}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setPreview(null);
              }}
              maxLength={COMMUNITY_TEXT_MAX}
              rows={7}
              placeholder="เช่น ไฟไหม้ป่าบนดอย อ.แม่ริม เชียงใหม่ เมื่อบ่าย 2 โมง ตอนนี้เจ้าหน้าที่กำลังควบคุมเพลิง…"
              className="text-base leading-relaxed"
            />
            <p className="text-xs text-ink-muted text-right tabular-nums">
              {text.length.toLocaleString("th-TH")} / {COMMUNITY_TEXT_MAX.toLocaleString("th-TH")}
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor={ids.url} className="text-sm font-semibold text-ink">
              ลิงก์โพสต์ใน Facebook <span className="font-normal text-ink-muted">(ไม่บังคับ)</span>
            </label>
            <Input
              id={ids.url}
              type="url"
              inputMode="url"
              value={postUrl}
              onChange={(e) => setPostUrl(e.target.value)}
              placeholder="https://www.facebook.com/groups/…"
              className="min-h-[44px] text-base"
            />
            <p className="text-xs text-ink-muted">คนอ่านกดไปดูโพสต์ต้นทางได้ ถ้าเว้นว่าง จะลิงก์ไปที่หน้ากลุ่มแทน</p>
          </div>

          <ImageAttachmentGrid
            images={manualImages}
            disabled={isLocked || busy !== null}
            uploading={manualUploading}
            onSelectFiles={(files) => void handleManualImageUpload(files)}
            onRemoveImage={(path) => void handleRemoveManualImage(path)}
          />

          {error && (
            <p role="alert" className="text-sm font-semibold text-danger">
              {error}
            </p>
          )}

          <div className="flex flex-col sm:flex-row gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isLocked || busy !== null || manualUploading}
              onClick={() => void send("preview")}
              className="min-h-[48px] flex-1 gap-1.5 cursor-pointer"
            >
              {busy === "preview" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />}
              ดูตัวอย่างก่อนลง
            </Button>
            <Button
              type="button"
              disabled={isLocked || busy !== null || manualUploading}
              onClick={() => void send("post")}
              className="min-h-[48px] flex-1 gap-1.5 font-bold cursor-pointer"
            >
              {busy === "post" && <Loader2 className="w-4 h-4 animate-spin" />}
              ลงข่าวเลย
            </Button>
          </div>

          {preview && (
            <div className="space-y-2" aria-live="polite">
              <p className="text-sm font-semibold text-ink">
                ข่าวจะขึ้นแบบนี้
                {preview.removedCount > 0 && (
                  <span className="font-normal text-ink-muted"> · ลบข้อมูลส่วนตัวออกแล้ว {preview.removedCount} จุด</span>
                )}
              </p>
              <PreviewCard item={preview.item} />
            </div>
          )}
        </section>

        {/* Posted Items */}
        <section className="space-y-3" aria-labelledby="posted-heading">
          <h2 id="posted-heading" className="text-lg font-bold text-ink">
            ข่าวที่ลงแล้ว ({posted.length})
          </h2>
          {posted.length === 0 ? (
            <p className="text-sm text-ink-muted">ยังไม่มีข่าวที่ลงจากกลุ่ม</p>
          ) : (
            <ul className="space-y-2">
              {posted.map((item) => (
                <li key={item.id} className="bg-surface border border-border rounded-2xl p-3.5 flex items-start gap-3">
                  {item.imageUrls && item.imageUrls.length > 0 && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.imageUrls[0]}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="w-16 h-16 rounded-xl object-cover border border-border shrink-0"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-ink leading-snug">{item.titleTh}</p>
                    <p className="text-xs text-ink-muted mt-1">
                      {item.displayDateTh} · {item.placeLabelTh}
                      {item.imageUrls && item.imageUrls.length > 0
                        ? ` · รูปประกอบ ${item.imageUrls.length} รูป`
                        : ""}
                    </p>
                  </div>
                  {confirmDeleteId === item.id ? (
                    <div className="flex gap-1.5 shrink-0">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[44px] cursor-pointer"
                      >
                        ไม่ลบ
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        disabled={isLocked}
                        onClick={() => void remove(item.id)}
                        className="min-h-[44px] cursor-pointer"
                      >
                        ยืนยันลบ
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isLocked}
                      onClick={() => setConfirmDeleteId(item.id)}
                      aria-label={`ลบข่าว ${item.titleTh}`}
                      className="min-h-[44px] shrink-0 gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                      ลบ
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <Link href="/" className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-ink underline underline-offset-4">
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          ไปหน้าเว็บทันไฟ
        </Link>
      </main>
    </div>
  );
}
