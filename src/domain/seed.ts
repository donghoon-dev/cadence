import { recommendInitialExerciseStages } from "./catalog";
import {
  DEFAULT_PROGRAM_PREFERENCES,
  DEFAULT_USER_GOALS,
  DEFAULT_WEEKLY_SCHEDULE,
} from "./preferences";
import { calculatePaceSecPerKm } from "./running";
import type {
  ExerciseKey,
  PersonalRecord,
  ProgramState,
  RunningLog,
  UserGoals,
  WeeklyScheduleMap,
} from "./types";

/**
 * Clean starting state for new users before or without creator seed data (ADR 0005).
 */
export function createCleanProgramState(): ProgramState {
  return {
    runCycleWeek: 1,
    nextPointType: "interval",
    longRunKm: 8,
    exerciseStages: recommendInitialExerciseStages({
      pullupMaxReps: 5,
      pushupMaxReps: 15,
    }),
    upperBodyMode: "progressing",
    lastMaxTestDate: null,
    preferences: {
      weeklySchedule: { ...DEFAULT_WEEKLY_SCHEDULE },
      dateOverrides: {},
      goals: {
        ...DEFAULT_USER_GOALS,
        baseLongRunKm: 8,
      },
    },
    onboardingCompleted: false,
  };
}

export interface OnboardingSetupInput {
  todayIso: string;
  weeklySchedule: WeeklyScheduleMap;
  enabledExercises: Partial<Record<ExerciseKey, boolean>>;
  pullupCurrentMax: number;
  pushupCurrentMax: number;
  goals: UserGoals;
  current5kSec?: number | null;
  current10kSec?: number | null;
}

/**
 * Builds a personalized `ProgramState` and optional baseline `PersonalRecord[]`
 * from the 1-minute first-login onboarding inputs.
 */
export function buildProgramFromOnboarding(input: OnboardingSetupInput): {
  programState: ProgramState;
  initialRecords: Omit<PersonalRecord, "id">[];
} {
  const stages = recommendInitialExerciseStages({
    pullupMaxReps: input.pullupCurrentMax,
    pushupMaxReps: input.pushupCurrentMax,
    enabledExercises: input.enabledExercises,
  });

  const hasMaxRepBaseline =
    input.pullupCurrentMax > 0 || input.pushupCurrentMax > 0;

  const programState: ProgramState = {
    runCycleWeek: 1,
    nextPointType: "interval",
    longRunKm: input.goals.baseLongRunKm,
    exerciseStages: stages,
    upperBodyMode: "progressing",
    lastMaxTestDate: hasMaxRepBaseline ? input.todayIso : null,
    preferences: {
      weeklySchedule: { ...input.weeklySchedule },
      dateOverrides: {},
      goals: { ...input.goals },
    },
    onboardingCompleted: true,
  };

  const initialRecords: Omit<PersonalRecord, "id">[] = [];
  if (input.pullupCurrentMax > 0) {
    initialRecords.push({
      metric: "pullup_max_reps",
      valueNum: input.pullupCurrentMax,
      achievedOn: input.todayIso,
      contextNote: `초기 기준점 설정 (목표 ${input.goals.pullupTargetReps}회)`,
    });
  }
  if (input.pushupCurrentMax > 0) {
    initialRecords.push({
      metric: "pushup_max_reps",
      valueNum: input.pushupCurrentMax,
      achievedOn: input.todayIso,
      contextNote: `초기 기준점 설정 (목표 ${input.goals.pushupTargetReps}회)`,
    });
  }
  if (input.current5kSec && input.current5kSec > 0) {
    initialRecords.push({
      metric: "run_5k_sec",
      valueNum: input.current5kSec,
      achievedOn: input.todayIso,
      contextNote: "초기 5km 기준 기록",
    });
  }
  if (input.current10kSec && input.current10kSec > 0) {
    initialRecords.push({
      metric: "run_10k_sec",
      valueNum: input.current10kSec,
      achievedOn: input.todayIso,
      contextNote: "초기 10km 기준 기록",
    });
  }

  return { programState, initialRecords };
}

/**
 * Creator reference baseline seed (`docs/product/program-spec.md` §5).
 * Kept for deterministic domain unit tests and creator reference preset.
 */
export function createInitialProgramState(): ProgramState {
  return {
    runCycleWeek: 1,
    nextPointType: "interval",
    longRunKm: 12,
    exerciseStages: {
      pullup: { variation: "standard", consecutiveFails: 0 },
      pushup: { variation: "standard", consecutiveFails: 0 },
      split_squat: { variation: "split_squat", consecutiveFails: 0 },
      leg_raise: { variation: "bent_knee_3s", consecutiveFails: 0 },
      side_plank: { variation: "standard_30s", consecutiveFails: 0 },
    },
    upperBodyMode: "progressing",
    lastMaxTestDate: "2026-11-01",
    preferences: {
      ...DEFAULT_PROGRAM_PREFERENCES,
      weeklySchedule: { ...DEFAULT_WEEKLY_SCHEDULE },
      dateOverrides: {},
      goals: { ...DEFAULT_USER_GOALS },
    },
    onboardingCompleted: true,
  };
}

export function createBaselineRunningLogs(): RunningLog[] {
  return [
    {
      id: "seed-run-2026-05-10",
      sessionId: null,
      date: "2026-05-10",
      runType: "race_effort",
      distanceKm: 10.0,
      durationSec: 49 * 60 + 32,
      paceSecKm: calculatePaceSecPerKm(10.0, 49 * 60 + 32),
      avgHr: 160,
      maxHr: 173,
      cadenceSpm: 191,
      hrDrop1Min: 37,
      split5kSec: 24 * 60 + 5,
      rpe: 10,
      isPr: true,
      notes: "10km 기준 기록 (1분 회복 심박 -37bpm)",
    },
    {
      id: "seed-run-2026-10-30",
      sessionId: null,
      date: "2026-10-30",
      runType: "tempo",
      distanceKm: 7.28,
      durationSec: 34 * 60 + 50,
      paceSecKm: calculatePaceSecPerKm(7.28, 34 * 60 + 50),
      avgHr: null,
      maxHr: null,
      cadenceSpm: 187,
      hrDrop1Min: null,
      split5kSec: 23 * 60 + 26,
      rpe: 8,
      isPr: true,
      notes: "템포 러닝 중 5km 구간 PR 달성",
    },
  ];
}

export function createBaselinePersonalRecords(): PersonalRecord[] {
  return [
    {
      id: "seed-pr-10k",
      metric: "run_10k_sec",
      valueNum: 49 * 60 + 32,
      achievedOn: "2026-05-10",
      contextNote: "10km 기록 측정 (평균 심박 160bpm, 케이던스 191spm)",
    },
    {
      id: "seed-pr-5k",
      metric: "run_5k_sec",
      valueNum: 23 * 60 + 26,
      achievedOn: "2026-10-30",
      contextNote: "7.28km 템포 러닝 중 5km 스플릿",
    },
    {
      id: "seed-pr-pullup",
      metric: "pullup_max_reps",
      valueNum: 14,
      achievedOn: "2026-11-01",
      contextNote: "초기 1세트 스트릭트 기준점 (목표 18회)",
    },
    {
      id: "seed-pr-pushup",
      metric: "pushup_max_reps",
      valueNum: 20,
      achievedOn: "2026-11-01",
      contextNote: "초기 1세트 정자세 기준점 (목표 35회)",
    },
  ];
}
