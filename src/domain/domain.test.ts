import { describe, expect, it } from "vitest";
import {
  EXERCISE_CATALOG,
  RUNNING_GOALS,
  STRENGTH_EXERCISE_ORDER,
  UPPER_BODY_MAX_GOALS,
  WEEKLY_SCHEDULE_PRESETS,
  advanceRunningWeek,
  applySingleDateSlotOverride,
  buildProgramFromOnboarding,
  calculatePaceSecPerKm,
  createBaselinePersonalRecords,
  createBaselineRunningLogs,
  createCleanProgramState,
  createInitialProgramState,
  derive5kTargetFrom10k,
  derivePaceZones,
  detectRunningPrs,
  detectStrengthPrs,
  evaluateExerciseSession,
  evaluateMaxTestReminder,
  evaluateUpperBodyGoals,
  evaluateWeeklyVolumeGuardrail,
  formatDuration,
  formatPace,
  formatWorkoutsCsv,
  formatWorkoutsMarkdown,
  getDayOfWeekIndex,
  parseDurationInput,
  programStateSchema,
  recommendInitialExerciseStages,
  replacePersonalRecordForMetric,
  resolveCycleWeekPlan,
  resolveEffectivePrescription,
  resolvePostSessionStage,
  resolvePreferences,
  resolveTodayRoutine,
  sumWeeklyRunningKm,
  swapDateSlots,
  transitionUpperBodyToMaintenance,
} from "./index";

describe("Cadence Domain Engine — Catalog & Ladders", () => {
  it("exposes all 5 minimal bodyweight & core exercises with beginner entry stages", () => {
    expect(STRENGTH_EXERCISE_ORDER).toEqual([
      "pullup",
      "pushup",
      "split_squat",
      "leg_raise",
      "side_plank",
    ]);

    expect(EXERCISE_CATALOG.pullup.variations.map((v) => v.key)).toEqual([
      "negative",
      "band_assisted",
      "standard_low",
      "standard",
      "weighted_3_5kg",
      "l_sit",
      "maintenance",
    ]);

    expect(EXERCISE_CATALOG.pushup.variations.map((v) => v.key)).toEqual([
      "incline",
      "knee",
      "standard_low",
      "standard",
      "decline",
      "diamond",
      "archer",
      "maintenance",
    ]);

    expect(EXERCISE_CATALOG.leg_raise.variations.map((v) => v.key)).toEqual([
      "reverse_crunch",
      "bent_knee_3s",
      "one_leg_straight",
      "straight_leg_3s",
      "hanging_knee_raise",
      "hanging_leg_raise",
    ]);

    expect(EXERCISE_CATALOG.side_plank.variations.map((v) => v.key)).toEqual([
      "knee_side_plank_20s",
      "standard_30s",
      "standard_45s",
      "top_leg_raise_30s",
      "copenhagen_20s",
    ]);

    expect(EXERCISE_CATALOG.split_squat.variations.map((v) => v.key)).toEqual([
      "assisted_split_squat",
      "split_squat",
      "bulgarian",
      "bulgarian_weighted",
    ]);
  });

  it("keeps all catalog copy emoji-free and includes required safety notes", () => {
    const emojiRegex = /\p{Extended_Pictographic}/u;
    for (const key of STRENGTH_EXERCISE_ORDER) {
      const def = EXERCISE_CATALOG[key];
      expect(emojiRegex.test(def.label)).toBe(false);
      if (def.safetyNote) {
        expect(emojiRegex.test(def.safetyNote)).toBe(false);
      }
      for (const v of def.variations) {
        expect(emojiRegex.test(v.label)).toBe(false);
        expect(emojiRegex.test(v.promotionCriterion)).toBe(false);
      }
    }
    expect(EXERCISE_CATALOG.split_squat.safetyNote).toContain("회전 의자");
    expect(EXERCISE_CATALOG.leg_raise.formCheckLabel).toContain("허리 뜸");
  });

  it("resolves effective prescriptions with sub-step overrides", () => {
    const basePlank = resolveEffectivePrescription("side_plank", {
      variation: "standard_30s",
      consecutiveFails: 0,
    });
    expect(basePlank.sets).toBe(2);
    expect(basePlank.targetHoldSec).toBe(30);
    expect(basePlank.displayLabel).toBe("2 × 30초 / 쪽");

    const steppedBulgarian = resolveEffectivePrescription("split_squat", {
      variation: "bulgarian",
      consecutiveFails: 0,
      repsOverride: 10,
    });
    expect(steppedBulgarian.sets).toBe(3);
    expect(steppedBulgarian.targetReps).toBe(10);
    expect(steppedBulgarian.displayLabel).toBe("3 × 10 / 다리");
  });
});

