import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DevSandboxClient } from "@/components/DevSandboxClient";

export const metadata: Metadata = {
  title: "Dev Sandbox · ทันไฟ (โหมดจำลองทดสอบระบบ)",
  description:
    "พื้นที่จำลองจุดไฟไหม้ ทิศลม ความเร็วลม และสถานะ API เพื่อทดสอบระบบทันไฟโดยไม่กระทบหน้าหลัก",
  robots: {
    index: false,
    follow: false,
  },
};

function DevSandboxSkeleton() {
  return (
    <div className="min-h-screen bg-ground">
      <div className="h-14 border-b border-amber-400/35 bg-[#1B130B]/92" />
      <main className="max-w-7xl mx-auto px-4 pt-4 grid grid-cols-1 lg:grid-cols-[410px_minmax(0,1fr)] gap-5">
        <div className="h-[520px] rounded-2xl bg-surface border border-border animate-pulse" />
        <div className="space-y-4">
          <div className="h-28 rounded-2xl bg-surface border border-border animate-pulse" />
          <div className="h-48 rounded-2xl bg-surface border border-border animate-pulse" />
        </div>
      </main>
    </div>
  );
}

export default function DevSandboxPage() {
  if (process.env.DISABLE_DEV_SANDBOX === "true") {
    notFound();
  }
  return (
    <Suspense fallback={<DevSandboxSkeleton />}>
      <DevSandboxClient />
    </Suspense>
  );
}
