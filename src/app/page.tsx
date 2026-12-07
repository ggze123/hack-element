import { Suspense } from "react";
import { AppShellClient } from "@/components/AppShellClient";

function InitialShellSkeleton() {
  return (
    <div className="min-h-screen bg-ground">
      <header className="bg-shell text-white border-b border-shell-soft">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-white/12" />
            <div className="space-y-1.5">
              <div className="h-5 w-28 rounded bg-white/20" />
              <div className="h-3 w-36 rounded bg-white/12" />
            </div>
          </div>
          <div className="h-11 w-32 rounded-xl bg-white/12" />
        </div>
      </header>
      <div className="bg-white border-b border-border">
        <div className="max-w-3xl mx-auto px-4 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="h-11 w-24 rounded-lg bg-muted animate-pulse" />
            <div className="h-11 w-28 rounded-lg bg-muted animate-pulse" />
          </div>
          <div className="h-11 w-24 rounded-lg bg-muted animate-pulse" />
        </div>
      </div>
      <main className="max-w-3xl mx-auto px-4 py-6 space-y-4">
        <div className="h-44 rounded-xl bg-white border border-border animate-pulse" />
        <div className="h-48 rounded-xl bg-white border border-border animate-pulse" />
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
