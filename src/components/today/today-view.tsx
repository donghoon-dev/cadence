"use client";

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

export function TodayView() {
  const store = useCadenceStore();
  const todayIso = getTodayKstIso();
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [restTimer, setRestTimer] = useState<RestTimerState | null>(null);
  const [finalSetRepsDraft, setFinalSetRepsDraft] = useState<
    Partial<Record<ExerciseKey, number>>
  >({});
  const [promotionChoices, setPromotionChoices] = useState<
    Partial<Record<ExerciseKey, "promote" | "hold">>
  >({});
  const [strengthSummary, setStrengthSummary] =
    useState<CompleteStrengthResult | null>(null);
  const [showOptionalRunSheet, setShowOptionalRunSheet] = useState(false);
  const [showScheduleEditor, setShowScheduleEditor] = useState(false);
  const [showMaxTestModal, setShowMaxTestModal] = useState(false);

  const prefs = useMemo(
    () => resolvePreferences(store.programState),
    [store.programState],
  );
  const upperGoals = useMemo(
    () => evaluateUpperBodyGoals(store.personalRecords, prefs.goals),
    [store.personalRecords, prefs.goals],
  );

  const [pullupTestInput, setPullupTestInput] = useState<string | null>(null);
  const [pushupTestInput, setPushupTestInput] = useState<string | null>(null);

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

  if (store.account.hydrated && store.programState.onboardingCompleted === false) {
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
    setShowOptionalRunSheet(false);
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
        ? plannedSet?.isMaxTwoRirSet
          ? (finalSetRepsDraft[card.exercise] ??
            plannedSet.suggestedReps ??
            plannedSet.targetReps)
          : plannedSet?.targetReps
        : null;

    upsertStrengthSetLog({
      date: selectedDate,
      exercise: card.exercise,
      variation: card.variationKey,
      setNo,
      reps: repsToLog ?? null,
      holdSec: plannedSet?.targetHoldSec ?? null,
    });

    triggerRestTimer(
      card.defaultRestSec,
      `${card.label} ${setNo}세트 완료 · 휴식`,
    );
  }

  function adjustFinalSetDraft(
    card: PlannedExerciseCard,
    fallbackReps: number,
    delta: number,
  ) {
    const current = finalSetRepsDraft[card.exercise] ?? fallbackReps;
    const nextVal = Math.max(1, Math.min(80, current + delta));
    setFinalSetRepsDraft((prev) => ({
      ...prev,
      [card.exercise]: nextVal,
    }));

    const finalSetNo = card.sets[card.sets.length - 1]?.setNo ?? 3;
    const alreadyLogged = setsForDate.find(
      (s) => s.exercise === card.exercise && s.setNo === finalSetNo,
    );
    if (alreadyLogged) {
      upsertStrengthSetLog({
        date: selectedDate,
        exercise: card.exercise,
        variation: card.variationKey,
        setNo: finalSetNo,
        reps: nextVal,
        holdSec: null,
      });
    }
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
    const pullRaw =
      pullupTestInput ?? String(upperGoals.pullupMax || 5);
    const pushRaw =
      pushupTestInput ?? String(upperGoals.pushupMax || 15);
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

  return (
    <div className="mx-auto max-w-md px-4 pt-5 pb-36">
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-medium tracking-wide text-muted uppercase">
            Cadence · {store.programState.runCycleWeek}주차 리듬
          </p>
          <h1 className="mt-0.5 text-xl font-semibold tracking-tight">
            {selectedDate === todayIso ? "오늘의 루틴" : `${selectedDate} 루틴`}
          </h1>
        </div>

        <div className="flex items-center gap-1.5">
          {selectedDate !== todayIso && (
            <button
              type="button"
              onClick={() => handleSelectDate(todayIso)}
              className="min-h-[44px] rounded-xl border border-border bg-surface px-3 text-xs font-medium text-foreground"
            >
              오늘로
            </button>
          )}
          <button
            type="button"
            onClick={() => toggleRestOverrideForDate(selectedDate)}
            className={`min-h-[44px] rounded-xl border px-3 text-xs font-medium transition-colors ${
              plan.isRestOverrideActive
                ? "border-accent bg-accent text-accent-foreground"
                : "border-border bg-surface text-muted hover:text-foreground"
            }`}
          >
            {plan.isRestOverrideActive ? "쉬어가기 해제" : "오늘 쉬어가기"}
          </button>
        </div>
      </header>

      {/* Week Strip with Planned Slot Labels */}
      <div
        role="tablist"
        aria-label="주간 요일 선택"
        className="mt-4 grid grid-cols-7 gap-1.5"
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
              className={`flex min-h-[64px] flex-col items-center justify-center rounded-xl border px-0.5 text-xs transition-colors ${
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

      {/* Summary Banner + Daily Schedule Adjust / Swap Drawer */}
      <section className="mt-4 rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
              <span>{plan.weekdayLabel}</span>
              {plan.isDateOverridden && !plan.isRestOverrideActive && (
                <span className="rounded-md bg-surface-muted px-1.5 py-0.5 text-[10px] font-semibold text-accent">
                  일정 변경됨
                </span>
              )}
              {plan.estimatedDurationLabel && (
                <>
                  <span>·</span>
                  <span>{plan.estimatedDurationLabel}</span>
                </>
              )}
              {plan.kind === "strength" && (
                <>
                  <span>·</span>
                  <span className="font-mono">
                    {completedStrengthSetsCount}/{totalPlannedSets} 세트
                  </span>
                </>
              )}
            </div>
            <h2 className="mt-1 text-lg font-semibold tracking-tight">
              {plan.headline}
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              {plan.subheadline}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowScheduleEditor((v) => !v)}
            className={`min-h-[44px] shrink-0 rounded-xl border px-3 text-xs font-medium transition-colors ${
              showScheduleEditor
                ? "border-accent bg-accent text-accent-foreground"
                : "border-border bg-background text-foreground"
            }`}
          >
            {showScheduleEditor ? "닫기" : "일정 변경"}
          </button>
        </div>

        {showScheduleEditor && (
          <div className="mt-3 space-y-3 border-t border-border pt-3 text-xs">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-medium text-foreground">
                  이 날짜의 할 일 직접 선택
                </span>
                {plan.isDateOverridden && (
                  <button
                    type="button"
                    onClick={() => {
                      overrideRoutineForDate(selectedDate, null);
                      setShowScheduleEditor(false);
                    }}
                    className="text-accent underline underline-offset-4"
                  >
                    기본 시간표({ROUTINE_SLOT_LABELS[plan.defaultSlot].shortLabel})로 복구
                  </button>
                )}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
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
                      className={`min-h-[40px] rounded-xl border px-3 font-medium ${
                        active
                          ? "border-accent bg-accent text-accent-foreground"
                          : "border-border bg-background text-muted"
                      }`}
                    >
                      {ROUTINE_SLOT_LABELS[slotKey].label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-border pt-2.5">
              <span className="font-medium text-foreground">
                이번 주 다른 요일과 맞바꾸기
              </span>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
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
                      className="min-h-[40px] rounded-xl border border-border bg-background px-2 py-1 text-center font-medium text-foreground"
                    >
                      {other.shortLabel} {other.dayNum}일 ·{" "}
                      {ROUTINE_SLOT_LABELS[other.slot].shortLabel}
                    </button>
                  ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 4–6 Week Max-Rep Test Reminder */}
      {plan.maxTestReminder.isDue && !plan.isRestOverrideActive && (
        <section className="mt-3 rounded-2xl border border-border bg-surface p-3.5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs leading-relaxed text-muted">
              {plan.maxTestReminder.message}
            </p>
            <button
              type="button"
              onClick={() => setShowMaxTestModal((v) => !v)}
              className="min-h-[44px] shrink-0 rounded-xl border border-border px-3 text-xs font-semibold text-foreground"
            >
              측정 기록
            </button>
          </div>

          {showMaxTestModal && (
            <form
              onSubmit={handleSaveMaxTest}
              className="mt-3 grid grid-cols-2 gap-2.5 border-t border-border pt-3"
            >
              <label className="block">
                <span className="text-xs text-muted">턱걸이 1세트 최대</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  max="60"
                  value={
                    pullupTestInput ?? String(upperGoals.pullupMax || 5)
                  }
                  onChange={(e) => setPullupTestInput(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
                />
              </label>
              <label className="block">
                <span className="text-xs text-muted">팔굽혀펴기 1세트 최대</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  max="150"
                  value={
                    pushupTestInput ?? String(upperGoals.pushupMax || 15)
                  }
                  onChange={(e) => setPushupTestInput(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
                />
              </label>
              <button
                type="submit"
                className="col-span-2 min-h-[44px] rounded-xl bg-accent text-xs font-semibold text-accent-foreground"
              >
                최대 횟수 기준점 업데이트
              </button>
            </form>
          )}
        </section>
      )}

      {/* STRENGTH ROUTINE CARDS */}
      {plan.kind === "strength" && (
        <div className="mt-4 space-y-3.5">
          {plan.strengthCards.map((card) => {
            const cardSets = setsForDate.filter(
              (s) => s.exercise === card.exercise,
            );
            const currentRpe = cardSets[0]?.rpe ?? null;
            const hasFormIssue = cardSets.some((s) => s.formIssue);
            const allCardSetsDone = cardSets.length >= card.sets.length;

            const evaluation = allCardSetsDone
              ? evaluateExerciseSession(
                  card.exercise,
                  store.programState.exerciseStages[card.exercise],
                  cardSets,
                  { upperBodyMode: store.programState.upperBodyMode },
                )
              : null;

            const selectedChoice =
              promotionChoices[card.exercise] ??
              (evaluation?.requiresConfirmation ? "promote" : "hold");

            const nextUncheckedSet =
              card.sets.find(
                (ps) => !cardSets.some((cs) => cs.setNo === ps.setNo),
              )?.setNo ?? null;

            return (
              <article
                key={card.exercise}
                className="rounded-2xl border border-border bg-surface p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-semibold">{card.label}</h3>
                      <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-muted">
                        {card.isMaintenance
                          ? "유지 모드"
                          : `${card.stageNumber}/${card.totalStages}단계`}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs font-medium text-muted">
                      {card.variationLabel} · {card.prescriptionLabel} · 휴식{" "}
                      {card.defaultRestSec}초
                    </p>
                  </div>
                </div>

                {card.cue && (
                  <p className="mt-2 text-xs leading-relaxed text-muted">
                    {card.cue}
                  </p>
                )}

                {card.safetyNote && (
                  <p className="mt-2 rounded-xl bg-surface-muted/80 px-3 py-2 text-xs leading-relaxed text-muted">
                    {card.safetyNote}
                  </p>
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
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {card.sets.map((setItem) => {
                    const logged = cardSets.find(
                      (s) => s.setNo === setItem.setNo,
                    );
                    const checked = Boolean(logged);
                    const unitText =
                      setItem.targetHoldSec !== null
                        ? `${setItem.targetHoldSec}초`
                        : `${
                            logged?.reps ??
                            (setItem.isMaxTwoRirSet
                              ? (finalSetRepsDraft[card.exercise] ??
                                setItem.suggestedReps ??
                                setItem.targetReps)
                              : setItem.targetReps)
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
                          {setItem.isMaxTwoRirSet ? " · 2RIR" : ""}
                        </span>
                        <span className="mt-0.5 font-mono text-sm">
                          {unitText}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Final-Set 2-RIR Stepper */}
                {card.sets.some((s) => s.isMaxTwoRirSet) &&
                  (() => {
                    const finalPlanned = card.sets[card.sets.length - 1];
                    const fallback =
                      finalPlanned.suggestedReps ??
                      finalPlanned.targetReps ??
                      8;
                    const currentDraft =
                      finalSetRepsDraft[card.exercise] ?? fallback;

                    return (
                      <div className="mt-2.5 flex items-center justify-between rounded-xl border border-border bg-surface-muted/50 px-3 py-1.5">
                        <span className="text-xs text-muted">
                          마지막 세트 횟수 (2개 여유 최대)
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            aria-label={`${card.label} 마지막 세트 1회 감소`}
                            onClick={() =>
                              adjustFinalSetDraft(card, fallback, -1)
                            }
                            className="min-h-[44px] min-w-[44px] rounded-xl border border-border bg-surface font-mono text-base font-semibold"
                          >
                            -
                          </button>
                          <span className="min-w-[44px] text-center font-mono text-sm font-semibold">
                            {currentDraft}회
                          </span>
                          <button
                            type="button"
                            aria-label={`${card.label} 마지막 세트 1회 증가`}
                            onClick={() =>
                              adjustFinalSetDraft(card, fallback, 1)
                            }
                            className="min-h-[44px] min-w-[44px] rounded-xl border border-border bg-surface font-mono text-base font-semibold"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    );
                  })()}

                {/* Form Check & Effort Row */}
                {cardSets.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
                    {card.formCheckLabel ? (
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
                        className={`min-h-[44px] rounded-xl border px-3 text-xs font-medium ${
                          hasFormIssue
                            ? "border-warning-fg/40 bg-warning-bg text-warning-fg"
                            : "border-border bg-background text-muted"
                        }`}
                      >
                        {card.formCheckLabel}
                      </button>
                    ) : (
                      <span className="text-xs text-muted">체감 강도</span>
                    )}

                    <div className="flex items-center gap-1">
                      {[
                        { label: "여유 7", rpe: 7 },
                        { label: "적당 8", rpe: 8 },
                        { label: "벅참 9+", rpe: 9.5 },
                      ].map((opt) => (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() =>
                            updateExerciseMetaForDate(
                              selectedDate,
                              card.exercise,
                              {
                                rpe: currentRpe === opt.rpe ? null : opt.rpe,
                              },
                            )
                          }
                          className={`min-h-[44px] rounded-xl border px-2.5 text-xs font-medium ${
                            currentRpe === opt.rpe
                              ? "border-accent bg-accent text-accent-foreground"
                              : "border-border bg-background text-muted"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Inline Progression Evaluation Prompt */}
                {evaluation && (
                  <div className="mt-3 rounded-xl border border-border bg-surface-muted/70 p-3 text-xs">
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
                            className={`min-h-[44px] rounded-xl border font-semibold ${
                              selectedChoice === "promote"
                                ? "border-accent bg-accent text-accent-foreground"
                                : "border-border bg-surface text-foreground"
                            }`}
                          >
                            다음 단계로 올리기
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
                            className={`min-h-[44px] rounded-xl border font-medium ${
                              selectedChoice === "hold"
                                ? "border-foreground bg-surface text-foreground"
                                : "border-border bg-surface text-muted"
                            }`}
                          >
                            현재 단계 유지
                          </button>
                        </div>
                      )}
                  </div>
                )}
              </article>
            );
          })}

          {/* Save Strength Session Footer */}
          <div className="rounded-2xl border border-border bg-surface p-4">
            {strengthSummary && (
              <div className="mb-3 space-y-1.5 rounded-xl bg-surface-muted p-3 text-xs">
                <p className="font-semibold text-foreground">
                  오늘 근력 루틴 기록을 저장했어요.
                </p>
                {strengthSummary.newPrs.map((pr) => (
                  <p key={pr.metric} className="font-semibold text-accent">
                    개인 최고 기록 경신: {pr.contextNote} {pr.formattedNewValue}
                    {pr.formattedDelta ? ` (${pr.formattedDelta})` : ""}
                  </p>
                ))}
                {strengthSummary.upperBodyGoals.bothGoalsReached &&
                  store.programState.upperBodyMode !== "maintenance" && (
                    <div className="mt-2 border-t border-border pt-2">
                      <p className="text-foreground">
                        턱걸이 {strengthSummary.upperBodyGoals.pullupGoal}회 ·
                        팔굽혀펴기 {strengthSummary.upperBodyGoals.pushupGoal}회
                        목표를 모두 달성했어요. 상체를 유지 모드로 전환할까요?
                      </p>
                      <button
                        type="button"
                        onClick={enableUpperBodyMaintenanceMode}
                        className="mt-2 min-h-[44px] w-full rounded-xl bg-accent font-semibold text-accent-foreground"
                      >
                        상체 유지 모드로 전환
                      </button>
                    </div>
                  )}
              </div>
            )}

            <button
              type="button"
              disabled={setsForDate.length === 0}
              onClick={handleSaveStrengthSession}
              className="min-h-[48px] w-full rounded-xl bg-accent text-sm font-semibold text-accent-foreground disabled:opacity-40"
            >
              {strengthSessionCompleted
                ? "근력 세션 업데이트 저장"
                : "오늘 근력 세션 완료"}
            </button>
          </div>
        </div>
      )}

      {/* POINT RUN / LONG RUN / EASY RUN VIEW */}
      {(plan.kind === "point_run" ||
        plan.kind === "long_run" ||
        plan.kind === "easy_run") && (
        <div className="mt-4 space-y-3.5">
          <section className="rounded-2xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>목표 페이스</span>
              <span className="font-mono font-semibold text-foreground">
                {activeRunPrescription?.targetPaceLabel}
              </span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              {plan.pointRun?.warmupCooldownNote ??
                plan.longRun?.guidance ??
                plan.easyRun?.guidance}
            </p>

            <div className="mt-3 grid grid-cols-3 gap-2 border-t border-border pt-3 text-center">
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
          </section>

          {runsForDate.length > 0 && (
            <section className="rounded-2xl border border-border bg-surface p-4">
              <h3 className="text-xs font-semibold text-muted">오늘 저장된 러닝</h3>
              <ul className="mt-2 space-y-2">
                {runsForDate.map((r) => (
                  <li
                    key={r.id}
                    className="flex items-center justify-between rounded-xl bg-surface-muted/60 px-3 py-2.5 text-xs"
                  >
                    <span className="font-medium">
                      {r.distanceKm}km · {formatDuration(r.durationSec)}
                    </span>
                    <span className="font-mono font-semibold">
                      {formatPace(r.paceSecKm)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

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
          />
        </div>
      )}

      {/* REST / REST OVERRIDE VIEW */}
      {(plan.kind === "rest" || plan.kind === "rest_override") && (
        <div className="mt-4 space-y-3">
          {plan.optionalEasyRunLabel && (
            <div className="rounded-2xl border border-border bg-surface p-4">
              <p className="text-xs text-muted">{plan.optionalEasyRunLabel}</p>
              <button
                type="button"
                onClick={() => setShowOptionalRunSheet((v) => !v)}
                className="mt-2.5 min-h-[44px] w-full rounded-xl border border-border bg-background text-xs font-semibold text-foreground"
              >
                {showOptionalRunSheet
                  ? "선택 조깅 기록 닫기"
                  : "편한 달리기 기록 남기기"}
              </button>
            </div>
          )}

          {plan.kind === "rest" && !plan.optionalEasyRunLabel && (
            <div className="rounded-2xl border border-border bg-surface p-4">
              <button
                type="button"
                onClick={() => setShowOptionalRunSheet((v) => !v)}
                className="min-h-[44px] w-full rounded-xl border border-border bg-background text-xs font-semibold text-foreground"
              >
                {showOptionalRunSheet
                  ? "자율 러닝 기록 닫기"
                  : "자율 러닝 기록 추가"}
              </button>
            </div>
          )}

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
