import { calculatePaceSecPerKm } from "./running";
import type { PersonalRecord, ProgramState, RunningLog } from "./types";

/**
 * Creator baseline seed (`docs/product/program-spec.md` §5).
 * Contains strictly non-medical workout & running baseline records (ADR 0001).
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
      durationSec: 49 * 60 + 32, // 2972s
      paceSecKm: calculatePaceSecPerKm(10.0, 49 * 60 + 32), // 297s (4'57"/km)
      avgHr: 160,
      maxHr: 173,
      cadenceSpm: 191,
      hrDrop1Min: 37, // 173 -> 136
      split5kSec: 24 * 60 + 5, // 1445s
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
      durationSec: 34 * 60 + 50, // 2090s
      paceSecKm: calculatePaceSecPerKm(7.28, 34 * 60 + 50), // 287s (4'47"/km)
      avgHr: null,
      maxHr: null,
      cadenceSpm: 187,
      hrDrop1Min: null,
      split5kSec: 23 * 60 + 26, // 1406s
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
