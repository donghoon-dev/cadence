import { describe, expect, it } from "vitest";
import {
  type ExerciseDuration,
  type RunningLog,
  type WorkoutSet,
  addCalendarDays,
  calculatePaceSecPerKm,
  computeActivitySeries,
  computeRecentRhythmGrid,
  computeRunDelta,
  computeStrengthDelta,
  computeWeekStrip,
  computeWeeklyComparison,
  exportDailySummariesCsv,
  exportSummaryMarkdown,
  formatClockTime,
  formatDuration,
  formatDurationCompact,
  formatPace,
  formatPaceDelta,
  getAdaptiveLastStrengthReps,
  getMondayOfWeek,
  getMonthCalendarGrid,
  getRecentStrengthSetValues,
  normalizeStrengthKey,
  pickInitialActivityForDate,
  summarizeDateOverview,
  summarizeStrengthDay,
} from "./index";

describe("date & pace utilities", () => {
  it("computes ISO week Monday accurately across Sunday and mid-week dates", () => {
    expect(getMondayOfWeek("2026-12-02")).toBe("2026-11-30"); // Wednesday -> Monday
    expect(getMondayOfWeek("2026-12-06")).toBe("2026-11-30"); // Sunday -> Monday
    expect(getMondayOfWeek("2026-11-30")).toBe("2026-11-30"); // Monday -> Monday
  });

  it("formats durations and running paces cleanly", () => {
    expect(formatDuration(75)).toBe("01:15");
    expect(formatDuration(3665)).toBe("1:01:05");
    expect(formatDurationCompact(0)).toBe("0초");
    expect(formatDurationCompact(480)).toBe("8분");
    expect(formatDurationCompact(500)).toBe("8분 20초");

    const pace = calculatePaceSecPerKm(5, 1620);
    expect(pace).toBe(324);
    expect(formatPace(pace)).toBe(`5'24"/km`);
    expect(formatPaceDelta(-12)).toBe(`-0'12"/km`);
    expect(formatPaceDelta(8)).toBe(`+0'08"/km`);
  });

  it("builds a complete Monday-first calendar grid", () => {
    const grid = getMonthCalendarGrid(2026, 11); // December 2026
    expect(grid.length % 7).toBe(0);
    expect(grid[0]?.date).toBe("2026-11-30");
    expect(grid.some((c) => c.date === "2026-12-31" && c.inCurrentMonth)).toBe(
      true,
    );
  });

  it("normalizes legacy split_squat into squat", () => {
    expect(normalizeStrengthKey("split_squat")).toBe("squat");
    expect(normalizeStrengthKey("squat")).toBe("squat");
    expect(normalizeStrengthKey("pushup")).toBe("pushup");
    expect(normalizeStrengthKey("pullup")).toBe("pullup");
    expect(normalizeStrengthKey("side_plank")).toBeNull();
  });
});

