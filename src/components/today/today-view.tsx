"use client";

import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import {
  ROUTINE_SLOT_KINDS,
  ROUTINE_SLOT_LABELS,
  type ExerciseKey,
  type ExerciseStageState,
  type PlannedExerciseCard,
  addCalendarDays,
  evaluateExerciseSession,
  evaluateUpperBodyGoals,
  formatDuration,
  formatPace,
  getEffectiveSlotForDate,
  resolvePostSessionStage,
  resolvePreferences,
  resolveTodayRoutine,
} from "@/domain";
import { OnboardingCard } from "@/components/onboarding/onboarding-card";
import {
  type CompleteStrengthResult,
  completeStrengthSessionForDate,
  enableUpperBodyMaintenanceMode,
  getMondayOfIsoWeek,
  getTodayKstIso,
  overrideRoutineForDate,
  recordMaxRepTestResult,
  removeStrengthSetLog,
  resetStrengthSessionForDate,
  setExerciseStage,
  swapRoutineDates,
  toggleRestOverrideForDate,
  updateExerciseMetaForDate,
  upsertStrengthSetLog,
  useCadenceStore,
} from "@/lib/workout-store";
import { RestTimerBar, type RestTimerState } from "./rest-timer-bar";
import { RunLogSheet } from "./run-log-sheet";
import { SidePlankTimer } from "./side-plank-timer";

const SHORT_WEEKDAYS = ["월", "화", "수", "목", "금", "토", "일"] as const;

function formatCompactDateTitle(dateIso: string, todayIso: string): string {
  if (dateIso === todayIso) return "오늘";
  const [, m, d] = dateIso.split("-").map(Number);
  return `${m}월 ${d}일`;
}