describe("Cadence Domain Engine — Progression, Demotion & Maintenance", () => {
  it("holds 2-RIR upper-body stage when working sets pass but final set has < +2 reps headroom", () => {
    const evalResult = evaluateExerciseSession(
      "pullup",
      { variation: "standard", consecutiveFails: 1 },
      [
        { setNo: 1, reps: 8, holdSec: null, rpe: 7, formIssue: false },
        { setNo: 2, reps: 8, holdSec: null, rpe: 8, formIssue: false },
        { setNo: 3, reps: 9, holdSec: null, rpe: 8, formIssue: false },
      ],
    );

    expect(evalResult.action).toBe("hold");
    expect(evalResult.requiresConfirmation).toBe(false);
    // Resets previous consecutiveFails because target 3x8 was met
    expect(evalResult.autoNextStage.consecutiveFails).toBe(0);
  });

  it("recommends variation promotion when pullup 2-RIR final set reaches target + 2", () => {
    const evalResult = evaluateExerciseSession(
      "pullup",
      { variation: "standard", consecutiveFails: 0 },
      [
        { setNo: 1, reps: 8, holdSec: null, rpe: 7, formIssue: false },
        { setNo: 2, reps: 8, holdSec: null, rpe: 7.5, formIssue: false },
        { setNo: 3, reps: 10, holdSec: null, rpe: 8, formIssue: false },
      ],
    );

    expect(evalResult.action).toBe("promote_variation");
    expect(evalResult.requiresConfirmation).toBe(true);
    expect(evalResult.promotedStage).toEqual({
      variation: "weighted_3_5kg",
      consecutiveFails: 0,
    });

    expect(resolvePostSessionStage(evalResult, true).variation).toBe(
      "weighted_3_5kg",
    );
    expect(resolvePostSessionStage(evalResult, false).variation).toBe(
      "standard",
    );
  });

  it("holds stage even when reps are high if effort is RPE >= 9", () => {
    const evalResult = evaluateExerciseSession(
      "pushup",
      { variation: "standard", consecutiveFails: 0 },
      [
        { setNo: 1, reps: 12, holdSec: null, rpe: 8, formIssue: false },
        { setNo: 2, reps: 12, holdSec: null, rpe: 8.5, formIssue: false },
        { setNo: 3, reps: 15, holdSec: null, rpe: 9.5, formIssue: false },
      ],
    );

    expect(evalResult.action).toBe("hold");
    expect(evalResult.promotedStage).toBeNull();
  });

  it("immediately demotes leg_raise by 1 stage when formIssue is flagged", () => {
    const evalResult = evaluateExerciseSession(
      "leg_raise",
      { variation: "bent_knee_3s", consecutiveFails: 0 },
      [
        { setNo: 1, reps: 10, holdSec: null, rpe: 8, formIssue: false },
        { setNo: 2, reps: 10, holdSec: null, rpe: 8, formIssue: true },
        { setNo: 3, reps: 8, holdSec: null, rpe: 9, formIssue: true },
      ],
    );

    expect(evalResult.action).toBe("demote_variation");
    expect(evalResult.autoNextStage).toEqual({
      variation: "reverse_crunch",
      consecutiveFails: 0,
    });
  });

  it("tracks consecutive failed sessions and demotes on the 2nd consecutive failure", () => {
    const firstMiss = evaluateExerciseSession(
      "leg_raise",
      { variation: "one_leg_straight", consecutiveFails: 0 },
      [
        { setNo: 1, reps: 10, holdSec: null, rpe: 8, formIssue: false },
        { setNo: 2, reps: 9, holdSec: null, rpe: 8.5, formIssue: false },
        { setNo: 3, reps: 8, holdSec: null, rpe: 9, formIssue: false },
      ],
    );

    expect(firstMiss.action).toBe("hold");
    expect(firstMiss.autoNextStage).toEqual({
      variation: "one_leg_straight",
      consecutiveFails: 1,
    });

    const secondMiss = evaluateExerciseSession(
      "leg_raise",
      firstMiss.autoNextStage,
      [
        { setNo: 1, reps: 10, holdSec: null, rpe: 8, formIssue: false },
        { setNo: 2, reps: 8, holdSec: null, rpe: 9, formIssue: false },
        { setNo: 3, reps: 7, holdSec: null, rpe: 9, formIssue: false },
      ],
    );

    expect(secondMiss.action).toBe("demote_variation");
    expect(secondMiss.autoNextStage).toEqual({
      variation: "bent_knee_3s",
      consecutiveFails: 0,
    });
  });

  it("steps Bulgarian split squat through 3x8 -> 3x10 -> 3x12 before weighted stage", () => {
    const s8 = evaluateExerciseSession(
      "split_squat",
      { variation: "bulgarian", consecutiveFails: 0 },
      [
        { setNo: 1, reps: 8, holdSec: null, rpe: 7.5, formIssue: false },
        { setNo: 2, reps: 8, holdSec: null, rpe: 8, formIssue: false },
        { setNo: 3, reps: 8, holdSec: null, rpe: 8, formIssue: false },
      ],
    );
    expect(s8.action).toBe("step_up_prescription");
    expect(s8.promotedStage).toEqual({
      variation: "bulgarian",
      consecutiveFails: 0,
      repsOverride: 10,
    });

    const s10 = evaluateExerciseSession("split_squat", s8.promotedStage!, [
      { setNo: 1, reps: 10, holdSec: null, rpe: 7.5, formIssue: false },
      { setNo: 2, reps: 10, holdSec: null, rpe: 8, formIssue: false },
      { setNo: 3, reps: 10, holdSec: null, rpe: 8, formIssue: false },
    ]);
    expect(s10.action).toBe("step_up_prescription");
    expect(s10.promotedStage?.repsOverride).toBe(12);

    const s12 = evaluateExerciseSession("split_squat", s10.promotedStage!, [
      { setNo: 1, reps: 12, holdSec: null, rpe: 8, formIssue: false },
      { setNo: 2, reps: 12, holdSec: null, rpe: 8, formIssue: false },
      { setNo: 3, reps: 12, holdSec: null, rpe: 8, formIssue: false },
    ]);
    expect(s12.action).toBe("promote_variation");
    expect(s12.promotedStage).toEqual({
      variation: "bulgarian_weighted",
      consecutiveFails: 0,
    });
  });

  it("steps side_plank standard_30s from 2 sets -> 3 sets -> standard_45s", () => {
    const step2to3 = evaluateExerciseSession(
      "side_plank",
      { variation: "standard_30s", consecutiveFails: 0 },
      [
        { setNo: 1, reps: null, holdSec: 30, rpe: 7, formIssue: false },
        { setNo: 2, reps: null, holdSec: 30, rpe: 7.5, formIssue: false },
      ],
    );
    expect(step2to3.action).toBe("step_up_prescription");
    expect(step2to3.promotedStage).toEqual({
      variation: "standard_30s",
      consecutiveFails: 0,
      setsOverride: 3,
    });

    const step3to45s = evaluateExerciseSession(
      "side_plank",
      step2to3.promotedStage!,
      [
        { setNo: 1, reps: null, holdSec: 30, rpe: 7, formIssue: false },
        { setNo: 2, reps: null, holdSec: 30, rpe: 7.5, formIssue: false },
        { setNo: 3, reps: null, holdSec: 30, rpe: 8, formIssue: false },
      ],
    );
    expect(step3to45s.action).toBe("promote_variation");
    expect(step3to45s.promotedStage?.variation).toBe("standard_45s");
  });

  it("evaluates upper-body goals (18 pullups & 35 pushups) and transitions to maintenance", () => {
    const basePrs = createBaselinePersonalRecords();
    const initialStatus = evaluateUpperBodyGoals(basePrs);
    expect(initialStatus.bothGoalsReached).toBe(false);
    expect(initialStatus.pullupMax).toBe(14);
    expect(initialStatus.pushupMax).toBe(20);

    const goalPrs = [
      ...basePrs,
      { metric: "pullup_max_reps" as const, valueNum: UPPER_BODY_MAX_GOALS.pullup },
      { metric: "pushup_max_reps" as const, valueNum: UPPER_BODY_MAX_GOALS.pushup },
    ];
    expect(evaluateUpperBodyGoals(goalPrs).bothGoalsReached).toBe(true);

    const maintained = transitionUpperBodyToMaintenance(
      createInitialProgramState(),
    );
    expect(maintained.upperBodyMode).toBe("maintenance");
    expect(maintained.exerciseStages.pullup.variation).toBe("maintenance");
    expect(maintained.exerciseStages.pushup.variation).toBe("maintenance");
    // Core & lower body remain in progressing stages
    expect(maintained.exerciseStages.leg_raise.variation).toBe("bent_knee_3s");
  });
});

