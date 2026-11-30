"use client";

import { useEffect, useState } from "react";
import { useWakeLock } from "@/hooks/use-wake-lock";
import { formatDuration } from "@/domain";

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
      className="fixed inset-x-0 bottom-[calc(55px+env(safe-area-inset-bottom))] z-30 px-3 pb-2"
    >
      <div className="mx-auto flex max-w-md items-center justify-between gap-2 rounded-2xl border border-border bg-surface px-3.5 py-2.5 shadow-lg">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-muted">{timer.label}</span>
            {wakeLocked && (
              <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] text-muted">
                화면 유지
              </span>
            )}
          </div>
          <p className="font-mono text-xl font-semibold tabular-nums tracking-tight">
            {isDone ? "휴식 완료 · 다음 세트" : formatDuration(remainingSec)}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => onSelectPreset(90)}
            className="min-h-[44px] rounded-xl border border-border px-2.5 text-xs font-medium text-muted active:bg-surface-muted"
          >
            1:30
          </button>
          <button
            type="button"
            onClick={() => onSelectPreset(120)}
            className="min-h-[44px] rounded-xl border border-border px-2.5 text-xs font-medium text-muted active:bg-surface-muted"
          >
            2:00
          </button>
          <button
            type="button"
            onClick={() => setRemainingSec((prev) => prev + 15)}
            className="min-h-[44px] rounded-xl border border-border px-2.5 text-xs font-medium text-foreground active:bg-surface-muted"
          >
            +15초
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="min-h-[44px] rounded-xl bg-accent px-3 text-xs font-semibold text-accent-foreground"
          >
            {isDone ? "닫기" : "건너뛰기"}
          </button>
        </div>
      </div>
    </div>
  );
}
