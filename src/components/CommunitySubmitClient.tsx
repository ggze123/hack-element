"use client";

import { ArrowLeft, Eye, Loader2, ShieldCheck, Trash2, Users } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { BrandMark } from "@/components/BrandMark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { NewsItem } from "@/data/fireNewsArchive";
import { COMMUNITY_GROUP, COMMUNITY_TEXT_MAX } from "@/lib/community/communityPost";

const CODE_KEY = "thunfire_submit_code";

interface ApiResult {
  ok: boolean;
  messageTh?: string;
  item?: NewsItem;
  removedCount?: number;
}

async function callApi(method: "POST" | "DELETE", body: Record<string, unknown>): Promise<ApiResult> {
  try {
    const res = await fetch("/api/community", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = (await res.json()) as ApiResult;
    return res.ok ? json : { ok: false, messageTh: json.messageTh ?? "เกิดข้อผิดพลาด ลองใหม่อีกครั้ง" };
  } catch {
    return { ok: false, messageTh: "เชื่อมต่อไม่ได้ เช็กอินเทอร์เน็ตแล้วลองใหม่" };
  }
}

function PreviewCard({ item }: { item: NewsItem }) {
  return (
    <article className="bg-surface border border-border rounded-2xl p-4 space-y-2">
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
      <p className="text-xs text-ink-muted pt-2 border-t border-border">ที่มา: {item.sourceNameTh}</p>
    </article>
  );
}

/** Page where the partner group's admins post news to the ข่าวสาร tab, and take it down. */
export function CommunitySubmitClient() {
  const ids = { code: useId(), text: useId(), url: useId() };
  const [code, setCode] = useState("");
  const [text, setText] = useState("");
  const [postUrl, setPostUrl] = useState("");
  const [busy, setBusy] = useState<"preview" | "post" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ item: NewsItem; removedCount: number } | null>(null);
  const [posted, setPosted] = useState<readonly NewsItem[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    setCode(sessionStorage.getItem(CODE_KEY) ?? "");
  }, []);

  const loadPosted = useCallback(async () => {
    try {
      const res = await fetch("/api/community", { cache: "no-store" });
      const json = (await res.json()) as { items?: NewsItem[] };
      setPosted(Array.isArray(json.items) ? json.items : []);
    } catch {
      setPosted([]);
    }
  }, []);

  useEffect(() => {
    void loadPosted();
  }, [loadPosted]);

  const send = async (mode: "preview" | "post") => {
    setError(null);
    if (!code.trim()) {
      setError("ใส่รหัสสำหรับส่งข่าวก่อน (ทีมทันไฟให้ไว้)");
      return;
    }
    setBusy(mode);
    const res = await callApi("POST", { code, text, postUrl, preview: mode === "preview" });
    setBusy(null);
    if (!res.ok || !res.item) {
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
    setPreview(null);
    setPosted((prev) => [res.item as NewsItem, ...prev]);
  };

  const remove = async (id: string) => {
    setConfirmDeleteId(null);
    const res = await callApi("DELETE", { code, id });
    if (!res.ok) {
      toast.error(res.messageTh ?? "ลบไม่สำเร็จ");
      return;
    }
    toast.success("ลบข่าวแล้ว จะหายจากหน้าข่าวสารภายในราว 1 นาที");
    setPosted((prev) => prev.filter((p) => p.id !== id));
  };

  return (
    <div className="min-h-screen bg-ground pb-16">
      <header className="max-w-2xl mx-auto px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 flex items-center gap-2.5">
        <BrandMark className="w-10 h-10 shrink-0" />
        <div className="min-w-0">
          <div className="text-xl font-bold leading-none text-ink">ทันไฟ</div>
          <div className="text-xs text-ink-muted mt-1">ส่งข่าวจาก{COMMUNITY_GROUP.nameTh}</div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 pt-3 space-y-5">
        <section className="bg-surface border border-border rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-ink">ลงข่าวไฟไหม้ในหน้าข่าวสาร</h1>
            <p className="text-sm text-ink-muted leading-relaxed">
              วางข้อความโพสต์จากกลุ่ม ข่าวจะขึ้นในแท็บข่าวสารพร้อมชื่อกลุ่มเป็นที่มา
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
            <label htmlFor={ids.code} className="text-sm font-semibold text-ink">
              รหัสสำหรับส่งข่าว
            </label>
            <Input
              id={ids.code}
              type="password"
              autoComplete="off"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="min-h-[44px] text-base"
            />
            <p className="text-xs text-ink-muted">ทีมทันไฟให้รหัสนี้กับแอดมินกลุ่มเท่านั้น อย่าโพสต์รหัสในกลุ่ม</p>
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
              rows={8}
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

          {error && (
            <p role="alert" className="text-sm font-semibold text-danger">
              {error}
            </p>
          )}

          <div className="flex flex-col sm:flex-row gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy !== null}
              onClick={() => void send("preview")}
              className="min-h-[48px] flex-1 gap-1.5 cursor-pointer"
            >
              {busy === "preview" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />}
              ดูตัวอย่างก่อนลง
            </Button>
            <Button
              type="button"
              disabled={busy !== null}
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
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-ink leading-snug">{item.titleTh}</p>
                    <p className="text-xs text-ink-muted mt-1">
                      {item.displayDateTh} · {item.placeLabelTh}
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