describe("Cadence Domain Engine — Weekly Schedule, Overrides & Running Cycle", () => {
  it("resolves Mon/Thu strength, Tue point run, Sat long run, and Wed/Fri/Sun rest deterministically", () => {
    const state = createInitialProgramState();

    // 2026-11-30 is Monday
    expect(getDayOfWeekIndex("2026-11-30")).toBe(1);
    const mon = resolveTodayRoutine("2026-11-30", state, {
      recentStrengthSets: [
        { date: "2026-11-26", exercise: "pullup", setNo: 3, reps: 11 },
      ],
    });
    expect(mon.kind).toBe("strength");
    expect(mon.strengthCards).toHaveLength(5);
    // Final set of pullup is seeded from previous session's 11 reps
    expect(mon.strengthCards[0].sets[2].suggestedReps).toBe(11);

    const tue = resolveTodayRoutine("2026-12-01", state);
    expect(tue.kind).toBe("point_run");
    expect(tue.pointRun?.runType).toBe("interval");
    expect(tue.pointRun?.title).toContain("1km × 5");

    const wed = resolveTodayRoutine("2026-12-02", state);
    expect(wed.kind).toBe("rest");
    expect(wed.optionalEasyRunLabel).toContain("6km");

    const thu = resolveTodayRoutine("2026-12-03", state);
    expect(thu.kind).toBe("strength");

    const fri = resolveTodayRoutine("2026-12-04", state);
    expect(fri.kind).toBe("rest");

    const sat = resolveTodayRoutine("2026-12-05", state);
    expect(sat.kind).toBe("long_run");
    expect(sat.longRun?.distanceKm).toBe(12);

    const sun = resolveTodayRoutine("2026-12-06", state);
    expect(sun.kind).toBe("rest");
  });

  it("honors neutral rest_override on any training day without altering stages", () => {
    const state = createInitialProgramState();
    const overriddenMon = resolveTodayRoutine("2026-11-30", state, {
      sessions: [
        {
          date: "2026-11-30",
          sessionType: "rest_override",
          status: "rest_override",
        },
      ],
    });

    expect(overriddenMon.kind).toBe("rest_override");
    expect(overriddenMon.isRestOverrideActive).toBe(true);
    expect(overriddenMon.strengthCards).toHaveLength(0);
  });

  it("supports Heavy-Legs shift of Tuesday point run onto Wednesday", () => {
    const state = createInitialProgramState();
    const tueShiftedAway = resolveTodayRoutine("2026-12-01", state, {
      shiftTuesdayPointRunToWednesday: true,
    });
    expect(tueShiftedAway.kind).toBe("rest");

    const wedPointRun = resolveTodayRoutine("2026-12-02", state, {
      sessions: [
        { date: "2026-12-01", sessionType: "point_run", status: "skipped" },
      ],
    });
    expect(wedPointRun.kind).toBe("point_run");
    expect(wedPointRun.isShiftedPointRun).toBe(true);
  });

  it("alternates interval <-> tempo across the 8-week cycle with Week 4 recovery & Week 8 10km test", () => {
    let state = createInitialProgramState();
    expect(state.runCycleWeek).toBe(1);
    expect(state.nextPointType).toBe("interval");

    // Advance to Week 2 -> Tempo, 13km long run
    state = advanceRunningWeek(state);
    expect(state.runCycleWeek).toBe(2);
    expect(state.nextPointType).toBe("tempo");
    expect(state.longRunKm).toBe(13);

    // Advance to Week 4 (Recovery) -> Tempo, 10km recovery long run
    state = advanceRunningWeek(advanceRunningWeek(state));
    expect(state.runCycleWeek).toBe(4);
    const w4 = resolveCycleWeekPlan(
      state.runCycleWeek,
      state.nextPointType,
      state.longRunKm,
    );
    expect(w4.isRecoveryWeek).toBe(true);
    expect(w4.longRun.distanceKm).toBe(10);

    // Week 8 -> 10km negative-split test + 9km easy Saturday
    const w8 = resolveCycleWeekPlan(8, "tempo");
    expect(w8.isTestWeek).toBe(true);
    expect(w8.pointRun.runType).toBe("race_effort");
    expect(w8.pointRun.title).toContain("10km 기록 측정");
    expect(w8.longRun.runType).toBe("easy");
  });

  it("flags max-rep test reminder starting at 28 days and marks overdue at 42 days", () => {
    expect(
      evaluateMaxTestReminder("2026-11-01", "2026-11-20", "progressing").isDue,
    ).toBe(false);
    const due4w = evaluateMaxTestReminder(
      "2026-11-01",
      "2026-11-30",
      "progressing",
    );
    expect(due4w.isDue).toBe(true);
    expect(due4w.isOverdue).toBe(false);

    const overdue6w = evaluateMaxTestReminder(
      "2026-10-01",
      "2026-11-30",
      "progressing",
    );
    expect(overdue6w.isDue).toBe(true);
    expect(overdue6w.isOverdue).toBe(true);
  });

  it("enforces the +10% weekly running volume guardrail and pace math helpers", () => {
    expect(parseDurationInput("49:32")).toBe(2972);
    expect(parseDurationInput("1:12:05")).toBe(4325);
    expect(parseDurationInput("invalid")).toBeNull();

    const pace = calculatePaceSecPerKm(10, 2972);
    expect(pace).toBe(297);
    expect(formatPace(pace)).toBe("4'57\"/km");
    expect(formatDuration(2972)).toBe("49:32");

    expect(evaluateWeeklyVolumeGuardrail(22, 20).exceeded).toBe(false);
    const jumped = evaluateWeeklyVolumeGuardrail(24.5, 20);
    expect(jumped.exceeded).toBe(true);
    expect(jumped.safeCapKm).toBe(22);

    const weeklySum = sumWeeklyRunningKm(
      [
        { date: "2026-11-30", distanceKm: 6 },
        { date: "2026-12-01", distanceKm: 8.5 },
        { date: "2026-12-05", distanceKm: 12 },
      ],
      "2026-11-30",
      "2026-12-06",
    );
    expect(weeklySum).toBe(26.5);
  });
});

