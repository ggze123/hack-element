import { Suspense } from "react";
import { AppShellClient } from "@/components/AppShellClient";

function InitialShellSkeleton() {
  return (
    <div className="min-h-screen bg-ground">
      <header className="bg-shell text-white border-b border-shell-soft">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-shell-accent/20" />
            <div className="space-y-1">
              <div className="h-5 w-28 rounded bg-white/15" />
              <div className="h-3 w-20 rounded bg-white/10" />
            </div>
          </div>
          <div className="h-11 w-32 rounded-xl bg-white/10" />
        </div>
      </header>
      <main className="max-w-2xl mx-auto px-4 py-5 space-y-4">
        <div className="h-12 rounded-xl bg-surface border border-border animate-pulse" />
        <div className="h-44 rounded-2xl bg-surface border border-border animate-pulse" />
        <div className="h-28 rounded-2xl bg-surface border border-border animate-pulse" />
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
