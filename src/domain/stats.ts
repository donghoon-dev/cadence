import {
  addCalendarDays,
  formatDurationCompact,
  formatPace,
  getMondayOfWeek,
} from "./date";
import {
  ACTIVITY_KEYS,
  ACTIVITY_META,
  type ActivityKey,
  type ExerciseDuration,
  type RunningLog,
  STRENGTH_KEYS,
  type StrengthKey,
  type WorkoutSet,
} from "./types";

function roundKm(val: number): number {
  return Math.round(val * 100) / 100;
}

const DEFAULT_RECENT_REPS: Record<StrengthKey, readonly number[]> = {
  pushup: [20, 15, 30],
  squat: [30, 20, 40],
  pullup: [6, 5, 8],
};

const DEFAULT_RECENT_RUN_KM: readonly number[] = [5, 3, 7];

/**
 * Resolves total workout duration (seconds) for a strength `(date, exercise)` pair
 * by combining per-set stopwatch measurements (`elapsedSec`) with any manual daily
 * duration entry (`exercise_durations`).
 */
export function resolveStrengthDayDurationSec(
  matchingSets: readonly WorkoutSet[],
  manualDurationSec: number,
): {
  durationSec: number;
  timedSetsSec: number;
  timedSetCount: number;
  manualDurationSec: number;
} {
  let timedSetsSec = 0;
  let timedSetCount = 0;
  for (const s of matchingSets) {
    const sec = s.elapsedSec ?? 0;
    if (sec > 0) {
      timedSetsSec += sec;
      timedSetCount += 1;
    }
  }
  const cleanManual = Math.max(0, Math.round(manualDurationSec));
  return {
    durationSec: Math.max(cleanManual, timedSetsSec),
    timedSetsSec,
    timedSetCount,
    manualDurationSec: cleanManual,
  };
}

function buildResolvedStrengthDurationMap(
  sets: readonly WorkoutSet[],
  durations: readonly ExerciseDuration[],
): Map<string, number> {
  const timedByKey = new Map<string, number>();
  for (const s of sets) {
    if (s.reps <= 0) continue;
    const sec = s.elapsedSec ?? 0;
    if (sec > 0) {
      const k = `${s.date}:${s.exercise}`;
      timedByKey.set(k, (timedByKey.get(k) ?? 0) + sec);
    }
  }

  const resolved = new Map<string, number>(timedByKey);
  for (const d of durations) {
    if (d.durationSec <= 0) continue;
    const k = `${d.date}:${d.exercise}`;
    resolved.set(k, Math.max(d.durationSec, resolved.get(k) ?? 0));
  }
  return resolved;
}

export interface StrengthDaySummary {
  date: string;
  exercise: StrengthKey;
  totalReps: number;
  setCount: number;
  isTotalOnly: boolean;
  durationSec: number;
  timedSetsSec: number;
  timedSetCount: number;
  manualDurationSec: number;
  sets: WorkoutSet[];
}

export function summarizeStrengthDay(
  date: string,
  exercise: StrengthKey,
  sets: WorkoutSet[],
  durations: ExerciseDuration[],
): StrengthDaySummary {
  const matchingSets = sets
    .filter((s) => s.date === date && s.exercise === exercise && s.reps > 0)
    .sort((a, b) => a.setNo - b.setNo);
  const totalReps = matchingSets.reduce((acc, s) => acc + s.reps, 0);
  const isTotalOnly =
    matchingSets.length > 0 &&
    matchingSets.every((s) => s.entryKind === "total");
  const durationEntry = durations.find(
    (d) => d.date === date && d.exercise === exercise,
  );
  const resolvedDur = resolveStrengthDayDurationSec(
    matchingSets,
    durationEntry?.durationSec ?? 0,
  );

  return {
    date,
    exercise,
    totalReps,
    setCount: matchingSets.length,
    isTotalOnly,
    durationSec: resolvedDur.durationSec,
    timedSetsSec: resolvedDur.timedSetsSec,
    timedSetCount: resolvedDur.timedSetCount,
    manualDurationSec: resolvedDur.manualDurationSec,
    sets: matchingSets,
  };
}

