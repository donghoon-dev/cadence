import { Suspense } from "react";
import { HistoryView } from "@/components/history/history-view";

export default function HistoryPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-md px-4 pt-6" />}>
      <HistoryView />
    </Suspense>
  );
}
