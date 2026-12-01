"use client";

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
  evaluateMaxTestReminder,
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

function nextSlotInCycle(current: RoutineSlotKind): RoutineSlotKind {
  const idx = ROUTINE_SLOT_KINDS.indexOf(current);
  return ROUTINE_SLOT_KINDS[(idx + 1) % ROUTINE_SLOT_KINDS.length];
}

export function ProgramView() {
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
  const maxTestReminder = evaluateMaxTestReminder(
    programState.lastMaxTestDate,
    todayIso,
    programState.upperBodyMode,
  );

  const [showTestForm, setShowTestForm] = useState(false);
  const [pullupTestInput, setPullupTestInput] = useState<string | null>(null);
  const [pushupTestInput, setPushupTestInput] = useState<string | null>(null);

  const [showUpperGoalForm, setShowUpperGoalForm] = useState(false);
  const [pullupGoalDraft, setPullupGoalDraft] = useState<string | null>(null);
  const [pushupGoalDraft, setPushupGoalDraft] = useState<string | null>(null);

  const [editingExercise, setEditingExercise] = useState<ExerciseKey | null>(
    null,
  );

  const [showRunGoalForm, setShowRunGoalForm] = useState(false);
  const [run10kDraft, setRun10kDraft] = useState<string | null>(null);
  const [run5kDraft, setRun5kDraft] = useState<string | null>(null);
  const [baseLongDraft, setBaseLongDraft] = useState<number | null>(null);
  const [runGoalError, setRunGoalError] = useState<string | null>(null);

  const pullupPct = Math.min(
    100,
    Math.round((upperGoals.pullupMax / Math.max(1, upperGoals.pullupGoal)) * 100),
  );
  const pushupPct = Math.min(
    100,
    Math.round((upperGoals.pushupMax / Math.max(1, upperGoals.pushupGoal)) * 100),
  );

  const enabledCount = STRENGTH_EXERCISE_ORDER.filter((k) =>
    isExerciseEnabled(programState.exerciseStages[k]),
  ).length;

  function handleSaveMaxTest(e: React.FormEvent) {
    e.preventDefault();
    const pullRaw = pullupTestInput ?? String(upperGoals.pullupMax || 5);
    const pushRaw = pushupTestInput ?? String(upperGoals.pushupMax || 15);
    const pull = Math.max(0, Math.trunc(Number(pullRaw) || 0));
    const push = Math.max(0, Math.trunc(Number(pushRaw) || 0));
    if (pull <= 0 && push <= 0) return;
    recordMaxRepTestResult(todayIso, pull, push);
    setShowTestForm(false);
  }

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
    setShowUpperGoalForm(false);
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
      setRunGoalError(
        "목표 기록을 분:초 형식(예: 10km 50:00, 5km 24:00)으로 입력해 주세요.",
      );
      return;
    }

    updateUserGoals({
      run10kTargetSec: parsed10k,
      run5kTargetSec: parsed5k,
      baseLongRunKm: baseLongDraft ?? prefs.goals.baseLongRunKm,
    });
    setShowRunGoalForm(false);
  }

  const tenKPaceSec = Math.round(prefs.goals.run10kTargetSec / 10);
  const fiveKPaceSec = Math.floor(prefs.goals.run5kTargetSec / 5);

  return (
    <div className="mx-auto max-w-md space-y-5 px-4 pt-5 pb-32">
      <header>
        <p className="text-xs font-medium tracking-wide text-muted uppercase">
          Cadence · Program &amp; Schedule
        </p>
        <h1 className="mt-0.5 text-xl font-semibold tracking-tight">
          맞춤 루틴 · 단계 사다리
        </h1>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          주간 시간표, 목표 수치, 종목별 세트·휴식 시간과 동작 단계를 내 리듬에
          맞춰 조정합니다.
        </p>
      </header>

      {/* Weekly Schedule Customizer */}
      <section className="rounded-2xl border border-border bg-surface p-4">
        <div>
          <h2 className="text-sm font-semibold">주간 기본 시간표</h2>
          <p className="mt-0.5 text-xs text-muted">
            요일 칸을 눌러 기본 세션을 바꾸거나 프리셋을 적용하세요. 당일 예외
            조정은 오늘 탭에서도 바로 가능해요.
          </p>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {WEEKLY_SCHEDULE_PRESETS.map((preset) => {
            const isSelected = ORDERED_WEEKDAYS.every(
              (d) => prefs.weeklySchedule[d.key] === preset.schedule[d.key],
            );
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => updateWeeklySchedule(preset.schedule)}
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

        <div className="mt-3 grid grid-cols-7 gap-1.5">
          {ORDERED_WEEKDAYS.map((day) => {
            const slot = prefs.weeklySchedule[day.key];
            const isRest = slot === "rest";
            return (
              <button
                key={day.key}
                type="button"
                onClick={() =>
                  updateWeeklySchedule({
                    ...prefs.weeklySchedule,
                    [day.key]: nextSlotInCycle(slot),
                  })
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

      {/* Upper-Body Goal & Maintenance Card */}
      <section className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">상체 목표 및 유지 모드</h2>
            <p className="mt-0.5 text-xs text-muted">
              턱걸이 {upperGoals.pullupGoal}회 · 팔굽혀펴기{" "}
              {upperGoals.pushupGoal}회 달성 시 유지 모드 전환 가능
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setPullupGoalDraft(String(upperGoals.pullupGoal));
                setPushupGoalDraft(String(upperGoals.pushupGoal));
                setShowUpperGoalForm((v) => !v);
              }}
              className="min-h-[44px] shrink-0 rounded-xl border border-border bg-background px-2.5 text-xs font-medium text-foreground"
            >
              {showUpperGoalForm ? "닫기" : "목표 수정"}
            </button>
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
              className={`min-h-[44px] shrink-0 rounded-xl border px-2.5 text-xs font-semibold ${
                programState.upperBodyMode === "maintenance"
                  ? "border-accent bg-accent text-accent-foreground"
                  : "border-border bg-background text-foreground"
              }`}
            >
              {programState.upperBodyMode === "maintenance"
                ? "유지 켜짐"
                : "유지 전환"}
            </button>
          </div>
        </div>

        {showUpperGoalForm && (
          <form
            onSubmit={handleSaveUpperGoals}
            className="mt-3 grid grid-cols-2 gap-2.5 border-t border-border pt-3"
          >
            <label className="block">
              <span className="text-xs text-muted">턱걸이 목표 (회)</span>
              <input
                type="number"
                inputMode="numeric"
                min="1"
                max="60"
                value={pullupGoalDraft ?? String(upperGoals.pullupGoal)}
                onChange={(e) => setPullupGoalDraft(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
              />
            </label>
            <label className="block">
              <span className="text-xs text-muted">팔굽혀펴기 목표 (회)</span>
              <input
                type="number"
                inputMode="numeric"
                min="5"
                max="150"
                value={pushupGoalDraft ?? String(upperGoals.pushupGoal)}
                onChange={(e) => setPushupGoalDraft(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
              />
            </label>
            <button
              type="submit"
              className="col-span-2 min-h-[44px] rounded-xl bg-accent text-xs font-semibold text-accent-foreground"
            >
              상체 목표 저장
            </button>
          </form>
        )}

        <div className="mt-4 space-y-3">
          <div>
            <div className="flex justify-between text-xs">
              <span className="font-medium">턱걸이 1세트 최대</span>
              <span className="font-mono text-muted">
                {upperGoals.pullupMax} / {upperGoals.pullupGoal}회
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-muted">
              <div
                className="h-full rounded-full bg-accent transition-all"
                style={{ width: `${pullupPct}%` }}
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs">
              <span className="font-medium">팔굽혀펴기 1세트 최대</span>
              <span className="font-mono text-muted">
                {upperGoals.pushupMax} / {upperGoals.pushupGoal}회
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-muted">
              <div
                className="h-full rounded-full bg-accent transition-all"
                style={{ width: `${pushupPct}%` }}
              />
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-border pt-3 text-xs">
          <span className="text-muted">
            최근 측정일: {programState.lastMaxTestDate ?? "미측정"}
            {maxTestReminder.daysSinceLastTest !== null
              ? ` (${maxTestReminder.daysSinceLastTest}일 경과)`
              : ""}
          </span>
          <button
            type="button"
            onClick={() => setShowTestForm((v) => !v)}
            className="min-h-[44px] shrink-0 rounded-xl border border-border px-3 font-medium text-foreground"
          >
            {showTestForm ? "닫기" : "재측정 입력"}
          </button>
        </div>

        {showTestForm && (
          <form
            onSubmit={handleSaveMaxTest}
            className="mt-3 grid grid-cols-2 gap-2.5 border-t border-border pt-3"
          >
            <label className="block">
              <span className="text-xs text-muted">턱걸이 최대 (회)</span>
              <input
                type="number"
                inputMode="numeric"
                min="0"
                max="60"
                value={pullupTestInput ?? String(upperGoals.pullupMax || 5)}
                onChange={(e) => setPullupTestInput(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
              />
            </label>
            <label className="block">
              <span className="text-xs text-muted">팔굽혀펴기 최대 (회)</span>
              <input
                type="number"
                inputMode="numeric"
                min="0"
                max="150"
                value={pushupTestInput ?? String(upperGoals.pushupMax || 15)}
                onChange={(e) => setPushupTestInput(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
              />
            </label>
            <button
              type="submit"
              className="col-span-2 min-h-[44px] rounded-xl bg-accent text-xs font-semibold text-accent-foreground"
            >
              기록 업데이트
            </button>
          </form>
        )}
      </section>

      {/* Exercise Variation Ladders & Per-Exercise Customization */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-semibold">근력 · 코어 동작 사다리</h2>
          <span className="text-xs text-muted">
            활성 종목 {enabledCount}/{STRENGTH_EXERCISE_ORDER.length}개
          </span>
        </div>

        {STRENGTH_EXERCISE_ORDER.map((exerciseKey) => {
          const def = EXERCISE_CATALOG[exerciseKey];
          const activeStage = programState.exerciseStages[exerciseKey];
          const effective = resolveEffectivePrescription(
            exerciseKey,
            activeStage,
          );
          const isEditing = editingExercise === exerciseKey;
          const hasCustomOverrides =
            activeStage.setsOverride !== undefined ||
            activeStage.repsOverride !== undefined ||
            activeStage.holdSecOverride !== undefined ||
            activeStage.restSecOverride !== undefined;

          return (
            <article
              key={exerciseKey}
              className={`rounded-2xl border border-border bg-surface p-4 transition-opacity ${
                effective.enabled ? "" : "opacity-65"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-semibold">{def.label}</h3>
                    {!effective.enabled && (
                      <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] text-muted">
                        루틴 제외됨
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 font-mono text-xs text-muted">
                    현재 처방: {effective.displayLabel} · 휴식 {effective.restSec}초
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setEditingExercise(isEditing ? null : exerciseKey)
                    }
                    className="min-h-[40px] rounded-xl border border-border bg-background px-2.5 text-xs font-medium text-foreground"
                  >
                    {isEditing ? "닫기" : "세부 조절"}
                  </button>
                  <button
                    type="button"
                    disabled={effective.enabled && enabledCount <= 1}
                    onClick={() =>
                      updateExerciseCustomization(exerciseKey, {
                        enabled: !effective.enabled,
                      })
                    }
                    className={`min-h-[40px] rounded-xl border px-2.5 text-xs font-medium disabled:opacity-40 ${
                      effective.enabled
                        ? "border-accent bg-accent text-accent-foreground"
                        : "border-border bg-background text-muted"
                    }`}
                  >
                    {effective.enabled ? "포함" : "제외"}
                  </button>
                </div>
              </div>

              {isEditing && (
                <div className="mt-3 space-y-2.5 rounded-xl border border-border bg-surface-muted/60 p-3 text-xs">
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
                        className="min-h-[38px] min-w-[38px] rounded-lg border border-border bg-surface font-mono font-semibold"
                      >
                        -
                      </button>
                      <span className="min-w-[44px] text-center font-mono font-semibold">
                        {effective.sets}세트
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateExerciseCustomization(exerciseKey, {
                            setsOverride: Math.min(8, effective.sets + 1),
                          })
                        }
                        className="min-h-[38px] min-w-[38px] rounded-lg border border-border bg-surface font-mono font-semibold"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {def.measurement === "reps" && effective.targetReps !== null && (
                    <div className="flex items-center justify-between">
                      <span className="text-muted">세트당 목표 횟수</span>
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
                          className="min-h-[38px] min-w-[38px] rounded-lg border border-border bg-surface font-mono font-semibold"
                        >
                          -
                        </button>
                        <span className="min-w-[44px] text-center font-mono font-semibold">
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
                          className="min-h-[38px] min-w-[38px] rounded-lg border border-border bg-surface font-mono font-semibold"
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
                            className="min-h-[38px] min-w-[38px] rounded-lg border border-border bg-surface font-mono font-semibold"
                          >
                            -
                          </button>
                          <span className="min-w-[44px] text-center font-mono font-semibold">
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
                            className="min-h-[38px] min-w-[38px] rounded-lg border border-border bg-surface font-mono font-semibold"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    )}

                  <div className="flex items-center justify-between">
                    <span className="text-muted">세트 간 휴식 타이머</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          updateExerciseCustomization(exerciseKey, {
                            restSecOverride: Math.max(30, effective.restSec - 15),
                          })
                        }
                        className="min-h-[38px] min-w-[38px] rounded-lg border border-border bg-surface font-mono font-semibold"
                      >
                        -
                      </button>
                      <span className="min-w-[44px] text-center font-mono font-semibold">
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
                        className="min-h-[38px] min-w-[38px] rounded-lg border border-border bg-surface font-mono font-semibold"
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
                      className="min-h-[38px] w-full rounded-lg border border-border bg-surface font-medium text-muted"
                    >
                      단계 기본 처방으로 복구
                    </button>
                  )}
                </div>
              )}

              {def.safetyNote && (
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  {def.safetyNote}
                </p>
              )}

              {effective.enabled && (
                <ol className="mt-3 space-y-2">
                  {def.variations.map((v) => {
                    const isActive = activeStage.variation === v.key;
                    return (
                      <li
                        key={v.key}
                        className={`rounded-xl border p-3 transition-colors ${
                          isActive
                            ? "border-accent bg-surface-muted/80"
                            : "border-border bg-background/60"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-xs font-semibold text-muted">
                                {v.isMaintenanceStage
                                  ? "M"
                                  : `${v.stageNumber}단계`}
                              </span>
                              <span className="text-xs font-semibold text-foreground">
                                {v.label}
                              </span>
                              {v.isPrimaryGoalStage && (
                                <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-semibold text-accent">
                                  1차 코어 목표
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 font-mono text-xs text-muted">
                              {v.prescriptionSummary}
                            </p>
                            <p className="mt-1 text-xs leading-relaxed text-muted">
                              기준: {v.promotionCriterion}
                            </p>
                          </div>

                          {isActive ? (
                            <span className="shrink-0 rounded-lg bg-accent px-2.5 py-1 text-[11px] font-semibold text-accent-foreground">
                              현재 단계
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
                              className="min-h-[44px] shrink-0 rounded-xl border border-border bg-surface px-2.5 text-xs font-medium text-muted hover:text-foreground"
                            >
                              선택
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </article>
          );
        })}
      </section>

      {/* 8-Week Running Cycle Board & Goal Editor */}
      <section className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">8주 러닝 사이클 보드</h2>
            <p className="mt-0.5 font-mono text-xs text-muted">
              10km 목표 {formatDuration(prefs.goals.run10kTargetSec)} (
              {formatPace(tenKPaceSec)}) · 5km 목표{" "}
              {formatDuration(prefs.goals.run5kTargetSec)} (
              {formatPace(fiveKPaceSec)})
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setRun10kDraft(formatDuration(prefs.goals.run10kTargetSec));
                setRun5kDraft(formatDuration(prefs.goals.run5kTargetSec));
                setBaseLongDraft(prefs.goals.baseLongRunKm);
                setRunGoalError(null);
                setShowRunGoalForm((v) => !v);
              }}
              className="min-h-[44px] shrink-0 rounded-xl border border-border bg-background px-2.5 text-xs font-medium text-foreground"
            >
              {showRunGoalForm ? "닫기" : "목표 수정"}
            </button>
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
              className="min-h-[44px] shrink-0 rounded-xl border border-border bg-background px-2.5 text-xs font-semibold"
            >
              포인트:{" "}
              {programState.nextPointType === "interval" ? "인터벌" : "템포"}
            </button>
          </div>
        </div>

        {showRunGoalForm && (
          <form
            onSubmit={handleSaveRunGoals}
            className="mt-3 space-y-3 border-t border-border pt-3 text-xs"
          >
            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="text-muted">10km 목표 시간 (분:초)</span>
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
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
                />
              </label>

              <label className="block">
                <span className="text-muted">5km 목표 시간 (분:초)</span>
                <input
                  type="text"
                  value={
                    run5kDraft ?? formatDuration(prefs.goals.run5kTargetSec)
                  }
                  onChange={(e) => setRun5kDraft(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
                />
              </label>
            </div>

            <div className="flex items-center justify-between rounded-xl bg-surface-muted/70 px-3 py-2">
              <span className="text-muted">1주차 기준 장거리</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setBaseLongDraft((prev) =>
                      Math.max(4, (prev ?? prefs.goals.baseLongRunKm) - 1),
                    )
                  }
                  className="min-h-[38px] min-w-[38px] rounded-lg border border-border bg-surface font-mono font-semibold"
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
                  className="min-h-[38px] min-w-[38px] rounded-lg border border-border bg-surface font-mono font-semibold"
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
              className="min-h-[44px] w-full rounded-xl bg-accent font-semibold text-accent-foreground"
            >
              러닝 목표 및 훈련 페이스 저장
            </button>
          </form>
        )}

        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          {Object.values(paceZones).map((zone) => (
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

        <div className="mt-3 flex items-center justify-between rounded-xl bg-surface-muted/70 px-3 py-2 text-xs">
          <span className="text-muted">이번 주 장거리 목표</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                updateCyclePreferences({
                  longRunKm: Math.max(3, programState.longRunKm - 1),
                })
              }
              className="min-h-[40px] min-w-[40px] rounded-xl border border-border bg-surface font-mono font-semibold"
            >
              -
            </button>
            <span className="min-w-[48px] text-center font-mono font-semibold">
              {programState.longRunKm}km
            </span>
            <button
              type="button"
              onClick={() =>
                updateCyclePreferences({
                  longRunKm: Math.min(32, programState.longRunKm + 1),
                })
              }
              className="min-h-[40px] min-w-[40px] rounded-xl border border-border bg-surface font-mono font-semibold"
            >
              +
            </button>
          </div>
        </div>

        <div className="mt-3 space-y-2">
          {Array.from({ length: 8 }, (_, idx) => {
            const weekNum = idx + 1;
            const isCurrent = programState.runCycleWeek === weekNum;
            const intervalPlan = resolveCycleWeekPlan(
              weekNum,
              "interval",
              undefined,
              prefs.goals,
            );
            const tempoPlan = resolveCycleWeekPlan(
              weekNum,
              "tempo",
              undefined,
              prefs.goals,
            );

            return (
              <div
                key={weekNum}
                className={`rounded-xl border p-3 text-xs ${
                  isCurrent
                    ? "border-accent bg-surface-muted/80"
                    : "border-border bg-background/60"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-foreground">
                      {intervalPlan.label}
                    </span>
                    <span className="font-mono text-muted">
                      장거리 {intervalPlan.defaultLongRunKm}km
                    </span>
                  </div>

                  {isCurrent ? (
                    <span className="rounded-lg bg-accent px-2.5 py-1 text-[11px] font-semibold text-accent-foreground">
                      진행 주차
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
                      className="min-h-[40px] rounded-xl border border-border bg-surface px-2.5 font-medium text-muted"
                    >
                      주차 변경
                    </button>
                  )}
                </div>

                <p className="mt-1 text-muted">
                  인터벌 주: {intervalPlan.pointRun.summary}
                </p>
                {!intervalPlan.isTestWeek && (
                  <p className="mt-0.5 text-muted">
                    템포 주: {tempoPlan.pointRun.summary}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
