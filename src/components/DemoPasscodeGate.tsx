"use client";

import { ArrowLeft, Loader2, Lock } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

export function DemoPasscodeGate() {
  const router = useRouter();
  const [passcode, setPasscode] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (passcode.length !== 6 || busy) return;

    setBusy(true);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/demo-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode }),
      });

      if (res.ok) {
        router.refresh();
        return;
      }

      const data = (await res.json().catch(() => null)) as { messageTh?: string } | null;
      setErrorMsg(data?.messageTh || "รหัสผ่าน 6 หลักไม่ถูกต้อง");
      setPasscode("");
    } catch {
      setErrorMsg("เชื่อมต่อระบบตรวจสอบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen bg-ground text-ink flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-sm rounded-3xl border border-border bg-surface p-6 space-y-5 shadow-sm">
        <div className="space-y-2 text-center">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-muted border border-border flex items-center justify-center">
            <Lock className="w-5 h-5 text-primary" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold text-ink">โหมดทดลองใช้งาน</h1>
          <p className="text-sm text-ink-muted">กรอกรหัสผ่านตัวเลข 6 หลักเพื่อเข้าใช้งาน</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="demo-passcode-input" className="sr-only">
              รหัสผ่านตัวเลข 6 หลัก
            </label>
            <input
              id="demo-passcode-input"
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              autoComplete="one-time-code"
              autoFocus
              value={passcode}
              onChange={(e) => {
                setPasscode(e.target.value.replace(/\D/g, "").slice(0, 6));
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="••••••"
              className="w-full min-h-[52px] px-4 rounded-2xl border border-border bg-ground text-center text-2xl font-bold tracking-[0.45em] text-ink placeholder:text-ink-muted/60 outline-none! focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25 tabular-nums"
            />
          </div>

          {errorMsg && (
            <p role="alert" className="text-sm font-medium text-danger text-center">
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={passcode.length !== 6 || busy}
            className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-primary hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed text-primary-foreground font-semibold text-base inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            {busy ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                <span>กำลังตรวจสอบ...</span>
              </>
            ) : (
              <span>ปลดล็อก</span>
            )}
          </button>
        </form>

        <div className="pt-2 border-t border-border text-center">
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 text-sm font-semibold text-ink-muted hover:text-ink underline underline-offset-4"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>กลับไปหน้าเว็บหลัก</span>
          </Link>
        </div>
      </div>
    </main>
  );
}
