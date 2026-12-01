"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  EXERCISE_CATALOG,
  ROUTINE_SLOT_KINDS,
  ROUTINE_SLOT_LABELS,
  STRENGTH_EXERCISE_ORDER,
  WEEKLY_SCHEDULE_PRESETS,
  type ExerciseKey,
  type RoutineSlotKind,
  type WeekdayKey,
  derive5kTargetFrom10k,
  derivePaceZones,
  evaluateUpperBodyGoals,
  formatDuration,
  formatPace,
  getDefaultLongRunKmForWeek,
  isExerciseEnabled,
  parseDurationInput,
  resolveCycleWeekPlan,
  resolveEffectivePrescription,
  resolvePreferences,
} from "@/domain";
import {
  enableUpperBodyMaintenanceMode,
  getTodayKstIso,
  recordMaxRepTestResult,
  reopenOnboardingSetup,
  setExerciseStage,
  updateCyclePreferences,
  updateExerciseCustomization,
  updateUserGoals,
  updateWeeklySchedule,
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

export function ProgramView() {
  const router = useRouter();
  const store = useCadenceStore();
  const todayIso = getTodayKstIso();
  const { programState, personalRecords } = store;

  const prefs = useMemo(
    () => resolvePreferences(programState),
    [programState],
  );
  const upperGoals = useMemo(
    () => evaluateUpperBodyGoals(personalRecords, prefs.goals),
    [personalRecords, prefs.goals],
  );
  const paceZones = useMemo(
    () => derivePaceZones(prefs.goals),
    [prefs.goals],
  );

  const [selectedDay, setSelectedDay] = useState<WeekdayKey | null>(null);

  const [openGoalPanel, setOpenGoalPanel] = useState<
    "upper" | "max" | "run" | null
  >(null);
  const [pullupGoalDraft, setPullupGoalDraft] = useState<string | null>(null);
  const [pushupGoalDraft, setPushupGoalDraft] = useState<string | null>(null);
  const [pullupMaxDraft, setPullupMaxDraft] = useState<string | null>(null);
  const [pushupMaxDraft, setPushupMaxDraft] = useState<string | null>(null);

  const [run10kDraft, setRun10kDraft] = useState<string | null>(null);
  const [run5kDraft, setRun5kDraft] = useState<string | null>(null);
  const [baseLongDraft, setBaseLongDraft] = useState<number | null>(null);
  const [runGoalError, setRunGoalError] = useState<string | null>(null);

  const [expandedExercise, setExpandedExercise] = useState<ExerciseKey | null>(
    null,
  );
  const [showAllRunWeeks, setShowAllRunWeeks] = useState(false);

  const enabledCount = STRENGTH_EXERCISE_ORDER.filter((k) =>
    isExerciseEnabled(programState.exerciseStages[k]),
  ).length;

  function handleSaveUpperGoals(e: React.FormEvent) {
    e.preventDefault();
    const nextPullGoal = Math.max(
      1,
      Math.min(
        60,
        Math.trunc(Number(pullupGoalDraft ?? upperGoals.pullupGoal) || 18),
      ),
    );
    const nextPushGoal = Math.max(
      5,
      Math.min(
        150,
        Math.trunc(Number(pushupGoalDraft ?? upperGoals.pushupGoal) || 35),
      ),
    );
    updateUserGoals({
      pullupTargetReps: nextPullGoal,
      pushupTargetReps: nextPushGoal,
    });
    setOpenGoalPanel(null);
  }

  function handleSaveCurrentMax(e: React.FormEvent) {
    e.preventDefault();
    const pull = Math.max(
      0,
      Math.min(60, Math.trunc(Number(pullupMaxDraft ?? upperGoals.pullupMax) || 0)),
    );
    const push = Math.max(
      0,
      Math.min(150, Math.trunc(Number(pushupMaxDraft ?? upperGoals.pushupMax) || 0)),
    );
    recordMaxRepTestResult(todayIso, pull, push);
    setOpenGoalPanel(null);
  }

  function handleSaveRunGoals(e: React.FormEvent) {
    e.preventDefault();
    setRunGoalError(null);

    const raw10k = run10kDraft ?? formatDuration(prefs.goals.run10kTargetSec);
    const raw5k = run5kDraft ?? formatDuration(prefs.goals.run5kTargetSec);
    const parsed10k = parseDurationInput(raw10k);
    const parsed5k = parseDurationInput(raw5k);

    if (
      parsed10k === null ||
      parsed10k < 1500 ||
      parsed10k > 7200 ||
      parsed5k === null ||
      parsed5k < 720 ||
      parsed5k > 3600
    ) {
      setRunGoalError("분:초 형식(예: 50:00, 24:00)으로 입력해 주세요.");
      return;
    }

    updateUserGoals({
      run10kTargetSec: parsed10k,
      run5kTargetSec: parsed5k,
      baseLongRunKm: baseLongDraft ?? prefs.goals.baseLongRunKm,
    });
    setOpenGoalPanel(null);
  }

  const tenKPaceSec = Math.round(prefs.goals.run10kTargetSec / 10);

  return (
    <div className="mx-auto max-w-md space-y-4 px-4 pt-4 pb-32">
      <header className="flex items-baseline justify-between">
        <h1 className="text-xl font-semibold tracking-tight">루틴 · 단계</h1>
        <span className="text-xs text-muted">
          활성 종목 {enabledCount}/{STRENGTH_EXERCISE_ORDER.length}
        </span>
      </header>

      {/* 1. Weekly Schedule */}
      <section className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">주간 시간표</h2>
          <span className="text-[11px] text-muted">요일을 눌러 변경</span>
        </div>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {WEEKLY_SCHEDULE_PRESETS.map((preset) => {
            const isSelected = ORDERED_WEEKDAYS.every(
              (d) => prefs.weeklySchedule[d.key] === preset.schedule[d.key],
            );
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  updateWeeklySchedule(preset.schedule);
                  setSelectedDay(null);
                }}
                className={`min-h-[36px] rounded-xl border px-2.5 py-1 text-xs font-medium transition-colors ${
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
            const slot = prefs.weeklySchedule[day.key];
            const isRest = slot === "rest";
            const isSelected = selectedDay === day.key;
            return (
              <button
                key={day.key}
                type="button"
                onClick={() =>
                  setSelectedDay((prev) => (prev === day.key ? null : day.key))
                }
                className={`flex min-h-[54px] flex-col items-center justify-center rounded-xl border px-1 text-xs transition-colors ${
                  isSelected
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
              const active = prefs.weeklySchedule[selectedDay] === slotKey;
              return (
                <button
                  key={slotKey}
                  type="button"
                  onClick={() => {
                    updateWeeklySchedule({
                      ...prefs.weeklySchedule,
                      [selectedDay]: slotKey,
                    });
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

      {/* 2. Unified Goals & Upper-Body Baseline */}
      <section className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">목표 · 현재 기준</h2>
          <button
            type="button"
            onClick={() => {
              if (programState.upperBodyMode === "maintenance") {
                updateCyclePreferences({ upperBodyMode: "progressing" });
                setExerciseStage("pullup", {
                  variation: "standard",
                  consecutiveFails: 0,
                });
                setExerciseStage("pushup", {
                  variation: "standard",
                  consecutiveFails: 0,
                });
              } else {
                enableUpperBodyMaintenanceMode();
              }
            }}
            className={`min-h-[36px] rounded-xl border px-2.5 text-xs font-medium ${
              programState.upperBodyMode === "maintenance"
                ? "border-accent bg-accent text-accent-foreground"
                : "border-border bg-background text-muted"
            }`}
          >
            {programState.upperBodyMode === "maintenance"
              ? "상체 유지 켜짐"
              : "상체 유지 전환"}
          </button>
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl bg-background p-2.5">
            <span className="text-muted">턱걸이</span>
            <p className="mt-0.5 font-mono text-sm font-semibold">
              {upperGoals.pullupMax} / {upperGoals.pullupGoal}회
            </p>
          </div>
          <div className="rounded-xl bg-background p-2.5">
            <span className="text-muted">팔굽혀펴기</span>
            <p className="mt-0.5 font-mono text-sm font-semibold">
              {upperGoals.pushupMax} / {upperGoals.pushupGoal}회
            </p>
          </div>
          <div className="rounded-xl bg-background p-2.5">
            <span className="text-muted">10km 목표</span>
            <p className="mt-0.5 font-mono text-sm font-semibold">
              {formatDuration(prefs.goals.run10kTargetSec)}{" "}
              <span className="text-[11px] font-normal text-muted">
                ({formatPace(tenKPaceSec)})
              </span>
            </p>
          </div>
          <div className="rounded-xl bg-background p-2.5">
            <span className="text-muted">5km 목표</span>
            <p className="mt-0.5 font-mono text-sm font-semibold">
              {formatDuration(prefs.goals.run5kTargetSec)}
            </p>
          </div>
        </div>

        <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setPullupMaxDraft(String(upperGoals.pullupMax));
              setPushupMaxDraft(String(upperGoals.pushupMax));
              setOpenGoalPanel((p) => (p === "max" ? null : "max"));
            }}
            className={`min-h-[38px] rounded-xl border font-medium ${
              openGoalPanel === "max"
                ? "border-accent bg-accent text-accent-foreground"
                : "border-border bg-background text-foreground"
            }`}
          >
            최대 횟수 수정
          </button>
          <button
            type="button"
            onClick={() => {
              setPullupGoalDraft(String(upperGoals.pullupGoal));
              setPushupGoalDraft(String(upperGoals.pushupGoal));
              setOpenGoalPanel((p) => (p === "upper" ? null : "upper"));
            }}
            className={`min-h-[38px] rounded-xl border font-medium ${
              openGoalPanel === "upper"
                ? "border-accent bg-accent text-accent-foreground"
                : "border-border bg-background text-foreground"
            }`}
          >
            상체 목표 수정
          </button>
          <button
            type="button"
            onClick={() => {
              setRun10kDraft(formatDuration(prefs.goals.run10kTargetSec));
              setRun5kDraft(formatDuration(prefs.goals.run5kTargetSec));
              setBaseLongDraft(prefs.goals.baseLongRunKm);
              setRunGoalError(null);
              setOpenGoalPanel((p) => (p === "run" ? null : "run"));
            }}
            className={`min-h-[38px] rounded-xl border font-medium ${
              openGoalPanel === "run"
                ? "border-accent bg-accent text-accent-foreground"
                : "border-border bg-background text-foreground"
            }`}
          >
            러닝 목표 수정
          </button>
        </div>

        {openGoalPanel === "max" && (
          <form
            onSubmit={handleSaveCurrentMax}
            className="mt-3 grid grid-cols-2 gap-2.5 border-t border-border pt-3 text-xs"
          >
            <label className="block">
              <span className="text-muted">턱걸이 현재 최대 (0=초기화)</span>
              <input
                type="number"
                inputMode="numeric"
                min="0"
                max="60"
                value={pullupMaxDraft ?? String(upperGoals.pullupMax)}
                onChange={(e) => setPullupMaxDraft(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
              />
            </label>
            <label className="block">
              <span className="text-muted">팔굽혀펴기 현재 최대</span>
              <input
                type="number"
                inputMode="numeric"
                min="0"
                max="150"
                value={pushupMaxDraft ?? String(upperGoals.pushupMax)}
                onChange={(e) => setPushupMaxDraft(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
              />
            </label>
            <button
              type="submit"
              className="col-span-2 min-h-[42px] rounded-xl bg-accent font-semibold text-accent-foreground"
            >
              현재 최대 횟수 저장
            </button>
          </form>
        )}

        {openGoalPanel === "upper" && (
          <form
            onSubmit={handleSaveUpperGoals}
            className="mt-3 grid grid-cols-2 gap-2.5 border-t border-border pt-3 text-xs"
          >
            <label className="block">
              <span className="text-muted">턱걸이 목표 (회)</span>
              <input
                type="number"
                inputMode="numeric"
                min="1"
                max="60"
                value={pullupGoalDraft ?? String(upperGoals.pullupGoal)}
                onChange={(e) => setPullupGoalDraft(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
              />
            </label>
            <label className="block">
              <span className="text-muted">팔굽혀펴기 목표 (회)</span>
              <input
                type="number"
                inputMode="numeric"
                min="5"
                max="150"
                value={pushupGoalDraft ?? String(upperGoals.pushupGoal)}
                onChange={(e) => setPushupGoalDraft(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
              />
            </label>
            <button
              type="submit"
              className="col-span-2 min-h-[42px] rounded-xl bg-accent font-semibold text-accent-foreground"
            >
              상체 목표 저장
            </button>
          </form>
        )}

        {openGoalPanel === "run" && (
          <form
            onSubmit={handleSaveRunGoals}
            className="mt-3 space-y-2.5 border-t border-border pt-3 text-xs"
          >
            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="text-muted">10km 목표 (분:초)</span>
                <input
                  type="text"
                  value={
                    run10kDraft ?? formatDuration(prefs.goals.run10kTargetSec)
                  }
                  onChange={(e) => {
                    const v = e.target.value;
                    setRun10kDraft(v);
                    const sec = parseDurationInput(v);
                    if (sec !== null && sec >= 1500 && sec <= 7200) {
                      setRun5kDraft(
                        formatDuration(derive5kTargetFrom10k(sec)),
                      );
                    }
                  }}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
                />
              </label>
              <label className="block">
                <span className="text-muted">5km 목표 (분:초)</span>
                <input
                  type="text"
                  value={
                    run5kDraft ?? formatDuration(prefs.goals.run5kTargetSec)
                  }
                  onChange={(e) => setRun5kDraft(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
                />
              </label>
            </div>

            <div className="flex items-center justify-between rounded-xl bg-surface-muted/60 px-3 py-1.5">
              <span className="text-muted">1주차 기준 장거리</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setBaseLongDraft((prev) =>
                      Math.max(4, (prev ?? prefs.goals.baseLongRunKm) - 1),
                    )
                  }
                  className="min-h-[36px] min-w-[36px] rounded-lg border border-border bg-surface font-mono font-semibold"
                >
                  -
                </button>
                <span className="min-w-[44px] text-center font-mono font-semibold">
                  {baseLongDraft ?? prefs.goals.baseLongRunKm}km
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setBaseLongDraft((prev) =>
                      Math.min(28, (prev ?? prefs.goals.baseLongRunKm) + 1),
                    )
                  }
                  className="min-h-[36px] min-w-[36px] rounded-lg border border-border bg-surface font-mono font-semibold"
                >
                  +
                </button>
              </div>
            </div>

            {runGoalError && (
              <p className="rounded-xl bg-warning-bg px-3 py-2 text-warning-fg">
                {runGoalError}
              </p>
            )}

            <button
              type="submit"
              className="min-h-[42px] w-full rounded-xl bg-accent font-semibold text-accent-foreground"
            >
              러닝 목표 저장
            </button>
          </form>
        )}
      </section>

      {/* 3. Collapsible Strength & Core Exercise Cards */}
      <section className="space-y-2.5">
        <h2 className="px-0.5 text-sm font-semibold">근력 · 코어 종목</h2>

        {STRENGTH_EXERCISE_ORDER.map((exerciseKey) => {
          const def = EXERCISE_CATALOG[exerciseKey];
          const activeStage = programState.exerciseStages[exerciseKey];
          const effective = resolveEffectivePrescription(
            exerciseKey,
            activeStage,
          );
          const isOpen = expandedExercise === exerciseKey;
          const hasCustomOverrides =
            activeStage.setsOverride !== undefined ||
            activeStage.repsOverride !== undefined ||
            activeStage.holdSecOverride !== undefined ||
            activeStage.restSecOverride !== undefined;

          return (
            <article
              key={exerciseKey}
              className={`rounded-2xl border border-border bg-surface p-3.5 transition-opacity ${
                effective.enabled ? "" : "opacity-60"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-sm font-semibold">{def.label}</h3>
                    <span className="rounded-md bg-surface-muted px-1.5 py-0.5 text-[11px] text-muted">
                      {effective.variation.isMaintenanceStage
                        ? "유지"
                        : `${effective.variation.stageNumber}단계`}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted">
                    {effective.variation.shortLabel} · {effective.displayLabel} ·{" "}
                    {effective.restSec}초
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedExercise(isOpen ? null : exerciseKey)
                    }
                    className={`min-h-[38px] rounded-xl border px-2.5 text-xs font-medium ${
                      isOpen
                        ? "border-accent bg-accent text-accent-foreground"
                        : "border-border bg-background text-foreground"
                    }`}
                  >
                    {isOpen ? "닫기" : "조절"}
                  </button>
                  <button
                    type="button"
                    disabled={effective.enabled && enabledCount <= 1}
                    onClick={() =>
                      updateExerciseCustomization(exerciseKey, {
                        enabled: !effective.enabled,
                      })
                    }
                    className={`min-h-[38px] rounded-xl border px-2.5 text-xs font-medium disabled:opacity-40 ${
                      effective.enabled
                        ? "border-accent/50 bg-surface-muted text-foreground"
                        : "border-border bg-background text-muted"
                    }`}
                  >
                    {effective.enabled ? "포함" : "제외"}
                  </button>
                </div>
              </div>

              {isOpen && (
                <div className="mt-3 space-y-3 border-t border-border pt-3 text-xs">
                  {/* Prescription Steppers */}
                  <div className="space-y-2 rounded-xl bg-surface-muted/60 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-muted">세트 수</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            updateExerciseCustomization(exerciseKey, {
                              setsOverride: Math.max(1, effective.sets - 1),
                            })
                          }
                          className="min-h-[34px] min-w-[34px] rounded-lg border border-border bg-surface font-mono font-semibold"
                        >
                          -
                        </button>
                        <span className="min-w-[42px] text-center font-mono font-semibold">
                          {effective.sets}세트
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateExerciseCustomization(exerciseKey, {
                              setsOverride: Math.min(8, effective.sets + 1),
                            })
                          }
                          className="min-h-[34px] min-w-[34px] rounded-lg border border-border bg-surface font-mono font-semibold"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    {def.measurement === "reps" &&
                      effective.targetReps !== null && (
                        <div className="flex items-center justify-between">
                          <span className="text-muted">목표 횟수</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                updateExerciseCustomization(exerciseKey, {
                                  repsOverride: Math.max(
                                    1,
                                    (effective.targetReps ?? 8) - 1,
                                  ),
                                })
                              }
                              className="min-h-[34px] min-w-[34px] rounded-lg border border-border bg-surface font-mono font-semibold"
                            >
                              -
                            </button>
                            <span className="min-w-[42px] text-center font-mono font-semibold">
                              {effective.targetReps}회
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updateExerciseCustomization(exerciseKey, {
                                  repsOverride: Math.min(
                                    60,
                                    (effective.targetReps ?? 8) + 1,
                                  ),
                                })
                              }
                              className="min-h-[34px] min-w-[34px] rounded-lg border border-border bg-surface font-mono font-semibold"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      )}

                    {def.measurement === "hold_sec" &&
                      effective.targetHoldSec !== null && (
                        <div className="flex items-center justify-between">
                          <span className="text-muted">유지 시간</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                updateExerciseCustomization(exerciseKey, {
                                  holdSecOverride: Math.max(
                                    10,
                                    (effective.targetHoldSec ?? 30) - 5,
                                  ),
                                })
                              }
                              className="min-h-[34px] min-w-[34px] rounded-lg border border-border bg-surface font-mono font-semibold"
                            >
                              -
                            </button>
                            <span className="min-w-[42px] text-center font-mono font-semibold">
                              {effective.targetHoldSec}초
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updateExerciseCustomization(exerciseKey, {
                                  holdSecOverride: Math.min(
                                    180,
                                    (effective.targetHoldSec ?? 30) + 5,
                                  ),
                                })
                              }
                              className="min-h-[34px] min-w-[34px] rounded-lg border border-border bg-surface font-mono font-semibold"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      )}

                    <div className="flex items-center justify-between">
                      <span className="text-muted">휴식 타이머</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            updateExerciseCustomization(exerciseKey, {
                              restSecOverride: Math.max(
                                30,
                                effective.restSec - 15,
                              ),
                            })
                          }
                          className="min-h-[34px] min-w-[34px] rounded-lg border border-border bg-surface font-mono font-semibold"
                        >
                          -
                        </button>
                        <span className="min-w-[42px] text-center font-mono font-semibold">
                          {effective.restSec}초
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateExerciseCustomization(exerciseKey, {
                              restSecOverride: Math.min(
                                300,
                                effective.restSec + 15,
                              ),
                            })
                          }
                          className="min-h-[34px] min-w-[34px] rounded-lg border border-border bg-surface font-mono font-semibold"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    {hasCustomOverrides && (
                      <button
                        type="button"
                        onClick={() =>
                          updateExerciseCustomization(exerciseKey, {
                            setsOverride: undefined,
                            repsOverride: undefined,
                            holdSecOverride: undefined,
                            restSecOverride: undefined,
                          })
                        }
                        className="min-h-[34px] w-full rounded-lg border border-border bg-surface font-medium text-muted"
                      >
                        기본 처방으로 복구
                      </button>
                    )}
                  </div>

                  {/* Compact Stage Selector */}
                  <ol className="space-y-1.5">
                    {def.variations.map((v) => {
                      const isActive = activeStage.variation === v.key;
                      return (
                        <li
                          key={v.key}
                          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                            isActive
                              ? "border-accent bg-surface-muted/80"
                              : "border-border bg-background/60"
                          }`}
                        >
                          <div className="min-w-0">
                            <span className="font-mono text-muted">
                              {v.isMaintenanceStage ? "유지" : `${v.stageNumber}.`}{" "}
                            </span>
                            <span className="font-semibold text-foreground">
                              {v.shortLabel}
                            </span>
                            <span className="ml-1.5 font-mono text-muted">
                              {v.prescriptionSummary}
                            </span>
                          </div>

                          {isActive ? (
                            <span className="shrink-0 rounded-lg bg-accent px-2 py-1 text-[11px] font-semibold text-accent-foreground">
                              현재
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setExerciseStage(exerciseKey, {
                                  variation: v.key,
                                  consecutiveFails: 0,
                                })
                              }
                              className="min-h-[34px] shrink-0 rounded-lg border border-border bg-surface px-2.5 font-medium text-muted hover:text-foreground"
                            >
                              선택
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}
            </article>
          );
        })}
      </section>

      {/* 4. Compact 8-Week Running Cycle */}
      <section className="rounded-2xl border border-border bg-surface p-4 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">
              러닝 사이클 · {programState.runCycleWeek}주차
            </h2>
            <p className="mt-0.5 text-muted">
              다음 포인트:{" "}
              {programState.nextPointType === "interval" ? "인터벌" : "템포"}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              updateCyclePreferences({
                nextPointType:
                  programState.nextPointType === "interval"
                    ? "tempo"
                    : "interval",
              })
            }
            className="min-h-[38px] shrink-0 rounded-xl border border-border bg-background px-3 font-medium text-foreground"
          >
            인터벌 ↔ 템포
          </button>
        </div>

        <div className="mt-3 flex items-center justify-between rounded-xl bg-surface-muted/60 px-3 py-2">
          <span className="text-muted">이번 주 장거리 거리</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                updateCyclePreferences({
                  longRunKm: Math.max(3, programState.longRunKm - 1),
                })
              }
              className="min-h-[36px] min-w-[36px] rounded-lg border border-border bg-surface font-mono font-semibold"
            >
              -
            </button>
            <span className="min-w-[44px] text-center font-mono font-semibold">
              {programState.longRunKm}km
            </span>
            <button
              type="button"
              onClick={() =>
                updateCyclePreferences({
                  longRunKm: Math.min(35, programState.longRunKm + 1),
                })
              }
              className="min-h-[36px] min-w-[36px] rounded-lg border border-border bg-surface font-mono font-semibold"
            >
              +
            </button>
          </div>
        </div>

        <div className="mt-2.5 grid grid-cols-3 gap-2 text-center">
          {Object.values(paceZones).map((zone) => (
            <div
              key={zone.key}
              className="rounded-xl bg-background px-2 py-2"
            >
              <p className="text-[11px] text-muted">{zone.label}</p>
              <p className="mt-0.5 font-mono font-semibold">
                {zone.formattedRange}
              </p>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setShowAllRunWeeks((v) => !v)}
          className="mt-2.5 flex min-h-[38px] w-full items-center justify-between rounded-xl border border-border bg-background px-3 font-medium text-muted hover:text-foreground"
        >
          <span>8주 전체 주차 선택</span>
          <span>{showAllRunWeeks ? "접기" : "펼치기"}</span>
        </button>

        {showAllRunWeeks && (
          <div className="mt-2.5 space-y-1.5">
            {Array.from({ length: 8 }, (_, idx) => {
              const weekNum = idx + 1;
              const isCurrent = programState.runCycleWeek === weekNum;
              const planForWeek = resolveCycleWeekPlan(
                weekNum,
                programState.nextPointType,
                undefined,
                prefs.goals,
              );

              return (
                <div
                  key={weekNum}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                    isCurrent
                      ? "border-accent bg-surface-muted/80"
                      : "border-border bg-background/60"
                  }`}
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-foreground">
                      {planForWeek.label}
                    </span>
                    <span className="ml-2 font-mono text-muted">
                      장거리 {planForWeek.defaultLongRunKm}km
                    </span>
                    <p className="mt-0.5 truncate text-muted">
                      {planForWeek.pointRun.summary}
                    </p>
                  </div>

                  {isCurrent ? (
                    <span className="shrink-0 rounded-lg bg-accent px-2 py-1 text-[11px] font-semibold text-accent-foreground">
                      현재
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        updateCyclePreferences({
                          runCycleWeek: weekNum,
                          longRunKm: getDefaultLongRunKmForWeek(
                            weekNum,
                            prefs.goals.baseLongRunKm,
                          ),
                        })
                      }
                      className="min-h-[34px] shrink-0 rounded-lg border border-border bg-surface px-2.5 font-medium text-muted"
                    >
                      선택
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <button
        type="button"
        onClick={() => {
          reopenOnboardingSetup();
          router.push("/today");
        }}
        className="min-h-[44px] w-full rounded-2xl border border-border bg-surface text-xs font-medium text-muted hover:text-foreground"
      >
        맞춤 설정 마법사 다시 열기
      </button>
    </div>
  );
}
