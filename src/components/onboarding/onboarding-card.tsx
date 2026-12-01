"use client";

import { useMemo, useState } from "react";
import {
  DEFAULT_USER_GOALS,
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
  evaluateUpperBodyGoals,
  formatDuration,
  getVariationSpec,
  isExerciseEnabled,
  parseDurationInput,
  recommendInitialExerciseStages,
  resolvePreferences,
} from "@/domain";
import {
  completeOnboardingSetup,
  skipOnboardingWithDefaults,
  useCadenceStore,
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

const TEN_K_QUICK_PRESETS = ["45:00", "48:00", "52:00", "56:00", "60:00"] as const;

interface OnboardingCardProps {
  todayIso: string;
  onComplete?: () => void;
}

export function OnboardingCard({ todayIso, onComplete }: OnboardingCardProps) {
  const store = useCadenceStore();
  const existingPrefs = resolvePreferences(store.programState);
  const existingUpper = evaluateUpperBodyGoals(
    store.personalRecords,
    existingPrefs.goals,
  );
  const hasExistingPrs = store.personalRecords.length > 0;

  const [weeklySchedule, setWeeklySchedule] = useState<WeeklyScheduleMap>({
    ...existingPrefs.weeklySchedule,
  });
  const [selectedDay, setSelectedDay] = useState<WeekdayKey | null>(null);

  const [enabledExercises, setEnabledExercises] = useState<
    Record<ExerciseKey, boolean>
  >(() => ({
    pullup: isExerciseEnabled(store.programState.exerciseStages.pullup),
    pushup: isExerciseEnabled(store.programState.exerciseStages.pushup),
    split_squat: isExerciseEnabled(
      store.programState.exerciseStages.split_squat,
    ),
    leg_raise: isExerciseEnabled(store.programState.exerciseStages.leg_raise),
    side_plank: isExerciseEnabled(store.programState.exerciseStages.side_plank),
  }));

  const [pullupCurrentInput, setPullupCurrentInput] = useState(
    String(hasExistingPrs ? existingUpper.pullupMax : 5),
  );
  const [pullupGoalInput, setPullupGoalInput] = useState(
    String(hasExistingPrs ? existingUpper.pullupGoal : 12),
  );
  const [pushupCurrentInput, setPushupCurrentInput] = useState(
    String(hasExistingPrs ? existingUpper.pushupMax : 15),
  );
  const [pushupGoalInput, setPushupGoalInput] = useState(
    String(hasExistingPrs ? existingUpper.pushupGoal : 30),
  );

  const [run10kGoalInput, setRun10kGoalInput] = useState(
    hasExistingPrs ? formatDuration(existingPrefs.goals.run10kTargetSec) : "52:00",
  );
  const [run5kGoalInput, setRun5kGoalInput] = useState(
    hasExistingPrs ? formatDuration(existingPrefs.goals.run5kTargetSec) : "24:55",
  );
  const [baseLongRunKm, setBaseLongRunKm] = useState<number>(
    hasExistingPrs ? existingPrefs.goals.baseLongRunKm : 8,
  );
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
      setErrorMessage("러닝 목표 시간을 분:초 형식(예: 52:00)으로 입력해 주세요.");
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
    <form onSubmit={handleSubmit} className="space-y-3.5">
      <header className="flex items-center justify-between gap-2 px-0.5">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">맞춤 설정</h1>
          <p className="text-xs text-muted">언제든 단계 탭에서 다시 바꿀 수 있어요</p>
        </div>
        <button
          type="button"
          onClick={() => {
            skipOnboardingWithDefaults();
            onComplete?.();
          }}
          className="min-h-[40px] shrink-0 rounded-xl border border-border bg-surface px-3 text-xs font-medium text-muted hover:text-foreground"
        >
          건너뛰기
        </button>
      </header>

      {/* 1. Weekly Schedule */}
      <section className="rounded-2xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">주간 요일</h2>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {WEEKLY_SCHEDULE_PRESETS.map((preset) => {
            const isSelected = ORDERED_WEEKDAYS.every(
              (d) => weeklySchedule[d.key] === preset.schedule[d.key],
            );
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setWeeklySchedule({ ...preset.schedule });
                  setSelectedDay(null);
                }}
                className={`min-h-[38px] rounded-xl border px-2.5 py-1 text-xs font-medium transition-colors ${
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

        <div className="mt-2.5 grid grid-cols-7 gap-1.5">
          {ORDERED_WEEKDAYS.map((day) => {
            const slot = weeklySchedule[day.key];
            const isRest = slot === "rest";
            const isEditingDay = selectedDay === day.key;
            return (
              <button
                key={day.key}
                type="button"
                onClick={() =>
                  setSelectedDay((prev) => (prev === day.key ? null : day.key))
                }
                className={`flex min-h-[54px] flex-col items-center justify-center rounded-xl border px-1 text-xs transition-colors ${
                  isEditingDay
                    ? "border-accent bg-accent text-accent-foreground"
                    : isRest
                      ? "border-border bg-background text-muted"
                      : "border-accent/40 bg-surface-muted font-semibold text-foreground"
                }`}
              >
                <span className="text-[11px] opacity-80">{day.label}</span>
                <span className="mt-0.5 text-[11px]">
                  {ROUTINE_SLOT_LABELS[slot].shortLabel}
                </span>
              </button>
            );
          })}
        </div>

        {selectedDay !== null && (
          <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-border pt-2.5">
            {ROUTINE_SLOT_KINDS.map((slotKey: RoutineSlotKind) => {
              const active = weeklySchedule[selectedDay] === slotKey;
              return (
                <button
                  key={slotKey}
                  type="button"
                  onClick={() => {
                    setWeeklySchedule((prev) => ({
                      ...prev,
                      [selectedDay]: slotKey,
                    }));
                    setSelectedDay(null);
                  }}
                  className={`min-h-[38px] rounded-xl border px-3 text-xs font-medium ${
                    active
                      ? "border-accent bg-accent text-accent-foreground"
                      : "border-border bg-background text-muted"
                  }`}
                >
                  {ROUTINE_SLOT_LABELS[slotKey].shortLabel}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* 2. Strength Baseline & Exercise Selection */}
      <section className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-semibold">근력 시작 기준</h2>
          <span className="text-[11px] text-muted">0회도 입문 단계부터 시작</span>
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-2.5">
          <label className="block">
            <span className="text-xs text-muted">턱걸이 현재 최대</span>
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
              className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
            />
            <span className="mt-1 block text-[11px] text-accent">
              {pullupRecLabel}
            </span>
          </label>

          <label className="block">
            <span className="text-xs text-muted">턱걸이 목표</span>
            <input
              type="number"
              inputMode="numeric"
              min="1"
              max="60"
              value={pullupGoalInput}
              onChange={(e) => setPullupGoalInput(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
            />
          </label>

          <label className="block">
            <span className="text-xs text-muted">팔굽혀펴기 현재 최대</span>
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
              className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
            />
            <span className="mt-1 block text-[11px] text-accent">
              {pushupRecLabel}
            </span>
          </label>

          <label className="block">
            <span className="text-xs text-muted">팔굽혀펴기 목표</span>
            <input
              type="number"
              inputMode="numeric"
              min="5"
              max="150"
              value={pushupGoalInput}
              onChange={(e) => setPushupGoalInput(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
            />
          </label>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-border pt-3">
          {STRENGTH_EXERCISE_ORDER.map((key) => {
            const active = enabledExercises[key];
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => handleToggleExercise(key)}
                className={`min-h-[38px] rounded-xl border px-3 text-xs font-medium transition-colors ${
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
      </section>

      {/* 3. Running Goals */}
      {hasRunningDay && (
        <section className="rounded-2xl border border-border bg-surface p-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm font-semibold">러닝 목표</h2>
            <span className="font-mono text-[11px] text-muted">
              조깅 {previewZones.easy.formattedRange}
            </span>
          </div>

          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {TEN_K_QUICK_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => handleChange10kGoal(preset)}
                className={`min-h-[36px] rounded-xl border px-2.5 font-mono text-xs ${
                  run10kGoalInput === preset
                    ? "border-accent bg-accent text-accent-foreground"
                    : "border-border bg-background text-muted"
                }`}
              >
                10k {preset}
              </button>
            ))}
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="text-xs text-muted">10km 목표</span>
              <input
                type="text"
                placeholder="52:00"
                value={run10kGoalInput}
                onChange={(e) => handleChange10kGoal(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
              />
            </label>

            <label className="block">
              <span className="text-xs text-muted">5km 목표</span>
              <input
                type="text"
                placeholder="24:55"
                value={run5kGoalInput}
                onChange={(e) => setRun5kGoalInput(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
              />
            </label>
          </div>

          <div className="mt-2.5 flex items-center justify-between rounded-xl bg-surface-muted/60 px-3 py-1.5 text-xs">
            <span className="text-muted">시작 장거리</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setBaseLongRunKm((v) => Math.max(4, v - 1))}
                className="min-h-[36px] min-w-[36px] rounded-lg border border-border bg-surface font-mono font-semibold"
              >
                -
              </button>
              <span className="min-w-[44px] text-center font-mono font-semibold">
                {baseLongRunKm}km
              </span>
              <button
                type="button"
                onClick={() => setBaseLongRunKm((v) => Math.min(24, v + 1))}
                className="min-h-[36px] min-w-[36px] rounded-lg border border-border bg-surface font-mono font-semibold"
              >
                +
              </button>
            </div>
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
        루틴 시작하기
      </button>
    </form>
  );
}