export interface RunDaySummary {
  date: string;
  totalDistanceKm: number;
  totalDurationSec: number;
  avgPaceSecKm: number | null;
  runCount: number;
  runs: RunningLog[];
}

export function summarizeRunDay(
  date: string,
  runs: RunningLog[],
): RunDaySummary {
  const matchingRuns = runs.filter((r) => r.date === date && r.distanceKm > 0);
  const totalDistanceKm = roundKm(
    matchingRuns.reduce((acc, r) => acc + r.distanceKm, 0),
  );
  const totalDurationSec = matchingRuns.reduce(
    (acc, r) => acc + Math.max(0, r.durationSec),
    0,
  );
  let timedKm = 0;
  let timedSec = 0;
  for (const r of matchingRuns) {
    if (r.durationSec > 0) {
      timedKm += r.distanceKm;
      timedSec += r.durationSec;
    }
  }
  const avgPaceSecKm =
    timedKm > 0 && timedSec > 0
      ? Math.max(1, Math.min(3600, Math.round(timedSec / timedKm)))
      : null;

  return {
    date,
    totalDistanceKm,
    totalDurationSec,
    avgPaceSecKm,
    runCount: matchingRuns.length,
    runs: matchingRuns,
  };
}

export interface StrengthDeltaSummary {
  date: string;
  exercise: StrengthKey;
  todayReps: number;
  todaySetCount: number;
  todayDurationSec: number;
  previousDate: string | null;
  previousReps: number | null;
  previousDurationSec: number | null;
  repsDelta: number | null;
  durationDeltaSec: number | null;
  isNewDailyBest: boolean;
}

export function computeStrengthDelta(
  targetDate: string,
  exercise: StrengthKey,
  sets: WorkoutSet[],
  durations: ExerciseDuration[],
): StrengthDeltaSummary {
  const totalsByDate = new Map<string, number>();
  for (const s of sets) {
    if (s.exercise !== exercise || s.reps <= 0) continue;
    totalsByDate.set(s.date, (totalsByDate.get(s.date) ?? 0) + s.reps);
  }

  const todaySummary = summarizeStrengthDay(
    targetDate,
    exercise,
    sets,
    durations,
  );

  let previousDate: string | null = null;
  let maxOtherDayReps = 0;
  let otherActiveDays = 0;

  for (const [dt, reps] of totalsByDate.entries()) {
    if (reps <= 0 || dt === targetDate) continue;
    otherActiveDays += 1;
    if (reps > maxOtherDayReps) {
      maxOtherDayReps = reps;
    }
    if (dt < targetDate && (previousDate === null || dt > previousDate)) {
      previousDate = dt;
    }
  }

  const previousReps =
    previousDate !== null ? (totalsByDate.get(previousDate) ?? null) : null;
  const previousDurationSec =
    previousDate !== null
      ? summarizeStrengthDay(previousDate, exercise, sets, durations).durationSec
      : null;

  const repsDelta =
    todaySummary.totalReps > 0 && previousReps !== null
      ? todaySummary.totalReps - previousReps
      : null;

  const durationDeltaSec =
    todaySummary.durationSec > 0 &&
    previousDurationSec !== null &&
    previousDurationSec > 0
      ? todaySummary.durationSec - previousDurationSec
      : null;

  const isNewDailyBest =
    todaySummary.totalReps > 0 &&
    otherActiveDays > 0 &&
    todaySummary.totalReps > maxOtherDayReps;

  return {
    date: targetDate,
    exercise,
    todayReps: todaySummary.totalReps,
    todaySetCount: todaySummary.setCount,
    todayDurationSec: todaySummary.durationSec,
    previousDate,
    previousReps,
    previousDurationSec,
    repsDelta,
    durationDeltaSec,
    isNewDailyBest,
  };
}