describe("Cadence Domain Engine — PR Detection & Baseline Seeds", () => {
  it("validates creator seed state with Zod and detects new running & strength PRs", () => {
    const seedState = createInitialProgramState();
    expect(programStateSchema.safeParse(seedState).success).toBe(true);

    const baselineRuns = createBaselineRunningLogs();
    expect(baselineRuns).toHaveLength(2);

    const baselinePrs = createBaselinePersonalRecords();

    // Slower 10km does not trigger PR
    expect(
      detectRunningPrs(
        {
          date: "2026-12-05",
          runType: "long",
          distanceKm: 10.0,
          durationSec: 52 * 60,
          split5kSec: 25 * 60,
        },
        baselinePrs,
      ),
    ).toHaveLength(0);

    // Sub-48 10km with 22:50 5km split triggers both 5k and 10k PRs & hits both goals!
    const doublePr = detectRunningPrs(
      {
        date: "2027-01-20",
        runType: "race_effort",
        distanceKm: 10.0,
        durationSec: RUNNING_GOALS.run10kTargetSec - 9, // 47:50
        split5kSec: RUNNING_GOALS.run5kTargetSec - 9, // 22:50
      },
      baselinePrs,
    );
    expect(doublePr).toHaveLength(2);
    expect(doublePr.every((p) => p.goalReached)).toBe(true);

    // Weighted pull-ups do NOT overwrite strict bodyweight pull-up max PR
    expect(
      detectStrengthPrs(
        [
          {
            date: "2026-12-10",
            exercise: "pullup",
            variation: "weighted_3_5kg",
            reps: 16,
            addedKg: 5,
            formIssue: false,
          },
        ],
        baselinePrs,
      ),
    ).toHaveLength(0);

    // Strict unweighted 16-rep pull-up updates PR (+2 reps)
    const pullupPr = detectStrengthPrs(
      [
        {
          date: "2026-12-15",
          exercise: "pullup",
          variation: "standard",
          reps: 16,
          addedKg: null,
          formIssue: false,
        },
      ],
      baselinePrs,
    );
    expect(pullupPr).toHaveLength(1);
    expect(pullupPr[0].newValue).toBe(16);
    expect(pullupPr[0].formattedDelta).toBe("+2회");

    const csv = formatWorkoutsCsv([], baselineRuns);
    expect(csv).toContain("running_log,2026-05-10,race_effort");
    expect(csv).toContain("running_log,2026-10-30,tempo");

    const md = formatWorkoutsMarkdown({
      exportedOn: "2026-11-30",
      programState: seedState,
      personalRecords: baselinePrs,
      sessions: [],
      sets: [],
      runningLogs: baselineRuns,
    });
    expect(md).toContain("# Cadence 운동 요약 리포트");
    expect(md).toContain("49:32");
    expect(md).toContain("23:26");
  });
});

