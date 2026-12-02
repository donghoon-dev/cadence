"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ACTIVITY_KEYS,
  ACTIVITY_META,
  type ActivityKey,
  type RunningLog,
  type StrengthKey,
  activityKeySchema,
  addCalendarDays,
  calculatePaceSecPerKm,
  computeRunDelta,
  computeStrengthDelta,
  computeWeekStrip,
  formatDuration,
  formatDurationCompact,
  formatKoreanDateHeader,
  formatPace,
  formatPaceDelta,
  formatShortMonthDay,
  isoDateSchema,
  pickInitialActivityForDate,
  summarizeDateOverview,
  summarizeRunDay,
  summarizeStrengthDay,
  toIsoDate,
} from "@/domain";
import { useWakeLock } from "@/hooks/use-wake-lock";
import {
  addRunningLogEntry,
  appendStrengthSet,
  clearStrengthExerciseForDate,
  deleteRunningLogEntry,
  removeStrengthSet,
  saveExerciseDuration,
  setStrengthDailyTotal,
  updateRunningLogEntry,
  updateStrengthSetReps,
  useCadenceStore,
} from "@/lib/workout-store";
import { RestTimerBar, type RestTimerState } from "./rest-timer-bar";

const AUTO_REST_PREF_KEY = "cadence:auto-rest:v1";
const QUICK_DURATION_MINUTES = [5, 10, 15, 30] as const;

type StrengthInputMode = "set" | "total";

interface ActiveStopwatch {
  date: string;
  exercise: StrengthKey;
  bonusSec: number;
}