export interface RunDeltaSummary {
  date: string;
  todayDistanceKm: number;
  todayDurationSec: number;
  todayPaceSecKm: number | null;
  todayRunCount: number;
  previousDate: string | null;
  previousDistanceKm: number | null;
  previousDurationSec: number | null;
  previousPaceSecKm: number | null;
  distanceDeltaKm: number | null;
  durationDeltaSec: number | null;
  paceDeltaSecKm: number | null;
  isNewDistanceBest: boolean;
}

export function computeRunDelta(
  targetDate: string,
  runs: RunningLog[],
): RunDeltaSummary {
  const byDate = new Map<
    string,
    { km: number; sec: number; timedKm: number; timedSec: number }
  >();
  for (const r of runs) {
    if (r.distanceKm <= 0) continue;
    const prev = byDate.get(r.date) ?? {
      km: 0,
      sec: 0,
      timedKm: 0,
      timedSec: 0,
    };
    const hasTime = r.durationSec > 0;
    byDate.set(r.date, {
      km: roundKm(prev.km + r.distanceKm),
      sec: prev.sec + Math.max(0, r.durationSec),
      timedKm: prev.timedKm + (hasTime ? r.distanceKm : 0),
      timedSec: prev.timedSec + (hasTime ? r.durationSec : 0),
    });
  }

  const todaySummary = summarizeRunDay(targetDate, runs);

  let previousDate: string | null = null;
  let maxOtherKm = 0;
  let otherActiveDays = 0;

  for (const [dt, agg] of byDate.entries()) {
    if (agg.km <= 0 || dt === targetDate) continue;
    otherActiveDays += 1;
    if (agg.km > maxOtherKm) {
      maxOtherKm = agg.km;
    }
    if (dt < targetDate && (previousDate === null || dt > previousDate)) {
      previousDate = dt;
    }
  }

  const prevAgg =
    previousDate !== null ? (byDate.get(previousDate) ?? null) : null;
  const previousDistanceKm = prevAgg ? prevAgg.km : null;
  const previousDurationSec = prevAgg ? prevAgg.sec : null;
  const previousPaceSecKm =
    prevAgg && prevAgg.timedKm > 0 && prevAgg.timedSec > 0
      ? Math.max(1, Math.min(3600, Math.round(prevAgg.timedSec / prevAgg.timedKm)))
      : null;

  const distanceDeltaKm =
    todaySummary.totalDistanceKm > 0 && previousDistanceKm !== null
      ? roundKm(todaySummary.totalDistanceKm - previousDistanceKm)
      : null;

  const durationDeltaSec =
    todaySummary.totalDurationSec > 0 &&
    previousDurationSec !== null &&
    previousDurationSec > 0
      ? todaySummary.totalDurationSec - previousDurationSec
      : null;

  const paceDeltaSecKm =
    todaySummary.avgPaceSecKm !== null && previousPaceSecKm !== null
      ? todaySummary.avgPaceSecKm - previousPaceSecKm
      : null;

  const isNewDistanceBest =
    todaySummary.totalDistanceKm > 0 &&
    otherActiveDays > 0 &&
    todaySummary.totalDistanceKm > maxOtherKm;

  return {
    date: targetDate,
    todayDistanceKm: todaySummary.totalDistanceKm,
    todayDurationSec: todaySummary.totalDurationSec,
    todayPaceSecKm: todaySummary.avgPaceSecKm,
    todayRunCount: todaySummary.runCount,
    previousDate,
    previousDistanceKm,
    previousDurationSec,
    previousPaceSecKm,
    distanceDeltaKm,
    durationDeltaSec,
    paceDeltaSecKm,
    isNewDistanceBest,
  };
}

export interface WeekStripDay {
  date: string;
  weekdayLabel: string;
  hasActivity: boolean;
  isToday: boolean;
  isSelected: boolean;
}