describe("Cadence Domain Engine — Personalization, Onboarding & Schedule Swaps", () => {
  it("recommends beginner stages from low max reps and preserves custom exercise overrides", () => {
    const stages = recommendInitialExerciseStages({
      pullupMaxReps: 1,
      pushupMaxReps: 8,
      enabledExercises: { side_plank: false },
    });

    expect(stages.pullup.variation).toBe("negative");
    expect(stages.pushup.variation).toBe("knee");
    expect(stages.split_squat.variation).toBe("assisted_split_squat");
    expect(stages.leg_raise.variation).toBe("reverse_crunch");
    expect(stages.side_plank.enabled).toBe(false);

    // Assisted beginner variations do NOT create strict bodyweight max PRs
    expect(
      detectStrengthPrs(
        [
          {
            date: "2026-12-01",
            exercise: "pullup",
            variation: "band_assisted",
            reps: 10,
            addedKg: null,
            formIssue: false,
          },
          {
            date: "2026-12-01",
            exercise: "pushup",
            variation: "knee",
            reps: 15,
            addedKg: null,
            formIssue: false,
          },
        ],
        [],
      ),
    ).toHaveLength(0);

    // Custom restSecOverride and enabled flag persist across session promotion
    const evalRes = evaluateExerciseSession(
      "pullup",
      {
        variation: "negative",
        consecutiveFails: 0,
        enabled: true,
        restSecOverride: 150,
      },
      [
        { setNo: 1, reps: 5, holdSec: null, rpe: 7, formIssue: false },
        { setNo: 2, reps: 5, holdSec: null, rpe: 7, formIssue: false },
        { setNo: 3, reps: 5, holdSec: null, rpe: 7.5, formIssue: false },
      ],
    );
    expect(evalRes.action).toBe("promote_variation");
    expect(evalRes.promotedStage).toEqual({
      variation: "band_assisted",
      consecutiveFails: 0,
      enabled: true,
      restSecOverride: 150,
    });
  });

  it("derives personalized running pace zones & scaled 8-week long runs from user goals", () => {
    const clean = createCleanProgramState();
    expect(clean.onboardingCompleted).toBe(false);
    expect(programStateSchema.safeParse(clean).success).toBe(true);

    // 60:00 10km goal -> ~28:45 5km goal -> 6'00"/km 10k pace
    const target10kSec = 60 * 60;
    const target5kSec = derive5kTargetFrom10k(target10kSec);
    const zones = derivePaceZones({
      run10kTargetSec: target10kSec,
      run5kTargetSec: target5kSec,
    });

    expect(zones.easy.formattedRange).toBe("6'57\"~7'27\"/km");
    expect(zones.tempo.formattedRange).toBe("6'02\"~6'12\"/km");

    const w1Beginner = resolveCycleWeekPlan(1, "interval", undefined, {
      run10kTargetSec: target10kSec,
      run5kTargetSec: target5kSec,
      baseLongRunKm: 6,
    });
    expect(w1Beginner.longRun.distanceKm).toBe(6);
    expect(w1Beginner.pointRun.targetPaceLabel).toBe("5'45\"/km");

    const w4Recovery = resolveCycleWeekPlan(4, "tempo", undefined, {
      run10kTargetSec: target10kSec,
      run5kTargetSec: target5kSec,
      baseLongRunKm: 6,
    });
    expect(w4Recovery.isRecoveryWeek).toBe(true);
    expect(w4Recovery.longRun.distanceKm).toBe(5);
  });

  it("supports custom weekly schedules, single-day overrides, and weekday swaps", () => {
    const tueFriPreset = WEEKLY_SCHEDULE_PRESETS.find(
      (p) => p.id === "tue_fri_4d",
    )!;
    const { programState, initialRecords } = buildProgramFromOnboarding({
      todayIso: "2026-12-01",
      weeklySchedule: tueFriPreset.schedule,
      enabledExercises: {
        pullup: true,
        pushup: true,
        split_squat: true,
        leg_raise: true,
        side_plank: false,
      },
      pullupCurrentMax: 6,
      pushupCurrentMax: 18,
      goals: {
        pullupTargetReps: 12,
        pushupTargetReps: 30,
        run5kTargetSec: 26 * 60,
        run10kTargetSec: 54 * 60,
        baseLongRunKm: 8,
      },
    });

    expect(programState.onboardingCompleted).toBe(true);
    expect(initialRecords).toHaveLength(2);

    // 2026-11-30 Monday is rest under tue_fri_4d; 2026-12-01 Tuesday is strength (4 enabled cards)
    expect(resolveTodayRoutine("2026-11-30", programState).kind).toBe("rest");
    const tuePlan = resolveTodayRoutine("2026-12-01", programState);
    expect(tuePlan.kind).toBe("strength");
    expect(tuePlan.strengthCards).toHaveLength(4);

    // Swap Tuesday (2026-12-01, strength) <-> Wednesday (2026-12-02, rest)
    const swappedPrefs = swapDateSlots(
      resolvePreferences(programState),
      "2026-12-01",
      "2026-12-02",
    );
    const swappedState = { ...programState, preferences: swappedPrefs };

    expect(resolveTodayRoutine("2026-12-01", swappedState).kind).toBe("rest");
    const wedAfterSwap = resolveTodayRoutine("2026-12-02", swappedState);
    expect(wedAfterSwap.kind).toBe("strength");
    expect(wedAfterSwap.isDateOverridden).toBe(true);

    // Override Wednesday directly to easy_run, then reset to default (rest)
    const easyWedPrefs = applySingleDateSlotOverride(
      swappedPrefs,
      "2026-12-02",
      "easy_run",
    );
    expect(
      resolveTodayRoutine("2026-12-02", {
        ...programState,
        preferences: easyWedPrefs,
      }).kind,
    ).toBe("easy_run");

    const resetWedPrefs = applySingleDateSlotOverride(
      easyWedPrefs,
      "2026-12-02",
      null,
    );
    expect(
      resolveTodayRoutine("2026-12-02", {
        ...programState,
        preferences: resetWedPrefs,
      }).kind,
    ).toBe("rest");
  });

  it("replaces, lowers, or clears PR metrics and honors manual long-run overrides on Week 4 & 8", () => {
    const basePrs = createBaselinePersonalRecords();
    expect(evaluateUpperBodyGoals(basePrs).pullupMax).toBe(14);

    // Lowering pull-up max from 14 -> 9 replaces prior higher entries cleanly
    const lowered = replacePersonalRecordForMetric(basePrs, "pullup_max_reps", {
      id: "pr-edit-1",
      metric: "pullup_max_reps",
      valueNum: 9,
      achievedOn: "2026-12-01",
      contextNote: "직접 수정",
    });
    expect(evaluateUpperBodyGoals(lowered).pullupMax).toBe(9);

    // Clearing pull-up max sets it back to 0 (no record)
    const cleared = replacePersonalRecordForMetric(
      lowered,
      "pullup_max_reps",
      null,
    );
    expect(evaluateUpperBodyGoals(cleared).pullupMax).toBe(0);

    // Week 4 and Week 8 still default to reduced distances, but honor explicit user overrides
    expect(resolveCycleWeekPlan(4, "tempo").longRun.distanceKm).toBe(10);
    expect(resolveCycleWeekPlan(4, "tempo", 7).longRun.distanceKm).toBe(7);
    expect(resolveCycleWeekPlan(8, "tempo", 6).longRun.distanceKm).toBe(6);
  });
});
