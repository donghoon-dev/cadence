"use client";

import { useEffect, useState } from "react";
import { formatDuration } from "@/domain";
import { useWakeLock } from "@/hooks/use-wake-lock";

export interface RestTimerState {
  key: number;
  durationSec: number;
  label: string;
}

interface RestTimerBarProps {
  timer: RestTimerState | null;
  onSelectPreset: (seconds: number) => void;
  onDismiss: () => void;
}

function playCompletionTone(): void {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // Ignore audio context restrictions.
  }
}

export function RestTimerBar({
  timer,
  onSelectPreset,
  onDismiss,
}: RestTimerBarProps) {
  const [remainingSec, setRemainingSec] = useState<number>(
    timer?.durationSec ?? 0,
  );
  const [prevKey, setPrevKey] = useState<number | null>(timer?.key ?? null);

  if ((timer?.key ?? null) !== prevKey) {
    setPrevKey(timer?.key ?? null);
    setRemainingSec(timer?.durationSec ?? 0);
  }

  const isRunning = timer !== null && remainingSec > 0;
  const wakeLocked = useWakeLock(isRunning);

  useEffect(() => {
    if (!timer || remainingSec <= 0) return;

    const id = window.setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          playCompletionTone();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(id);
  }, [timer, remainingSec]);

  if (!timer) return null;

  const isDone = remainingSec <= 0;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-[calc(10px+env(safe-area-inset-top))] z-50 px-4"
    >
      <div className="animate-sheet-in pointer-events-auto mx-auto flex max-w-md items-center justify-between gap-2 rounded-full bg-foreground/95 px-4 py-2 text-background shadow-[var(--shadow-float)] backdrop-blur-xl">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              isDone ? "bg-[#4ec492]" : "animate-pulse bg-background/70"
            }`}
          />
          <span className="truncate text-xs opacity-75">
            {isDone ? "휴식 완료" : timer.label}
          </span>
          <span className="font-mono text-base font-semibold tabular-nums tracking-tight">
            {isDone ? "다음 세트" : formatDuration(remainingSec)}
          </span>
          {wakeLocked && !isDone && (
            <span className="sr-only">화면 유지 중</span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {isDone ? (
            <button
              type="button"
              onClick={() => onSelectPreset(60)}
              className="pressable min-h-[32px] rounded-full bg-background/15 px-2.5 text-xs font-medium text-background"
            >
              1:00 다시
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setRemainingSec((prev) => prev + 15)}
              className="pressable min-h-[32px] rounded-full bg-background/15 px-2.5 font-mono text-xs font-medium tabular-nums text-background"
            >
              +15초
            </button>
          )}
          <button
            type="button"
            onClick={onDismiss}
            className="pressable min-h-[32px] rounded-full bg-background px-3 text-xs font-semibold text-foreground"
          >
            {isDone ? "닫기" : "종료"}
          </button>
        </div>
      </div>
    </div>
  );
}