const MON_FIRST_LABELS = ["월", "화", "수", "목", "금", "토", "일"] as const;

export function collectActiveDatesSet(
  sets: WorkoutSet[],
  runs: RunningLog[],
): Set<string> {
  const active = new Set<string>();
  for (const s of sets) {
    if (s.reps > 0) active.add(s.date);
  }
  for (const r of runs) {
    if (r.distanceKm > 0) active.add(r.date);
  }
  return active;
}

export function computeWeekStrip(
  selectedDate: string,
  todayIso: string,
  sets: WorkoutSet[],
  runs: RunningLog[],
): WeekStripDay[] {
  const monday = getMondayOfWeek(selectedDate);
  const activeSet = collectActiveDatesSet(sets, runs);

  return MON_FIRST_LABELS.map((label, idx) => {
    const dt = addCalendarDays(monday, idx);
    return {
      date: dt,
      weekdayLabel: label,
      hasActivity: activeSet.has(dt),
      isToday: dt === todayIso,
      isSelected: dt === selectedDate,
    };
  });
}

export interface WeeklyActivityComparisonItem {
  key: ActivityKey;
  label: string;
  unit: "개" | "km";
  thisWeekTotal: number;
  lastWeekTotal: number;
  delta: number;
  thisWeekDurationSec: number;
  thisWeekDays: number;
}

export interface WeeklyComparisonSummary {
  weekStart: string;
  weekEnd: string;
  thisWeekActiveDays: number;
  lastWeekActiveDays: number;
  thisWeekTotalDurationSec: number;
  lastWeekTotalDurationSec: number;
  items: WeeklyActivityComparisonItem[];
}

export function computeWeeklyComparison(
  anchorDate: string,
  sets: WorkoutSet[],
  durations: ExerciseDuration[],
  runs: RunningLog[],
): WeeklyComparisonSummary {
  const weekStart = getMondayOfWeek(anchorDate);
  const weekEnd = addCalendarDays(weekStart, 6);
  const lastWeekStart = addCalendarDays(weekStart, -7);
  const lastWeekEnd = addCalendarDays(weekStart, -1);

  const inThisWeek = (d: string) => d >= weekStart && d <= weekEnd;
  const inLastWeek = (d: string) => d >= lastWeekStart && d <= lastWeekEnd;

  const activeThisWeek = new Set<string>();
  const activeLastWeek = new Set<string>();

  for (const s of sets) {
    if (s.reps <= 0) continue;
    if (inThisWeek(s.date)) activeThisWeek.add(s.date);
    else if (inLastWeek(s.date)) activeLastWeek.add(s.date);
  }
  for (const r of runs) {
    if (r.distanceKm <= 0) continue;
    if (inThisWeek(r.date)) activeThisWeek.add(r.date);
    else if (inLastWeek(r.date)) activeLastWeek.add(r.date);
  }

  const resolvedDurMap = buildResolvedStrengthDurationMap(sets, durations);
  const items: WeeklyActivityComparisonItem[] = [];
  let thisStrengthDur = 0;
  let lastStrengthDur = 0;

  for (const [key, sec] of resolvedDurMap.entries()) {
    const dt = key.slice(0, 10);
    if (inThisWeek(dt)) thisStrengthDur += sec;
    else if (inLastWeek(dt)) lastStrengthDur += sec;
  }

  for (const ex of STRENGTH_KEYS) {
    let thisTotal = 0;
    let lastTotal = 0;
    const daysSet = new Set<string>();

    for (const s of sets) {
      if (s.exercise !== ex || s.reps <= 0) continue;
      if (inThisWeek(s.date)) {
        thisTotal += s.reps;
        daysSet.add(s.date);
      } else if (inLastWeek(s.date)) {
        lastTotal += s.reps;
      }
    }

    let thisDur = 0;
    for (const [key, sec] of resolvedDurMap.entries()) {
      if (key.endsWith(`:${ex}`)) {
        const dt = key.slice(0, 10);
        if (inThisWeek(dt)) thisDur += sec;
      }
    }

    items.push({
      key: ex,
      label: ACTIVITY_META[ex].label,
      unit: "개",
      thisWeekTotal: thisTotal,
      lastWeekTotal: lastTotal,
      delta: thisTotal - lastTotal,
      thisWeekDurationSec: thisDur,
      thisWeekDays: daysSet.size,
    });
  }

  let thisRunKm = 0;
  let lastRunKm = 0;
  let thisRunDur = 0;
  let lastRunDur = 0;
  const runDays = new Set<string>();

  for (const r of runs) {
    if (r.distanceKm <= 0) continue;
    if (inThisWeek(r.date)) {
      thisRunKm += r.distanceKm;
      thisRunDur += r.durationSec;
      runDays.add(r.date);
    } else if (inLastWeek(r.date)) {
      lastRunKm += r.distanceKm;
      lastRunDur += r.durationSec;
    }
  }

  thisRunKm = roundKm(thisRunKm);
  lastRunKm = roundKm(lastRunKm);

  items.push({
    key: "run",
    label: ACTIVITY_META.run.label,
    unit: "km",
    thisWeekTotal: thisRunKm,
    lastWeekTotal: lastRunKm,
    delta: roundKm(thisRunKm - lastRunKm),
    thisWeekDurationSec: thisRunDur,
    thisWeekDays: runDays.size,
  });

  return {
    weekStart,
    weekEnd,
    thisWeekActiveDays: activeThisWeek.size,
    lastWeekActiveDays: activeLastWeek.size,
    thisWeekTotalDurationSec: thisStrengthDur + thisRunDur,
    lastWeekTotalDurationSec: lastStrengthDur + lastRunDur,
    items,
  };
}

