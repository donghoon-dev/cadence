import { Suspense } from "react";
import { TodayView } from "@/components/today/today-view";

function TodayFallback() {
  return (
    <div className="mx-auto max-w-md space-y-4 px-4 pt-5 pb-28">
      <div className="h-12 animate-pulse rounded-2xl bg-surface-muted" />
      <div className="h-14 animate-pulse rounded-2xl bg-surface-muted" />
      <div className="h-28 animate-pulse rounded-2xl bg-surface" />
      <div className="h-44 animate-pulse rounded-2xl bg-surface" />
    </div>
  );
}

export default function TodayPage() {
  return (
    <Suspense fallback={<TodayFallback />}>
      <TodayView />
    </Suspense>
  );
}