export function TodayView() {
  const searchParams = useSearchParams();
  const store = useCadenceStore();
  const todayIso = getTodayKstIso();

  const queryDate = searchParams.get("date");
  const initialDate =
    queryDate && /^\d{4}-\d{2}-\d{2}$/.test(queryDate) ? queryDate : todayIso;

  const [selectedDate, setSelectedDate] = useState<string>(initialDate);
  const [restTimer, setRestTimer] = useState<RestTimerState | null>(null);
  const [editingSetByExercise, setEditingSetByExercise] = useState<
    Partial<Record<ExerciseKey, number>>
  >({});
  const [openTipByExercise, setOpenTipByExercise] = useState<
    Partial<Record<ExerciseKey, boolean>>
  >({});
  const [promotionChoices, setPromotionChoices] = useState<
    Partial<Record<ExerciseKey, "promote" | "hold">>
  >({});
  const [strengthSummary, setStrengthSummary] =
    useState<CompleteStrengthResult | null>(null);
  const [confirmResetStrength, setConfirmResetStrength] = useState(false);

  const [showOptionalRunSheet, setShowOptionalRunSheet] = useState(false);
  const [showExtraRunSheet, setShowExtraRunSheet] = useState(false);
  const [showPaceTable, setShowPaceTable] = useState(false);
  const [editingRunId, setEditingRunId] = useState<string | null>(null);

  const [showScheduleEditor, setShowScheduleEditor] = useState(false);
  const [showMaxTestModal, setShowMaxTestModal] = useState(false);
  const [dismissMaxReminder, setDismissMaxReminder] = useState(false);
  const [pullupTestInput, setPullupTestInput] = useState<string | null>(null);
  const [pushupTestInput, setPushupTestInput] = useState<string | null>(null);

  const prefs = useMemo(
    () => resolvePreferences(store.programState),
    [store.programState],
  );
  const upperGoals = useMemo(
    () => evaluateUpperBodyGoals(store.personalRecords, prefs.goals),
    [store.personalRecords, prefs.goals],
  );

  const mondayIso = useMemo(
    () => getMondayOfIsoWeek(selectedDate),
    [selectedDate],
  );
  const tuesdayOfSelectedWeek = useMemo(
    () => addCalendarDays(mondayIso, 1),
    [mondayIso],
  );
  const isTuesdayShifted = store.shiftedTuesdays.includes(
    tuesdayOfSelectedWeek,
  );

  const weekDays = useMemo(
    () =>
      Array.from({ length: 7 }, (_, idx) => {
        const date = addCalendarDays(mondayIso, idx);
        const dayNum = Number(date.slice(8, 10));
        const hasCompleted = store.sessions.some(
          (s) => s.date === date && s.status === "completed",
        );
        const hasRestOverride = store.sessions.some(
          (s) => s.date === date && s.sessionType === "rest_override",
        );
        const slotInfo = getEffectiveSlotForDate(date, prefs);
        return {
          date,
          shortLabel: SHORT_WEEKDAYS[idx],
          dayNum,
          hasCompleted,
          hasRestOverride,
          slot: slotInfo.slot,
          isOverridden: slotInfo.isOverridden,
        };
      }),
    [mondayIso, store.sessions, prefs],
  );

  const plan = useMemo(
    () =>
      resolveTodayRoutine(selectedDate, store.programState, {
        sessions: store.sessions,
        recentStrengthSets: store.sets.filter((s) => s.date < selectedDate),
        shiftTuesdayPointRunToWednesday: isTuesdayShifted,
      }),
    [
      selectedDate,
      store.programState,
      store.sessions,
      store.sets,
      isTuesdayShifted,
    ],
  );

  const setsForDate = useMemo(
    () => store.sets.filter((s) => s.date === selectedDate),
    [store.sets, selectedDate],
  );

  const runsForDate = useMemo(
    () => store.runningLogs.filter((r) => r.date === selectedDate),
    [store.runningLogs, selectedDate],
  );

  const strengthSessionCompleted = store.sessions.some(
    (s) =>
      s.date === selectedDate &&
      s.sessionType === "strength" &&
      s.status === "completed",
  );

  if (
    store.account.hydrated &&
    store.programState.onboardingCompleted === false
  ) {
    return (
      <div className="mx-auto max-w-md px-4 pt-5 pb-32">
        <OnboardingCard todayIso={todayIso} />
      </div>
    );
  }

  function triggerRestTimer(seconds: number, label: string) {
    setRestTimer((prev) => ({
      key: (prev?.key ?? 0) + 1,
      durationSec: seconds,
      label,
    }));
  }

  function handleSelectDate(date: string) {
    setSelectedDate(date);
    setStrengthSummary(null);
    setConfirmResetStrength(false);
    setShowOptionalRunSheet(false);
    setShowExtraRunSheet(false);
    setEditingRunId(null);
    setShowScheduleEditor(false);
  }

  function handleToggleSetPill(card: PlannedExerciseCard, setNo: number) {
    const existing = setsForDate.find(
      (s) => s.exercise === card.exercise && s.setNo === setNo,
    );
    if (existing) {
      removeStrengthSetLog(selectedDate, card.exercise, setNo);
      return;
    }

    const plannedSet = card.sets.find((s) => s.setNo === setNo);
    const repsToLog =
      plannedSet?.targetReps !== null
        ? (plannedSet?.suggestedReps ?? plannedSet?.targetReps ?? null)
        : null;

    upsertStrengthSetLog({
      date: selectedDate,
      exercise: card.exercise,
      variation: card.variationKey,
      setNo,
      reps: repsToLog,
      holdSec: plannedSet?.targetHoldSec ?? null,
    });

    setEditingSetByExercise((prev) => ({
      ...prev,
      [card.exercise]: setNo,
    }));

    triggerRestTimer(card.defaultRestSec, `${card.label} ${setNo}세트 휴식`);
  }

  function handleAdjustLoggedSet(
    card: PlannedExerciseCard,
    setNo: number,
    delta: number,
  ) {
    const existing = setsForDate.find(
      (s) => s.exercise === card.exercise && s.setNo === setNo,
    );
    if (!existing) return;

    if (existing.holdSec !== null) {
      const nextHold = Math.max(5, Math.min(300, existing.holdSec + delta * 5));
      upsertStrengthSetLog({
        date: selectedDate,
        exercise: card.exercise,
        variation: existing.variation,
        setNo,
        reps: null,
        holdSec: nextHold,
      });
      return;
    }

    const nextReps = Math.max(1, Math.min(120, (existing.reps ?? 1) + delta));
    upsertStrengthSetLog({
      date: selectedDate,
      exercise: card.exercise,
      variation: existing.variation,
      setNo,
      reps: nextReps,
      holdSec: null,
    });
  }

  function handleSaveStrengthSession() {
    const stageUpdates: Partial<Record<ExerciseKey, ExerciseStageState>> = {};
    for (const card of plan.strengthCards) {
      const cardSets = setsForDate.filter((s) => s.exercise === card.exercise);
      if (cardSets.length === 0) continue;

      const evalResult = evaluateExerciseSession(
        card.exercise,
        store.programState.exerciseStages[card.exercise],
        cardSets,
        { upperBodyMode: store.programState.upperBodyMode },
      );

      const userChoice = promotionChoices[card.exercise];
      const confirmPromotion =
        evalResult.requiresConfirmation && userChoice === "promote";
      stageUpdates[card.exercise] = resolvePostSessionStage(
        evalResult,
        confirmPromotion,
      );
    }

    const result = completeStrengthSessionForDate(selectedDate, stageUpdates);
    setStrengthSummary(result);
    setRestTimer(null);
  }

  function handleSaveMaxTest(e: React.FormEvent) {
    e.preventDefault();
    const pullRaw = pullupTestInput ?? String(upperGoals.pullupMax || 5);
    const pushRaw = pushupTestInput ?? String(upperGoals.pushupMax || 15);
    const pullupVal = Math.max(0, Math.trunc(Number(pullRaw) || 0));
    const pushupVal = Math.max(0, Math.trunc(Number(pushRaw) || 0));
    if (pullupVal <= 0 && pushupVal <= 0) return;

    recordMaxRepTestResult(selectedDate, pullupVal, pushupVal);
    setShowMaxTestModal(false);
  }

  const totalPlannedSets = plan.strengthCards.reduce(
    (sum, c) => sum + c.sets.length,
    0,
  );
  const completedStrengthSetsCount = plan.strengthCards.reduce((sum, c) => {
    const count = setsForDate.filter((s) => s.exercise === c.exercise).length;
    return sum + Math.min(c.sets.length, count);
  }, 0);

  const activeRunPrescription =
    plan.pointRun ?? plan.longRun ?? plan.easyRun ?? null;

  // Concise 1-line summary under headline
  const compactMetaLine = (() => {
    if (plan.kind === "strength") {
      return `${completedStrengthSetsCount}/${totalPlannedSets} 세트${
        plan.estimatedDurationLabel ? ` · ${plan.estimatedDurationLabel}` : ""
      }`;
    }
    if (plan.pointRun) {
      return plan.pointRun.summary;
    }
    if (plan.longRun) {
      return `목표 ${plan.longRun.targetPaceLabel}${
        plan.estimatedDurationLabel ? ` · ${plan.estimatedDurationLabel}` : ""
      }`;
    }
    if (plan.easyRun) {
      return `목표 ${plan.easyRun.targetPaceLabel}${
        plan.estimatedDurationLabel ? ` · ${plan.estimatedDurationLabel}` : ""
      }`;
    }
    if (plan.isRestOverrideActive) {
      return "컨디션에 맞춰 쉬어가는 날";
    }
    return plan.optionalEasyRunLabel ?? "가벼운 회복";
  })();

  const showPeriodicTestChip =
    !dismissMaxReminder &&
    !plan.isRestOverrideActive &&
    store.programState.lastMaxTestDate !== null &&
    plan.maxTestReminder.isDue;

  return (
    <div className="mx-auto max-w-md px-4 pt-4 pb-36">
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <h1 className="text-xl font-semibold tracking-tight">
            {formatCompactDateTitle(selectedDate, todayIso)}
          </h1>
          <span className="text-xs font-medium text-muted">
            {plan.weekdayLabel} · {store.programState.runCycleWeek}주차
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {selectedDate !== todayIso && (
            <button
              type="button"
              onClick={() => handleSelectDate(todayIso)}
              className="min-h-[40px] rounded-xl border border-border bg-surface px-2.5 text-xs font-medium text-foreground"
            >
              오늘로
            </button>
          )}
          <button
            type="button"
            onClick={() => toggleRestOverrideForDate(selectedDate)}
            className={`min-h-[40px] rounded-xl border px-3 text-xs font-medium transition-colors ${
              plan.isRestOverrideActive
                ? "border-accent bg-accent text-accent-foreground"
                : "border-border bg-surface text-muted hover:text-foreground"
            }`}
          >
            {plan.isRestOverrideActive ? "쉬어가기 해제" : "쉬어가기"}
          </button>
        </div>
      </header>

      {/* Week Strip */}
      <div
        role="tablist"
        aria-label="주간 요일 선택"
        className="mt-3.5 grid grid-cols-7 gap-1.5"
      >
        {weekDays.map((day) => {
          const isSelected = day.date === selectedDate;
          const isToday = day.date === todayIso;
          const shortSlotText = day.hasRestOverride
            ? "쉼"
            : ROUTINE_SLOT_LABELS[day.slot].shortLabel;

          return (
            <button
              key={day.date}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => handleSelectDate(day.date)}
              className={`flex min-h-[60px] flex-col items-center justify-center rounded-xl border px-0.5 text-xs transition-colors ${
                isSelected
                  ? "border-accent bg-accent text-accent-foreground"
                  : isToday
                    ? "border-foreground/30 bg-surface font-semibold text-foreground"
                    : "border-border bg-surface text-muted"
              }`}
            >
              <span className="text-[10px] opacity-80">{day.shortLabel}</span>
              <span className="mt-0.5 font-mono text-sm font-semibold">
                {day.dayNum}
              </span>
              <span className="mt-0.5 text-[10px] opacity-85">
                {shortSlotText}
              </span>
              <span
                aria-hidden="true"
                className={`mt-1 h-1.5 w-1.5 rounded-full ${
                  day.hasCompleted
                    ? isSelected
                      ? "bg-accent-foreground"
                      : "bg-accent"
                    : day.hasRestOverride || day.isOverridden
                      ? "bg-muted"
                      : "bg-transparent"
                }`}
              />
            </button>
          );
        })}
      </div>

      {/* Compact Routine Header + Schedule Adjuster */}
      <section className="mt-3.5 rounded-2xl border border-border bg-surface p-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="truncate text-base font-semibold tracking-tight">
                {plan.headline}
              </h2>
              {plan.isDateOverridden && !plan.isRestOverrideActive && (
                <span className="shrink-0 rounded-md bg-surface-muted px-1.5 py-0.5 text-[10px] font-semibold text-accent">
                  변경됨
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-muted">{compactMetaLine}</p>
          </div>

          <button
            type="button"
            onClick={() => setShowScheduleEditor((v) => !v)}
            className={`min-h-[40px] shrink-0 rounded-xl border px-3 text-xs font-medium transition-colors ${
              showScheduleEditor
                ? "border-accent bg-accent text-accent-foreground"
                : "border-border bg-background text-foreground"
            }`}
          >
            {showScheduleEditor ? "닫기" : "일정 변경"}
          </button>
        </div>

        {showScheduleEditor && (
          <div className="mt-3 space-y-2.5 border-t border-border pt-3 text-xs">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-medium text-muted">오늘 할 일 변경</span>
                {plan.isDateOverridden && (
                  <button
                    type="button"
                    onClick={() => {
                      overrideRoutineForDate(selectedDate, null);
                      setShowScheduleEditor(false);
                    }}
                    className="text-accent underline underline-offset-4"
                  >
                    기본({ROUTINE_SLOT_LABELS[plan.defaultSlot].shortLabel}) 복구
                  </button>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {ROUTINE_SLOT_KINDS.map((slotKey) => {
                  const active =
                    !plan.isRestOverrideActive && plan.activeSlot === slotKey;
                  return (
                    <button
                      key={slotKey}
                      type="button"
                      onClick={() => {
                        overrideRoutineForDate(selectedDate, slotKey);
                        setShowScheduleEditor(false);
                      }}
                      className={`min-h-[38px] rounded-xl border px-3 font-medium ${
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
            </div>

            <div className="border-t border-border pt-2.5">
              <span className="font-medium text-muted">다른 요일과 맞바꾸기</span>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                {weekDays
                  .filter((d) => d.date !== selectedDate)
                  .map((other) => (
                    <button
                      key={other.date}
                      type="button"
                      onClick={() => {
                        swapRoutineDates(selectedDate, other.date);
                        setShowScheduleEditor(false);
                      }}
                      className="min-h-[38px] rounded-xl border border-border bg-background px-2 py-1 text-center font-medium text-foreground"
                    >
                      {other.shortLabel} ·{" "}
                      {ROUTINE_SLOT_LABELS[other.slot].shortLabel}
                    </button>
                  ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Quiet 4-6 Week Max Test Chip (only after 28+ days since prior test) */}
      {showPeriodicTestChip && (
        <section className="mt-3 rounded-2xl border border-border bg-surface px-3.5 py-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted">
              최대 횟수 측정 후 {plan.maxTestReminder.daysSinceLastTest}일 경과
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowMaxTestModal((v) => !v)}
                className="min-h-[36px] rounded-lg border border-border px-2.5 font-medium text-foreground"
              >
                재측정
              </button>
              <button
                type="button"
                aria-label="알림 닫기"
                onClick={() => setDismissMaxReminder(true)}
                className="min-h-[36px] px-1.5 text-muted"
              >
                닫기
              </button>
            </div>
          </div>

          {showMaxTestModal && (
            <form
              onSubmit={handleSaveMaxTest}
              className="mt-2.5 grid grid-cols-2 gap-2 border-t border-border pt-2.5"
            >
              <label className="block">
                <span className="text-muted">턱걸이 최대</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  max="60"
                  value={pullupTestInput ?? String(upperGoals.pullupMax || 5)}
                  onChange={(e) => setPullupTestInput(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
                />
              </label>
              <label className="block">
                <span className="text-muted">팔굽혀펴기 최대</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  max="150"
                  value={pushupTestInput ?? String(upperGoals.pushupMax || 15)}
                  onChange={(e) => setPushupTestInput(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
                />
              </label>
              <button
                type="submit"
                className="col-span-2 min-h-[42px] rounded-xl bg-accent font-semibold text-accent-foreground"
              >
                최고 기록 저장
              </button>
            </form>
          )}
        </section>
      )}

      {/* STRENGTH ROUTINE CARDS */}
      {plan.kind === "strength" && (
        <div className="mt-3.5 space-y-3">
          {plan.strengthCards.map((card) => {
            const cardSets = [...setsForDate]
              .filter((s) => s.exercise === card.exercise)
              .sort((a, b) => a.setNo - b.setNo);
            const currentRpe = cardSets[0]?.rpe ?? null;
            const isHardEffort = currentRpe !== null && currentRpe >= 9;
            const hasFormIssue = cardSets.some((s) => s.formIssue);
            const allCardSetsDone = cardSets.length >= card.sets.length;
            const isTipOpen = Boolean(openTipByExercise[card.exercise]);
            const hasTip = Boolean(card.cue || card.safetyNote);

            const evaluation = allCardSetsDone
              ? evaluateExerciseSession(
                  card.exercise,
                  store.programState.exerciseStages[card.exercise],
                  cardSets,
                  { upperBodyMode: store.programState.upperBodyMode },
                )
              : null;

            const showEvalPrompt =
              evaluation !== null &&
              (evaluation.requiresConfirmation ||
                evaluation.action === "demote_variation");

            const selectedChoice =
              promotionChoices[card.exercise] ??
              (evaluation?.requiresConfirmation ? "promote" : "hold");

            const nextUncheckedSet =
              card.sets.find(
                (ps) => !cardSets.some((cs) => cs.setNo === ps.setNo),
              )?.setNo ?? null;

            const requestedEditSet = editingSetByExercise[card.exercise];
            const activeLoggedSet =
              cardSets.find((s) => s.setNo === requestedEditSet) ??
              cardSets[cardSets.length - 1] ??
              null;

            return (
              <article
                key={card.exercise}
                className="rounded-2xl border border-border bg-surface p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h3 className="text-base font-semibold">{card.label}</h3>
                      <span className="rounded-md bg-surface-muted px-1.5 py-0.5 text-[11px] font-medium text-muted">
                        {card.isMaintenance
                          ? "유지"
                          : `${card.stageNumber}/${card.totalStages}단계`}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-muted">
                      {card.variationLabel} · 휴식 {card.defaultRestSec}초
                    </p>
                  </div>

                  {hasTip && (
                    <button
                      type="button"
                      onClick={() =>
                        setOpenTipByExercise((prev) => ({
                          ...prev,
                          [card.exercise]: !prev[card.exercise],
                        }))
                      }
                      className={`min-h-[36px] shrink-0 rounded-xl border px-2.5 text-xs font-medium ${
                        isTipOpen
                          ? "border-accent bg-accent text-accent-foreground"
                          : "border-border bg-background text-muted"
                      }`}
                    >
                      자세 팁
                    </button>
                  )}
                </div>

                {isTipOpen && (
                  <div className="mt-2.5 space-y-1.5 rounded-xl bg-surface-muted/70 px-3 py-2 text-xs leading-relaxed text-muted">
                    {card.cue && <p>{card.cue}</p>}
                    {card.safetyNote && <p>{card.safetyNote}</p>}
                  </div>
                )}

                {/* Side Plank Embedded Countdown Timer */}
                {card.exercise === "side_plank" &&
                  card.sets[0]?.targetHoldSec && (
                    <SidePlankTimer
                      holdSec={card.sets[0].targetHoldSec}
                      nextSetNo={nextUncheckedSet}
                      onCompleteBothSides={(setNo) =>
                        handleToggleSetPill(card, setNo)
                      }
                    />
                  )}

                {/* Tactile Set Pills */}
                <div
                  className={`mt-3 grid gap-2 ${
                    card.sets.length === 2
                      ? "grid-cols-2"
                      : card.sets.length >= 4
                        ? "grid-cols-4"
                        : "grid-cols-3"
                  }`}
                >
                  {card.sets.map((setItem) => {
                    const logged = cardSets.find(
                      (s) => s.setNo === setItem.setNo,
                    );
                    const checked = Boolean(logged);
                    const unitText =
                      setItem.targetHoldSec !== null
                        ? `${logged?.holdSec ?? setItem.targetHoldSec}초`
                        : `${
                            logged?.reps ??
                            setItem.suggestedReps ??
                            setItem.targetReps
                          }회`;

                    return (
                      <button
                        key={setItem.setNo}
                        type="button"
                        aria-pressed={checked}
                        onClick={() => handleToggleSetPill(card, setItem.setNo)}
                        className={`flex min-h-[50px] flex-col items-center justify-center rounded-xl border px-2 py-1.5 text-xs transition-all active:scale-[0.98] ${
                          checked
                            ? "border-accent bg-accent font-semibold text-accent-foreground"
                            : "border-border bg-background font-medium text-foreground"
                        }`}
                      >
                        <span className="text-[11px] opacity-80">
                          {setItem.setNo}세트
                          {setItem.isMaxTwoRirSet ? " · 여유2" : ""}
                        </span>
                        <span className="mt-0.5 font-mono text-sm">
                          {unitText}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Single-Row Set Value Adjuster & Effort/Form Chips (only when >=1 set checked) */}
                {activeLoggedSet && (
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs">
                    <div className="flex items-center gap-1">
                      {cardSets.length > 1 ? (
                        cardSets.map((s) => {
                          const selected = s.setNo === activeLoggedSet.setNo;
                          return (
                            <button
                              key={s.setNo}
                              type="button"
                              onClick={() =>
                                setEditingSetByExercise((prev) => ({
                                  ...prev,
                                  [card.exercise]: s.setNo,
                                }))
                              }
                              className={`min-h-[34px] rounded-lg border px-2 font-mono ${
                                selected
                                  ? "border-foreground bg-surface-muted font-semibold text-foreground"
                                  : "border-border bg-background text-muted"
                              }`}
                            >
                              {s.setNo}세트
                            </button>
                          );
                        })
                      ) : (
                        <span className="px-1 font-mono text-muted">
                          {activeLoggedSet.setNo}세트 조절
                        </span>
                      )}

                      <div className="ml-1 flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`${card.label} ${activeLoggedSet.setNo}세트 감소`}
                          onClick={() =>
                            handleAdjustLoggedSet(
                              card,
                              activeLoggedSet.setNo,
                              -1,
                            )
                          }
                          className="min-h-[36px] min-w-[36px] rounded-lg border border-border bg-background font-mono text-sm font-semibold"
                        >
                          -
                        </button>
                        <span className="min-w-[40px] text-center font-mono font-semibold">
                          {activeLoggedSet.holdSec !== null
                            ? `${activeLoggedSet.holdSec}초`
                            : `${activeLoggedSet.reps ?? 0}회`}
                        </span>
                        <button
                          type="button"
                          aria-label={`${card.label} ${activeLoggedSet.setNo}세트 증가`}
                          onClick={() =>
                            handleAdjustLoggedSet(
                              card,
                              activeLoggedSet.setNo,
                              1,
                            )
                          }
                          className="min-h-[36px] min-w-[36px] rounded-lg border border-border bg-background font-mono text-sm font-semibold"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      {card.formCheckLabel && (
                        <button
                          type="button"
                          aria-pressed={hasFormIssue}
                          onClick={() =>
                            updateExerciseMetaForDate(
                              selectedDate,
                              card.exercise,
                              { formIssue: !hasFormIssue },
                            )
                          }
                          className={`min-h-[36px] rounded-lg border px-2.5 font-medium ${
                            hasFormIssue
                              ? "border-warning-fg/40 bg-warning-bg text-warning-fg"
                              : "border-border bg-background text-muted"
                          }`}
                        >
                          허리 뜸
                        </button>
                      )}
                      <button
                        type="button"
                        aria-pressed={isHardEffort}
                        onClick={() =>
                          updateExerciseMetaForDate(
                            selectedDate,
                            card.exercise,
                            { rpe: isHardEffort ? null : 9.5 },
                          )
                        }
                        className={`min-h-[36px] rounded-lg border px-2.5 font-medium ${
                          isHardEffort
                            ? "border-accent bg-accent text-accent-foreground"
                            : "border-border bg-background text-muted"
                        }`}
                      >
                        벅참
                      </button>
                    </div>
                  </div>
                )}

                {/* Inline Progression Prompt (ONLY shown on promotion or safety demotion) */}
                {showEvalPrompt && evaluation && (
                  <div className="mt-2.5 rounded-xl border border-border bg-surface-muted/70 p-3 text-xs">
                    <p className="font-medium text-foreground">
                      {evaluation.reason}
                    </p>
                    {evaluation.requiresConfirmation &&
                      evaluation.promotedStage && (
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setPromotionChoices((prev) => ({
                                ...prev,
                                [card.exercise]: "promote",
                              }));
                              setExerciseStage(
                                card.exercise,
                                evaluation.promotedStage!,
                              );
                            }}
                            className={`min-h-[42px] rounded-xl border font-semibold ${
                              selectedChoice === "promote"
                                ? "border-accent bg-accent text-accent-foreground"
                                : "border-border bg-surface text-foreground"
                            }`}
                          >
                            단계 올리기
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPromotionChoices((prev) => ({
                                ...prev,
                                [card.exercise]: "hold",
                              }));
                              setExerciseStage(
                                card.exercise,
                                evaluation.autoNextStage,
                              );
                            }}
                            className={`min-h-[42px] rounded-xl border font-medium ${
                              selectedChoice === "hold"
                                ? "border-foreground bg-surface text-foreground"
                                : "border-border bg-surface text-muted"
                            }`}
                          >
                            현재 유지
                          </button>
                        </div>
                      )}
                  </div>
                )}
              </article>
            );
          })}

          {/* Save / Reset Strength Session Footer */}
          <div className="space-y-2 rounded-2xl border border-border bg-surface p-3.5">
            {strengthSummary && (
              <div className="space-y-1.5 rounded-xl bg-surface-muted p-3 text-xs">
                <p className="font-semibold text-foreground">
                  근력 루틴을 저장했어요.
                </p>
                {strengthSummary.newPrs.map((pr) => (
                  <p key={pr.metric} className="font-semibold text-accent">
                    최고 기록 경신: {pr.contextNote} {pr.formattedNewValue}
                    {pr.formattedDelta ? ` (${pr.formattedDelta})` : ""}
                  </p>
                ))}
                {strengthSummary.upperBodyGoals.bothGoalsReached &&
                  store.programState.upperBodyMode !== "maintenance" && (
                    <div className="mt-2 border-t border-border pt-2">
                      <p className="text-foreground">
                        상체 목표를 모두 달성했어요. 유지 모드로 전환할까요?
                      </p>
                      <button
                        type="button"
                        onClick={enableUpperBodyMaintenanceMode}
                        className="mt-2 min-h-[42px] w-full rounded-xl bg-accent font-semibold text-accent-foreground"
                      >
                        상체 유지 모드로 전환
                      </button>
                    </div>
                  )}
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={setsForDate.length === 0}
                onClick={handleSaveStrengthSession}
                className="min-h-[48px] flex-1 rounded-xl bg-accent text-sm font-semibold text-accent-foreground disabled:opacity-40"
              >
                {strengthSessionCompleted
                  ? "근력 기록 업데이트"
                  : "근력 루틴 완료"}
              </button>

              {(setsForDate.length > 0 || strengthSessionCompleted) && (
                <button
                  type="button"
                  onClick={() => {
                    if (!confirmResetStrength) {
                      setConfirmResetStrength(true);
                      return;
                    }
                    resetStrengthSessionForDate(selectedDate);
                    setStrengthSummary(null);
                    setConfirmResetStrength(false);
                  }}
                  className={`min-h-[48px] shrink-0 rounded-xl border px-3 text-xs font-medium ${
                    confirmResetStrength
                      ? "border-warning-fg/40 bg-warning-bg text-warning-fg"
                      : "border-border bg-background text-muted"
                  }`}
                >
                  {confirmResetStrength ? "비우기 확인" : "초기화"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* POINT RUN / LONG RUN / EASY RUN VIEW */}
      {(plan.kind === "point_run" ||
        plan.kind === "long_run" ||
        plan.kind === "easy_run") && (
        <div className="mt-3.5 space-y-3">
          {/* Collapsible Pace Reference */}
          <section className="rounded-2xl border border-border bg-surface p-3.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted">
                목표 페이스{" "}
                <strong className="font-mono text-foreground">
                  {activeRunPrescription?.targetPaceLabel}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => setShowPaceTable((v) => !v)}
                className="min-h-[34px] rounded-lg border border-border bg-background px-2.5 font-medium text-muted"
              >
                {showPaceTable ? "기준표 닫기" : "페이스 기준표"}
              </button>
            </div>

            {showPaceTable && (
              <div className="mt-2.5 space-y-2 border-t border-border pt-2.5">
                <p className="text-muted">
                  {plan.pointRun?.warmupCooldownNote ??
                    plan.longRun?.guidance ??
                    plan.easyRun?.guidance}
                </p>
                <div className="grid grid-cols-3 gap-2 text-center">
                  {Object.values(plan.paceZones).map((zone) => (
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
              </div>
            )}
          </section>

          {runsForDate.length > 0 && (
            <section className="space-y-2 rounded-2xl border border-border bg-surface p-3.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-muted">저장된 러닝</h3>
                <button
                  type="button"
                  onClick={() => setShowExtraRunSheet((v) => !v)}
                  className="text-xs font-medium text-accent underline underline-offset-4"
                >
                  {showExtraRunSheet ? "닫기" : "+ 추가 기록"}
                </button>
              </div>

              <ul className="space-y-2">
                {runsForDate.map((r) => (
                  <li key={r.id} className="space-y-2">
                    <div className="flex items-center justify-between rounded-xl bg-surface-muted/60 px-3 py-2.5 text-xs">
                      <div>
                        <span className="font-semibold">
                          {r.distanceKm}km · {formatDuration(r.durationSec)}
                        </span>
                        <span className="ml-2 font-mono text-muted">
                          {formatPace(r.paceSecKm)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingRunId((prev) =>
                            prev === r.id ? null : r.id,
                          )
                        }
                        className="min-h-[34px] rounded-lg border border-border bg-surface px-2.5 font-medium text-foreground"
                      >
                        {editingRunId === r.id ? "닫기" : "수정"}
                      </button>
                    </div>

                    {editingRunId === r.id && (
                      <RunLogSheet
                        date={selectedDate}
                        sessionType={
                          plan.kind === "point_run" || plan.kind === "long_run"
                            ? plan.kind
                            : "easy_run"
                        }
                        defaultRunType={r.runType}
                        defaultDistanceKm={r.distanceKm}
                        existingLog={r}
                        onUpdated={() => setEditingRunId(null)}
                        onDeleted={() => setEditingRunId(null)}
                        onCancel={() => setEditingRunId(null)}
                      />
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {(runsForDate.length === 0 || showExtraRunSheet) && (
            <RunLogSheet
              key={`${selectedDate}-${plan.kind}`}
              date={selectedDate}
              sessionType={plan.kind}
              defaultRunType={
                plan.pointRun?.runType ??
                plan.longRun?.runType ??
                plan.easyRun?.runType ??
                "easy"
              }
              defaultDistanceKm={
                plan.pointRun?.estimatedDistanceKm ??
                plan.longRun?.distanceKm ??
                plan.easyRun?.distanceKm ??
                6
              }
              onRecorded={() => setShowExtraRunSheet(false)}
            />
          )}
        </div>
      )}

      {/* REST / REST OVERRIDE VIEW */}
      {(plan.kind === "rest" || plan.kind === "rest_override") && (
        <div className="mt-3.5 space-y-3">
          {runsForDate.length > 0 && (
            <section className="space-y-2 rounded-2xl border border-border bg-surface p-3.5">
              <h3 className="text-xs font-semibold text-muted">저장된 러닝</h3>
              <ul className="space-y-2">
                {runsForDate.map((r) => (
                  <li key={r.id} className="space-y-2">
                    <div className="flex items-center justify-between rounded-xl bg-surface-muted/60 px-3 py-2.5 text-xs">
                      <div>
                        <span className="font-semibold">
                          {r.distanceKm}km · {formatDuration(r.durationSec)}
                        </span>
                        <span className="ml-2 font-mono text-muted">
                          {formatPace(r.paceSecKm)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingRunId((prev) =>
                            prev === r.id ? null : r.id,
                          )
                        }
                        className="min-h-[34px] rounded-lg border border-border bg-surface px-2.5 font-medium text-foreground"
                      >
                        {editingRunId === r.id ? "닫기" : "수정"}
                      </button>
                    </div>
                    {editingRunId === r.id && (
                      <RunLogSheet
                        date={selectedDate}
                        sessionType="easy_run"
                        defaultRunType={r.runType}
                        defaultDistanceKm={r.distanceKm}
                        existingLog={r}
                        onUpdated={() => setEditingRunId(null)}
                        onDeleted={() => setEditingRunId(null)}
                        onCancel={() => setEditingRunId(null)}
                      />
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <button
            type="button"
            onClick={() => setShowOptionalRunSheet((v) => !v)}
            className="min-h-[46px] w-full rounded-2xl border border-border bg-surface text-xs font-semibold text-foreground"
          >
            {showOptionalRunSheet ? "러닝 기록 닫기" : "자율 러닝 기록하기"}
          </button>

          {showOptionalRunSheet && (
            <RunLogSheet
              key={`${selectedDate}-optional-easy`}
              date={selectedDate}
              sessionType="easy_run"
              defaultRunType="easy"
              defaultDistanceKm={Math.max(
                4,
                Math.min(7, Math.round(prefs.goals.baseLongRunKm * 0.5)),
              )}
              onRecorded={() => setShowOptionalRunSheet(false)}
            />
          )}
        </div>
      )}

      <RestTimerBar
        timer={restTimer}
        onSelectPreset={(sec) =>
          triggerRestTimer(sec, restTimer?.label ?? "세트 휴식")
        }
        onDismiss={() => setRestTimer(null)}
      />
    </div>
  );
}