export interface ActivityDayPoint {
  date: string;
  value: number; // reps for strength, km for run
  entryCount: number; // sets count or runs count
  segments: number[]; // ordered per-set reps or per-run distances for D-style strata bars
  isTotalOnly: boolean;
  durationSec: number;
  paceSecKm: number | null;
  deltaFromPrev: number | null;
}

export interface ActivitySeriesSummary {
  activity: ActivityKey;
  unit: "개" | "km";
  activeDays: number;
  cumulativeValue: number;
  cumulativeDurationSec: number;
  averageDailyValue: number | null;
  bestDailyValue: number | null;
  bestDailyDate: string | null;
  bestSingleSetReps: number | null;
  bestPaceSecKm: number | null;
  bestPaceDate: string | null;
  pointsChronological: ActivityDayPoint[];
}

export function computeActivitySeries(
  activity: ActivityKey,
  sets: WorkoutSet[],
  durations: ExerciseDuration[],
  runs: RunningLog[],
): ActivitySeriesSummary {
  if (activity === "run") {
    const map = new Map<
      string,
      {
        km: number;
        sec: number;
        timedKm: number;
        timedSec: number;
        count: number;
        segments: number[];
      }
    >();
    for (const r of runs) {
      if (r.distanceKm <= 0) continue;
      const prev = map.get(r.date) ?? {
        km: 0,
        sec: 0,
        timedKm: 0,
        timedSec: 0,
        count: 0,
        segments: [],
      };
      const hasTime = r.durationSec > 0;
      map.set(r.date, {
        km: roundKm(prev.km + r.distanceKm),
        sec: prev.sec + Math.max(0, r.durationSec),
        timedKm: prev.timedKm + (hasTime ? r.distanceKm : 0),
        timedSec: prev.timedSec + (hasTime ? r.durationSec : 0),
        count: prev.count + 1,
        segments: [...prev.segments, roundKm(r.distanceKm)],
      });
    }

    const sortedDates = Array.from(map.keys()).sort();
    const points: ActivityDayPoint[] = [];
    let prevKm: number | null = null;
    let cumulativeKm = 0;
    let cumulativeSec = 0;
    let bestDailyKm: number | null = null;
    let bestDailyDate: string | null = null;
    let bestPaceSecKm: number | null = null;
    let bestPaceDate: string | null = null;

    for (const dt of sortedDates) {
      const entry = map.get(dt)!;
      const pace =
        entry.timedKm > 0 && entry.timedSec > 0
          ? Math.max(
              1,
              Math.min(3600, Math.round(entry.timedSec / entry.timedKm)),
            )
          : null;
      const delta = prevKm !== null ? roundKm(entry.km - prevKm) : null;
      points.push({
        date: dt,
        value: entry.km,
        entryCount: entry.count,
        segments: entry.segments,
        isTotalOnly: false,
        durationSec: entry.sec,
        paceSecKm: pace,
        deltaFromPrev: delta,
      });

      prevKm = entry.km;
      cumulativeKm = roundKm(cumulativeKm + entry.km);
      cumulativeSec += entry.sec;

      if (bestDailyKm === null || entry.km > bestDailyKm) {
        bestDailyKm = entry.km;
        bestDailyDate = dt;
      }
      if (
        pace !== null &&
        entry.timedKm >= 1 &&
        (bestPaceSecKm === null || pace < bestPaceSecKm)
      ) {
        bestPaceSecKm = pace;
        bestPaceDate = dt;
      }
    }

    return {
      activity: "run",
      unit: "km",
      activeDays: points.length,
      cumulativeValue: cumulativeKm,
      cumulativeDurationSec: cumulativeSec,
      averageDailyValue:
        points.length > 0 ? roundKm(cumulativeKm / points.length) : null,
      bestDailyValue: bestDailyKm,
      bestDailyDate,
      bestSingleSetReps: null,
      bestPaceSecKm,
      bestPaceDate,
      pointsChronological: points,
    };
  }

  // Strength activity
  const matchingByDate = new Map<string, WorkoutSet[]>();
  let bestSingleSetReps: number | null = null;

  for (const s of sets) {
    if (s.exercise !== activity || s.reps <= 0) continue;
    const list = matchingByDate.get(s.date) ?? [];
    list.push(s);
    matchingByDate.set(s.date, list);
    if (
      s.entryKind !== "total" &&
      (bestSingleSetReps === null || s.reps > bestSingleSetReps)
    ) {
      bestSingleSetReps = s.reps;
    }
  }

  const resolvedDurMap = buildResolvedStrengthDurationMap(sets, durations);
  let cumulativeDur = 0;
  for (const [key, sec] of resolvedDurMap.entries()) {
    if (key.endsWith(`:${activity}`)) {
      cumulativeDur += sec;
    }
  }

  const sortedDates = Array.from(matchingByDate.keys()).sort();
  const points: ActivityDayPoint[] = [];
  let prevReps: number | null = null;
  let cumulativeReps = 0;
  let bestDailyValue: number | null = null;
  let bestDailyDate: string | null = null;

  for (const dt of sortedDates) {
    const daySets = (matchingByDate.get(dt) ?? []).sort(
      (a, b) => a.setNo - b.setNo,
    );
    const totalReps = daySets.reduce((acc, item) => acc + item.reps, 0);
    const allTotal =
      daySets.length > 0 && daySets.every((item) => item.entryKind === "total");
    const dur = resolvedDurMap.get(`${dt}:${activity}`) ?? 0;
    const delta = prevReps !== null ? totalReps - prevReps : null;
    points.push({
      date: dt,
      value: totalReps,
      entryCount: daySets.length,
      segments: daySets.map((item) => item.reps),
      isTotalOnly: allTotal,
      durationSec: dur,
      paceSecKm: null,
      deltaFromPrev: delta,
    });

    prevReps = totalReps;
    cumulativeReps += totalReps;
    if (bestDailyValue === null || totalReps > bestDailyValue) {
      bestDailyValue = totalReps;
      bestDailyDate = dt;
    }
  }

  return {
    activity,
    unit: "개",
    activeDays: points.length,
    cumulativeValue: cumulativeReps,
    cumulativeDurationSec: cumulativeDur,
    averageDailyValue:
      points.length > 0 ? Math.round(cumulativeReps / points.length) : null,
    bestDailyValue,
    bestDailyDate,
    bestSingleSetReps,
    bestPaceSecKm: null,
    bestPaceDate: null,
    pointsChronological: points,
  };
}

