import { Suspense } from "react";
import { ProgramView } from "@/components/program/program-view";

export default function ProgramPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-md px-4 pt-6" />}>
      <ProgramView />
    </Suspense>
  );
}
