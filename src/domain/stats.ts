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

export interface StrengthDaySummary {
  date: string;
  exercise: StrengthKey;
  totalReps: number;
  setCount: number;
  isTotalOnly: boolean;
  durationSec: number;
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
  return {
    date,
    exercise,
    totalReps,
    setCount: matchingSets.length,
    isTotalOnly,
    durationSec: durationEntry?.durationSec ?? 0,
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
      ? (durations.find(
          (d) => d.date === previousDate && d.exercise === exercise,
        )?.durationSec ?? 0)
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

  const items: WeeklyActivityComparisonItem[] = [];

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
    for (const d of durations) {
      if (d.exercise === ex && inThisWeek(d.date)) {
        thisDur += d.durationSec;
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

  const thisStrengthDur = durations
    .filter((d) => inThisWeek(d.date))
    .reduce((acc, d) => acc + d.durationSec, 0);
  const lastStrengthDur = durations
    .filter((d) => inLastWeek(d.date))
    .reduce((acc, d) => acc + d.durationSec, 0);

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
      { km: number; sec: number; timedKm: number; timedSec: number; count: number }
    >();
    for (const r of runs) {
      if (r.distanceKm <= 0) continue;
      const prev = map.get(r.date) ?? {
        km: 0,
        sec: 0,
        timedKm: 0,
        timedSec: 0,
        count: 0,
      };
      const hasTime = r.durationSec > 0;
      map.set(r.date, {
        km: roundKm(prev.km + r.distanceKm),
        sec: prev.sec + Math.max(0, r.durationSec),
        timedKm: prev.timedKm + (hasTime ? r.distanceKm : 0),
        timedSec: prev.timedSec + (hasTime ? r.durationSec : 0),
        count: prev.count + 1,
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
      bestDailyValue: bestDailyKm,
      bestDailyDate,
      bestSingleSetReps: null,
      bestPaceSecKm,
      bestPaceDate,
      pointsChronological: points,
    };
  }

  // Strength activity
  const map = new Map<
    string,
    { reps: number; count: number; allTotal: boolean }
  >();
  let bestSingleSetReps: number | null = null;

  for (const s of sets) {
    if (s.exercise !== activity || s.reps <= 0) continue;
    const prev = map.get(s.date) ?? { reps: 0, count: 0, allTotal: true };
    const isTotal = s.entryKind === "total";
    map.set(s.date, {
      reps: prev.reps + s.reps,
      count: prev.count + 1,
      allTotal: prev.allTotal && isTotal,
    });
    if (!isTotal && (bestSingleSetReps === null || s.reps > bestSingleSetReps)) {
      bestSingleSetReps = s.reps;
    }
  }

  const durByDate = new Map<string, number>();
  let cumulativeDur = 0;
  for (const d of durations) {
    if (d.exercise !== activity || d.durationSec <= 0) continue;
    durByDate.set(d.date, d.durationSec);
    cumulativeDur += d.durationSec;
  }

  const sortedDates = Array.from(map.keys()).sort();
  const points: ActivityDayPoint[] = [];
  let prevReps: number | null = null;
  let cumulativeReps = 0;
  let bestDailyValue: number | null = null;
  let bestDailyDate: string | null = null;

  for (const dt of sortedDates) {
    const entry = map.get(dt)!;
    const dur = durByDate.get(dt) ?? 0;
    const delta = prevReps !== null ? entry.reps - prevReps : null;
    points.push({
      date: dt,
      value: entry.reps,
      entryCount: entry.count,
      isTotalOnly: entry.allTotal,
      durationSec: dur,
      paceSecKm: null,
      deltaFromPrev: delta,
    });

    prevReps = entry.reps;
    cumulativeReps += entry.reps;
    if (bestDailyValue === null || entry.reps > bestDailyValue) {
      bestDailyValue = entry.reps;
      bestDailyDate = dt;
    }
  }

  return {
    activity,
    unit: "개",
    activeDays: points.length,
    cumulativeValue: cumulativeReps,
    cumulativeDurationSec: cumulativeDur,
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
  // 1. If any activity is already logged on `date`, pick the first active one in order
  for (const key of ACTIVITY_KEYS) {
    if (key === "run") {
      if (runs.some((r) => r.date === date && r.distanceKm > 0)) return "run";
    } else if (sets.some((s) => s.date === date && s.exercise === key && s.reps > 0)) {
      return key;
    }
  }
  // 2. Default to pushup
  return "pushup";
}