export interface DateActivityOverviewItem {
  key: ActivityKey;
  label: string;
  primaryText: string;
  secondaryText: string | null;
}

export interface DateOverview {
  date: string;
  hasAnyActivity: boolean;
  totalDurationSec: number;
  activeKeys: ActivityKey[];
  items: DateActivityOverviewItem[];
}

export function summarizeDateOverview(
  date: string,
  sets: WorkoutSet[],
  durations: ExerciseDuration[],
  runs: RunningLog[],
): DateOverview {
  const items: DateActivityOverviewItem[] = [];
  const activeKeys: ActivityKey[] = [];
  let totalDurationSec = 0;

  for (const ex of STRENGTH_KEYS) {
    const summary = summarizeStrengthDay(date, ex, sets, durations);
    if (summary.totalReps > 0) {
      activeKeys.push(ex);
      totalDurationSec += summary.durationSec;
      const parts: string[] = [
        summary.isTotalOnly ? "총합 기록" : `${summary.setCount}세트`,
      ];
      if (summary.durationSec > 0) {
        parts.push(formatDurationCompact(summary.durationSec));
      }
      items.push({
        key: ex,
        label: ACTIVITY_META[ex].label,
        primaryText: `${summary.totalReps}개`,
        secondaryText: parts.join(" · "),
      });
    }
  }

  const runSummary = summarizeRunDay(date, runs);
  if (runSummary.totalDistanceKm > 0) {
    activeKeys.push("run");
    totalDurationSec += runSummary.totalDurationSec;
    const parts: string[] = [];
    if (runSummary.totalDurationSec > 0) {
      parts.push(formatDurationCompact(runSummary.totalDurationSec));
    }
    if (runSummary.avgPaceSecKm !== null) {
      parts.push(formatPace(runSummary.avgPaceSecKm));
    }
    items.push({
      key: "run",
      label: ACTIVITY_META.run.label,
      primaryText: `${runSummary.totalDistanceKm}km`,
      secondaryText: parts.length > 0 ? parts.join(" · ") : null,
    });
  }

  return {
    date,
    hasAnyActivity: items.length > 0,
    totalDurationSec,
    activeKeys,
    items,
  };
}