export function TodayView() {
  const searchParams = useSearchParams();
  const store = useCadenceStore();

  const todayIso = toIsoDate(new Date());
  const queryDate = searchParams.get("date");
  const validQueryDate =
    queryDate && isoDateSchema.safeParse(queryDate).success ? queryDate : null;

  const queryActivity = searchParams.get("activity");
  const validQueryActivity =
    queryActivity && activityKeySchema.safeParse(queryActivity).success
      ? (queryActivity as ActivityKey)
      : null;

  const [overrideDate, setOverrideDate] = useState<{
    baseQuery: string | null;
    date: string;
  } | null>(null);

  const selectedDate =
    overrideDate && overrideDate.baseQuery === validQueryDate
      ? overrideDate.date
      : (validQueryDate ?? todayIso);

  const [manualActivity, setManualActivity] = useState<{
    forDate: string;
    key: ActivityKey;
  } | null>(null);

  const selectedActivity: ActivityKey =
    manualActivity?.forDate === selectedDate
      ? manualActivity.key
      : validQueryActivity &&
          (!overrideDate || overrideDate.date === validQueryDate)
        ? validQueryActivity
        : pickInitialActivityForDate(
            selectedDate,
            store.sets,
            store.runningLogs,
          );

  // Rest countdown bar state
  const [restTimer, setRestTimer] = useState<RestTimerState | null>(null);
  const [autoRestEnabled, setAutoRestEnabled] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem(AUTO_REST_PREF_KEY) === "1";
    } catch {
      return false;
    }
  });

  // Live strength workout stopwatch
  const [stopwatch, setStopwatch] = useState<ActiveStopwatch | null>(null);

  // Strength mode ("set" vs "total") and composer drafts
  const [modeOverride, setModeOverride] = useState<{
    contextKey: string;
    mode: StrengthInputMode;
  } | null>(null);
  const [setDraftInput, setSetDraftInput] = useState("");
  const [totalDraftState, setTotalDraftState] = useState<{
    contextKey: string;
    value: string;
  } | null>(null);
  const [editingSetId, setEditingSetId] = useState<string | null>(null);
  const [editingSetRepsInput, setEditingSetRepsInput] = useState("");
  const [confirmClearKey, setConfirmClearKey] = useState<string | null>(null);

  // Manual duration editor for strength exercises
  const [durationEditorOpen, setDurationEditorOpen] = useState(false);
  const [durationMinInput, setDurationMinInput] = useState("");
  const [durationSecInput, setDurationSecInput] = useState("");

  // Running form & optional run stopwatch states
  const [editingRunId, setEditingRunId] = useState<string | null>(null);
  const [runDistanceInput, setRunDistanceInput] = useState("");
  const [runMinInput, setRunMinInput] = useState("");
  const [runSecInput, setRunSecInput] = useState("");
  const [runNotesOpen, setRunNotesOpen] = useState(false);
  const [runNotesInput, setRunNotesInput] = useState("");
  const [runFormError, setRunFormError] = useState<string | null>(null);
  const [runWatchRunning, setRunWatchRunning] = useState(false);
  const [runWatchSec, setRunWatchSec] = useState(0);

  const wakeLocked = useWakeLock(stopwatch !== null || runWatchRunning);

  useEffect(() => {
    if (!stopwatch) return;
    const id = window.setInterval(() => {
      setStopwatch((prev) =>
        prev ? { ...prev, bonusSec: prev.bonusSec + 1 } : null,
      );
    }, 1000);
    return () => window.clearInterval(id);
  }, [stopwatch]);

  useEffect(() => {
    if (!runWatchRunning) return;
    const id = window.setInterval(() => {
      setRunWatchSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [runWatchRunning]);

  function flushStopwatchIfRunning() {
    if (!stopwatch) return;
    if (stopwatch.bonusSec > 0) {
      const existing =
        store.durations.find(
          (d) =>
            d.date === stopwatch.date && d.exercise === stopwatch.exercise,
        )?.durationSec ?? 0;
      saveExerciseDuration(
        stopwatch.date,
        stopwatch.exercise,
        existing + stopwatch.bonusSec,
      );
    }
    setStopwatch(null);
  }

  function handleSelectDate(nextDate: string) {
    if (!isoDateSchema.safeParse(nextDate).success) return;
    flushStopwatchIfRunning();
    setOverrideDate({ baseQuery: validQueryDate, date: nextDate });
    setSetDraftInput("");
    setTotalDraftState(null);
    setEditingSetId(null);
    setConfirmClearKey(null);
    setDurationEditorOpen(false);
    setEditingRunId(null);
    setRunFormError(null);
  }

  function handleSelectActivity(key: ActivityKey) {
    if (key !== selectedActivity) {
      flushStopwatchIfRunning();
      setSetDraftInput("");
      setTotalDraftState(null);
      setEditingSetId(null);
      setConfirmClearKey(null);
      setDurationEditorOpen(false);
      setRunFormError(null);
    }
    setManualActivity({ forDate: selectedDate, key });
  }

  function toggleAutoRest() {
    const next = !autoRestEnabled;
    setAutoRestEnabled(next);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(AUTO_REST_PREF_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage errors.
      }
    }
  }

  function startRestCountdown(seconds: number, label: string) {
    setRestTimer((prev) => ({
      key: (prev?.key ?? 0) + 1,
      durationSec: seconds,
      label,
    }));
  }

  function commitSetReps(exercise: StrengthKey, reps: number) {
    if (!Number.isFinite(reps) || reps < 1) return;
    appendStrengthSet(selectedDate, exercise, Math.round(reps));
    setSetDraftInput("");
    setConfirmClearKey(null);
    if (autoRestEnabled) {
      const meta = ACTIVITY_META[exercise];
      startRestCountdown(meta.defaultRestSec, `${meta.label} 휴식`);
    }
  }

  function adjustSetDraft(delta: number) {
    const current = Math.max(0, Math.round(Number(setDraftInput) || 0));
    const next = Math.max(0, Math.min(5000, current + delta));
    setSetDraftInput(next > 0 ? String(next) : "");
  }

  function adjustTotalDraft(
    contextKey: string,
    currentVal: number,
    delta: number,
  ) {
    const next = Math.max(0, Math.min(5000, currentVal + delta));
    setTotalDraftState({
      contextKey,
      value: next > 0 ? String(next) : "",
    });
  }

  function toggleStrengthStopwatch(exercise: StrengthKey) {
    if (
      stopwatch &&
      stopwatch.date === selectedDate &&
      stopwatch.exercise === exercise
    ) {
      flushStopwatchIfRunning();
      return;
    }
    flushStopwatchIfRunning();
    setStopwatch({ date: selectedDate, exercise, bonusSec: 0 });
  }

  function openDurationEditor(currentSec: number) {
    flushStopwatchIfRunning();
    const mins = Math.floor(currentSec / 60);
    const secs = currentSec % 60;
    setDurationMinInput(mins > 0 ? String(mins) : "");
    setDurationSecInput(secs > 0 ? String(secs) : "");
    setDurationEditorOpen((prev) => !prev);
  }

  function addManualDurationMinutes(deltaMin: number) {
    const curMin = Math.max(0, Math.round(Number(durationMinInput) || 0));
    const nextMin = Math.min(300, curMin + deltaMin);
    setDurationMinInput(String(nextMin));
  }

  function handleSaveManualDuration(exercise: StrengthKey) {
    const mins = Math.max(0, Number(durationMinInput || "0"));
    const secs = Math.max(0, Number(durationSecInput || "0"));
    if (!Number.isFinite(mins) || !Number.isFinite(secs)) return;
    const total = Math.round(mins * 60 + secs);
    saveExerciseDuration(selectedDate, exercise, total);
    setDurationEditorOpen(false);
  }

  function startEditRun(run: RunningLog) {
    setEditingRunId(run.id);
    setRunDistanceInput(String(run.distanceKm));
    if (run.durationSec > 0) {
      setRunMinInput(String(Math.floor(run.durationSec / 60)));
      setRunSecInput(String(run.durationSec % 60).padStart(2, "0"));
    } else {
      setRunMinInput("");
      setRunSecInput("");
    }
    setRunNotesInput(run.notes ?? "");
    setRunNotesOpen(Boolean(run.notes));
    setRunFormError(null);
  }

  function resetRunForm() {
    setEditingRunId(null);
    setRunDistanceInput("");
    setRunMinInput("");
    setRunSecInput("");
    setRunNotesInput("");
    setRunNotesOpen(false);
    setRunFormError(null);
  }

  function handleApplyRunStopwatch() {
    setRunWatchRunning(false);
    if (runWatchSec > 0) {
      const m = Math.floor(runWatchSec / 60);
      const s = runWatchSec % 60;
      setRunMinInput(String(m));
      setRunSecInput(String(s).padStart(2, "0"));
    }
  }

  function handleSubmitRun(e: React.FormEvent) {
    e.preventDefault();
    const km = Number(runDistanceInput);
    const hasDurationInput =
      runMinInput.trim() !== "" || runSecInput.trim() !== "";
    const mins = Number(runMinInput || "0");
    const secs = Number(runSecInput || "0");
    const totalSec = hasDurationInput ? Math.round(mins * 60 + secs) : 0;

    if (!Number.isFinite(km) || km <= 0 || km > 100) {
      setRunFormError("거리를 0.1~100km 사이로 입력해 주세요.");
      return;
    }
    if (!Number.isFinite(totalSec) || totalSec < 0 || totalSec > 36000) {
      setRunFormError("시간(분·초)을 올바르게 입력해 주세요.");
      return;
    }

    if (editingRunId) {
      updateRunningLogEntry({
        id: editingRunId,
        date: selectedDate,
        distanceKm: km,
        durationSec: totalSec,
        notes: runNotesInput,
      });
    } else {
      addRunningLogEntry({
        date: selectedDate,
        distanceKm: km,
        durationSec: totalSec,
        notes: runNotesInput,
      });
    }

    setRunWatchRunning(false);
    setRunWatchSec(0);
    resetRunForm();
  }

  const weekStrip = computeWeekStrip(
    selectedDate,
    todayIso,
    store.sets,
    store.runningLogs,
  );

  const dateOverview = summarizeDateOverview(
    selectedDate,
    store.sets,
    store.durations,
    store.runningLogs,
  );

  const pushupDelta = computeStrengthDelta(
    selectedDate,
    "pushup",
    store.sets,
    store.durations,
  );
  const squatDelta = computeStrengthDelta(
    selectedDate,
    "squat",
    store.sets,
    store.durations,
  );
  const pullupDelta = computeStrengthDelta(
    selectedDate,
    "pullup",
    store.sets,
    store.durations,
  );
  const runDelta = computeRunDelta(selectedDate, store.runningLogs);

  const strengthDeltas = {
    pushup: pushupDelta,
    squat: squatDelta,
    pullup: pullupDelta,
  };

  // Preview pace for run form
  const previewKm = Number(runDistanceInput);
  const previewSec =
    Math.round(Number(runMinInput || "0") * 60) +
    Math.round(Number(runSecInput || "0"));
  const previewPace =
    Number.isFinite(previewKm) &&
    previewKm > 0 &&
    Number.isFinite(previewSec) &&
    previewSec > 0
      ? calculatePaceSecPerKm(previewKm, previewSec)
      : null;

  return (
    <div className="mx-auto max-w-md px-4 pt-5 pb-32">
      {/* Date header & week strip */}
      <header className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="이전 날짜"
              onClick={() => handleSelectDate(addCalendarDays(selectedDate, -1))}
              className="flex h-11 w-10 items-center justify-center rounded-xl border border-border bg-surface text-sm text-foreground active:bg-surface-muted"
            >
              ‹
            </button>
            <label className="relative block cursor-pointer rounded-xl px-1.5 py-0.5 active:bg-surface-muted">
              <div className="flex items-center gap-1">
                <h1 className="text-lg font-semibold tracking-tight">
                  {formatKoreanDateHeader(selectedDate)}
                </h1>
                <span className="text-[11px] text-muted" aria-hidden="true">
                  ▾
                </span>
              </div>
              <p className="text-xs text-muted">
                {dateOverview.hasAnyActivity
                  ? `${dateOverview.items.length}종목 기록됨${
                      dateOverview.totalDurationSec > 0
                        ? ` · 총 ${formatDurationCompact(dateOverview.totalDurationSec)}`
                        : ""
                    }`
                  : "날짜를 눌러 지난 기록도 바로 남길 수 있어요"}
              </p>
              <input
                type="date"
                aria-label="기록 날짜 선택"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) handleSelectDate(e.target.value);
                }}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </label>
            <button
              type="button"
              aria-label="다음 날짜"
              onClick={() => handleSelectDate(addCalendarDays(selectedDate, 1))}
              className="flex h-11 w-10 items-center justify-center rounded-xl border border-border bg-surface text-sm text-foreground active:bg-surface-muted"
            >
              ›
            </button>
          </div>

          {selectedDate !== todayIso && (
            <button
              type="button"
              onClick={() => handleSelectDate(todayIso)}
              className="min-h-[40px] shrink-0 rounded-xl bg-surface-muted px-3 text-xs font-medium text-foreground"
            >
              오늘로
            </button>
          )}
        </div>

        {/* 7-day Monday-Sunday week strip */}
        <div className="grid grid-cols-7 gap-1 rounded-2xl border border-border bg-surface p-1.5">
          {weekStrip.map((day) => (
            <button
              key={day.date}
              type="button"
              onClick={() => handleSelectDate(day.date)}
              className={`flex min-h-[46px] flex-col items-center justify-center rounded-xl text-xs transition-colors ${
                day.isSelected
                  ? "bg-accent font-semibold text-accent-foreground"
                  : day.isToday
                    ? "bg-surface-muted font-medium text-foreground"
                    : "text-muted hover:text-foreground"
              }`}
            >
              <span>{day.weekdayLabel}</span>
              <span
                className={`mt-1 h-1.5 w-1.5 rounded-full ${
                  day.hasActivity
                    ? day.isSelected
                      ? "bg-accent-foreground"
                      : "bg-accent"
                    : "bg-transparent"
                }`}
              />
            </button>
          ))}
        </div>
      </header>

      {/* 2x2 Exercise Selector Tiles */}
      <section aria-label="운동 종목 선택" className="mt-4 grid grid-cols-2 gap-2.5">
        {ACTIVITY_KEYS.map((key) => {
          const isSelected = selectedActivity === key;

          if (key === "run") {
            const hasToday = runDelta.todayDistanceKm > 0;
            let subLine = "기록 전";
            let positive = false;
            if (hasToday) {
              if (runDelta.distanceDeltaKm !== null) {
                const sign = runDelta.distanceDeltaKm > 0 ? "+" : "";
                subLine =
                  runDelta.distanceDeltaKm === 0
                    ? `직전과 동일 (${runDelta.previousDistanceKm}km)`
                    : `${sign}${runDelta.distanceDeltaKm}km (직전 ${runDelta.previousDistanceKm}km)`;
                positive = runDelta.distanceDeltaKm > 0;
              } else {
                subLine = "첫 기록";
                positive = true;
              }
            } else if (runDelta.previousDistanceKm !== null) {
              subLine = `직전 ${runDelta.previousDistanceKm}km`;
            }

            return (
              <button
                key={key}
                type="button"
                onClick={() => handleSelectActivity(key)}
                className={`flex min-h-[88px] flex-col justify-between rounded-2xl border p-3.5 text-left transition-colors ${
                  isSelected
                    ? "border-accent bg-surface ring-1 ring-accent"
                    : "border-border bg-surface active:bg-surface-muted"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-medium text-muted">
                    {ACTIVITY_META.run.label}
                  </span>
                  {hasToday && (
                    <span className="h-2 w-2 rounded-full bg-accent" />
                  )}
                </div>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span
                    className={`font-mono text-xl font-semibold tabular-nums ${
                      hasToday ? "text-foreground" : "text-muted/60"
                    }`}
                  >
                    {hasToday ? `${runDelta.todayDistanceKm}km` : "—"}
                  </span>
                  {hasToday && runDelta.todayDurationSec > 0 && (
                    <span className="font-mono text-xs tabular-nums text-muted">
                      {formatDuration(runDelta.todayDurationSec)}
                    </span>
                  )}
                </div>
                <p
                  className={`mt-1 truncate text-[11px] ${
                    positive ? "font-medium text-accent" : "text-muted"
                  }`}
                >
                  {subLine}
                </p>
              </button>
            );
          }

          const d = strengthDeltas[key];
          const liveBonus =
            stopwatch &&
            stopwatch.date === selectedDate &&
            stopwatch.exercise === key
              ? stopwatch.bonusSec
              : 0;
          const totalDur = d.todayDurationSec + liveBonus;
          const hasToday = d.todayReps > 0;

          let subLine = "기록 전";
          let positive = false;
          if (hasToday) {
            if (d.repsDelta !== null) {
              const sign = d.repsDelta > 0 ? "+" : "";
              subLine =
                d.repsDelta === 0
                  ? `직전과 동일 (${d.previousReps}개)`
                  : `${sign}${d.repsDelta}개 (직전 ${d.previousReps}개)`;
              positive = d.repsDelta > 0;
            } else {
              subLine = "첫 기록";
              positive = true;
            }
          } else if (d.previousReps !== null) {
            subLine = `직전 ${d.previousReps}개`;
          }

          return (
            <button
              key={key}
              type="button"
              onClick={() => handleSelectActivity(key)}
              className={`flex min-h-[88px] flex-col justify-between rounded-2xl border p-3.5 text-left transition-colors ${
                isSelected
                  ? "border-accent bg-surface ring-1 ring-accent"
                  : "border-border bg-surface active:bg-surface-muted"
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-medium text-muted">
                  {ACTIVITY_META[key].label}
                </span>
                {hasToday && <span className="h-2 w-2 rounded-full bg-accent" />}
              </div>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span
                  className={`font-mono text-xl font-semibold tabular-nums ${
                    hasToday ? "text-foreground" : "text-muted/60"
                  }`}
                >
                  {hasToday ? `${d.todayReps}개` : "—"}
                </span>
                {totalDur > 0 && (
                  <span className="font-mono text-xs tabular-nums text-muted">
                    {formatDuration(totalDur)}
                  </span>
                )}
              </div>
              <p
                className={`mt-1 truncate text-[11px] ${
                  positive ? "font-medium text-accent" : "text-muted"
                }`}
              >
                {subLine}
              </p>
            </button>
          );
        })}
      </section>

      {/* Focused Recording Panel */}
      {selectedActivity !== "run" ? (
        (() => {
          const exercise = selectedActivity;
          const meta = ACTIVITY_META[exercise];
          const contextKey = `${selectedDate}:${exercise}`;
          const daySummary = summarizeStrengthDay(
            selectedDate,
            exercise,
            store.sets,
            store.durations,
          );
          const delta = strengthDeltas[exercise];
          const isWatchActive =
            stopwatch !== null &&
            stopwatch.date === selectedDate &&
            stopwatch.exercise === exercise;
          const effectiveDurationSec =
            daySummary.durationSec + (isWatchActive ? stopwatch.bonusSec : 0);
          const editingSet = daySummary.sets.find((s) => s.id === editingSetId);

          const activeMode: StrengthInputMode =
            modeOverride?.contextKey === contextKey
              ? modeOverride.mode
              : daySummary.isTotalOnly
                ? "total"
                : "set";

          const setDraftNum = Math.max(
            0,
            Math.min(5000, Math.round(Number(setDraftInput) || 0)),
          );

          const totalDraftStr =
            totalDraftState?.contextKey === contextKey
              ? totalDraftState.value
              : daySummary.totalReps > 0
                ? String(daySummary.totalReps)
                : "";
          const totalDraftNum = Math.max(
            0,
            Math.min(5000, Math.round(Number(totalDraftStr) || 0)),
          );
          const totalChanged = totalDraftNum !== daySummary.totalReps;

          const lastNormalSet = !daySummary.isTotalOnly
            ? daySummary.sets[daySummary.sets.length - 1]
            : undefined;

          return (
            <section className="mt-4 space-y-4 rounded-2xl border border-border bg-surface p-4">
              {/* Hero count & delta */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-semibold">{meta.label}</h2>
                    {delta.isNewDailyBest && (
                      <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground">
                        최고 기록
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex items-baseline gap-1.5">
                    <span className="font-mono text-4xl font-semibold tabular-nums tracking-tight">
                      {daySummary.totalReps}
                    </span>
                    <span className="text-base font-medium text-muted">개</span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted">
                    {daySummary.totalReps > 0
                      ? `${
                          daySummary.isTotalOnly
                            ? "총합 기록"
                            : `${daySummary.setCount}세트 누적`
                        }${
                          effectiveDurationSec > 0
                            ? ` · ${formatDurationCompact(effectiveDurationSec)}`
                            : ""
                        }`
                      : activeMode === "set"
                        ? "개수를 더해 한 세트로 기록해요"
                        : "그날 총 개수를 한 번에 저장해요"}
                  </p>
                </div>

                {/* Previous comparison box */}
                <div className="rounded-xl bg-surface-muted/80 px-3 py-2 text-right">
                  {delta.repsDelta !== null && delta.previousDate ? (
                    <>
                      <p className="text-[11px] text-muted">
                        직전 {formatShortMonthDay(delta.previousDate)} (
                        {delta.previousReps}개)
                      </p>
                      <p
                        className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
                          delta.repsDelta > 0
                            ? "text-accent"
                            : "text-foreground"
                        }`}
                      >
                        {delta.repsDelta > 0
                          ? `+${delta.repsDelta}개 증가`
                          : delta.repsDelta < 0
                            ? `${delta.repsDelta}개`
                            : "동일"}
                      </p>
                      {delta.durationDeltaSec !== null &&
                        delta.durationDeltaSec !== 0 && (
                          <p className="font-mono text-[11px] tabular-nums text-muted">
                            시간 {delta.durationDeltaSec > 0 ? "+" : "-"}
                            {formatDurationCompact(
                              Math.abs(delta.durationDeltaSec),
                            )}
                          </p>
                        )}
                    </>
                  ) : delta.previousDate && delta.previousReps !== null ? (
                    <>
                      <p className="text-[11px] text-muted">
                        직전 {formatShortMonthDay(delta.previousDate)}
                      </p>
                      <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-foreground">
                        {delta.previousReps}개
                      </p>
                    </>
                  ) : (
                    <p className="text-xs text-muted">첫 기록 준비</p>
                  )}
                </div>
              </div>

              {/* Input Mode Switcher: Set Composer vs Daily Total */}
              <div
                role="tablist"
                aria-label="기록 방식"
                className="grid grid-cols-2 gap-1 rounded-xl bg-surface-muted p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeMode === "set"}
                  onClick={() => {
                    setModeOverride({ contextKey, mode: "set" });
                    setConfirmClearKey(null);
                  }}
                  className={`min-h-[38px] rounded-lg text-xs font-medium transition-colors ${
                    activeMode === "set"
                      ? "bg-surface font-semibold text-foreground shadow-xs"
                      : "text-muted hover:text-foreground"
                  }`}
                >
                  세트 기록
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeMode === "total"}
                  onClick={() => {
                    setModeOverride({ contextKey, mode: "total" });
                    setTotalDraftState({
                      contextKey,
                      value:
                        daySummary.totalReps > 0
                          ? String(daySummary.totalReps)
                          : "",
                    });
                    setEditingSetId(null);
                    setConfirmClearKey(null);
                  }}
                  className={`min-h-[38px] rounded-lg text-xs font-medium transition-colors ${
                    activeMode === "total"
                      ? "bg-surface font-semibold text-foreground shadow-xs"
                      : "text-muted hover:text-foreground"
                  }`}
                >
                  총합 기록
                </button>
              </div>

              {activeMode === "set" ? (
                <div className="space-y-2.5">
                  {/* Set Draft Composer Bar */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (setDraftNum > 0) {
                        commitSetReps(exercise, setDraftNum);
                      }
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <button
                      type="button"
                      aria-label="1개 줄이기"
                      disabled={setDraftNum <= 0}
                      onClick={() => adjustSetDraft(-1)}
                      className="flex h-12 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-background font-mono text-base font-semibold text-foreground active:bg-surface-muted disabled:opacity-35"
                    >
                      −
                    </button>

                    <div className="relative flex-1">
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={5000}
                        placeholder="0"
                        aria-label="이번 세트 개수"
                        value={setDraftInput}
                        onChange={(e) => setSetDraftInput(e.target.value)}
                        className="h-12 w-full rounded-xl border border-border bg-background pr-8 pl-3 text-center font-mono text-xl font-semibold tabular-nums focus:border-accent focus:outline-none"
                      />
                      <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs font-medium text-muted">
                        개
                      </span>
                    </div>

                    <button
                      type="button"
                      aria-label="1개 늘리기"
                      onClick={() => adjustSetDraft(1)}
                      className="flex h-12 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-background font-mono text-base font-semibold text-foreground active:bg-surface-muted"
                    >
                      +
                    </button>

                    <button
                      type="submit"
                      disabled={setDraftNum <= 0}
                      className="h-12 shrink-0 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-foreground active:opacity-85 disabled:bg-surface-muted disabled:text-muted"
                    >
                      기록
                    </button>
                  </form>

                  {/* Quick-increment chips that accumulate into draft */}
                  <div className="grid grid-cols-4 gap-2">
                    {meta.quickIncrements.map((inc) => (
                      <button
                        key={inc}
                        type="button"
                        onClick={() => adjustSetDraft(inc)}
                        className="min-h-[46px] rounded-xl border border-border bg-background font-mono text-sm font-semibold tabular-nums text-foreground active:bg-surface-muted"
                      >
                        +{inc}
                      </button>
                    ))}
                  </div>

                  {/* Contextual helper row: clear draft OR repeat last set */}
                  {setDraftNum > 0 ? (
                    <div className="flex items-center justify-between text-xs text-muted">
                      <span>
                        <strong className="font-mono font-semibold text-foreground">
                          {setDraftNum}개
                        </strong>
                        를 1세트로 저장할 준비가 됐어요
                      </span>
                      <button
                        type="button"
                        onClick={() => setSetDraftInput("")}
                        className="min-h-[32px] px-1.5 font-medium text-muted underline underline-offset-4 hover:text-foreground"
                      >
                        초기화
                      </button>
                    </div>
                  ) : (
                    lastNormalSet && (
                      <div className="flex items-center justify-between text-xs text-muted">
                        <span>방금 세트를 그대로 반복할까요?</span>
                        <button
                          type="button"
                          onClick={() =>
                            commitSetReps(exercise, lastNormalSet.reps)
                          }
                          className="min-h-[34px] rounded-lg border border-border bg-background px-2.5 font-mono text-xs font-semibold tabular-nums text-foreground active:bg-surface-muted"
                        >
                          +{lastNormalSet.reps}개 바로 기록
                        </button>
                      </div>
                    )
                  )}
                </div>
              ) : (
                /* Total-Only / Retroactive Mode */
                <div className="space-y-2.5">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      setStrengthDailyTotal(
                        selectedDate,
                        exercise,
                        totalDraftNum,
                      );
                      setTotalDraftState(null);
                      setConfirmClearKey(null);
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <button
                      type="button"
                      aria-label="1개 줄이기"
                      disabled={totalDraftNum <= 0}
                      onClick={() =>
                        adjustTotalDraft(contextKey, totalDraftNum, -1)
                      }
                      className="flex h-12 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-background font-mono text-base font-semibold text-foreground active:bg-surface-muted disabled:opacity-35"
                    >
                      −
                    </button>

                    <div className="relative flex-1">
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={5000}
                        placeholder="0"
                        aria-label="그날 총 개수"
                        value={totalDraftStr}
                        onChange={(e) =>
                          setTotalDraftState({
                            contextKey,
                            value: e.target.value,
                          })
                        }
                        className="h-12 w-full rounded-xl border border-border bg-background pr-8 pl-3 text-center font-mono text-xl font-semibold tabular-nums focus:border-accent focus:outline-none"
                      />
                      <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs font-medium text-muted">
                        개
                      </span>
                    </div>

                    <button
                      type="button"
                      aria-label="1개 늘리기"
                      onClick={() =>
                        adjustTotalDraft(contextKey, totalDraftNum, 1)
                      }
                      className="flex h-12 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-background font-mono text-base font-semibold text-foreground active:bg-surface-muted"
                    >
                      +
                    </button>

                    <button
                      type="submit"
                      disabled={!totalChanged && daySummary.isTotalOnly}
                      className="h-12 shrink-0 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-foreground active:opacity-85 disabled:bg-surface-muted disabled:text-muted"
                    >
                      저장
                    </button>
                  </form>

                  <div className="grid grid-cols-4 gap-2">
                    {meta.quickIncrements.map((inc) => (
                      <button
                        key={inc}
                        type="button"
                        onClick={() =>
                          adjustTotalDraft(contextKey, totalDraftNum, inc)
                        }
                        className="min-h-[46px] rounded-xl border border-border bg-background font-mono text-sm font-semibold tabular-nums text-foreground active:bg-surface-muted"
                      >
                        +{inc}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs text-muted">
                    <span>
                      {daySummary.sets.length > 0 && !daySummary.isTotalOnly
                        ? "저장하면 오늘 세트 내역을 총합 기록으로 정리해요"
                        : "세트를 나누지 않고 총 개수만 바로 저장해요"}
                    </span>
                    {totalDraftNum > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setTotalDraftState({ contextKey, value: "" })
                        }
                        className="shrink-0 min-h-[32px] px-1.5 font-medium text-muted underline underline-offset-4 hover:text-foreground"
                      >
                        초기화
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Compact Optional Workout Time & Rest Controls */}
              <div className="space-y-2.5 rounded-xl border border-border bg-surface-muted/40 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-muted">
                      운동 시간
                    </span>
                    {effectiveDurationSec > 0 ? (
                      <span className="font-mono text-sm font-semibold tabular-nums">
                        {formatDuration(effectiveDurationSec)}
                      </span>
                    ) : (
                      <span className="text-xs text-muted/80">선택</span>
                    )}
                    {isWatchActive && wakeLocked && (
                      <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] text-muted">
                        화면 유지
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => toggleStrengthStopwatch(exercise)}
                      className={`min-h-[38px] rounded-xl px-3 text-xs font-semibold transition-colors ${
                        isWatchActive
                          ? "bg-warning-bg text-warning-fg"
                          : "border border-border bg-surface text-foreground active:bg-surface-muted"
                      }`}
                    >
                      {isWatchActive ? "일시정지" : "타이머"}
                    </button>
                    <button
                      type="button"
                      onClick={() => openDurationEditor(effectiveDurationSec)}
                      className={`min-h-[38px] rounded-xl border px-2.5 text-xs font-medium transition-colors ${
                        durationEditorOpen
                          ? "border-accent bg-surface text-foreground"
                          : "border-border bg-surface text-muted active:bg-surface-muted"
                      }`}
                    >
                      직접 입력
                    </button>
                  </div>
                </div>

                {durationEditorOpen && (
                  <div className="space-y-2 border-t border-border pt-2.5">
                    <div className="grid grid-cols-4 gap-1.5">
                      {QUICK_DURATION_MINUTES.map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => addManualDurationMinutes(m)}
                          className="min-h-[36px] rounded-lg border border-border bg-surface font-mono text-xs font-medium tabular-nums text-foreground active:bg-surface-muted"
                        >
                          +{m}분
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={300}
                        placeholder="분"
                        value={durationMinInput}
                        onChange={(e) => setDurationMinInput(e.target.value)}
                        className="h-10 w-16 rounded-lg border border-border bg-surface px-2.5 font-mono text-xs tabular-nums"
                      />
                      <span className="text-xs text-muted">분</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={59}
                        placeholder="초"
                        value={durationSecInput}
                        onChange={(e) => setDurationSecInput(e.target.value)}
                        className="h-10 w-16 rounded-lg border border-border bg-surface px-2.5 font-mono text-xs tabular-nums"
                      />
                      <span className="text-xs text-muted">초</span>
                      <button
                        type="button"
                        onClick={() => handleSaveManualDuration(exercise)}
                        className="h-10 rounded-lg bg-accent px-3 text-xs font-semibold text-accent-foreground"
                      >
                        저장
                      </button>
                      {effectiveDurationSec > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            saveExerciseDuration(selectedDate, exercise, 0);
                            setDurationEditorOpen(false);
                          }}
                          className="h-10 rounded-lg border border-border bg-surface px-2.5 text-xs text-muted"
                        >
                          지우기
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {activeMode === "set" && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2">
                    <span className="text-xs font-medium text-muted">
                      세트 휴식
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[60, 90, 120].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() =>
                            startRestCountdown(sec, `${meta.label} 휴식`)
                          }
                          className="min-h-[36px] rounded-lg border border-border bg-surface px-2.5 font-mono text-xs tabular-nums text-foreground active:bg-surface-muted"
                        >
                          {formatDuration(sec)}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={toggleAutoRest}
                        className={`min-h-[36px] rounded-lg px-2.5 text-xs font-medium transition-colors ${
                          autoRestEnabled
                            ? "bg-accent text-accent-foreground"
                            : "border border-border bg-surface text-muted"
                        }`}
                      >
                        자동 {autoRestEnabled ? "켜짐" : "꺼짐"}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Today's logged entries (total-only summary OR editable set chips) */}
              {daySummary.sets.length > 0 && (
                <div className="space-y-2.5 border-t border-border pt-3">
                  {daySummary.isTotalOnly ? (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-muted">
                        총합으로{" "}
                        <strong className="font-mono font-semibold text-foreground">
                          {daySummary.totalReps}개
                        </strong>{" "}
                        기록됨
                      </span>
                      {confirmClearKey === exercise ? (
                        <button
                          type="button"
                          onClick={() => {
                            flushStopwatchIfRunning();
                            clearStrengthExerciseForDate(
                              selectedDate,
                              exercise,
                            );
                            setTotalDraftState(null);
                            setConfirmClearKey(null);
                          }}
                          className="min-h-[36px] rounded-lg bg-warning-bg px-2.5 text-xs font-semibold text-warning-fg"
                        >
                          기록 삭제 확인
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmClearKey(exercise)}
                          className="min-h-[36px] rounded-lg px-2 text-xs text-muted hover:text-foreground"
                        >
                          기록 비우기
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-muted">
                          세트 내역 (탭해서 수정)
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              removeStrengthSet(selectedDate, exercise);
                              setEditingSetId(null);
                            }}
                            className="min-h-[36px] rounded-lg border border-border px-2.5 text-xs font-medium text-foreground active:bg-surface-muted"
                          >
                            마지막 취소
                          </button>
                          {confirmClearKey === exercise ? (
                            <button
                              type="button"
                              onClick={() => {
                                flushStopwatchIfRunning();
                                clearStrengthExerciseForDate(
                                  selectedDate,
                                  exercise,
                                );
                                setConfirmClearKey(null);
                                setEditingSetId(null);
                              }}
                              className="min-h-[36px] rounded-lg bg-warning-bg px-2.5 text-xs font-semibold text-warning-fg"
                            >
                              전체 삭제 확인
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmClearKey(exercise)}
                              className="min-h-[36px] rounded-lg px-2 text-xs text-muted hover:text-foreground"
                            >
                              비우기
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {daySummary.sets.map((s) => {
                          const active = editingSetId === s.id;
                          return (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => {
                                if (active) {
                                  setEditingSetId(null);
                                } else {
                                  setEditingSetId(s.id);
                                  setEditingSetRepsInput(String(s.reps));
                                }
                              }}
                              className={`min-h-[40px] rounded-xl border px-3 text-xs font-medium transition-colors ${
                                active
                                  ? "border-accent bg-surface-muted text-foreground"
                                  : "border-border bg-background text-foreground active:bg-surface-muted"
                              }`}
                            >
                              <span className="text-muted">
                                {s.entryKind === "total"
                                  ? "총합"
                                  : `${s.setNo}세트`}
                              </span>{" "}
                              <span className="font-mono font-semibold tabular-nums">
                                {s.reps}개
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {editingSet && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-muted/70 p-2.5">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-medium text-muted">
                              {editingSet.entryKind === "total"
                                ? "총합 수정"
                                : `${editingSet.setNo}세트 수정`}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const next = Math.max(1, editingSet.reps - 1);
                                updateStrengthSetReps(
                                  selectedDate,
                                  exercise,
                                  editingSet.id,
                                  next,
                                );
                                setEditingSetRepsInput(String(next));
                              }}
                              className="h-9 w-9 rounded-lg border border-border bg-surface font-mono text-sm font-semibold"
                            >
                              −
                            </button>
                            <input
                              type="number"
                              inputMode="numeric"
                              min={1}
                              max={5000}
                              value={editingSetRepsInput}
                              onChange={(e) => {
                                setEditingSetRepsInput(e.target.value);
                                const v = Number(e.target.value);
                                if (Number.isFinite(v) && v >= 1) {
                                  updateStrengthSetReps(
                                    selectedDate,
                                    exercise,
                                    editingSet.id,
                                    v,
                                  );
                                }
                              }}
                              className="h-9 w-16 rounded-lg border border-border bg-surface px-2 text-center font-mono text-xs font-semibold tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const next = editingSet.reps + 1;
                                updateStrengthSetReps(
                                  selectedDate,
                                  exercise,
                                  editingSet.id,
                                  next,
                                );
                                setEditingSetRepsInput(String(next));
                              }}
                              className="h-9 w-9 rounded-lg border border-border bg-surface font-mono text-sm font-semibold"
                            >
                              +
                            </button>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                removeStrengthSet(
                                  selectedDate,
                                  exercise,
                                  editingSet.id,
                                );
                                setEditingSetId(null);
                              }}
                              className="h-9 rounded-lg bg-warning-bg px-2.5 text-xs font-medium text-warning-fg"
                            >
                              삭제
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingSetId(null)}
                              className="h-9 rounded-lg border border-border bg-surface px-2.5 text-xs font-medium text-foreground"
                            >
                              닫기
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </section>
          );
        })()
      ) : (
        /* Running Focused Recording Panel */
        (() => {
          const runDay = summarizeRunDay(selectedDate, store.runningLogs);
          return (
            <section className="mt-4 space-y-4 rounded-2xl border border-border bg-surface p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-semibold">달리기</h2>
                    {runDelta.isNewDistanceBest && (
                      <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground">
                        최장 거리
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex items-baseline gap-1.5">
                    <span className="font-mono text-4xl font-semibold tabular-nums tracking-tight">
                      {runDay.totalDistanceKm}
                    </span>
                    <span className="text-base font-medium text-muted">km</span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted">
                    {runDay.totalDistanceKm > 0
                      ? runDay.totalDurationSec > 0 &&
                        runDay.avgPaceSecKm !== null
                        ? `${formatDuration(runDay.totalDurationSec)} · 평균 ${formatPace(
                            runDay.avgPaceSecKm,
                          )}`
                        : `${runDay.runCount}회 기록됨`
                      : "거리만 바로 남기거나 시간까지 함께 기록해요"}
                  </p>
                </div>

                <div className="rounded-xl bg-surface-muted/80 px-3 py-2 text-right">
                  {runDelta.distanceDeltaKm !== null &&
                  runDelta.previousDate ? (
                    <>
                      <p className="text-[11px] text-muted">
                        직전 {formatShortMonthDay(runDelta.previousDate)} (
                        {runDelta.previousDistanceKm}km)
                      </p>
                      <p
                        className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
                          runDelta.distanceDeltaKm > 0
                            ? "text-accent"
                            : "text-foreground"
                        }`}
                      >
                        {runDelta.distanceDeltaKm > 0
                          ? `+${runDelta.distanceDeltaKm}km`
                          : runDelta.distanceDeltaKm < 0
                            ? `${runDelta.distanceDeltaKm}km`
                            : "거리 동일"}
                      </p>
                      {runDelta.paceDeltaSecKm !== null && (
                        <p className="font-mono text-[11px] tabular-nums text-muted">
                          {formatPaceDelta(runDelta.paceDeltaSecKm)}
                        </p>
                      )}
                    </>
                  ) : runDelta.previousDate &&
                    runDelta.previousDistanceKm !== null ? (
                    <>
                      <p className="text-[11px] text-muted">
                        직전 {formatShortMonthDay(runDelta.previousDate)}
                      </p>
                      <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                        {runDelta.previousDistanceKm}km
                      </p>
                    </>
                  ) : (
                    <p className="text-xs text-muted">첫 기록 준비</p>
                  )}
                </div>
              </div>

              {/* Quick distance presets + form */}
              <form onSubmit={handleSubmitRun} className="space-y-3">
                <div className="grid grid-cols-4 gap-2">
                  {ACTIVITY_META.run.quickDistancesKm.map((km) => (
                    <button
                      key={km}
                      type="button"
                      onClick={() => setRunDistanceInput(String(km))}
                      className={`min-h-[42px] rounded-xl border font-mono text-xs font-semibold tabular-nums transition-colors ${
                        Number(runDistanceInput) === km
                          ? "border-accent bg-surface-muted text-foreground"
                          : "border-border bg-background text-foreground active:bg-surface-muted"
                      }`}
                    >
                      {km}km
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-muted">
                      거리 (km)
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0.1"
                      max="100"
                      placeholder="5.0"
                      value={runDistanceInput}
                      onChange={(e) => setRunDistanceInput(e.target.value)}
                      className="min-h-[46px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm tabular-nums focus:border-accent focus:outline-none"
                    />
                  </label>

                  <div className="space-y-1">
                    <span className="block text-xs font-medium text-muted">
                      시간 (선택 · 분 : 초)
                    </span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        max="600"
                        placeholder="분"
                        value={runMinInput}
                        onChange={(e) => setRunMinInput(e.target.value)}
                        className="min-h-[46px] w-full rounded-xl border border-border bg-background px-2.5 text-center font-mono text-sm tabular-nums focus:border-accent focus:outline-none"
                      />
                      <span className="font-mono text-sm text-muted">:</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        max="59"
                        placeholder="초"
                        value={runSecInput}
                        onChange={(e) => setRunSecInput(e.target.value)}
                        className="min-h-[46px] w-full rounded-xl border border-border bg-background px-2.5 text-center font-mono text-sm tabular-nums focus:border-accent focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono tabular-nums text-muted">
                    {previewPace !== null
                      ? `예상 페이스 ${formatPace(previewPace)}`
                      : Number.isFinite(previewKm) && previewKm > 0
                        ? "시간 없이 거리만 저장할 수 있어요"
                        : "거리를 입력해 주세요 (시간은 선택)"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setRunNotesOpen((prev) => !prev)}
                    className="min-h-[32px] text-xs font-medium text-muted underline underline-offset-4"
                  >
                    {runNotesOpen ? "메모 닫기" : "+ 메모"}
                  </button>
                </div>

                {runNotesOpen && (
                  <input
                    type="text"
                    maxLength={120}
                    placeholder="한 줄 메모 (선택)"
                    value={runNotesInput}
                    onChange={(e) => setRunNotesInput(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-xs focus:border-accent focus:outline-none"
                  />
                )}

                {runFormError && (
                  <p className="text-xs text-warning-fg">{runFormError}</p>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="min-h-[48px] flex-1 rounded-xl bg-accent text-sm font-semibold text-accent-foreground active:opacity-85"
                  >
                    {editingRunId ? "수정 저장" : "달리기 기록 추가"}
                  </button>
                  {editingRunId && (
                    <button
                      type="button"
                      onClick={resetRunForm}
                      className="min-h-[48px] rounded-xl border border-border px-4 text-xs font-medium text-muted"
                    >
                      취소
                    </button>
                  )}
                </div>
              </form>

              {/* Optional live running stopwatch */}
              <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface-muted/40 px-3 py-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-muted">
                    러닝 타이머
                  </span>
                  <span className="font-mono text-sm font-semibold tabular-nums">
                    {formatDuration(runWatchSec)}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {!runWatchRunning ? (
                    <button
                      type="button"
                      onClick={() => setRunWatchRunning(true)}
                      className="min-h-[36px] rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-foreground active:bg-surface-muted"
                    >
                      {runWatchSec > 0 ? "이어서" : "타이머"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleApplyRunStopwatch}
                      className="min-h-[36px] rounded-lg bg-warning-bg px-3 text-xs font-semibold text-warning-fg"
                    >
                      정지 · 시간 반영
                    </button>
                  )}
                  {runWatchSec > 0 && !runWatchRunning && (
                    <button
                      type="button"
                      onClick={() => setRunWatchSec(0)}
                      className="min-h-[36px] rounded-lg px-2 text-xs text-muted"
                    >
                      초기화
                    </button>
                  )}
                </div>
              </div>

              {/* Logged runs on this date */}
              {runDay.runs.length > 0 && (
                <div className="space-y-2 border-t border-border pt-3">
                  <span className="text-xs font-medium text-muted">
                    달리기 내역 ({runDay.runs.length}회)
                  </span>
                  <div className="space-y-2">
                    {runDay.runs.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="font-mono text-sm font-semibold tabular-nums">
                            {r.distanceKm}km
                            {r.durationSec > 0
                              ? ` · ${formatDuration(r.durationSec)}${
                                  r.paceSecKm !== null
                                    ? ` · ${formatPace(r.paceSecKm)}`
                                    : ""
                                }`
                              : ""}
                          </p>
                          {r.notes && (
                            <p className="mt-0.5 truncate text-xs text-muted">
                              {r.notes}
                            </p>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEditRun(r)}
                            className="min-h-[36px] rounded-lg border border-border bg-surface px-2.5 text-xs font-medium text-foreground"
                          >
                            수정
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              deleteRunningLogEntry(r.id);
                              if (editingRunId === r.id) resetRunForm();
                            }}
                            className="min-h-[36px] rounded-lg bg-warning-bg px-2.5 text-xs font-medium text-warning-fg"
                          >
                            삭제
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          );
        })()
      )}

      <RestTimerBar
        timer={restTimer}
        onSelectPreset={(seconds) =>
          startRestCountdown(
            seconds,
            restTimer?.label ?? `${ACTIVITY_META[selectedActivity].label} 휴식`,
          )
        }
        onDismiss={() => setRestTimer(null)}
      />
    </div>
  );
}
