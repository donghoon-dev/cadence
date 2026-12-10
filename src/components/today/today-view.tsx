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
  getAdaptiveLastStrengthReps,
  getRecentRunDistancesKm,
  getRecentStrengthSetValues,
  isoDateSchema,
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

type StrengthKeypadMode = "set" | "total";

interface SetStopwatchState {
  date: string;
  exercise: StrengthKey;
  elapsedSec: number;
  running: boolean;
}

function hapticTap(ms = 8): void {
  if (
    typeof navigator !== "undefined" &&
    typeof navigator.vibrate === "function"
  ) {
    try {
      navigator.vibrate(ms);
    } catch {
      // Ignore unsupported haptic calls.
    }
  }
}

function ClockIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5v4.5l2.8 1.7" />
    </svg>
  );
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

  // Spatial Level: null = Level 1 (C: 2x2 Bento Home), ActivityKey = Level 2 (A: Full-Screen Focus)
  const [focusState, setFocusState] = useState<{
    baseQueryKey: string;
    focused: ActivityKey | null;
  } | null>(null);

  const queryKey = `${validQueryDate ?? ""}:${validQueryActivity ?? ""}`;
  const focusedActivity: ActivityKey | null =
    focusState && focusState.baseQueryKey === queryKey
      ? focusState.focused
      : validQueryActivity;

  const [weekDrawerOpen, setWeekDrawerOpen] = useState(false);

  // Keypad Bottom Sheet state (Toss-style pure numeric keypad)
  const [keypadOpen, setKeypadOpen] = useState(false);
  const [keypadMode, setKeypadMode] = useState<StrengthKeypadMode>("set");
  const [keypadInput, setKeypadInput] = useState("");

  // Optional Timer / Manual Total Time utility sheet
  const [timerSheetOpen, setTimerSheetOpen] = useState(false);
  const [durationMinInput, setDurationMinInput] = useState("");
  const [durationSecInput, setDurationSecInput] = useState("");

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

  // Set-linked stopwatch: measures the active set and attaches `elapsedSec` on commit
  const [setWatch, setSetWatch] = useState<SetStopwatchState | null>(null);

  // Inline set edit state
  const [editingSetId, setEditingSetId] = useState<string | null>(null);
  const [editingSetRepsInput, setEditingSetRepsInput] = useState("");

  // Running keypad & optional run stopwatch states
  const [editingRunId, setEditingRunId] = useState<string | null>(null);
  const [runMinInput, setRunMinInput] = useState("");
  const [runSecInput, setRunSecInput] = useState("");
  const [runNotesInput, setRunNotesInput] = useState("");
  const [runFormError, setRunFormError] = useState<string | null>(null);
  const [runWatchRunning, setRunWatchRunning] = useState(false);
  const [runWatchSec, setRunWatchSec] = useState(0);

  const isAnyWatchRunning = Boolean(setWatch?.running) || runWatchRunning;
  useWakeLock(isAnyWatchRunning);

  useEffect(() => {
    if (!setWatch?.running) return;
    const id = window.setInterval(() => {
      setSetWatch((prev) =>
        prev && prev.running
          ? { ...prev, elapsedSec: prev.elapsedSec + 1 }
          : prev,
      );
    }, 1000);
    return () => window.clearInterval(id);
  }, [setWatch?.running]);

  useEffect(() => {
    if (!runWatchRunning) return;
    const id = window.setInterval(() => {
      setRunWatchSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [runWatchRunning]);

  function setFocused(next: ActivityKey | null) {
    setFocusState({ baseQueryKey: queryKey, focused: next });
    setKeypadOpen(false);
    setTimerSheetOpen(false);
    setEditingSetId(null);
    setRunFormError(null);
  }

  function handleSelectDate(nextDate: string) {
    if (!isoDateSchema.safeParse(nextDate).success) return;
    setSetWatch((prev) => (prev ? { ...prev, running: false } : null));
    setOverrideDate({ baseQuery: validQueryDate, date: nextDate });
    setWeekDrawerOpen(false);
    setKeypadOpen(false);
    setTimerSheetOpen(false);
    setEditingSetId(null);
    setEditingRunId(null);
    setRunFormError(null);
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
    setTimerSheetOpen(false);
  }

  function getActiveSetWatchSec(exercise: StrengthKey): number {
    if (
      setWatch &&
      setWatch.date === selectedDate &&
      setWatch.exercise === exercise &&
      setWatch.elapsedSec > 0
    ) {
      return setWatch.elapsedSec;
    }
    return 0;
  }

  function toggleSetStopwatch(exercise: StrengthKey) {
    hapticTap(10);
    setSetWatch((prev) => {
      if (prev && prev.date === selectedDate && prev.exercise === exercise) {
        return { ...prev, running: !prev.running };
      }
      return {
        date: selectedDate,
        exercise,
        elapsedSec: 0,
        running: true,
      };
    });
  }

  function cancelSetStopwatch() {
    hapticTap(8);
    setSetWatch(null);
  }

  function commitStrengthSet(exercise: StrengthKey, reps: number) {
    if (!Number.isFinite(reps) || reps < 1) return;
    hapticTap(14);
    const measuredSec = getActiveSetWatchSec(exercise);
    appendStrengthSet(
      selectedDate,
      exercise,
      Math.round(reps),
      measuredSec > 0 ? measuredSec : null,
    );
    if (
      setWatch &&
      setWatch.date === selectedDate &&
      setWatch.exercise === exercise
    ) {
      setSetWatch(null);
    }
    setKeypadInput("");
    setKeypadOpen(false);
    setEditingSetId(null);

    if (autoRestEnabled) {
      const meta = ACTIVITY_META[exercise];
      startRestCountdown(meta.defaultRestSec, `${meta.label} 휴식`);
    }
  }

  function commitStrengthTotal(exercise: StrengthKey, totalReps: number) {
    hapticTap(14);
    setStrengthDailyTotal(selectedDate, exercise, Math.round(totalReps));
    setSetWatch(null);
    setKeypadInput("");
    setKeypadOpen(false);
    setEditingSetId(null);
  }

  function openStrengthKeypad(
    exercise: StrengthKey,
    initialMode: StrengthKeypadMode = "set",
  ) {
    hapticTap(8);
    const summary = summarizeStrengthDay(
      selectedDate,
      exercise,
      store.sets,
      store.durations,
    );
    setKeypadMode(initialMode);
    setKeypadInput(
      initialMode === "total" && summary.totalReps > 0
        ? String(summary.totalReps)
        : "",
    );
    setKeypadOpen(true);
  }

  function openRunKeypad(existing?: RunningLog) {
    hapticTap(8);
    setRunFormError(null);
    if (existing) {
      setEditingRunId(existing.id);
      setKeypadInput(String(existing.distanceKm));
      if (existing.durationSec > 0) {
        setRunMinInput(String(Math.floor(existing.durationSec / 60)));
        setRunSecInput(String(existing.durationSec % 60).padStart(2, "0"));
      } else {
        setRunMinInput("");
        setRunSecInput("");
      }
      setRunNotesInput(existing.notes ?? "");
    } else {
      setEditingRunId(null);
      setKeypadInput("");
      setRunMinInput("");
      setRunSecInput("");
      setRunNotesInput("");
    }
    setKeypadOpen(true);
  }

  function handleTapKeypadKey(key: string, allowDecimal: boolean) {
    hapticTap(6);
    if (key === "⌫") {
      setKeypadInput((prev) => prev.slice(0, -1));
      return;
    }
    if (key === ".") {
      if (!allowDecimal) return;
      setKeypadInput((prev) => {
        if (prev.includes(".")) return prev;
        return (prev || "0") + ".";
      });
      return;
    }

    setKeypadInput((prev) => {
      const candidate = (prev + key).replace(/^0+(\d)/, "$1");
      if (allowDecimal) {
        const parts = candidate.split(".");
        if (parts[1] && parts[1].length > 2) return prev;
        const num = Number(candidate);
        if (Number.isFinite(num) && num <= 100) return candidate;
        return prev;
      }
      const num = Number(candidate);
      if (Number.isFinite(num) && num <= 5000) return candidate;
      return prev;
    });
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

  function handleCommitRun(distanceOverride?: number) {
    const km =
      distanceOverride !== undefined ? distanceOverride : Number(keypadInput);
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
    setEditingRunId(null);
    setKeypadInput("");
    setRunMinInput("");
    setRunSecInput("");
    setRunNotesInput("");
    setRunFormError(null);
    setKeypadOpen(false);
  }

  function openManualDurationSheet(currentSec: number) {
    hapticTap(8);
    if (currentSec > 0) {
      const mins = Math.floor(currentSec / 60);
      const secs = currentSec % 60;
      setDurationMinInput(mins > 0 ? String(mins) : "");
      setDurationSecInput(secs > 0 ? String(secs) : "");
    } else {
      setDurationMinInput("");
      setDurationSecInput("");
    }
    setTimerSheetOpen(true);
  }

  function handleSaveManualDuration(exercise: StrengthKey) {
    hapticTap(10);
    const mins = Math.max(0, Number(durationMinInput || "0"));
    const secs = Math.max(0, Number(durationSecInput || "0"));
    if (!Number.isFinite(mins) || !Number.isFinite(secs)) return;
    const total = Math.round(mins * 60 + secs);
    saveExerciseDuration(selectedDate, exercise, total);
    setTimerSheetOpen(false);
  }

  function addQuickManualMinutes(
    exercise: StrengthKey,
    currentSec: number,
    minutes: number,
  ) {
    hapticTap(8);
    const nextTotal = currentSec + minutes * 60;
    saveExerciseDuration(selectedDate, exercise, nextTotal);
    const mins = Math.floor(nextTotal / 60);
    const secs = nextTotal % 60;
    setDurationMinInput(mins > 0 ? String(mins) : "");
    setDurationSecInput(secs > 0 ? String(secs) : "");
  }

  const weekStrip = computeWeekStrip(
    selectedDate,
    todayIso,
    store.sets,
    store.runningLogs,
  );

  const pushupSummary = summarizeStrengthDay(
    selectedDate,
    "pushup",
    store.sets,
    store.durations,
  );
  const squatSummary = summarizeStrengthDay(
    selectedDate,
    "squat",
    store.sets,
    store.durations,
  );
  const pullupSummary = summarizeStrengthDay(
    selectedDate,
    "pullup",
    store.sets,
    store.durations,
  );
  const runSummary = summarizeRunDay(selectedDate, store.runningLogs);

  const strengthSummaries: Record<StrengthKey, typeof pushupSummary> = {
    pushup: pushupSummary,
    squat: squatSummary,
    pullup: pullupSummary,
  };

  const strengthDeltas = {
    pushup: computeStrengthDelta(
      selectedDate,
      "pushup",
      store.sets,
      store.durations,
    ),
    squat: computeStrengthDelta(
      selectedDate,
      "squat",
      store.sets,
      store.durations,
    ),
    pullup: computeStrengthDelta(
      selectedDate,
      "pullup",
      store.sets,
      store.durations,
    ),
  };
  const runDelta = computeRunDelta(selectedDate, store.runningLogs);

  const activeMovementCount =
    (pushupSummary.totalReps > 0 ? 1 : 0) +
    (squatSummary.totalReps > 0 ? 1 : 0) +
    (pullupSummary.totalReps > 0 ? 1 : 0) +
    (runSummary.totalDistanceKm > 0 ? 1 : 0);

  return (
    <div className="mx-auto flex h-[calc(100dvh-55px-env(safe-area-inset-bottom))] min-h-[560px] max-w-md flex-col px-4 pt-2.5 pb-3">
      {/* =====================================================================
          LEVEL 1 (C): 2x2 SPATIAL BENTO HOME
         ===================================================================== */}
      {focusedActivity === null ? (
        <div className="animate-stage-fade flex min-h-0 flex-1 flex-col gap-2.5">
          {/* Minimal Date & Rest-Timer Header */}
          <header className="shrink-0 space-y-2 px-1">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setWeekDrawerOpen((prev) => !prev)}
                    className="pressable flex items-center gap-1.5 text-left text-base font-semibold tracking-tight text-foreground"
                  >
                    <span>{formatKoreanDateHeader(selectedDate)}</span>
                    <span
                      aria-hidden="true"
                      className={`text-[11px] text-muted transition-transform duration-200 ${
                        weekDrawerOpen ? "rotate-180" : ""
                      }`}
                    >
                      ▾
                    </span>
                  </button>

                  {selectedDate !== todayIso && (
                    <button
                      type="button"
                      onClick={() => handleSelectDate(todayIso)}
                      className="pressable rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-accent"
                    >
                      오늘
                    </button>
                  )}
                </div>

                <p className="mt-0.5 text-xs text-muted">
                  {activeMovementCount > 0
                    ? `오늘 ${activeMovementCount}종목 기록됨 · 타일을 탭해 상세 보기`
                    : "원하는 운동 타일을 탭해 시작해요"}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setTimerSheetOpen((prev) => !prev)}
                className={`pressable flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium ring-1 ring-border transition-colors ${
                  autoRestEnabled || timerSheetOpen
                    ? "bg-accent-soft text-accent"
                    : "bg-surface text-muted"
                }`}
              >
                <ClockIcon />
                <span>휴식{autoRestEnabled ? " · 자동" : ""}</span>
              </button>
            </div>

            {weekDrawerOpen && (
              <div className="animate-sheet-in space-y-2 rounded-2xl bg-surface p-2.5 ring-1 ring-border">
                <div className="flex items-center justify-between px-1">
                  <button
                    type="button"
                    onClick={() =>
                      handleSelectDate(addCalendarDays(selectedDate, -7))
                    }
                    className="pressable px-2 py-1 text-xs font-medium text-muted hover:text-foreground"
                  >
                    ‹ 이전 주
                  </button>
                  <label className="relative cursor-pointer text-xs font-semibold text-accent">
                    달력에서 날짜 선택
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
                    onClick={() =>
                      handleSelectDate(addCalendarDays(selectedDate, 7))
                    }
                    className="pressable px-2 py-1 text-xs font-medium text-muted hover:text-foreground"
                  >
                    다음 주 ›
                  </button>
                </div>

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
                      <span className="mt-0.5 text-[10px] tabular-nums opacity-80">
                        {Number(day.date.slice(8, 10))}
                      </span>
                      <span
                        className={`mt-0.5 h-1 w-1 rounded-full ${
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
              </div>
            )}
          </header>

          {/* Edge-to-Edge 2x2 Spatial Bento Tiles */}
          <div className="grid min-h-0 flex-1 grid-cols-2 grid-rows-2 gap-2.5">
            {ACTIVITY_KEYS.map((key) => {
              if (key !== "run") {
                const meta = ACTIVITY_META[key];
                const summary = strengthSummaries[key];
                const delta = strengthDeltas[key];
                const active = summary.totalReps > 0;
                const quickReps = getAdaptiveLastStrengthReps(
                  selectedDate,
                  key,
                  store.sets,
                );
                const prevReps = delta.previousReps ?? 0;
                const scaleMax = Math.max(
                  prevReps * 1.25,
                  summary.totalReps * 1.05,
                  1,
                );
                const fillPct =
                  summary.totalReps > 0
                    ? Math.min(
                        100,
                        Math.max(
                          6,
                          Math.round((summary.totalReps / scaleMax) * 100),
                        ),
                      )
                    : 0;
                const prevMarkerPct =
                  prevReps > 0 ? Math.round((prevReps / scaleMax) * 100) : null;
                const aheadOfPrev =
                  active && delta.repsDelta !== null && delta.repsDelta > 0;

                let subtitle = "첫 기록 시작하기";
                if (active) {
                  if (delta.repsDelta !== null) {
                    if (delta.repsDelta > 0) {
                      subtitle = `직전보다 +${delta.repsDelta}개`;
                    } else if (delta.repsDelta === 0) {
                      subtitle = `직전(${prevReps}개)과 동일`;
                    } else {
                      subtitle = `직전 ${prevReps}개 (${delta.repsDelta}개)`;
                    }
                  } else {
                    subtitle = summary.isTotalOnly
                      ? "총합 기록"
                      : `${summary.setCount}세트`;
                  }
                } else if (delta.previousDate && delta.previousReps !== null) {
                  subtitle = `직전 ${formatShortMonthDay(delta.previousDate)} · ${delta.previousReps}개`;
                }

                return (
                  <div
                    key={key}
                    role="button"
                    tabIndex={0}
                    onClick={() => setFocused(key)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setFocused(key);
                      }
                    }}
                    style={
                      active
                        ? {
                            backgroundColor: "var(--tile-active-bg)",
                            color: "var(--tile-active-fg)",
                          }
                        : undefined
                    }
                    className={`pressable relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-[28px] p-4 ring-1 transition-colors ${
                      active
                        ? "ring-transparent"
                        : "bg-surface text-foreground ring-border"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        style={
                          active
                            ? { color: "var(--tile-active-muted)" }
                            : undefined
                        }
                        className={`text-xs font-semibold ${
                          active ? "" : "text-muted"
                        }`}
                      >
                        {meta.label}
                      </span>

                      <button
                        type="button"
                        aria-label={`${meta.label} ${quickReps}개 바로 추가`}
                        onClick={(e) => {
                          e.stopPropagation();
                          commitStrengthSet(key, quickReps);
                        }}
                        style={
                          active
                            ? {
                                backgroundColor: "var(--tile-active-track)",
                                color: "var(--tile-active-fg)",
                              }
                            : undefined
                        }
                        className={`pressable h-7 rounded-full px-2.5 text-xs font-semibold tabular-nums ${
                          active ? "" : "bg-surface-muted text-foreground"
                        }`}
                      >
                        +{quickReps}
                      </button>
                    </div>

                    <div className="my-auto pt-1">
                      <div
                        key={summary.totalReps}
                        className="animate-count-pop flex items-baseline gap-1"
                      >
                        <span
                          className={`text-[44px] leading-none font-semibold tracking-[-0.045em] tabular-nums ${
                            active ? "" : "text-foreground/20"
                          }`}
                        >
                          {summary.totalReps}
                        </span>
                        <span
                          style={
                            active
                              ? { color: "var(--tile-active-muted)" }
                              : undefined
                          }
                          className={`text-xs font-medium ${
                            active ? "" : "text-muted"
                          }`}
                        >
                          개
                        </span>
                      </div>

                      <p
                        style={
                          active && !aheadOfPrev
                            ? { color: "var(--tile-active-muted)" }
                            : undefined
                        }
                        className={`mt-1.5 truncate text-xs tabular-nums ${
                          aheadOfPrev
                            ? "font-semibold text-[#4ec492]"
                            : active
                              ? ""
                              : "text-muted"
                        }`}
                      >
                        {subtitle}
                        {summary.durationSec > 0
                          ? ` · ${formatDurationCompact(summary.durationSec)}`
                          : ""}
                      </p>
                    </div>

                    {/* Mini Threshold Progress Track vs Previous Active Day */}
                    <div
                      style={
                        active
                          ? { backgroundColor: "var(--tile-active-track)" }
                          : undefined
                      }
                      className={`relative h-1.5 overflow-hidden rounded-full ${
                        active ? "" : "bg-surface-muted"
                      }`}
                    >
                      {prevMarkerPct !== null && (
                        <div
                          style={{ left: `${prevMarkerPct}%` }}
                          className="pointer-events-none absolute top-0 bottom-0 z-10 w-[1.5px] bg-current opacity-40"
                        />
                      )}
                      <div
                        style={{ width: `${fillPct}%` }}
                        className={`h-full rounded-full transition-all duration-300 ${
                          aheadOfPrev
                            ? "bg-[#4ec492]"
                            : active
                              ? "bg-current"
                              : "bg-transparent"
                        }`}
                      />
                    </div>
                  </div>
                );
              }

              // Running Tile
              const active = runSummary.totalDistanceKm > 0;
              const prevKm = runDelta.previousDistanceKm ?? 0;
              const scaleMax = Math.max(
                prevKm * 1.25,
                runSummary.totalDistanceKm * 1.05,
                1,
              );
              const fillPct =
                runSummary.totalDistanceKm > 0
                  ? Math.min(
                      100,
                      Math.max(
                        6,
                        Math.round(
                          (runSummary.totalDistanceKm / scaleMax) * 100,
                        ),
                      ),
                    )
                  : 0;
              const prevMarkerPct =
                prevKm > 0 ? Math.round((prevKm / scaleMax) * 100) : null;
              const aheadOfPrev =
                active &&
                runDelta.distanceDeltaKm !== null &&
                runDelta.distanceDeltaKm > 0;

              let runSubtitle = "첫 러닝 기록하기";
              if (active) {
                if (runDelta.distanceDeltaKm !== null) {
                  if (runDelta.distanceDeltaKm > 0) {
                    runSubtitle = `직전보다 +${runDelta.distanceDeltaKm}km`;
                  } else if (runDelta.distanceDeltaKm === 0) {
                    runSubtitle = `직전(${prevKm}km)과 동일`;
                  } else {
                    runSubtitle = `직전 ${prevKm}km (${runDelta.distanceDeltaKm}km)`;
                  }
                } else if (runSummary.avgPaceSecKm !== null) {
                  runSubtitle = formatPace(runSummary.avgPaceSecKm);
                } else {
                  runSubtitle = `${runSummary.runCount}회 기록`;
                }
              } else if (
                runDelta.previousDate &&
                runDelta.previousDistanceKm !== null
              ) {
                runSubtitle = `직전 ${formatShortMonthDay(runDelta.previousDate)} · ${runDelta.previousDistanceKm}km`;
              }

              return (
                <div
                  key="run"
                  role="button"
                  tabIndex={0}
                  onClick={() => setFocused("run")}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setFocused("run");
                    }
                  }}
                  style={
                    active
                      ? {
                          backgroundColor: "var(--tile-active-bg)",
                          color: "var(--tile-active-fg)",
                        }
                      : undefined
                  }
                  className={`pressable relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-[28px] p-4 ring-1 transition-colors ${
                    active
                      ? "ring-transparent"
                      : "bg-surface text-foreground ring-border"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      style={
                        active
                          ? { color: "var(--tile-active-muted)" }
                          : undefined
                      }
                      className={`text-xs font-semibold ${
                        active ? "" : "text-muted"
                      }`}
                    >
                      달리기
                    </span>

                    <button
                      type="button"
                      aria-label="달리기 바로 입력"
                      onClick={(e) => {
                        e.stopPropagation();
                        setFocusState({
                          baseQueryKey: queryKey,
                          focused: "run",
                        });
                        openRunKeypad();
                      }}
                      style={
                        active
                          ? {
                              backgroundColor: "var(--tile-active-track)",
                              color: "var(--tile-active-fg)",
                            }
                          : undefined
                      }
                      className={`pressable h-7 rounded-full px-2.5 text-xs font-semibold ${
                        active ? "" : "bg-surface-muted text-foreground"
                      }`}
                    >
                      + 기록
                    </button>
                  </div>

                  <div className="my-auto pt-1">
                    <div
                      key={runSummary.totalDistanceKm}
                      className="animate-count-pop flex items-baseline gap-1"
                    >
                      <span
                        className={`text-[44px] leading-none font-semibold tracking-[-0.045em] tabular-nums ${
                          active ? "" : "text-foreground/20"
                        }`}
                      >
                        {runSummary.totalDistanceKm}
                      </span>
                      <span
                        style={
                          active
                            ? { color: "var(--tile-active-muted)" }
                            : undefined
                        }
                        className={`text-xs font-medium ${
                          active ? "" : "text-muted"
                        }`}
                      >
                        km
                      </span>
                    </div>

                    <p
                      style={
                        active && !aheadOfPrev
                          ? { color: "var(--tile-active-muted)" }
                          : undefined
                      }
                      className={`mt-1.5 truncate text-xs tabular-nums ${
                        aheadOfPrev
                          ? "font-semibold text-[#4ec492]"
                          : active
                            ? ""
                            : "text-muted"
                      }`}
                    >
                      {runSubtitle}
                    </p>
                  </div>

                  <div
                    style={
                      active
                        ? { backgroundColor: "var(--tile-active-track)" }
                        : undefined
                    }
                    className={`relative h-1.5 overflow-hidden rounded-full ${
                      active ? "" : "bg-surface-muted"
                    }`}
                  >
                    {prevMarkerPct !== null && (
                      <div
                        style={{ left: `${prevMarkerPct}%` }}
                        className="pointer-events-none absolute top-0 bottom-0 z-10 w-[1.5px] bg-current opacity-40"
                      />
                    )}
                    <div
                      style={{ width: `${fillPct}%` }}
                      className={`h-full rounded-full transition-all duration-300 ${
                        aheadOfPrev
                          ? "bg-[#4ec492]"
                          : active
                            ? "bg-current"
                            : "bg-transparent"
                      }`}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Home Rest Timer Quick Sheet */}
          {timerSheetOpen && (
            <div
              className="fixed inset-0 z-50 flex items-end bg-black/35 backdrop-blur-[2px]"
              onClick={(e) => {
                if (e.target === e.currentTarget) setTimerSheetOpen(false);
              }}
            >
              <section className="animate-sheet-in mx-auto w-full max-w-md space-y-3.5 rounded-t-[30px] bg-surface px-5 pt-4 pb-[calc(20px+env(safe-area-inset-bottom))] ring-1 ring-border">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">휴식 타이머</span>
                  <button
                    type="button"
                    onClick={() => setTimerSheetOpen(false)}
                    className="px-2 py-1 text-xs text-muted"
                  >
                    닫기
                  </button>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted">
                    세트 기록 직후 자동으로 카운트다운
                  </span>
                  <button
                    type="button"
                    onClick={toggleAutoRest}
                    className={`pressable min-h-[32px] rounded-full px-3 text-xs font-semibold transition-colors ${
                      autoRestEnabled
                        ? "bg-accent text-accent-foreground"
                        : "bg-surface-muted text-muted"
                    }`}
                  >
                    자동 시작 {autoRestEnabled ? "켜짐" : "꺼짐"}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {[60, 90, 120].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => startRestCountdown(sec, "휴식")}
                      className="pressable min-h-[42px] rounded-2xl bg-surface-muted/80 text-xs font-semibold tabular-nums text-foreground"
                    >
                      {formatDuration(sec)}
                    </button>
                  ))}
                </div>
              </section>
            </div>
          )}
        </div>
      ) : focusedActivity !== "run" ? (
        /* =====================================================================
           LEVEL 2 (A): FULL-SCREEN STRENGTH FOCUS POSTER
           ===================================================================== */
        (() => {
          const exercise = focusedActivity;
          const meta = ACTIVITY_META[exercise];
          const daySummary = strengthSummaries[exercise];
          const delta = strengthDeltas[exercise];
          const adaptiveLast = getAdaptiveLastStrengthReps(
            selectedDate,
            exercise,
            store.sets,
          );
          const recentValues = getRecentStrengthSetValues(
            exercise,
            store.sets,
            3,
          );

          const isSetWatchHere =
            setWatch !== null &&
            setWatch.date === selectedDate &&
            setWatch.exercise === exercise;
          const setWatchSec = isSetWatchHere ? setWatch.elapsedSec : 0;
          const setWatchRunningHere = isSetWatchHere && setWatch.running;

          const lapsWithCum = daySummary.sets.reduce<
            Array<{
              set: (typeof daySummary.sets)[number];
              cumulative: number;
            }>
          >((acc, s) => {
            const prevCum =
              acc.length > 0 ? acc[acc.length - 1]!.cumulative : 0;
            acc.push({ set: s, cumulative: prevCum + s.reps });
            return acc;
          }, []);
          const lapsNewestFirst = [...lapsWithCum].reverse();
          const hasLaps = lapsNewestFirst.length > 0;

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
              deltaLine = `직전(${delta.previousReps}개)보다 +${delta.repsDelta}개`;
              deltaPositive = true;
            } else if (delta.repsDelta < 0) {
              deltaLine = `직전 ${delta.previousReps}개 (${delta.repsDelta}개)`;
            } else {
              deltaLine = `직전(${delta.previousReps}개)과 동일`;
            }
          } else if (delta.previousDate && delta.previousReps !== null) {
            deltaLine = `직전 ${formatShortMonthDay(delta.previousDate)} · ${delta.previousReps}개`;
          }

          const prevReps = delta.previousReps ?? 0;
          const strataMax = Math.max(
            prevReps * 1.25,
            daySummary.totalReps * 1.05,
            1,
          );
          const prevMarkerPct =
            prevReps > 0 ? Math.round((prevReps / strataMax) * 100) : null;

          const keypadNum = Math.max(
            0,
            Math.min(5000, Math.round(Number(keypadInput) || 0)),
          );

          return (
            <div
              key={`focus-${selectedDate}-${exercise}`}
              className="animate-zoom-stage flex min-h-0 flex-1 flex-col px-1"
            >
              {/* Top Focus Bar */}
              <header className="flex shrink-0 items-center justify-between">
                <button
                  type="button"
                  onClick={() => setFocused(null)}
                  className="pressable flex min-h-[38px] items-center gap-1 pr-3 text-xs font-semibold text-foreground"
                >
                  <span aria-hidden="true">←</span>
                  <span>오늘</span>
                </button>

                <div className="text-center">
                  <h1 className="text-xs font-semibold text-foreground">
                    {meta.label}
                  </h1>
                  {selectedDate !== todayIso && (
                    <p className="text-[11px] text-muted">
                      {formatShortMonthDay(selectedDate)}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  aria-label="휴식 타이머 및 총 시간 설정"
                  onClick={() => openManualDurationSheet(daySummary.durationSec)}
                  className="pressable flex min-h-[38px] items-center gap-1 pl-3 text-xs text-muted hover:text-foreground"
                >
                  <ClockIcon />
                </button>
              </header>

              {/* Center Poster Stage + Set-Linked Stopwatch */}
              <div className="flex min-h-0 flex-1 flex-col">
                <section
                  className={`flex flex-col items-center justify-center text-center ${
                    hasLaps ? "shrink-0 py-5" : "flex-1 py-4"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      openStrengthKeypad(
                        exercise,
                        daySummary.isTotalOnly ? "total" : "set",
                      )
                    }
                    className="pressable"
                  >
                    <div
                      key={daySummary.totalReps}
                      className="animate-count-pop flex items-baseline justify-center gap-1.5"
                    >
                      <span
                        className={`text-[84px] leading-[0.92] font-semibold tracking-[-0.05em] tabular-nums sm:text-[92px] ${
                          daySummary.totalReps > 0
                            ? "text-foreground"
                            : "text-foreground/20"
                        }`}
                      >
                        {daySummary.totalReps}
                      </span>
                      <span className="text-xl font-medium text-muted/75">
                        개
                      </span>
                    </div>
                  </button>

                  <p
                    className={`mt-2.5 text-[13px] tracking-[-0.01em] tabular-nums ${
                      deltaPositive || delta.isNewDailyBest
                        ? "font-semibold text-accent"
                        : "font-medium text-muted"
                    }`}
                  >
                    {delta.isNewDailyBest && daySummary.totalReps > 0
                      ? `${deltaLine} · 최고 기록`
                      : deltaLine}
                  </p>

                  {daySummary.durationSec > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        openManualDurationSheet(daySummary.durationSec)
                      }
                      className="mt-1 text-xs tabular-nums text-muted hover:text-foreground"
                    >
                      {daySummary.timedSetCount > 0 &&
                      daySummary.manualDurationSec <= daySummary.timedSetsSec
                        ? `시간 측정 합계 ${formatDurationCompact(daySummary.durationSec)} (${daySummary.timedSetCount}세트)`
                        : `총 소요 시간 ${formatDurationCompact(daySummary.durationSec)}`}
                    </button>
                  )}

                  {/* Segmented Set Strata Bar against Previous Day Marker */}
                  {(hasLaps || prevMarkerPct !== null) && (
                    <div className="mt-3.5 w-full max-w-[250px]">
                      <div className="relative flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-surface-muted p-0.5">
                        {prevMarkerPct !== null && (
                          <div
                            style={{ left: `${prevMarkerPct}%` }}
                            className="pointer-events-none absolute top-0 bottom-0 z-10 border-l-2 border-dashed border-foreground/40"
                          />
                        )}
                        {daySummary.sets.map((s) => {
                          const wPct = Math.max(
                            5,
                            Math.round((s.reps / strataMax) * 100),
                          );
                          return (
                            <div
                              key={s.id}
                              style={{ width: `${wPct}%` }}
                              className={`h-full rounded-full transition-all duration-300 ${
                                deltaPositive ? "bg-accent" : "bg-foreground"
                              }`}
                            />
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Set-Linked Stopwatch Trigger / Live Pill */}
                  <div className="mt-3.5">
                    {!isSetWatchHere ? (
                      <button
                        type="button"
                        onClick={() => toggleSetStopwatch(exercise)}
                        className="pressable inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-surface px-3.5 text-xs font-medium text-muted ring-1 ring-border hover:text-foreground"
                      >
                        <ClockIcon />
                        <span>이번 세트 시간 재기</span>
                      </button>
                    ) : (
                      <div className="animate-sheet-in inline-flex min-h-[36px] items-center gap-2 rounded-full bg-surface px-3.5 ring-1 ring-border">
                        <span
                          className={`h-2 w-2 rounded-full ${
                            setWatchRunningHere
                              ? "animate-pulse bg-accent"
                              : "bg-muted"
                          }`}
                        />
                        <span className="font-mono text-sm font-semibold tabular-nums">
                          {formatDuration(setWatchSec)}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleSetStopwatch(exercise)}
                          className="pressable text-xs font-semibold text-accent"
                        >
                          {setWatchRunningHere ? "일시정지" : "이어 재기"}
                        </button>
                        <button
                          type="button"
                          aria-label="세트 스톱워치 취소"
                          onClick={cancelSetStopwatch}
                          className="pressable pl-1 text-xs text-muted hover:text-foreground"
                        >
                          취소
                        </button>
                      </div>
                    )}
                  </div>
                </section>

                {/* Stopwatch Lap List (Newest Set at TOP, with Clock Time & Per-Set Elapsed Time) */}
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
                              className="flex min-h-[44px] w-full items-center gap-2 px-0.5 text-left transition-colors active:bg-surface-muted/40"
                            >
                              <div className="flex shrink-0 items-baseline gap-2.5">
                                <span
                                  className={`w-[50px] text-[13px] font-medium tabular-nums ${
                                    isBestLap
                                      ? "text-accent"
                                      : isTotalRow
                                        ? "text-muted"
                                        : idx === 0
                                          ? "text-foreground"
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

                              <div className="ml-auto flex shrink-0 items-baseline gap-2.5 tabular-nums">
                                {s.elapsedSec && s.elapsedSec > 0 ? (
                                  <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">
                                    {formatDurationCompact(s.elapsedSec)}
                                  </span>
                                ) : null}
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
                                  {s.elapsedSec && s.elapsedSec > 0 ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        hapticTap(8);
                                        updateStrengthSetReps(
                                          selectedDate,
                                          exercise,
                                          s.id,
                                          s.reps,
                                          null,
                                        );
                                      }}
                                      className="pressable h-9 px-2 text-xs text-muted hover:text-foreground"
                                    >
                                      시간 지움
                                    </button>
                                  ) : null}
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

              {/* Single Minimal Split Action Bar (Zero Permanent Preset Grid!) */}
              <div className="flex shrink-0 items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => commitStrengthSet(exercise, adaptiveLast)}
                  className="pressable h-12 flex-1 rounded-full bg-accent px-5 text-sm font-semibold tabular-nums text-accent-foreground shadow-[var(--shadow-soft)]"
                >
                  {setWatchSec > 0
                    ? `+${adaptiveLast}개 · ${formatDuration(setWatchSec)} 기록`
                    : `+${adaptiveLast}개 바로 기록`}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    openStrengthKeypad(
                      exercise,
                      daySummary.isTotalOnly ? "total" : "set",
                    )
                  }
                  className="pressable h-12 shrink-0 rounded-full bg-surface px-5 text-sm font-semibold text-foreground ring-1 ring-border"
                >
                  직접 입력
                </button>
              </div>

              {/* Toss-Style Pure 3x4 Numeric Keypad Sheet */}
              {keypadOpen && (
                <div
                  className="fixed inset-0 z-50 flex items-end bg-black/35 backdrop-blur-[2px]"
                  onClick={(e) => {
                    if (e.target === e.currentTarget) setKeypadOpen(false);
                  }}
                >
                  <section className="animate-sheet-in mx-auto w-full max-w-md space-y-3 rounded-t-[30px] bg-surface px-5 pt-4 pb-[calc(18px+env(safe-area-inset-bottom))] ring-1 ring-border">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold">
                          {meta.label}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            hapticTap(6);
                            const next: StrengthKeypadMode =
                              keypadMode === "set" ? "total" : "set";
                            setKeypadMode(next);
                            setKeypadInput(
                              next === "total" && daySummary.totalReps > 0
                                ? String(daySummary.totalReps)
                                : "",
                            );
                          }}
                          className="pressable rounded-full bg-surface-muted px-2.5 py-1 text-xs font-medium text-muted"
                        >
                          {keypadMode === "set"
                            ? "1세트 추가 ⇄"
                            : "오늘 총합 저장 ⇄"}
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setKeypadOpen(false)}
                        className="px-2 py-1 text-xs text-muted"
                      >
                        닫기
                      </button>
                    </div>

                    <div className="py-1 text-center">
                      <div className="inline-flex items-baseline gap-1">
                        <span
                          className={`text-5xl font-semibold tracking-tight tabular-nums ${
                            keypadNum > 0
                              ? "text-foreground"
                              : "text-foreground/20"
                          }`}
                        >
                          {keypadInput || "0"}
                        </span>
                        <span className="text-base text-muted">개</span>
                      </div>
                      {keypadMode === "set" && setWatchSec > 0 && (
                        <p className="mt-1 text-xs font-semibold tabular-nums text-accent">
                          측정 시간 {formatDuration(setWatchSec)}도 이 세트에
                          함께 저장돼요
                        </p>
                      )}
                      {keypadMode === "total" &&
                        daySummary.sets.length > 0 &&
                        !daySummary.isTotalOnly && (
                          <p className="mt-1 text-xs text-muted">
                            저장하면 오늘 세트 내역을 총합 하나로 정리해요
                          </p>
                        )}
                    </div>

                    {/* Personal Adaptive Recent Chips */}
                    {keypadMode === "set" && (
                      <div className="flex flex-wrap items-center justify-center gap-1.5">
                        <span className="mr-1 text-xs text-muted">내 최근</span>
                        {recentValues.map((val) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => commitStrengthSet(exercise, val)}
                            className="pressable rounded-full bg-surface-muted/85 px-3 py-1.5 text-xs font-semibold tabular-nums text-foreground"
                          >
                            {val}개 바로
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Pure 3x4 Keypad */}
                    <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                      {[
                        "1",
                        "2",
                        "3",
                        "4",
                        "5",
                        "6",
                        "7",
                        "8",
                        "9",
                        "00",
                        "0",
                        "⌫",
                      ].map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => handleTapKeypadKey(k, false)}
                          className="pressable h-12 rounded-2xl text-lg font-medium tabular-nums text-foreground active:bg-surface-muted"
                        >
                          {k}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      disabled={
                        keypadMode === "set"
                          ? keypadNum <= 0
                          : keypadNum === daySummary.totalReps &&
                            daySummary.isTotalOnly
                      }
                      onClick={() => {
                        if (keypadMode === "set") {
                          commitStrengthSet(exercise, keypadNum);
                        } else {
                          commitStrengthTotal(exercise, keypadNum);
                        }
                      }}
                      className="pressable h-12 w-full rounded-2xl bg-accent text-sm font-semibold tabular-nums text-accent-foreground disabled:bg-surface-muted disabled:text-muted"
                    >
                      {keypadMode === "total"
                        ? "오늘 총합으로 저장"
                        : setWatchSec > 0 && keypadNum > 0
                          ? `${keypadNum}개 · ${formatDuration(setWatchSec)} 기록하기`
                          : "기록하기"}
                    </button>
                  </section>
                </div>
              )}

              {/* Optional Rest Timer & Manual Daily Total Duration Sheet */}
              {timerSheetOpen && (
                <div
                  className="fixed inset-0 z-50 flex items-end bg-black/35 backdrop-blur-[2px]"
                  onClick={(e) => {
                    if (e.target === e.currentTarget) setTimerSheetOpen(false);
                  }}
                >
                  <section className="animate-sheet-in mx-auto w-full max-w-md space-y-4 rounded-t-[30px] bg-surface px-5 pt-4 pb-[calc(20px+env(safe-area-inset-bottom))] ring-1 ring-border">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold">
                        휴식 타이머 · 총 소요 시간
                      </span>
                      <button
                        type="button"
                        onClick={() => setTimerSheetOpen(false)}
                        className="px-2 py-1 text-xs text-muted"
                      >
                        닫기
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-muted">
                          휴식 카운트다운
                        </span>
                        <button
                          type="button"
                          onClick={toggleAutoRest}
                          className={`pressable min-h-[30px] rounded-full px-3 text-xs font-semibold ${
                            autoRestEnabled
                              ? "bg-accent text-accent-foreground"
                              : "bg-surface-muted text-muted"
                          }`}
                        >
                          세트 후 자동 {autoRestEnabled ? "켜짐" : "꺼짐"}
                        </button>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        {[60, 90, 120].map((sec) => (
                          <button
                            key={sec}
                            type="button"
                            onClick={() =>
                              startRestCountdown(sec, `${meta.label} 휴식`)
                            }
                            className="pressable min-h-[40px] rounded-xl bg-surface-muted/80 text-xs font-semibold tabular-nums"
                          >
                            {formatDuration(sec)}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2.5 border-t border-hairline pt-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-muted">
                          하루 총 운동 시간 직접 입력
                        </span>
                        {daySummary.manualDurationSec > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              saveExerciseDuration(selectedDate, exercise, 0);
                              setDurationMinInput("");
                              setDurationSecInput("");
                            }}
                            className="text-xs text-muted underline underline-offset-4"
                          >
                            수동 시간 지움
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-4 gap-1.5">
                        {QUICK_DURATION_MINUTES.map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() =>
                              addQuickManualMinutes(
                                exercise,
                                daySummary.durationSec,
                                m,
                              )
                            }
                            className="pressable min-h-[36px] rounded-xl bg-surface-muted/80 text-xs font-semibold tabular-nums"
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
                </div>
              )}
            </div>
          );
        })()
      ) : (
        /* =====================================================================
           LEVEL 2 (A): FULL-SCREEN RUNNING FOCUS POSTER
           ===================================================================== */
        (() => {
          const hasRuns = runSummary.runs.length > 0;
          const recentDistances = getRecentRunDistancesKm(store.runningLogs, 3);

          let runDeltaLine = "첫 기록";
          let runPositive = false;
          if (runDelta.distanceDeltaKm !== null && runDelta.previousDate) {
            if (runDelta.distanceDeltaKm > 0) {
              runDeltaLine = `직전(${runDelta.previousDistanceKm}km)보다 +${runDelta.distanceDeltaKm}km`;
              runPositive = true;
            } else if (runDelta.distanceDeltaKm < 0) {
              runDeltaLine = `직전 ${runDelta.previousDistanceKm}km (${runDelta.distanceDeltaKm}km)`;
            } else {
              runDeltaLine = `직전(${runDelta.previousDistanceKm}km)과 동일`;
            }
          } else if (
            runDelta.previousDate &&
            runDelta.previousDistanceKm !== null
          ) {
            runDeltaLine = `직전 ${formatShortMonthDay(runDelta.previousDate)} · ${runDelta.previousDistanceKm}km`;
          }

          const prevKm = runDelta.previousDistanceKm ?? 0;
          const strataMax = Math.max(
            prevKm * 1.25,
            runSummary.totalDistanceKm * 1.05,
            1,
          );
          const prevMarkerPct =
            prevKm > 0 ? Math.round((prevKm / strataMax) * 100) : null;

          const previewKm = Number(keypadInput);
          const previewSec =
            runMinInput.trim() !== "" || runSecInput.trim() !== ""
              ? Math.max(
                  0,
                  Math.round(
                    Number(runMinInput || "0") * 60 +
                      Number(runSecInput || "0"),
                  ),
                )
              : 0;
          const previewPace =
            Number.isFinite(previewKm) && previewKm > 0 && previewSec > 0
              ? calculatePaceSecPerKm(previewKm, previewSec)
              : null;

          return (
            <div
              key={`focus-${selectedDate}-run`}
              className="animate-zoom-stage flex min-h-0 flex-1 flex-col px-1"
            >
              <header className="flex shrink-0 items-center justify-between">
                <button
                  type="button"
                  onClick={() => setFocused(null)}
                  className="pressable flex min-h-[38px] items-center gap-1 pr-3 text-xs font-semibold text-foreground"
                >
                  <span aria-hidden="true">←</span>
                  <span>오늘</span>
                </button>

                <div className="text-center">
                  <h1 className="text-xs font-semibold text-foreground">
                    달리기
                  </h1>
                  {selectedDate !== todayIso && (
                    <p className="text-[11px] text-muted">
                      {formatShortMonthDay(selectedDate)}
                    </p>
                  )}
                </div>

                <span className="w-10" aria-hidden="true" />
              </header>

              <div className="flex min-h-0 flex-1 flex-col">
                <section
                  className={`flex flex-col items-center justify-center text-center ${
                    hasRuns ? "shrink-0 py-5" : "flex-1 py-4"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => openRunKeypad()}
                    className="pressable"
                  >
                    <div
                      key={runSummary.totalDistanceKm}
                      className="animate-count-pop flex items-baseline justify-center gap-1.5"
                    >
                      <span
                        className={`text-[84px] leading-[0.92] font-semibold tracking-[-0.05em] tabular-nums sm:text-[92px] ${
                          runSummary.totalDistanceKm > 0
                            ? "text-foreground"
                            : "text-foreground/20"
                        }`}
                      >
                        {runSummary.totalDistanceKm}
                      </span>
                      <span className="text-xl font-medium text-muted/75">
                        km
                      </span>
                    </div>
                  </button>

                  <p
                    className={`mt-2.5 text-[13px] tracking-[-0.01em] tabular-nums ${
                      runPositive || runDelta.isNewDistanceBest
                        ? "font-semibold text-accent"
                        : "font-medium text-muted"
                    }`}
                  >
                    {runDelta.isNewDistanceBest &&
                    runSummary.totalDistanceKm > 0
                      ? `${runDeltaLine} · 최장 거리`
                      : runDeltaLine}
                    {runDelta.paceDeltaSecKm !== null
                      ? ` · ${formatPaceDelta(runDelta.paceDeltaSecKm)}`
                      : ""}
                  </p>

                  {runSummary.totalDurationSec > 0 &&
                    runSummary.avgPaceSecKm !== null && (
                      <p className="mt-1 text-xs tabular-nums text-muted">
                        {formatDuration(runSummary.totalDurationSec)} · 평균{" "}
                        {formatPace(runSummary.avgPaceSecKm)}
                      </p>
                    )}

                  {(hasRuns || prevMarkerPct !== null) && (
                    <div className="mt-3.5 w-full max-w-[250px]">
                      <div className="relative flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-surface-muted p-0.5">
                        {prevMarkerPct !== null && (
                          <div
                            style={{ left: `${prevMarkerPct}%` }}
                            className="pointer-events-none absolute top-0 bottom-0 z-10 border-l-2 border-dashed border-foreground/40"
                          />
                        )}
                        {[...runSummary.runs].reverse().map((r) => {
                          const wPct = Math.max(
                            6,
                            Math.round((r.distanceKm / strataMax) * 100),
                          );
                          return (
                            <div
                              key={r.id}
                              style={{ width: `${wPct}%` }}
                              className={`h-full rounded-full transition-all duration-300 ${
                                runPositive ? "bg-accent" : "bg-foreground"
                              }`}
                            />
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Optional Live Run Stopwatch right on the poster */}
                  <div className="mt-3.5">
                    {!runWatchRunning && runWatchSec === 0 ? (
                      <button
                        type="button"
                        onClick={() => {
                          hapticTap(10);
                          setRunWatchRunning(true);
                        }}
                        className="pressable inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-surface px-3.5 text-xs font-medium text-muted ring-1 ring-border hover:text-foreground"
                      >
                        <ClockIcon />
                        <span>러닝 스톱워치 시작</span>
                      </button>
                    ) : (
                      <div className="animate-sheet-in inline-flex min-h-[36px] items-center gap-2 rounded-full bg-surface px-3.5 ring-1 ring-border">
                        <span
                          className={`h-2 w-2 rounded-full ${
                            runWatchRunning
                              ? "animate-pulse bg-accent"
                              : "bg-muted"
                          }`}
                        />
                        <span className="font-mono text-sm font-semibold tabular-nums">
                          {formatDuration(runWatchSec)}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            hapticTap(8);
                            setRunWatchRunning((r) => !r);
                          }}
                          className="pressable text-xs font-semibold text-accent"
                        >
                          {runWatchRunning ? "일시정지" : "이어 재기"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRunWatchRunning(false);
                            setRunWatchSec(0);
                          }}
                          className="pressable pl-1 text-xs text-muted"
                        >
                          취소
                        </button>
                      </div>
                    )}
                  </div>
                </section>

                {/* Run Lap List */}
                {hasRuns && (
                  <section
                    aria-label="달리기 기록 목록"
                    className="lap-fade-mask no-scrollbar min-h-0 flex-1 overflow-y-auto border-t border-hairline pb-4"
                  >
                    <ul className="divide-y divide-hairline">
                      {runSummary.runs.map((run, idx) => {
                        const runNumber = runSummary.runs.length - idx;
                        const clockTime = formatClockTime(run.createdAt);
                        return (
                          <li key={run.id} className="animate-lap-in">
                            <button
                              type="button"
                              onClick={() => openRunKeypad(run)}
                              className="flex min-h-[44px] w-full items-center gap-2 px-0.5 text-left transition-colors active:bg-surface-muted/40"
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

              {/* Single Minimal Bottom Action Pill */}
              <div className="shrink-0 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    openRunKeypad();
                    if (runWatchSec > 0) {
                      handleApplyRunStopwatch();
                    }
                  }}
                  className="pressable h-12 w-full rounded-full bg-accent text-sm font-semibold text-accent-foreground shadow-[var(--shadow-soft)]"
                >
                  {runWatchSec > 0
                    ? `+ 거리 입력하고 ${formatDuration(runWatchSec)} 기록`
                    : "+ 달리기 기록하기"}
                </button>
              </div>

              {/* Running Toss-Style Decimal Keypad Sheet */}
              {keypadOpen && (
                <div
                  className="fixed inset-0 z-50 flex items-end bg-black/35 backdrop-blur-[2px]"
                  onClick={(e) => {
                    if (e.target === e.currentTarget) setKeypadOpen(false);
                  }}
                >
                  <section className="animate-sheet-in mx-auto w-full max-w-md space-y-2.5 rounded-t-[30px] bg-surface px-5 pt-4 pb-[calc(18px+env(safe-area-inset-bottom))] ring-1 ring-border">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold">
                        {editingRunId ? "달리기 수정" : "달리기 기록"}
                      </span>
                      <div className="flex items-center gap-3">
                        {editingRunId && (
                          <button
                            type="button"
                            onClick={() => {
                              hapticTap(10);
                              deleteRunningLogEntry(editingRunId);
                              setEditingRunId(null);
                              setKeypadOpen(false);
                            }}
                            className="text-xs font-semibold text-warning-fg"
                          >
                            삭제
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setKeypadOpen(false)}
                          className="px-1 py-1 text-xs text-muted"
                        >
                          닫기
                        </button>
                      </div>
                    </div>

                    <div className="py-0.5 text-center">
                      <div className="inline-flex items-baseline gap-1">
                        <span
                          className={`text-5xl font-semibold tracking-tight tabular-nums ${
                            Number(keypadInput) > 0
                              ? "text-foreground"
                              : "text-foreground/20"
                          }`}
                        >
                          {keypadInput || "0.0"}
                        </span>
                        <span className="text-base text-muted">km</span>
                      </div>
                    </div>

                    {/* Optional Time & Memo Row */}
                    <div className="flex items-center gap-2">
                      <div className="flex h-9 shrink-0 items-center gap-1 rounded-xl bg-surface-muted/80 px-2.5 text-xs">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={600}
                          placeholder="분"
                          value={runMinInput}
                          onChange={(e) => setRunMinInput(e.target.value)}
                          className="w-10 bg-transparent text-center font-semibold tabular-nums focus:outline-none"
                        />
                        <span className="text-muted">:</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={59}
                          placeholder="초"
                          value={runSecInput}
                          onChange={(e) => setRunSecInput(e.target.value)}
                          className="w-10 bg-transparent text-center font-semibold tabular-nums focus:outline-none"
                        />
                      </div>

                      <input
                        type="text"
                        maxLength={120}
                        placeholder="메모 (선택)"
                        value={runNotesInput}
                        onChange={(e) => setRunNotesInput(e.target.value)}
                        className="h-9 min-w-0 flex-1 rounded-xl bg-surface-muted/80 px-3 text-xs focus:outline-none"
                      />

                      {previewPace !== null && (
                        <span className="shrink-0 text-xs font-semibold tabular-nums text-accent">
                          {formatPace(previewPace)}
                        </span>
                      )}
                    </div>

                    {runFormError && (
                      <p className="text-center text-xs text-warning-fg">
                        {runFormError}
                      </p>
                    )}

                    {/* Personal Adaptive Recent Distances */}
                    {!editingRunId && (
                      <div className="flex flex-wrap items-center justify-center gap-1.5">
                        <span className="mr-1 text-xs text-muted">내 최근</span>
                        {recentDistances.map((km) => (
                          <button
                            key={km}
                            type="button"
                            onClick={() => setKeypadInput(String(km))}
                            className="pressable rounded-full bg-surface-muted/85 px-3 py-1 text-xs font-semibold tabular-nums text-foreground"
                          >
                            {km}km
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Pure 3x4 Decimal Pad */}
                    <div className="grid grid-cols-3 gap-1.5">
                      {[
                        "1",
                        "2",
                        "3",
                        "4",
                        "5",
                        "6",
                        "7",
                        "8",
                        "9",
                        ".",
                        "0",
                        "⌫",
                      ].map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => handleTapKeypadKey(k, true)}
                          className="pressable h-11 rounded-2xl text-lg font-medium tabular-nums text-foreground active:bg-surface-muted"
                        >
                          {k}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      disabled={!Number.isFinite(previewKm) || previewKm <= 0}
                      onClick={() => handleCommitRun()}
                      className="pressable h-12 w-full rounded-2xl bg-accent text-sm font-semibold text-accent-foreground disabled:bg-surface-muted disabled:text-muted"
                    >
                      {editingRunId ? "수정 저장" : "기록하기"}
                    </button>
                  </section>
                </div>
              )}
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