export function pickInitialActivityForDate(
  date: string,
  sets: WorkoutSet[],
  runs: RunningLog[],
): ActivityKey {
  for (const key of ACTIVITY_KEYS) {
    if (key === "run") {
      if (runs.some((r) => r.date === date && r.distanceKm > 0)) return "run";
    } else if (
      sets.some((s) => s.date === date && s.exercise === key && s.reps > 0)
    ) {
      return key;
    }
  }
  return "pushup";
}

/**
 * Returns the user's own most recently logged rep counts for `exercise`
 * (up to `limit` unique values), falling back gently only on fresh accounts.
 */
export function getRecentStrengthSetValues(
  exercise: StrengthKey,
  sets: readonly WorkoutSet[],
  limit = 3,
): number[] {
  const normalSets = sets
    .filter(
      (s) => s.exercise === exercise && s.reps > 0 && s.entryKind !== "total",
    )
    .sort((a, b) =>
      a.date !== b.date ? (a.date > b.date ? -1 : 1) : b.setNo - a.setNo,
    );

  const unique: number[] = [];
  for (const s of normalSets) {
    if (!unique.includes(s.reps)) {
      unique.push(s.reps);
      if (unique.length >= limit) return unique;
    }
  }

  for (const fallback of DEFAULT_RECENT_REPS[exercise]) {
    if (unique.length >= limit) break;
    if (!unique.includes(fallback)) unique.push(fallback);
  }
  return unique;
}

