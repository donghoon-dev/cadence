"use client";

import { useMemo, useState } from "react";
import {
  DEFAULT_USER_GOALS,
  DEFAULT_WEEKLY_SCHEDULE,
  EXERCISE_CATALOG,
  ROUTINE_SLOT_KINDS,
  ROUTINE_SLOT_LABELS,
  STRENGTH_EXERCISE_ORDER,
  WEEKLY_SCHEDULE_PRESETS,
  type ExerciseKey,
  type RoutineSlotKind,
  type WeekdayKey,
  type WeeklyScheduleMap,
  derive5kTargetFrom10k,
  derivePaceZones,
  formatDuration,
  getVariationSpec,
  parseDurationInput,
  recommendInitialExerciseStages,
} from "@/domain";
import {
  completeOnboardingSetup,
  skipOnboardingWithDefaults,
} from "@/lib/workout-store";

const ORDERED_WEEKDAYS: readonly { key: WeekdayKey; label: string }[] = [
  { key: "1", label: "월" },
  { key: "2", label: "화" },
  { key: "3", label: "수" },
  { key: "4", label: "목" },
  { key: "5", label: "금" },
  { key: "6", label: "토" },
  { key: "0", label: "일" },
] as const;

const TEN_K_QUICK_PRESETS = ["45:00", "47:59", "52:00", "56:00", "60:00"] as const;

function nextSlotInCycle(current: RoutineSlotKind): RoutineSlotKind {
  const idx = ROUTINE_SLOT_KINDS.indexOf(current);
  return ROUTINE_SLOT_KINDS[(idx + 1) % ROUTINE_SLOT_KINDS.length];
}

interface OnboardingCardProps {
  todayIso: string;
  onComplete?: () => void;
}

