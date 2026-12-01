import { UPPER_BODY_MAX_GOALS, getVariationSpec } from "./catalog";
import { RUNNING_GOALS, formatDuration } from "./running";
import type {
  PersonalRecord,
  PersonalRecordMetric,
  RunningLog,
  UserGoals,
  WorkoutSet,
} from "./types";

export interface PrCandidate {
  metric: PersonalRecordMetric;
  previousBest: number | null;
  newValue: number;
  /** Positive delta means improvement (`+reps` for strength, `-seconds` magnitude for running). */
  improvementMagnitude: number;
  achievedOn: string;
  formattedNewValue: string;
  formattedDelta: string | null;
  goalReached: boolean;
  contextNote: string;
}

function findCurrentBest(
  records: readonly Pick<PersonalRecord, "metric" | "valueNum">[],
  metric: PersonalRecordMetric,
): number | null {
  const filtered = records.filter((r) => r.metric === metric);
  if (filtered.length === 0) return null;

  if (metric === "run_5k_sec" || metric === "run_10k_sec") {
    return filtered.reduce((best, r) => Math.min(best, r.valueNum), Infinity);
  }
  return filtered.reduce((best, r) => Math.max(best, r.valueNum), -Infinity);
}

/**
 * Detects `run_5k_sec` and `run_10k_sec` PRs from a newly recorded `RunningLog`.
 */
export function detectRunningPrs(
  log: Pick<
    RunningLog,
    "date" | "runType" | "distanceKm" | "durationSec" | "split5kSec"
  >,
  existingRecords: readonly Pick<PersonalRecord, "metric" | "valueNum">[],
  goals?: Partial<Pick<UserGoals, "run5kTargetSec" | "run10kTargetSec">>,
): PrCandidate[] {
  const candidates: PrCandidate[] = [];
  const run5kTarget = goals?.run5kTargetSec ?? RUNNING_GOALS.run5kTargetSec;
  const run10kTarget = goals?.run10kTargetSec ?? RUNNING_GOALS.run10kTargetSec;

  // 1. Check 5km PR candidate (prefer faster of split5kSec vs exact 5km duration)
  const fiveKmTimes: number[] = [];
  if (log.split5kSec !== null && log.split5kSec > 0) {
    fiveKmTimes.push(log.split5kSec);
  }
  if (log.distanceKm >= 4.95 && log.distanceKm <= 5.1) {
    fiveKmTimes.push(log.durationSec);
  }

  if (fiveKmTimes.length > 0) {
    const candidate5kSec = Math.min(...fiveKmTimes);
    const prev5k = findCurrentBest(existingRecords, "run_5k_sec");
    if (prev5k === null || candidate5kSec < prev5k) {
      const diff = prev5k !== null ? prev5k - candidate5kSec : 0;
      candidates.push({
        metric: "run_5k_sec",
        previousBest: prev5k,
        newValue: candidate5kSec,
        improvementMagnitude: diff,
        achievedOn: log.date,
        formattedNewValue: formatDuration(candidate5kSec),
        formattedDelta: prev5k !== null ? `-${diff}초 단축` : null,
        goalReached: candidate5kSec <= run5kTarget,
        contextNote:
          log.distanceKm > 5.1
            ? `${log.distanceKm}km 러닝 중 5km 구간 기록`
            : "5km 기록",
      });
    }
  }

  // 2. Check 10km PR candidate
  if (log.distanceKm >= 9.95 && log.distanceKm <= 10.2) {
    const candidate10kSec = log.durationSec;
    const prev10k = findCurrentBest(existingRecords, "run_10k_sec");
    if (prev10k === null || candidate10kSec < prev10k) {
      const diff = prev10k !== null ? prev10k - candidate10kSec : 0;
      candidates.push({
        metric: "run_10k_sec",
        previousBest: prev10k,
        newValue: candidate10kSec,
        improvementMagnitude: diff,
        achievedOn: log.date,
        formattedNewValue: formatDuration(candidate10kSec),
        formattedDelta: prev10k !== null ? `-${diff}초 단축` : null,
        goalReached: candidate10kSec <= run10kTarget,
        contextNote: "10km 기록",
      });
    }
  }

  return candidates;
}

/**
 * Detects `pullup_max_reps` and `pushup_max_reps` PRs from unweighted strict sets or max-rep tests.
 * Assisted beginner variations (`negative`, `band_assisted`, `incline`, `knee`) are excluded.
 */
