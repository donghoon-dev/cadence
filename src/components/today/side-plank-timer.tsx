"use client";

import { useEffect, useState } from "react";
import { useWakeLock } from "@/hooks/use-wake-lock";

interface SidePlankTimerProps {
  holdSec: number;
  nextSetNo: number | null;
  onCompleteBothSides: (setNo: number) => void;
}

type SidePhase = "idle" | "left" | "switch" | "right" | "done";

export function SidePlankTimer({
  holdSec,
  nextSetNo,
  onCompleteBothSides,
}: SidePlankTimerProps) {
  const [phase, setPhase] = useState<SidePhase>("idle");
  const [secondsLeft, setSecondsLeft] = useState<number>(holdSec);
  const [prevHoldSec, setPrevHoldSec] = useState<number>(holdSec);

  if (holdSec !== prevHoldSec) {
    setPrevHoldSec(holdSec);
    setPhase("idle");
    setSecondsLeft(holdSec);
  }

  const isCounting = phase === "left" || phase === "right";
  useWakeLock(isCounting);

  useEffect(() => {
    if (!isCounting) return;

    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          if (phase === "left") {
            setPhase("switch");
            return holdSec;
          }
          setPhase("done");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(id);
  }, [isCounting, phase, holdSec]);

  function startLeft() {
    setSecondsLeft(holdSec);
    setPhase("left");
  }

  function startRight() {
    setSecondsLeft(holdSec);
    setPhase("right");
  }

  function reset() {
    setPhase("idle");
    setSecondsLeft(holdSec);
  }

  function finishAndCheck() {
    if (nextSetNo !== null) {
      onCompleteBothSides(nextSetNo);
    }
    reset();
  }

  return (
    <div className="mt-3 rounded-xl border border-border bg-surface-muted/60 p-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-muted">
            버티기 카운트다운 · 좌/우 각 {holdSec}초
          </p>
          <p className="mt-0.5 font-mono text-2xl font-semibold tabular-nums">
            {phase === "idle" && `0:${String(holdSec).padStart(2, "0")}`}
            {phase === "left" &&
              `왼쪽 0:${String(secondsLeft).padStart(2, "0")}`}
            {phase === "switch" && "왼쪽 완료 · 반대쪽 준비"}
            {phase === "right" &&
              `오른쪽 0:${String(secondsLeft).padStart(2, "0")}`}
            {phase === "done" && "좌·우 모두 완료"}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {phase === "idle" && (
            <button
              type="button"
              onClick={startLeft}
              className="min-h-[44px] rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-foreground"
            >
              왼쪽 {holdSec}초 시작
            </button>
          )}
          {phase === "switch" && (
            <button
              type="button"
              onClick={startRight}
              className="min-h-[44px] rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-foreground"
            >
              오른쪽 {holdSec}초 시작
            </button>
          )}
          {phase === "done" && nextSetNo !== null && (
            <button
              type="button"
              onClick={finishAndCheck}
              className="min-h-[44px] rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-foreground"
            >
              {nextSetNo}세트 완료 체크
            </button>
          )}
          {phase !== "idle" && (
            <button
              type="button"
              onClick={reset}
              className="min-h-[44px] rounded-xl border border-border bg-surface px-3 text-xs font-medium text-muted"
            >
              초기화
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