export function OnboardingCard({ todayIso, onComplete }: OnboardingCardProps) {
  const [weeklySchedule, setWeeklySchedule] = useState<WeeklyScheduleMap>({
    ...DEFAULT_WEEKLY_SCHEDULE,
  });
  const [enabledExercises, setEnabledExercises] = useState<
    Record<ExerciseKey, boolean>
  >({
    pullup: true,
    pushup: true,
    split_squat: true,
    leg_raise: true,
    side_plank: true,
  });

  const [pullupCurrentInput, setPullupCurrentInput] = useState("5");
  const [pullupGoalInput, setPullupGoalInput] = useState("12");
  const [pushupCurrentInput, setPushupCurrentInput] = useState("15");
  const [pushupGoalInput, setPushupGoalInput] = useState("30");

  const [run10kGoalInput, setRun10kGoalInput] = useState("52:00");
  const [run5kGoalInput, setRun5kGoalInput] = useState("24:55");
  const [baseLongRunKm, setBaseLongRunKm] = useState<number>(8);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const pullupCurrent = Math.max(
    0,
    Math.min(50, Math.trunc(Number(pullupCurrentInput) || 0)),
  );
  const pushupCurrent = Math.max(
    0,
    Math.min(120, Math.trunc(Number(pushupCurrentInput) || 0)),
  );

  const previewStages = useMemo(
    () =>
      recommendInitialExerciseStages({
        pullupMaxReps: pullupCurrent,
        pushupMaxReps: pushupCurrent,
        enabledExercises,
      }),
    [pullupCurrent, pushupCurrent, enabledExercises],
  );

  const parsed10kSec =
    parseDurationInput(run10kGoalInput) ?? DEFAULT_USER_GOALS.run10kTargetSec;
  const parsed5kSec =
    parseDurationInput(run5kGoalInput) ?? derive5kTargetFrom10k(parsed10kSec);

  const previewZones = useMemo(
    () =>
      derivePaceZones({
        run10kTargetSec: parsed10kSec,
        run5kTargetSec: parsed5kSec,
      }),
    [parsed10kSec, parsed5kSec],
  );

  const hasRunningDay = Object.values(weeklySchedule).some(
    (slot) =>
      slot === "point_run" || slot === "long_run" || slot === "easy_run",
  );

  function handleChange10kGoal(nextVal: string) {
    setRun10kGoalInput(nextVal);
    const sec = parseDurationInput(nextVal);
    if (sec !== null && sec >= 1500 && sec <= 7200) {
      setRun5kGoalInput(formatDuration(derive5kTargetFrom10k(sec)));
    }
  }

  function handleToggleExercise(key: ExerciseKey) {
    setEnabledExercises((prev) => {
      const nextVal = !prev[key];
      if (!nextVal) {
        const activeCount = Object.values(prev).filter(Boolean).length;
        if (activeCount <= 1) return prev;
      }
      return { ...prev, [key]: nextVal };
    });
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);

    const pullGoal = Math.max(
      1,
      Math.min(60, Math.trunc(Number(pullupGoalInput) || 10)),
    );
    const pushGoal = Math.max(
      5,
      Math.min(150, Math.trunc(Number(pushupGoalInput) || 25)),
    );

    const valid10k = parseDurationInput(run10kGoalInput);
    const valid5k = parseDurationInput(run5kGoalInput);
    if (
      hasRunningDay &&
      (valid10k === null ||
        valid10k < 1500 ||
        valid10k > 7200 ||
        valid5k === null ||
        valid5k < 720 ||
        valid5k > 3600)
    ) {
      setErrorMessage(
        "러닝 목표 시간을 분:초 형식(예: 10km 52:00, 5km 24:55)으로 입력해 주세요.",
      );
      return;
    }

    completeOnboardingSetup({
      todayIso,
      weeklySchedule,
      enabledExercises,
      pullupCurrentMax: pullupCurrent,
      pushupCurrentMax: pushupCurrent,
      goals: {
        pullupTargetReps: pullGoal,
        pushupTargetReps: pushGoal,
        run10kTargetSec: valid10k ?? DEFAULT_USER_GOALS.run10kTargetSec,
        run5kTargetSec: valid5k ?? DEFAULT_USER_GOALS.run5kTargetSec,
        baseLongRunKm,
      },
    });
    onComplete?.();
  }

  const pullupRecLabel = getVariationSpec(
    "pullup",
    previewStages.pullup.variation,
  ).shortLabel;
  const pushupRecLabel = getVariationSpec(
    "pushup",
    previewStages.pushup.variation,
  ).shortLabel;

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <section className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium tracking-wide text-muted uppercase">
              Cadence · Personal Setup
            </p>
            <h2 className="mt-0.5 text-lg font-semibold tracking-tight">
              1분 루틴 맞춤 설정
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              선호 요일과 현재 수준을 입력하면 시작 단계와 러닝 페이스를 자동으로
              맞춰드려요. 설정은 언제든 다시 바꿀 수 있어요.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              skipOnboardingWithDefaults();
              onComplete?.();
            }}
            className="min-h-[44px] shrink-0 rounded-xl border border-border bg-background px-3 text-xs font-medium text-muted hover:text-foreground"
          >
            기본값 시작
          </button>
        </div>
      </section>

      {/* 1. Weekly Schedule */}
      <section className="rounded-2xl border border-border bg-surface p-4">
        <h3 className="text-sm font-semibold">1. 주간 루틴 요일</h3>
        <p className="mt-0.5 text-xs text-muted">
          프리셋을 고르거나 요일 칸을 눌러 세션을 직접 배정하세요.
        </p>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {WEEKLY_SCHEDULE_PRESETS.map((preset) => {
            const isSelected = ORDERED_WEEKDAYS.every(
              (d) => weeklySchedule[d.key] === preset.schedule[d.key],
            );
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => setWeeklySchedule({ ...preset.schedule })}
                className={`min-h-[40px] rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                  isSelected
                    ? "border-accent bg-accent text-accent-foreground"
                    : "border-border bg-background text-muted"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="mt-3 grid grid-cols-7 gap-1.5">
          {ORDERED_WEEKDAYS.map((day) => {
            const slot = weeklySchedule[day.key];
            const isRest = slot === "rest";
            return (
              <button
                key={day.key}
                type="button"
                onClick={() =>
                  setWeeklySchedule((prev) => ({
                    ...prev,
                    [day.key]: nextSlotInCycle(prev[day.key]),
                  }))
                }
                className={`flex min-h-[56px] flex-col items-center justify-center rounded-xl border px-1 text-xs transition-colors ${
                  isRest
                    ? "border-border bg-background text-muted"
                    : "border-accent/50 bg-surface-muted font-semibold text-foreground"
                }`}
              >
                <span className="text-[11px] opacity-80">{day.label}</span>
                <span className="mt-1 text-[11px]">
                  {ROUTINE_SLOT_LABELS[slot].shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Strength Baseline & Exercise Selection */}
      <section className="rounded-2xl border border-border bg-surface p-4">
        <h3 className="text-sm font-semibold">2. 근력 시작 수준 및 목표</h3>
        <p className="mt-0.5 text-xs text-muted">
          0회여도 괜찮아요. 네거티브·인클라인 등 입문 단계부터 안내해 드려요.
        </p>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs text-muted">현재 턱걸이 최대 (회)</span>
            <input
              type="number"
              inputMode="numeric"
              min="0"
              max="50"
              value={pullupCurrentInput}
              onChange={(e) => {
                const v = e.target.value;
                setPullupCurrentInput(v);
                const n = Math.max(0, Math.trunc(Number(v) || 0));
                setPullupGoalInput(String(Math.max(5, n + 5)));
              }}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
            />
            <span className="mt-1 block text-[11px] text-accent">
              시작 단계: {pullupRecLabel}
            </span>
          </label>

          <label className="block">
            <span className="text-xs text-muted">턱걸이 목표 (회)</span>
            <input
              type="number"
              inputMode="numeric"
              min="1"
              max="60"
              value={pullupGoalInput}
              onChange={(e) => setPullupGoalInput(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
            />
          </label>

          <label className="block">
            <span className="text-xs text-muted">현재 팔굽혀펴기 최대 (회)</span>
            <input
              type="number"
              inputMode="numeric"
              min="0"
              max="120"
              value={pushupCurrentInput}
              onChange={(e) => {
                const v = e.target.value;
                setPushupCurrentInput(v);
                const n = Math.max(0, Math.trunc(Number(v) || 0));
                setPushupGoalInput(String(Math.max(10, n + 10)));
              }}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
            />
            <span className="mt-1 block text-[11px] text-accent">
              시작 단계: {pushupRecLabel}
            </span>
          </label>

          <label className="block">
            <span className="text-xs text-muted">팔굽혀펴기 목표 (회)</span>
            <input
              type="number"
              inputMode="numeric"
              min="5"
              max="150"
              value={pushupGoalInput}
              onChange={(e) => setPushupGoalInput(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
            />
          </label>
        </div>

        <div className="mt-3 border-t border-border pt-3">
          <span className="text-xs text-muted">진행할 근력 · 코어 종목</span>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {STRENGTH_EXERCISE_ORDER.map((key) => {
              const active = enabledExercises[key];
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleToggleExercise(key)}
                  className={`min-h-[40px] rounded-xl border px-3 text-xs font-medium transition-colors ${
                    active
                      ? "border-accent bg-accent text-accent-foreground"
                      : "border-border bg-background text-muted"
                  }`}
                >
                  {EXERCISE_CATALOG[key].label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. Running Goals & Auto Pace Zones */}
      {hasRunningDay && (
        <section className="rounded-2xl border border-border bg-surface p-4">
          <h3 className="text-sm font-semibold">3. 러닝 목표 및 시작 장거리</h3>
          <p className="mt-0.5 text-xs text-muted">
            목표 기록에 맞춰 인터벌·템포·편한 조깅 페이스를 자동 계산해요.
          </p>

          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {TEN_K_QUICK_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => handleChange10kGoal(preset)}
                className={`min-h-[38px] rounded-xl border px-2.5 font-mono text-xs ${
                  run10kGoalInput === preset
                    ? "border-accent bg-accent text-accent-foreground"
                    : "border-border bg-background text-muted"
                }`}
              >
                10km {preset}
              </button>
            ))}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs text-muted">10km 목표 시간 (분:초)</span>
              <input
                type="text"
                placeholder="52:00"
                value={run10kGoalInput}
                onChange={(e) => handleChange10kGoal(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
              />
            </label>

            <label className="block">
              <span className="text-xs text-muted">5km 목표 시간 (분:초)</span>
              <input
                type="text"
                placeholder="24:55"
                value={run5kGoalInput}
                onChange={(e) => setRun5kGoalInput(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
              />
            </label>
          </div>

          <div className="mt-3 flex items-center justify-between rounded-xl bg-surface-muted/70 px-3 py-2 text-xs">
            <span className="text-muted">1주차 시작 장거리</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setBaseLongRunKm((v) => Math.max(4, v - 1))}
                className="min-h-[40px] min-w-[40px] rounded-xl border border-border bg-surface font-mono font-semibold"
              >
                -
              </button>
              <span className="min-w-[48px] text-center font-mono font-semibold">
                {baseLongRunKm}km
              </span>
              <button
                type="button"
                onClick={() => setBaseLongRunKm((v) => Math.min(24, v + 1))}
                className="min-h-[40px] min-w-[40px] rounded-xl border border-border bg-surface font-mono font-semibold"
              >
                +
              </button>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            {Object.values(previewZones).map((zone) => (
              <div
                key={zone.key}
                className="rounded-xl bg-surface-muted/60 px-2 py-2"
              >
                <p className="text-[11px] text-muted">{zone.label}</p>
                <p className="mt-0.5 font-mono text-xs font-semibold">
                  {zone.formattedRange}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {errorMessage && (
        <p className="rounded-xl bg-warning-bg px-3 py-2 text-xs text-warning-fg">
          {errorMessage}
        </p>
      )}

      <button
        type="submit"
        className="min-h-[48px] w-full rounded-2xl bg-accent text-sm font-semibold text-accent-foreground"
      >
        맞춤 루틴 시작하기
      </button>
    </form>
  );
}