export function detectStrengthPrs(
  sets: readonly Pick<
    WorkoutSet,
    "date" | "exercise" | "variation" | "reps" | "addedKg" | "formIssue"
  >[],
  existingRecords: readonly Pick<PersonalRecord, "metric" | "valueNum">[],
  goals?: Partial<Pick<UserGoals, "pullupTargetReps" | "pushupTargetReps">>,
): PrCandidate[] {
  const candidates: PrCandidate[] = [];
  const pullupTarget = goals?.pullupTargetReps ?? UPPER_BODY_MAX_GOALS.pullup;
  const pushupTarget = goals?.pushupTargetReps ?? UPPER_BODY_MAX_GOALS.pushup;

  const pullupBestInSession = sets
    .filter((s) => {
      if (s.exercise !== "pullup" || s.formIssue) return false;
      if (s.addedKg !== null && s.addedKg !== 0) return false;
      const spec = getVariationSpec("pullup", s.variation);
      return !spec.isAssistedBeginnerStage;
    })
    .reduce<{ reps: number; date: string } | null>((best, s) => {
      const reps = s.reps ?? 0;
      if (reps <= 0) return best;
      if (!best || reps > best.reps) return { reps, date: s.date };
      return best;
    }, null);

  if (pullupBestInSession) {
    const prev = findCurrentBest(existingRecords, "pullup_max_reps");
    if (prev === null || pullupBestInSession.reps > prev) {
      const diff = prev !== null ? pullupBestInSession.reps - prev : 0;
      candidates.push({
        metric: "pullup_max_reps",
        previousBest: prev,
        newValue: pullupBestInSession.reps,
        improvementMagnitude: diff,
        achievedOn: pullupBestInSession.date,
        formattedNewValue: `${pullupBestInSession.reps}회`,
        formattedDelta: prev !== null ? `+${diff}회` : null,
        goalReached: pullupBestInSession.reps >= pullupTarget,
        contextNote: "턱걸이 1세트 최대",
      });
    }
  }

  const pushupBestInSession = sets
    .filter((s) => {
      if (s.exercise !== "pushup" || s.formIssue) return false;
      if (s.addedKg !== null && s.addedKg !== 0) return false;
      const spec = getVariationSpec("pushup", s.variation);
      return !spec.isAssistedBeginnerStage;
    })
    .reduce<{ reps: number; date: string } | null>((best, s) => {
      const reps = s.reps ?? 0;
      if (reps <= 0) return best;
      if (!best || reps > best.reps) return { reps, date: s.date };
      return best;
    }, null);

  if (pushupBestInSession) {
    const prev = findCurrentBest(existingRecords, "pushup_max_reps");
    if (prev === null || pushupBestInSession.reps > prev) {
      const diff = prev !== null ? pushupBestInSession.reps - prev : 0;
      candidates.push({
        metric: "pushup_max_reps",
        previousBest: prev,
        newValue: pushupBestInSession.reps,
        improvementMagnitude: diff,
        achievedOn: pushupBestInSession.date,
        formattedNewValue: `${pushupBestInSession.reps}회`,
        formattedDelta: prev !== null ? `+${diff}회` : null,
        goalReached: pushupBestInSession.reps >= pushupTarget,
        contextNote: "팔굽혀펴기 1세트 최대",
      });
    }
  }

  return candidates;
}

export const PERSONAL_RECORD_LABELS: Record<
  PersonalRecordMetric,
  { label: string; unit: "time" | "reps" }
> = {
  run_10k_sec: { label: "10km 최고", unit: "time" },
  run_5k_sec: { label: "5km 최고", unit: "time" },
  pullup_max_reps: { label: "턱걸이 최대", unit: "reps" },
  pushup_max_reps: { label: "팔굽혀펴기 최대", unit: "reps" },
};

/**
 * Replaces or clears all stored records for a single PR metric so users can
 * freely correct typos, lower overestimated baselines, or reset a metric.
 */
export function replacePersonalRecordForMetric(
  existingRecords: readonly PersonalRecord[],
  metric: PersonalRecordMetric,
  nextRecord: PersonalRecord | null,
): PersonalRecord[] {
  const withoutMetric = existingRecords.filter((r) => r.metric !== metric);
  if (!nextRecord || nextRecord.valueNum <= 0) {
    return withoutMetric;
  }
  return [nextRecord, ...withoutMetric];
}