/**
 * Picks the 1-tap quick-add rep count for `(date, exercise)`:
 * today's last normal set -> most recent historical normal set -> gentle default.
 */
export function getAdaptiveLastStrengthReps(
  date: string,
  exercise: StrengthKey,
  sets: readonly WorkoutSet[],
): number {
  const todayNormal = sets
    .filter(
      (s) =>
        s.date === date &&
        s.exercise === exercise &&
        s.reps > 0 &&
        s.entryKind !== "total",
    )
    .sort((a, b) => b.setNo - a.setNo);

  if (todayNormal[0]) {
    return todayNormal[0].reps;
  }

  const recent = getRecentStrengthSetValues(exercise, sets, 1);
  return recent[0] ?? DEFAULT_RECENT_REPS[exercise][0] ?? 20;
}

/**
 * Returns the user's own most recently logged running distances (up to `limit` unique values).
 */
export function getRecentRunDistancesKm(
  runs: readonly RunningLog[],
  limit = 3,
): number[] {
  const ordered = [...runs]
    .filter((r) => r.distanceKm > 0)
    .sort((a, b) => (a.date !== b.date ? (a.date > b.date ? -1 : 1) : 0));

  const unique: number[] = [];
  for (const r of ordered) {
    const val = roundKm(r.distanceKm);
    if (!unique.includes(val)) {
      unique.push(val);
      if (unique.length >= limit) return unique;
    }
  }

  for (const fallback of DEFAULT_RECENT_RUN_KM) {
    if (unique.length >= limit) break;
    if (!unique.includes(fallback)) unique.push(fallback);
  }
  return unique;
}

export interface RhythmDayCell {
  date: string;
  dayNumber: number;
  activeMovementCount: number; // 0..4
  isToday: boolean;
  isFuture: boolean;
}

export interface RecentRhythmSummary {
  cells: RhythmDayCell[]; // 28 cells (4 Monday-first weeks)
  activeDaysCount: number;
  trackedDaysCount: number;
}

/**
 * Builds a Monday-aligned 4-week (28-day) rhythm heatmap ending on the current week.
 */
export function computeRecentRhythmGrid(
  todayIso: string,
  sets: readonly WorkoutSet[],
  runs: readonly RunningLog[],
  weeks = 4,
): RecentRhythmSummary {
  const byDateMovements = new Map<string, Set<ActivityKey>>();
  for (const s of sets) {
    if (s.reps <= 0) continue;
    const setForDay = byDateMovements.get(s.date) ?? new Set<ActivityKey>();
    setForDay.add(s.exercise);
    byDateMovements.set(s.date, setForDay);
  }
  for (const r of runs) {
    if (r.distanceKm <= 0) continue;
    const setForDay = byDateMovements.get(r.date) ?? new Set<ActivityKey>();
    setForDay.add("run");
    byDateMovements.set(r.date, setForDay);
  }

  const currentMonday = getMondayOfWeek(todayIso);
  const startMonday = addCalendarDays(currentMonday, -(weeks - 1) * 7);
  const totalCells = weeks * 7;

  const cells: RhythmDayCell[] = [];
  let activeDaysCount = 0;
  let trackedDaysCount = 0;

  for (let i = 0; i < totalCells; i += 1) {
    const dt = addCalendarDays(startMonday, i);
    const dayNum = Number(dt.slice(8, 10));
    const count = byDateMovements.get(dt)?.size ?? 0;
    const isFuture = dt > todayIso;
    if (!isFuture) {
      trackedDaysCount += 1;
      if (count > 0) activeDaysCount += 1;
    }
    cells.push({
      date: dt,
      dayNumber: dayNum,
      activeMovementCount: count,
      isToday: dt === todayIso,
      isFuture,
    });
  }

  return {
    cells,
    activeDaysCount,
    trackedDaysCount,
  };
}