describe("cumulative strength & running delta engine", () => {
  const sampleSets: WorkoutSet[] = [
    {
      id: "s1",
      sessionId: "sess-1",
      date: "2026-11-29",
      exercise: "pushup",
      setNo: 1,
      reps: 20,
      entryKind: "set",
    },
    {
      id: "s2",
      sessionId: "sess-1",
      date: "2026-11-29",
      exercise: "pushup",
      setNo: 2,
      reps: 25,
      entryKind: "set",
    },
    {
      id: "s3",
      sessionId: "sess-2",
      date: "2026-12-02",
      exercise: "pushup",
      setNo: 1,
      reps: 20,
      entryKind: "set",
    },
    {
      id: "s4",
      sessionId: "sess-2",
      date: "2026-12-02",
      exercise: "pushup",
      setNo: 2,
      reps: 20,
      entryKind: "set",
    },
    {
      id: "s5",
      sessionId: "sess-2",
      date: "2026-12-02",
      exercise: "pushup",
      setNo: 3,
      reps: 15,
      entryKind: "set",
    },
    {
      id: "s6",
      sessionId: "sess-3",
      date: "2026-12-01",
      exercise: "pullup",
      setNo: 1,
      reps: 8,
      entryKind: "set",
    },
  ];

  const sampleDurations: ExerciseDuration[] = [
    { date: "2026-11-29", exercise: "pushup", durationSec: 360 },
    { date: "2026-12-02", exercise: "pushup", durationSec: 480 },
  ];

  const sampleRuns: RunningLog[] = [
    {
      id: "r1",
      sessionId: null,
      date: "2026-11-28",
      distanceKm: 5,
      durationSec: 1650, // 5'30"/km
      paceSecKm: 330,
      notes: null,
    },
    {
      id: "r2",
      sessionId: null,
      date: "2026-12-02",
      distanceKm: 6,
      durationSec: 1920, // 5'20"/km
      paceSecKm: 320,
      notes: "상쾌함",
    },
  ];

  it("compares today's accumulated reps & duration against the last active day for that exercise", () => {
    const delta = computeStrengthDelta(
      "2026-12-02",
      "pushup",
      sampleSets,
      sampleDurations,
    );
    expect(delta.todayReps).toBe(55);
    expect(delta.todaySetCount).toBe(3);
    expect(delta.todayDurationSec).toBe(480);
    expect(delta.previousDate).toBe("2026-11-29");
    expect(delta.previousReps).toBe(45);
    expect(delta.repsDelta).toBe(10);
    expect(delta.durationDeltaSec).toBe(120);
    expect(delta.isNewDailyBest).toBe(true);
  });

  it("shows previous baseline without a misleading delta when today has 0 reps", () => {
    const delta = computeStrengthDelta(
      "2026-12-02",
      "pullup",
      sampleSets,
      sampleDurations,
    );
    expect(delta.todayReps).toBe(0);
    expect(delta.previousDate).toBe("2026-12-01");
    expect(delta.previousReps).toBe(8);
    expect(delta.repsDelta).toBeNull();
    expect(delta.isNewDailyBest).toBe(false);
  });

  it("computes running distance and pace deltas accurately", () => {
    const runDelta = computeRunDelta("2026-12-02", sampleRuns);
    expect(runDelta.todayDistanceKm).toBe(6);
    expect(runDelta.previousDate).toBe("2026-11-28");
    expect(runDelta.previousDistanceKm).toBe(5);
    expect(runDelta.distanceDeltaKm).toBe(1);
    expect(runDelta.paceDeltaSecKm).toBe(-10); // 10 sec/km faster
    expect(runDelta.isNewDistanceBest).toBe(true);
  });

  it("aggregates weekly comparison (this week vs last week) and week activity strip", () => {
    const weekly = computeWeeklyComparison(
      "2026-12-02",
      sampleSets,
      sampleDurations,
      sampleRuns,
    );
    expect(weekly.weekStart).toBe("2026-11-30");
    expect(weekly.thisWeekActiveDays).toBe(2); // Dec 1 (pullup), Dec 2 (pushup + run)
    expect(weekly.lastWeekActiveDays).toBe(2); // Nov 28 (run), Nov 29 (pushup)

    const pushupWeekly = weekly.items.find((i) => i.key === "pushup")!;
    expect(pushupWeekly.thisWeekTotal).toBe(55);
    expect(pushupWeekly.lastWeekTotal).toBe(45);
    expect(pushupWeekly.delta).toBe(10);

    const runWeekly = weekly.items.find((i) => i.key === "run")!;
    expect(runWeekly.thisWeekTotal).toBe(6);
    expect(runWeekly.lastWeekTotal).toBe(5);
    expect(runWeekly.delta).toBe(1);

    const strip = computeWeekStrip(
      "2026-12-02",
      "2026-12-02",
      sampleSets,
      sampleRuns,
    );
    expect(strip).toHaveLength(7);
    expect(strip[1]?.date).toBe(addCalendarDays("2026-11-30", 1));
    expect(strip[1]?.hasActivity).toBe(true);
    expect(strip[2]?.isSelected).toBe(true);
  });

  it("computes chronological series, personal bests, and date overview", () => {
    const pushupSeries = computeActivitySeries(
      "pushup",
      sampleSets,
      sampleDurations,
      sampleRuns,
    );
    expect(pushupSeries.activeDays).toBe(2);
    expect(pushupSeries.cumulativeValue).toBe(100);
    expect(pushupSeries.bestDailyValue).toBe(55);
    expect(pushupSeries.bestSingleSetReps).toBe(25);
    expect(pushupSeries.pointsChronological[1]?.deltaFromPrev).toBe(10);

    const runSeries = computeActivitySeries(
      "run",
      sampleSets,
      sampleDurations,
      sampleRuns,
    );
    expect(runSeries.cumulativeValue).toBe(11);
    expect(runSeries.bestPaceSecKm).toBe(320);

    const overview = summarizeDateOverview(
      "2026-12-02",
      sampleSets,
      sampleDurations,
      sampleRuns,
    );
    expect(overview.hasAnyActivity).toBe(true);
    expect(overview.items).toHaveLength(2);
    expect(pickInitialActivityForDate("2026-12-01", sampleSets, sampleRuns)).toBe(
      "pullup",
    );
  });

  it("exports CSV and Markdown summaries cleanly", () => {
    const csv = exportDailySummariesCsv(sampleSets, sampleDurations, sampleRuns);
    expect(csv).toContain("팔굽혀펴기,55,3");
    expect(csv).toContain("달리기,,1,6,1920");

    const md = exportSummaryMarkdown(
      "2026-12-02",
      sampleSets,
      sampleDurations,
      sampleRuns,
    );
    expect(md).toContain("# Cadence 운동 기록 요약 (2026-12-02)");
    expect(md).toContain("**팔굽혀펴기**: 총 100개");
    expect(md).toContain("**달리기**: 총 11km");
  });

  it("handles retroactive total-only strength logs without skewing single-set PR", () => {
    const setsWithTotal: WorkoutSet[] = [
      ...sampleSets,
      {
        id: "s-total",
        sessionId: "sess-4",
        date: "2026-12-03",
        exercise: "pushup",
        setNo: 1,
        reps: 100,
        entryKind: "total",
      },
    ];

    const series = computeActivitySeries("pushup", setsWithTotal, [], []);
    expect(series.bestDailyValue).toBe(100);
    expect(series.bestSingleSetReps).toBe(25);
    expect(series.pointsChronological[2]?.isTotalOnly).toBe(true);

    const overview = summarizeDateOverview("2026-12-03", setsWithTotal, [], []);
    expect(overview.items[0]?.secondaryText).toBe("총합 기록");

    const md = exportSummaryMarkdown("2026-12-03", setsWithTotal, [], []);
    expect(md).toContain("팔굽혀펴기 100개 (총합 기록)");
  });

  it("handles untimed running logs gracefully in deltas, series, and exports", () => {
    const runsWithUntimed: RunningLog[] = [
      ...sampleRuns,
      {
        id: "r3",
        sessionId: null,
        date: "2026-12-03",
        distanceKm: 7.5,
        durationSec: 0,
        paceSecKm: null,
        notes: null,
      },
    ];

    const delta = computeRunDelta("2026-12-03", runsWithUntimed);
    expect(delta.todayDistanceKm).toBe(7.5);
    expect(delta.todayDurationSec).toBe(0);
    expect(delta.todayPaceSecKm).toBeNull();
    expect(delta.distanceDeltaKm).toBe(1.5);
    expect(delta.paceDeltaSecKm).toBeNull();
    expect(delta.isNewDistanceBest).toBe(true);

    const series = computeActivitySeries("run", [], [], runsWithUntimed);
    expect(series.bestDailyValue).toBe(7.5);
    expect(series.bestPaceSecKm).toBe(320);

    const overview = summarizeDateOverview("2026-12-03", [], [], runsWithUntimed);
    expect(overview.items[0]?.primaryText).toBe("7.5km");
    expect(overview.items[0]?.secondaryText).toBeNull();

    const csv = exportDailySummariesCsv([], [], runsWithUntimed);
    expect(csv).toContain("2026-12-03,달리기,,1,7.5,,,,");
  });

  it("formats recorded ISO timestamps as 24-hour HH:mm and ignores invalid values", () => {
    const localDt = new Date(2026, 11, 8, 19, 5, 0);
    expect(formatClockTime(localDt.toISOString())).toBe("19:05");
    expect(formatClockTime(null)).toBeNull();
    expect(formatClockTime(undefined)).toBeNull();
    expect(formatClockTime("not-a-date")).toBeNull();
  });

  it("sums per-set stopwatch elapsedSec automatically into daily, weekly, and series durations", () => {
    const timedSets: WorkoutSet[] = [
      {
        id: "ts1",
        sessionId: "sess-t",
        date: "2026-12-10",
        exercise: "pushup",
        setNo: 1,
        reps: 20,
        entryKind: "set",
        elapsedSec: 40,
      },
      {
        id: "ts2",
        sessionId: "sess-t",
        date: "2026-12-10",
        exercise: "pushup",
        setNo: 2,
        reps: 25,
        entryKind: "set",
        elapsedSec: 53,
      },
      {
        id: "ts3",
        sessionId: "sess-t",
        date: "2026-12-10",
        exercise: "pushup",
        setNo: 3,
        reps: 20,
        entryKind: "set",
        elapsedSec: null,
      },
    ];

    const day = summarizeStrengthDay("2026-12-10", "pushup", timedSets, []);
    expect(day.totalReps).toBe(65);
    expect(day.timedSetCount).toBe(2);
    expect(day.timedSetsSec).toBe(93);
    expect(day.durationSec).toBe(93);

    const weekly = computeWeeklyComparison("2026-12-10", timedSets, [], []);
    expect(weekly.thisWeekTotalDurationSec).toBe(93);

    const series = computeActivitySeries("pushup", timedSets, [], []);
    expect(series.cumulativeDurationSec).toBe(93);
    expect(series.averageDailyValue).toBe(65);
    expect(series.pointsChronological[0]?.segments).toEqual([20, 25, 20]);
  });

  it("derives adaptive recent rep values and 28-day rhythm cells cleanly", () => {
    const recents = getRecentStrengthSetValues("pushup", sampleSets, 3);
    expect(recents).toEqual([15, 20, 25]);
    expect(getAdaptiveLastStrengthReps("2026-12-10", "pushup", sampleSets)).toBe(
      15,
    );

    const rhythm = computeRecentRhythmGrid("2026-12-02", sampleSets, sampleRuns);
    expect(rhythm.cells).toHaveLength(28);
    expect(rhythm.activeDaysCount).toBe(4);
  });
});
