import { Suspense } from "react";
import { AppShellClient } from "@/components/AppShellClient";

function InitialShellSkeleton() {
  return (
    <div className="min-h-screen bg-ground" aria-busy="true" aria-label="กำลังโหลดทันไฟ">
      <header className="max-w-3xl mx-auto px-4 pt-3 pb-1 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-[13px] bg-shell" />
          <div className="space-y-1.5">
            <div className="h-5 w-16 rounded bg-muted animate-pulse" />
            <div className="h-3 w-32 rounded bg-muted animate-pulse" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="h-11 w-28 rounded-full bg-surface border border-border" />
          <div className="h-11 w-11 rounded-full bg-surface border border-border" />
        </div>
      </header>
      <main className="max-w-3xl mx-auto px-4 pt-3 space-y-4">
        <div className="h-80 rounded-[28px] bg-surface border border-border animate-pulse" />
        <div className="grid grid-cols-3 gap-2.5">
          <div className="h-20 rounded-[20px] bg-surface border border-border animate-pulse" />
          <div className="h-20 rounded-[20px] bg-surface border border-border animate-pulse" />
          <div className="h-20 rounded-[20px] bg-surface border border-border animate-pulse" />
        </div>
      </main>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<InitialShellSkeleton />}>
      <AppShellClient />
    </Suspense>
  );
}
