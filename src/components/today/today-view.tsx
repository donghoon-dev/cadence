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
  formatClockTime,
  formatDuration,
  formatDurationCompact,
  formatKoreanDateHeader,
  formatPace,
  formatPaceDelta,
  formatShortMonthDay,
  isoDateSchema,
  pickInitialActivityForDate,
  summarizeRunDay,
  summarizeStrengthDay,
  toIsoDate,
} from "@/domain";
import { useWakeLock } from "@/hooks/use-wake-lock";
import {
  addRunningLogEntry,
  appendStrengthSet,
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

const SHORT_ACTIVITY_LABELS: Record<ActivityKey, string> = {
  pushup: "팔굽",
  squat: "스쿼트",
  pullup: "풀업",
  run: "달리기",
};

type StrengthInputMode = "set" | "total";
type OptionalTool = "stopwatch" | "rest" | "runTime" | "runMemo" | null;

interface ActiveStopwatch {
  date: string;
  exercise: StrengthKey;
  bonusSec: number;
}

function hapticTap(ms = 8): void {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(ms);
    } catch {
      // Ignore unsupported haptic calls.
    }
  }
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

  const activeActivityIndex = Math.max(
    0,
    ACTIVITY_KEYS.indexOf(selectedActivity),
  );

  // Collapsible week strip + date jumper
  const [weekDrawerOpen, setWeekDrawerOpen] = useState(false);

  // Single collapsible utility drawer above thumb composer
  const [openTool, setOpenTool] = useState<OptionalTool>(null);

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

  // Manual duration inputs inside stopwatch drawer
  const [durationMinInput, setDurationMinInput] = useState("");
  const [durationSecInput, setDurationSecInput] = useState("");

  // Running form & optional run stopwatch states
  const [editingRunId, setEditingRunId] = useState<string | null>(null);
  const [runDistanceInput, setRunDistanceInput] = useState("");
  const [runMinInput, setRunMinInput] = useState("");
  const [runSecInput, setRunSecInput] = useState("");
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

  // Persist running stopwatch progress without pausing it when logging a set
  function checkpointStopwatchFor(date: string, exercise: StrengthKey) {
    if (
      !stopwatch ||
      stopwatch.date !== date ||
      stopwatch.exercise !== exercise ||
      stopwatch.bonusSec <= 0
    ) {
      return;
    }
    const existing =
      store.durations.find((d) => d.date === date && d.exercise === exercise)
        ?.durationSec ?? 0;
    saveExerciseDuration(date, exercise, existing + stopwatch.bonusSec);
    setStopwatch({ date, exercise, bonusSec: 0 });
  }

  function handleSelectDate(nextDate: string) {
    if (!isoDateSchema.safeParse(nextDate).success) return;
    flushStopwatchIfRunning();
    setOverrideDate({ baseQuery: validQueryDate, date: nextDate });
    setWeekDrawerOpen(false);
    setOpenTool(null);
    setSetDraftInput("");
    setTotalDraftState(null);
    setEditingSetId(null);
    setEditingRunId(null);
    setRunFormError(null);
  }

  function handleSelectActivity(key: ActivityKey) {
    hapticTap(6);
    if (key !== selectedActivity) {
      flushStopwatchIfRunning();
      setOpenTool(null);
      setSetDraftInput("");
      setTotalDraftState(null);
      setEditingSetId(null);
      setEditingRunId(null);
      setRunFormError(null);
    }
    setManualActivity({ forDate: selectedDate, key });
  }

  function toggleAutoRest() {
    hapticTap(6);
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
    hapticTap(10);
    setRestTimer((prev) => ({
      key: (prev?.key ?? 0) + 1,
      durationSec: seconds,
      label,
    }));
    setOpenTool(null);
  }

  function commitSetReps(exercise: StrengthKey, reps: number) {
    if (!Number.isFinite(reps) || reps < 1) return;
    hapticTap(14);
    checkpointStopwatchFor(selectedDate, exercise);
    appendStrengthSet(selectedDate, exercise, Math.round(reps));
    setSetDraftInput("");
    setEditingSetId(null);
    if (autoRestEnabled) {
      const meta = ACTIVITY_META[exercise];
      startRestCountdown(meta.defaultRestSec, `${meta.label} 휴식`);
    }
  }

  function adjustSetDraft(delta: number) {
    hapticTap(6);
    const current = Math.max(0, Math.round(Number(setDraftInput) || 0));
    const next = Math.max(0, Math.min(5000, current + delta));
    setSetDraftInput(next > 0 ? String(next) : "");
  }

  function adjustTotalDraft(
    contextKey: string,
    currentVal: number,
    delta: number,
  ) {
    hapticTap(6);
    const next = Math.max(0, Math.min(5000, currentVal + delta));
    setTotalDraftState({
      contextKey,
      value: next > 0 ? String(next) : "",
    });
  }

  function toggleStrengthStopwatch(exercise: StrengthKey) {
    hapticTap(10);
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

  function addQuickMinutes(exercise: StrengthKey, minutes: number) {
    hapticTap(6);
    const existing =
      store.durations.find(
        (d) => d.date === selectedDate && d.exercise === exercise,
      )?.durationSec ?? 0;
    const isRunningHere =
      stopwatch !== null &&
      stopwatch.date === selectedDate &&
      stopwatch.exercise === exercise;
    const nextTotal =
      existing + (isRunningHere ? stopwatch.bonusSec : 0) + minutes * 60;
    saveExerciseDuration(selectedDate, exercise, nextTotal);
    if (isRunningHere) {
      setStopwatch({ date: selectedDate, exercise, bonusSec: 0 });
    }
    const mins = Math.floor(nextTotal / 60);
    const secs = nextTotal % 60;
    setDurationMinInput(mins > 0 ? String(mins) : "");
    setDurationSecInput(secs > 0 ? String(secs) : "");
  }

  function handleSaveManualDuration(exercise: StrengthKey) {
    hapticTap(10);
    flushStopwatchIfRunning();
    const mins = Math.max(0, Number(durationMinInput || "0"));
    const secs = Math.max(0, Number(durationSecInput || "0"));
    if (!Number.isFinite(mins) || !Number.isFinite(secs)) return;
    const total = Math.round(mins * 60 + secs);
    saveExerciseDuration(selectedDate, exercise, total);
    setOpenTool(null);
  }

  function openStopwatchDrawer(currentSec: number) {
    hapticTap(6);
    if (openTool === "stopwatch") {
      setOpenTool(null);
      return;
    }
    const mins = Math.floor(currentSec / 60);
    const secs = currentSec % 60;
    setDurationMinInput(mins > 0 ? String(mins) : "");
    setDurationSecInput(secs > 0 ? String(secs) : "");
    setOpenTool("stopwatch");
  }

  function startEditRun(run: RunningLog) {
    hapticTap(6);
    if (editingRunId === run.id) {
      resetRunForm();
      return;
    }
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
    setRunFormError(null);
    if (run.durationSec > 0) {
      setOpenTool("runTime");
    } else if (run.notes) {
      setOpenTool("runMemo");
    }
  }

  function resetRunForm() {
    setEditingRunId(null);
    setRunDistanceInput("");
    setRunMinInput("");
    setRunSecInput("");
    setRunNotesInput("");
    setRunFormError(null);
  }

  function handleApplyRunStopwatch() {
    hapticTap(10);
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

    hapticTap(14);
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
    setOpenTool(null);
    resetRunForm();
  }

  const weekStrip = computeWeekStrip(
    selectedDate,
    todayIso,
    store.sets,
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

  function hasLoggedToday(key: ActivityKey): boolean {
    if (key === "run") return runDelta.todayDistanceKm > 0;
    return strengthDeltas[key].todayReps > 0;
  }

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
    <div className="mx-auto flex h-[calc(100dvh-55px-env(safe-area-inset-bottom))] min-h-[580px] max-w-md flex-col px-5 pt-2 pb-3">
      {/* Compact Date Header + Sliding iOS Segmented Control */}
      <header className="shrink-0 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label="이전 날짜"
            onClick={() => handleSelectDate(addCalendarDays(selectedDate, -1))}
            className="pressable flex h-10 w-10 items-center justify-center rounded-full text-lg text-muted hover:text-foreground active:bg-surface-muted"
          >
            ‹
          </button>

          <button
            type="button"
            onClick={() => setWeekDrawerOpen((prev) => !prev)}
            className="pressable flex min-h-[38px] items-center gap-1 rounded-full px-3 text-[13px] font-semibold tracking-tight text-foreground active:bg-surface-muted"
          >
            <span>{formatKoreanDateHeader(selectedDate)}</span>
            <span
              className={`text-[10px] text-muted transition-transform duration-200 ${
                weekDrawerOpen ? "rotate-180" : ""
              }`}
              aria-hidden="true"
            >
              ▾
            </span>
          </button>

          {selectedDate !== todayIso ? (
            <button
              type="button"
              onClick={() => handleSelectDate(todayIso)}
              className="pressable min-h-[38px] px-2 text-[13px] font-semibold text-accent"
            >
              오늘
            </button>
          ) : (
            <button
              type="button"
              aria-label="다음 날짜"
              onClick={() => handleSelectDate(addCalendarDays(selectedDate, 1))}
              className="pressable flex h-10 w-10 items-center justify-center rounded-full text-lg text-muted hover:text-foreground active:bg-surface-muted"
            >
              ›
            </button>
          )}
        </div>

        {weekDrawerOpen && (
          <div className="animate-sheet-in space-y-2 border-t border-hairline pt-2.5 pb-1">
            <div className="grid grid-cols-7 gap-1">
              {weekStrip.map((day) => (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => handleSelectDate(day.date)}
                  className={`pressable flex min-h-[44px] flex-col items-center justify-center rounded-xl text-xs transition-colors ${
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

            <div className="flex items-center justify-between px-1 text-xs text-muted">
              <span>지난 날짜도 바로 기록할 수 있어요</span>
              <label className="relative cursor-pointer font-medium text-foreground underline underline-offset-4">
                달력 선택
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
            </div>
          </div>
        )}

        {/* Sliding iOS-Style Segmented Control */}
        <div
          role="tablist"
          aria-label="운동 종목 선택"
          className="relative grid grid-cols-4 rounded-2xl bg-surface-muted/90 p-1"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/4)] rounded-[12px] bg-surface shadow-[var(--shadow-soft)] transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]"
            style={{
              transform: `translateX(${activeActivityIndex * 100}%)`,
            }}
          />
          {ACTIVITY_KEYS.map((key) => {
            const active = selectedActivity === key;
            const hasActivity = hasLoggedToday(key);
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={ACTIVITY_META[key].label}
                onClick={() => handleSelectActivity(key)}
                className={`relative z-10 flex min-h-[38px] items-center justify-center gap-1 rounded-[12px] text-[13px] transition-colors duration-200 ${
                  active
                    ? "font-semibold text-foreground"
                    : "font-medium text-muted hover:text-foreground"
                }`}
              >
                <span>{SHORT_ACTIVITY_LABELS[key]}</span>
                {hasActivity && (
                  <span
                    className={`h-1.5 w-1.5 rounded-full bg-accent transition-opacity ${
                      active ? "opacity-100" : "opacity-45"
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Stage + Bottom Thumb Dock */}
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
          const totalCanSave =
            totalDraftNum !== daySummary.totalReps || !daySummary.isTotalOnly;

          const lastNormalSet = [...daySummary.sets]
            .reverse()
            .find((s) => s.entryKind !== "total");

          // Build chronological running cumulative sums, then reverse so newest lap is at TOP
          const lapsWithCum = daySummary.sets.reduce<
            Array<{
              set: (typeof daySummary.sets)[number];
              cumulative: number;
            }>
          >((acc, s) => {
            const prevCum = acc.length > 0 ? acc[acc.length - 1].cumulative : 0;
            acc.push({ set: s, cumulative: prevCum + s.reps });
            return acc;
          }, []);
          const lapsNewestFirst = [...lapsWithCum].reverse();

          const normalSets = daySummary.sets.filter(
            (s) => s.entryKind !== "total",
          );
          const maxSingleSetReps =
            normalSets.length >= 2
              ? Math.max(...normalSets.map((s) => s.reps))
              : null;

          let deltaLine = "첫 기록";
          let deltaPositive = false;
          if (delta.repsDelta !== null && delta.previousDate) {
            if (delta.repsDelta > 0) {
              deltaLine = `직전보다 +${delta.repsDelta}개`;
              deltaPositive = true;
            } else if (delta.repsDelta < 0) {
              deltaLine = `직전보다 ${delta.repsDelta}개 · 이전 ${delta.previousReps}개`;
            } else {
              deltaLine = `직전과 동일 · ${delta.previousReps}개`;
            }
          } else if (delta.previousDate && delta.previousReps !== null) {
            deltaLine = `직전 ${formatShortMonthDay(delta.previousDate)} · ${delta.previousReps}개`;
          }

          const hasLaps = lapsNewestFirst.length > 0;

          return (
            <div
              key={`${selectedDate}-${exercise}`}
              className="animate-stage-fade flex min-h-0 flex-1 flex-col"
            >
              {/* Center Stage: Monumental Hero + Scrollable Stopwatch Lap List */}
              <div className="flex min-h-0 flex-1 flex-col">
                <section
                  className={`flex flex-col items-center justify-center text-center transition-all duration-300 ${
                    hasLaps ? "shrink-0 py-5 sm:py-6" : "flex-1 py-4"
                  }`}
                >
                  <h1 className="sr-only">{meta.label}</h1>

                  {/* Monumental Apple-style Numeral */}
                  <div
                    key={`${daySummary.totalReps}`}
                    className="animate-count-pop flex items-baseline justify-center gap-1"
                  >
                    <span
                      className={`text-[72px] leading-[0.95] font-semibold tracking-[-0.04em] tabular-nums transition-colors sm:text-[80px] ${
                        daySummary.totalReps > 0
                          ? "text-foreground"
                          : "text-foreground/22"
                      }`}
                    >
                      {daySummary.totalReps}
                    </span>
                    <span className="text-[20px] font-medium text-muted/70">
                      개
                    </span>
                  </div>

                  {/* Single Clean Typographic Delta Line */}
                  <p
                    className={`mt-2.5 text-[13px] tracking-[-0.01em] tabular-nums ${
                      deltaPositive || delta.isNewDailyBest
                        ? "font-semibold text-accent"
                        : "font-medium text-muted"
                    }`}
                  >
                    {deltaPositive && delta.isNewDailyBest
                      ? `${deltaLine} · 최고 기록`
                      : delta.isNewDailyBest && daySummary.totalReps > 0
                        ? `${deltaLine} · 최고 기록`
                        : deltaLine}
                  </p>

                  {/* Single Live Stopwatch Indicator (only when actively running) */}
                  {isWatchActive && (
                    <button
                      type="button"
                      onClick={() => toggleStrengthStopwatch(exercise)}
                      className="pressable mt-2.5 inline-flex min-h-[30px] items-center gap-1.5 text-xs font-semibold text-warning-fg"
                    >
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
                      <span className="font-mono tabular-nums">
                        {formatDuration(effectiveDurationSec)}
                      </span>
                      <span className="font-medium opacity-75">일시정지</span>
                      {wakeLocked && (
                        <span className="sr-only">화면 유지 중</span>
                      )}
                    </button>
                  )}
                </section>

                {/* Apple Stopwatch-Style Scrollable Lap List (Newest at TOP) */}
                {hasLaps && (
                  <section
                    aria-label="세트 기록 목록"
                    className="lap-fade-mask no-scrollbar min-h-0 flex-1 overflow-y-auto border-t border-hairline pb-4"
                  >
                    <ul className="divide-y divide-hairline">
                      {lapsNewestFirst.map(({ set: s, cumulative }, idx) => {
                        const isEditing = editingSetId === s.id;
                        const isTotalRow = s.entryKind === "total";
                        const isBestLap =
                          !isTotalRow &&
                          maxSingleSetReps !== null &&
                          s.reps === maxSingleSetReps;
                        const rowLabel = isTotalRow
                          ? daySummary.sets.length > 1
                            ? "이전 총합"
                            : "총합"
                          : `세트 ${s.setNo}`;
                        const clockTime = !isTotalRow
                          ? formatClockTime(s.createdAt)
                          : null;

                        return (
                          <li key={s.id} className="animate-lap-in">
                            <button
                              type="button"
                              onClick={() => {
                                hapticTap(6);
                                if (isEditing) {
                                  setEditingSetId(null);
                                } else {
                                  setEditingSetId(s.id);
                                  setEditingSetRepsInput(String(s.reps));
                                }
                              }}
                              className={`flex min-h-[44px] w-full items-center gap-2 px-0.5 text-left transition-colors ${
                                isEditing
                                  ? "text-foreground"
                                  : "active:bg-surface-muted/40"
                              }`}
                            >
                              <div className="flex shrink-0 items-baseline gap-2.5">
                                <span
                                  className={`w-[50px] text-[13px] font-medium tabular-nums ${
                                    isBestLap
                                      ? "text-accent"
                                      : isTotalRow
                                        ? "text-muted"
                                        : idx === 0
                                          ? "text-foreground/90"
                                          : "text-foreground/65"
                                  }`}
                                >
                                  {rowLabel}
                                </span>
                                {clockTime && (
                                  <span className="text-[12px] tabular-nums text-muted/65">
                                    {clockTime}
                                  </span>
                                )}
                              </div>

                              <div className="ml-auto flex shrink-0 items-baseline gap-3 tabular-nums">
                                {lapsNewestFirst.length > 1 && (
                                  <span className="text-[11px] text-muted/60">
                                    누적 {cumulative}
                                  </span>
                                )}
                                <span
                                  className={`min-w-[48px] text-right text-[16px] font-semibold tracking-tight ${
                                    isBestLap
                                      ? "text-accent"
                                      : idx === 0
                                        ? "text-foreground"
                                        : "text-foreground/85"
                                  }`}
                                >
                                  {s.reps}
                                  <span className="ml-0.5 text-[12px] font-normal text-muted">
                                    개
                                  </span>
                                </span>
                              </div>
                            </button>

                            {isEditing && (
                              <div className="animate-sheet-in mb-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-surface px-3 py-2 ring-1 ring-border">
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    aria-label="1개 줄이기"
                                    onClick={() => {
                                      hapticTap(6);
                                      const next = Math.max(1, s.reps - 1);
                                      updateStrengthSetReps(
                                        selectedDate,
                                        exercise,
                                        s.id,
                                        next,
                                      );
                                      setEditingSetRepsInput(String(next));
                                    }}
                                    className="pressable flex h-9 w-9 items-center justify-center rounded-xl bg-surface-muted/80 text-sm font-semibold"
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
                                          s.id,
                                          v,
                                        );
                                      }
                                    }}
                                    className="h-9 w-16 rounded-xl bg-background px-2 text-center text-sm font-semibold tabular-nums ring-1 ring-border focus:ring-accent focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    aria-label="1개 늘리기"
                                    onClick={() => {
                                      hapticTap(6);
                                      const next = s.reps + 1;
                                      updateStrengthSetReps(
                                        selectedDate,
                                        exercise,
                                        s.id,
                                        next,
                                      );
                                      setEditingSetRepsInput(String(next));
                                    }}
                                    className="pressable flex h-9 w-9 items-center justify-center rounded-xl bg-surface-muted/80 text-sm font-semibold"
                                  >
                                    +
                                  </button>
                                </div>

                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      hapticTap(10);
                                      removeStrengthSet(
                                        selectedDate,
                                        exercise,
                                        s.id,
                                      );
                                      setEditingSetId(null);
                                    }}
                                    className="pressable h-9 rounded-xl bg-warning-bg px-3 text-xs font-medium text-warning-fg"
                                  >
                                    삭제
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingSetId(null)}
                                    className="pressable h-9 px-2 text-xs font-semibold text-accent"
                                  >
                                    완료
                                  </button>
                                </div>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}
              </div>

              {/* Bottom Thumb Dock */}
              <div className="shrink-0 space-y-2 pt-2">
                {/* Collapsible Stopwatch / Rest Timer Drawer */}
                {openTool === "stopwatch" && (
                  <section className="animate-sheet-in space-y-3 rounded-[22px] bg-surface p-3.5 ring-1 ring-border">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-medium text-muted">
                          운동 스톱워치
                        </p>
                        <p className="text-2xl font-semibold tracking-tight tabular-nums">
                          {formatDuration(effectiveDurationSec)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => toggleStrengthStopwatch(exercise)}
                          className={`pressable min-h-[38px] rounded-full px-4 text-xs font-semibold ${
                            isWatchActive
                              ? "bg-warning-bg text-warning-fg"
                              : "bg-accent text-accent-foreground"
                          }`}
                        >
                          {isWatchActive
                            ? "일시정지"
                            : effectiveDurationSec > 0
                              ? "이어 재기"
                              : "시작"}
                        </button>
                        {effectiveDurationSec > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              hapticTap(8);
                              flushStopwatchIfRunning();
                              saveExerciseDuration(selectedDate, exercise, 0);
                              setDurationMinInput("");
                              setDurationSecInput("");
                            }}
                            className="pressable min-h-[38px] px-2.5 text-xs font-medium text-muted"
                          >
                            지움
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2 border-t border-hairline pt-2.5">
                      <div className="grid grid-cols-4 gap-1.5">
                        {QUICK_DURATION_MINUTES.map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => addQuickMinutes(exercise, m)}
                            className="pressable min-h-[36px] rounded-xl bg-surface-muted/75 text-xs font-semibold tabular-nums text-foreground"
                          >
                            +{m}분
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={300}
                          placeholder="분"
                          value={durationMinInput}
                          onChange={(e) => setDurationMinInput(e.target.value)}
                          className="h-9 w-16 rounded-xl bg-background px-2 text-center text-xs font-medium tabular-nums ring-1 ring-border focus:ring-accent focus:outline-none"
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
                          className="h-9 w-16 rounded-xl bg-background px-2 text-center text-xs font-medium tabular-nums ring-1 ring-border focus:ring-accent focus:outline-none"
                        />
                        <span className="text-xs text-muted">초</span>
                        <button
                          type="button"
                          onClick={() => handleSaveManualDuration(exercise)}
                          className="pressable ml-auto h-9 rounded-full bg-accent px-4 text-xs font-semibold text-accent-foreground"
                        >
                          적용
                        </button>
                      </div>
                    </div>
                  </section>
                )}

                {openTool === "rest" && (
                  <section className="animate-sheet-in space-y-2.5 rounded-[22px] bg-surface p-3.5 ring-1 ring-border">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">휴식 타이머</span>
                      <button
                        type="button"
                        onClick={toggleAutoRest}
                        className={`pressable min-h-[30px] rounded-full px-3 text-xs font-medium transition-colors ${
                          autoRestEnabled
                            ? "bg-accent text-accent-foreground"
                            : "bg-surface-muted/80 text-muted"
                        }`}
                      >
                        세트 후 자동 {autoRestEnabled ? "켜짐" : "꺼짐"}
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {[60, 90, 120].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() =>
                            startRestCountdown(sec, `${meta.label} 휴식`)
                          }
                          className="pressable min-h-[40px] rounded-xl bg-surface-muted/75 text-xs font-semibold tabular-nums text-foreground"
                        >
                          {formatDuration(sec)}
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {activeMode === "total" &&
                  daySummary.sets.length > 0 &&
                  !daySummary.isTotalOnly && (
                    <p className="text-center text-[11px] text-muted">
                      저장하면 오늘 세트 내역을 총합으로 정리해요
                    </p>
                  )}

                {/* Unified Sculptural Composer Dock */}
                <div className="space-y-2 rounded-[24px] bg-surface p-2.5 ring-1 ring-border">
                  {activeMode === "set" ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const repsToCommit =
                          setDraftNum > 0
                            ? setDraftNum
                            : (lastNormalSet?.reps ?? 0);
                        if (repsToCommit > 0) {
                          commitSetReps(exercise, repsToCommit);
                        }
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <button
                        type="button"
                        aria-label="1개 줄이기"
                        disabled={setDraftNum <= 0}
                        onClick={() => adjustSetDraft(-1)}
                        className="pressable flex h-11 w-10 shrink-0 items-center justify-center rounded-[14px] bg-surface-muted/75 text-base font-medium text-foreground disabled:opacity-30"
                      >
                        −
                      </button>

                      <div className="flex h-11 flex-1 items-center gap-1 px-1.5">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={5000}
                          placeholder={
                            lastNormalSet ? String(lastNormalSet.reps) : "0"
                          }
                          aria-label="이번 세트 개수"
                          value={setDraftInput}
                          onChange={(e) => setSetDraftInput(e.target.value)}
                          className="w-full bg-transparent text-center text-[22px] font-semibold tabular-nums placeholder:text-muted/35 focus:outline-none"
                        />
                        {setDraftNum > 0 && (
                          <button
                            type="button"
                            aria-label="입력 지우기"
                            onClick={() => setSetDraftInput("")}
                            className="pressable flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm text-muted/75 hover:text-foreground"
                          >
                            ×
                          </button>
                        )}
                      </div>

                      <button
                        type="submit"
                        disabled={setDraftNum <= 0 && !lastNormalSet}
                        className="pressable h-11 min-w-[96px] shrink-0 rounded-[16px] bg-accent px-4 text-[14px] font-semibold tracking-tight tabular-nums text-accent-foreground disabled:bg-surface-muted disabled:text-muted"
                      >
                        {setDraftNum > 0
                          ? `+${setDraftNum} 기록`
                          : lastNormalSet
                            ? `+${lastNormalSet.reps} 기록`
                            : "기록"}
                      </button>
                    </form>
                  ) : (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        hapticTap(14);
                        checkpointStopwatchFor(selectedDate, exercise);
                        setStrengthDailyTotal(
                          selectedDate,
                          exercise,
                          totalDraftNum,
                        );
                        setTotalDraftState(null);
                        setEditingSetId(null);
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
                        className="pressable flex h-11 w-10 shrink-0 items-center justify-center rounded-[14px] bg-surface-muted/75 text-base font-medium text-foreground disabled:opacity-30"
                      >
                        −
                      </button>

                      <div className="flex h-11 flex-1 items-center gap-1 px-1.5">
                        <span className="shrink-0 text-[11px] font-medium text-muted">
                          총합
                        </span>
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
                          className="w-full bg-transparent text-center text-[22px] font-semibold tabular-nums placeholder:text-muted/35 focus:outline-none"
                        />
                        {totalDraftNum > 0 && (
                          <button
                            type="button"
                            aria-label="입력 지우기"
                            onClick={() =>
                              setTotalDraftState({ contextKey, value: "" })
                            }
                            className="pressable flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm text-muted/75 hover:text-foreground"
                          >
                            ×
                          </button>
                        )}
                      </div>

                      <button
                        type="submit"
                        disabled={!totalCanSave}
                        className="pressable h-11 min-w-[88px] shrink-0 rounded-[16px] bg-accent px-4 text-[14px] font-semibold tracking-tight text-accent-foreground disabled:bg-surface-muted disabled:text-muted"
                      >
                        저장
                      </button>
                    </form>
                  )}

                  {/* Flat Tonal Quick-Add Keys (Zero Box Clutter) */}
                  <div className="grid grid-cols-4 gap-1.5">
                    {meta.quickIncrements.map((inc) => (
                      <button
                        key={inc}
                        type="button"
                        onClick={() => {
                          if (activeMode === "set") {
                            adjustSetDraft(inc);
                          } else {
                            adjustTotalDraft(contextKey, totalDraftNum, inc);
                          }
                        }}
                        className="pressable min-h-[44px] rounded-[14px] bg-surface-muted/75 text-[15px] font-semibold tabular-nums text-foreground"
                      >
                        +{inc}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Quiet Borderless 3-Action Utility Strip */}
                <div className="flex items-center justify-between px-1.5">
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => openStopwatchDrawer(effectiveDurationSec)}
                      className={`pressable min-h-[34px] text-xs transition-colors ${
                        isWatchActive
                          ? "font-semibold text-warning-fg"
                          : openTool === "stopwatch" || effectiveDurationSec > 0
                            ? "font-semibold text-accent"
                            : "font-medium text-muted hover:text-foreground"
                      }`}
                    >
                      {!isWatchActive && effectiveDurationSec > 0
                        ? `스톱워치 · ${formatDurationCompact(effectiveDurationSec)}`
                        : "스톱워치"}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        hapticTap(6);
                        setOpenTool((prev) =>
                          prev === "rest" ? null : "rest",
                        );
                      }}
                      className={`pressable min-h-[34px] text-xs transition-colors ${
                        openTool === "rest" || autoRestEnabled
                          ? "font-semibold text-accent"
                          : "font-medium text-muted hover:text-foreground"
                      }`}
                    >
                      휴식{autoRestEnabled ? " · 자동" : ""}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      hapticTap(6);
                      const nextMode: StrengthInputMode =
                        activeMode === "set" ? "total" : "set";
                      setModeOverride({ contextKey, mode: nextMode });
                      setEditingSetId(null);
                      if (nextMode === "total") {
                        setTotalDraftState({
                          contextKey,
                          value:
                            daySummary.totalReps > 0
                              ? String(daySummary.totalReps)
                              : "",
                        });
                      } else {
                        setSetDraftInput("");
                      }
                    }}
                    className={`pressable min-h-[34px] shrink-0 text-xs transition-colors ${
                      activeMode === "total"
                        ? "font-semibold text-accent"
                        : "font-medium text-muted hover:text-foreground"
                    }`}
                  >
                    {activeMode === "set" ? "총합 입력" : "세트 입력"}
                  </button>
                </div>
              </div>
            </div>
          );
        })()
      ) : (
        /* Running Focus Canvas + Lap-Style Run List */
        (() => {
          const runDay = summarizeRunDay(selectedDate, store.runningLogs);
          const hasRuns = runDay.runs.length > 0;

          let runDeltaLine = "첫 기록";
          let runPositive = false;
          if (runDelta.distanceDeltaKm !== null && runDelta.previousDate) {
            if (runDelta.distanceDeltaKm > 0) {
              runDeltaLine = `직전보다 +${runDelta.distanceDeltaKm}km`;
              runPositive = true;
            } else if (runDelta.distanceDeltaKm < 0) {
              runDeltaLine = `직전보다 ${runDelta.distanceDeltaKm}km · 이전 ${runDelta.previousDistanceKm}km`;
            } else {
              runDeltaLine = `직전과 동일 · ${runDelta.previousDistanceKm}km`;
            }
          } else if (
            runDelta.previousDate &&
            runDelta.previousDistanceKm !== null
          ) {
            runDeltaLine = `직전 ${formatShortMonthDay(runDelta.previousDate)} · ${runDelta.previousDistanceKm}km`;
          }

          return (
            <div
              key={`${selectedDate}-run`}
              className="animate-stage-fade flex min-h-0 flex-1 flex-col"
            >
              <div className="flex min-h-0 flex-1 flex-col">
                <section
                  className={`flex flex-col items-center justify-center text-center transition-all duration-300 ${
                    hasRuns ? "shrink-0 py-5 sm:py-6" : "flex-1 py-4"
                  }`}
                >
                  <h1 className="sr-only">달리기</h1>

                  <div
                    key={`${runDay.totalDistanceKm}`}
                    className="animate-count-pop flex items-baseline justify-center gap-1"
                  >
                    <span
                      className={`text-[72px] leading-[0.95] font-semibold tracking-[-0.04em] tabular-nums transition-colors sm:text-[80px] ${
                        runDay.totalDistanceKm > 0
                          ? "text-foreground"
                          : "text-foreground/22"
                      }`}
                    >
                      {runDay.totalDistanceKm}
                    </span>
                    <span className="text-[20px] font-medium text-muted/70">
                      km
                    </span>
                  </div>

                  <p
                    className={`mt-2.5 text-[13px] tracking-[-0.01em] tabular-nums ${
                      runPositive || runDelta.isNewDistanceBest
                        ? "font-semibold text-accent"
                        : "font-medium text-muted"
                    }`}
                  >
                    {runDelta.isNewDistanceBest && runDay.totalDistanceKm > 0
                      ? `${runDeltaLine} · 최장 거리`
                      : runDeltaLine}
                    {runDelta.paceDeltaSecKm !== null
                      ? ` · ${formatPaceDelta(runDelta.paceDeltaSecKm)}`
                      : ""}
                  </p>

                  {runDay.totalDurationSec > 0 &&
                    runDay.avgPaceSecKm !== null && (
                      <p className="mt-1.5 text-xs tabular-nums text-muted">
                        {formatDuration(runDay.totalDurationSec)} · 평균{" "}
                        {formatPace(runDay.avgPaceSecKm)}
                      </p>
                    )}
                </section>

                {/* Scrollable Run Lap List (Newest at TOP) */}
                {hasRuns && (
                  <section
                    aria-label="달리기 기록 목록"
                    className="lap-fade-mask no-scrollbar min-h-0 flex-1 overflow-y-auto border-t border-hairline pb-4"
                  >
                    <ul className="divide-y divide-hairline">
                      {runDay.runs.map((run, idx) => {
                        const active = editingRunId === run.id;
                        const runNumber = runDay.runs.length - idx;
                        const clockTime = formatClockTime(run.createdAt);
                        return (
                          <li key={run.id} className="animate-lap-in">
                            <button
                              type="button"
                              onClick={() => startEditRun(run)}
                              className={`flex min-h-[44px] w-full items-center gap-2 px-0.5 text-left transition-colors ${
                                active
                                  ? "text-accent"
                                  : "active:bg-surface-muted/40"
                              }`}
                            >
                              <div className="flex min-w-0 items-baseline gap-2.5">
                                <span className="w-[50px] shrink-0 text-[13px] font-medium tabular-nums">
                                  기록 {runNumber}
                                </span>
                                {clockTime && (
                                  <span className="shrink-0 text-[12px] tabular-nums text-muted/65">
                                    {clockTime}
                                  </span>
                                )}
                                {run.notes && (
                                  <span className="truncate text-[12px] text-muted/70">
                                    {run.notes}
                                  </span>
                                )}
                              </div>

                              <div className="ml-auto flex shrink-0 items-baseline gap-2.5 tabular-nums">
                                {run.durationSec > 0 && (
                                  <span className="text-[12px] text-muted">
                                    {formatDuration(run.durationSec)}
                                    {run.paceSecKm !== null
                                      ? ` · ${formatPace(run.paceSecKm)}`
                                      : ""}
                                  </span>
                                )}
                                <span className="text-[16px] font-semibold tracking-tight">
                                  {run.distanceKm}
                                  <span className="ml-0.5 text-[12px] font-normal text-muted">
                                    km
                                  </span>
                                </span>
                              </div>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}
              </div>

              {/* Bottom Running Thumb Dock */}
              <div className="shrink-0 space-y-2 pt-2">
                {openTool === "runTime" && (
                  <section className="animate-sheet-in space-y-3 rounded-[22px] bg-surface p-3.5 ring-1 ring-border">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-medium text-muted">
                          러닝 스톱워치
                        </p>
                        <p className="text-2xl font-semibold tracking-tight tabular-nums">
                          {formatDuration(runWatchSec)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {!runWatchRunning ? (
                          <button
                            type="button"
                            onClick={() => {
                              hapticTap(10);
                              setRunWatchRunning(true);
                            }}
                            className="pressable min-h-[38px] rounded-full bg-accent px-4 text-xs font-semibold text-accent-foreground"
                          >
                            {runWatchSec > 0 ? "이어 재기" : "시작"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              hapticTap(10);
                              setRunWatchRunning(false);
                            }}
                            className="pressable min-h-[38px] rounded-full bg-warning-bg px-4 text-xs font-semibold text-warning-fg"
                          >
                            일시정지
                          </button>
                        )}
                        {runWatchSec > 0 && (
                          <>
                            <button
                              type="button"
                              onClick={handleApplyRunStopwatch}
                              className="pressable min-h-[38px] rounded-full bg-surface-muted/80 px-3 text-xs font-medium text-foreground"
                            >
                              적용
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRunWatchRunning(false);
                                setRunWatchSec(0);
                              }}
                              className="min-h-[38px] px-2 text-xs text-muted"
                            >
                              지움
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 border-t border-hairline pt-2.5">
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        max="600"
                        placeholder="분"
                        value={runMinInput}
                        onChange={(e) => setRunMinInput(e.target.value)}
                        className="h-10 flex-1 rounded-xl bg-background text-center text-xs font-medium tabular-nums ring-1 ring-border focus:ring-accent focus:outline-none"
                      />
                      <span className="text-sm text-muted">:</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        max="59"
                        placeholder="초"
                        value={runSecInput}
                        onChange={(e) => setRunSecInput(e.target.value)}
                        className="h-10 flex-1 rounded-xl bg-background text-center text-xs font-medium tabular-nums ring-1 ring-border focus:ring-accent focus:outline-none"
                      />
                      {previewPace !== null && (
                        <span className="shrink-0 text-xs font-semibold tabular-nums text-accent">
                          {formatPace(previewPace)}
                        </span>
                      )}
                    </div>
                  </section>
                )}

                {openTool === "runMemo" && (
                  <section className="animate-sheet-in">
                    <input
                      type="text"
                      maxLength={120}
                      placeholder="한 줄 메모 (선택)"
                      value={runNotesInput}
                      onChange={(e) => setRunNotesInput(e.target.value)}
                      className="h-11 w-full rounded-2xl bg-surface px-4 text-xs ring-1 ring-border focus:ring-accent focus:outline-none"
                    />
                  </section>
                )}

                <form onSubmit={handleSubmitRun} className="space-y-2">
                  {runFormError && (
                    <p className="text-center text-xs text-warning-fg">
                      {runFormError}
                    </p>
                  )}

                  {/* Unified Running Composer Dock */}
                  <div className="space-y-2 rounded-[24px] bg-surface p-2.5 ring-1 ring-border">
                    <div className="flex items-center gap-1.5">
                      <div className="flex h-11 flex-1 items-center gap-1.5 px-2.5">
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          min="0.1"
                          max="100"
                          placeholder="0.0"
                          aria-label="달리기 거리 (km)"
                          value={runDistanceInput}
                          onChange={(e) => setRunDistanceInput(e.target.value)}
                          className="w-full bg-transparent text-center text-[22px] font-semibold tabular-nums placeholder:text-muted/35 focus:outline-none"
                        />
                        <span className="shrink-0 text-xs font-medium text-muted">
                          km
                        </span>
                      </div>

                      <button
                        type="submit"
                        disabled={!Number.isFinite(previewKm) || previewKm <= 0}
                        className="pressable h-11 min-w-[88px] shrink-0 rounded-[16px] bg-accent px-4 text-[14px] font-semibold tracking-tight text-accent-foreground disabled:bg-surface-muted disabled:text-muted"
                      >
                        {editingRunId ? "수정" : "기록"}
                      </button>
                    </div>

                    <div className="grid grid-cols-4 gap-1.5">
                      {ACTIVITY_META.run.quickDistancesKm.map((km) => (
                        <button
                          key={km}
                          type="button"
                          onClick={() => {
                            hapticTap(6);
                            setRunDistanceInput(String(km));
                          }}
                          className={`pressable min-h-[44px] rounded-[14px] text-[14px] font-semibold tabular-nums transition-colors ${
                            Number(runDistanceInput) === km
                              ? "bg-accent-soft text-accent"
                              : "bg-surface-muted/75 text-foreground"
                          }`}
                        >
                          {km}km
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Quiet Borderless Utility Strip */}
                  <div className="flex items-center justify-between px-1.5">
                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        onClick={() => {
                          hapticTap(6);
                          setOpenTool((prev) =>
                            prev === "runTime" ? null : "runTime",
                          );
                        }}
                        className={`pressable min-h-[34px] text-xs transition-colors ${
                          runWatchRunning
                            ? "font-semibold text-warning-fg"
                            : openTool === "runTime" || previewSec > 0
                              ? "font-semibold text-accent"
                              : "font-medium text-muted hover:text-foreground"
                        }`}
                      >
                        {runWatchRunning
                          ? `스톱워치 · ${formatDuration(runWatchSec)}`
                          : previewSec > 0
                            ? `시간 · ${formatDuration(previewSec)}`
                            : "시간 · 스톱워치"}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          hapticTap(6);
                          setOpenTool((prev) =>
                            prev === "runMemo" ? null : "runMemo",
                          );
                        }}
                        className={`pressable min-h-[34px] text-xs transition-colors ${
                          openTool === "runMemo" ||
                          runNotesInput.trim().length > 0
                            ? "font-semibold text-accent"
                            : "font-medium text-muted hover:text-foreground"
                        }`}
                      >
                        메모
                      </button>
                    </div>

                    {editingRunId && (
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            hapticTap(10);
                            deleteRunningLogEntry(editingRunId);
                            resetRunForm();
                            setOpenTool(null);
                          }}
                          className="pressable min-h-[34px] text-xs font-semibold text-warning-fg"
                        >
                          삭제
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            resetRunForm();
                            setOpenTool(null);
                          }}
                          className="min-h-[34px] text-xs font-medium text-muted"
                        >
                          취소
                        </button>
                      </div>
                    )}
                  </div>
                </form>
              </div>
            </div>
          );
        })()
      )}

      {/* Floating Rest Countdown Bar */}
      <RestTimerBar
        timer={restTimer}
        onSelectPreset={(sec) =>
          startRestCountdown(sec, restTimer?.label ?? "휴식")
        }
        onDismiss={() => setRestTimer(null)}
      />
    </div>
  );
}
