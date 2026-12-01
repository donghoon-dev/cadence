import {
  EXERCISE_CATALOG,
  UPPER_BODY_MAX_GOALS,
  getNextProgressionVariation,
  getPreviousProgressionVariation,
  resolveEffectivePrescription,
} from "./catalog";
import type {
  ExerciseKey,
  ExerciseStageState,
  PersonalRecord,
  ProgramState,
  UserGoals,
  WorkoutSet,
} from "./types";

export type ProgressionAction =
  | "promote_variation"
  | "step_up_prescription"
  | "hold"
  | "demote_variation"
  | "enter_maintenance";

export interface ExerciseSessionEvaluation {
  exercise: ExerciseKey;
  currentStage: ExerciseStageState;
  action: ProgressionAction;
  /** Whether the user should be shown the `[올리기 / 유지]` confirmation prompt before advancing. */
  requiresConfirmation: boolean;
  /** Resulting stage if only automatic non-promotional updates (fail counts / demotions) are applied. */
  autoNextStage: ExerciseStageState;
  /** Resulting stage if the recommended promotion / step-up is accepted. */
  promotedStage: ExerciseStageState | null;
  reason: string;
}

export type SetLogInput = Pick<
  WorkoutSet,
  "setNo" | "reps" | "holdSec" | "rpe" | "formIssue"
>;

function preservePersistentPrefs(
  source: ExerciseStageState,
  target: ExerciseStageState,
): ExerciseStageState {
  return {
    ...target,
    ...(source.enabled !== undefined ? { enabled: source.enabled } : {}),
    ...(source.restSecOverride !== undefined
      ? { restSecOverride: source.restSecOverride }
      : {}),
  };
}

/**
 * Evaluates a single exercise's logged sets against its active prescription
 * following ADR 0002 & ADR 0005:
 * - Form issue (`formIssue === true`) -> immediate step-down recommendation (`demote_variation`).
 * - Failing target sets 2 sessions in a row (`consecutiveFails >= 2`) -> step down 1 stage.
 * - Barely completed (`RPE >= 9`) -> hold current stage (`consecutiveFails = 0`).
 * - Smooth completion with 2-RIR headroom -> step up internal prescription or promote variation.
 */
export function evaluateExerciseSession(
  exercise: ExerciseKey,
  stageState: ExerciseStageState,
  loggedSets: readonly SetLogInput[],
  options?: { upperBodyMode?: ProgramState["upperBodyMode"] },
): ExerciseSessionEvaluation {
  const def = EXERCISE_CATALOG[exercise];
  const prescription = resolveEffectivePrescription(exercise, stageState);
  const { variation, sets: requiredSets, targetReps, targetHoldSec } = prescription;

  const isMaintenance =
    variation.isMaintenanceStage === true ||
    ((exercise === "pullup" || exercise === "pushup") &&
      options?.upperBodyMode === "maintenance");

  if (loggedSets.length === 0) {
    return {
      exercise,
      currentStage: stageState,
      action: "hold",
      requiresConfirmation: false,
      autoNextStage: stageState,
      promotedStage: null,
      reason: "기록된 세트가 없어 현재 단계를 유지해요.",
    };
  }

  const orderedSets = [...loggedSets].sort((a, b) => a.setNo - b.setNo);
  const hasFormIssue = orderedSets.some((s) => s.formIssue);

  // 1. Form issue rule: shaking from rep 1 or lower back lifting off floor -> step down 1 stage.
  if (hasFormIssue) {
    const prevVar = getPreviousProgressionVariation(exercise, variation.key);
    if (prevVar) {
      const demoted = preservePersistentPrefs(stageState, {
        variation: prevVar.key,
        consecutiveFails: 0,
      });
      return {
        exercise,
        currentStage: stageState,
        action: "demote_variation",
        requiresConfirmation: false,
        autoNextStage: demoted,
        promotedStage: null,
        reason: `자세 흔들림이 감지되어 다음 세션은 ${prevVar.shortLabel} 단계에서 안정감을 먼저 다져요.`,
      };
    }
    return {
      exercise,
      currentStage: stageState,
      action: "hold",
      requiresConfirmation: false,
      autoNextStage: preservePersistentPrefs(stageState, {
        variation: variation.key,
        consecutiveFails: stageState.consecutiveFails,
        ...(stageState.setsOverride !== undefined
          ? { setsOverride: stageState.setsOverride }
          : {}),
        ...(stageState.repsOverride !== undefined
          ? { repsOverride: stageState.repsOverride }
          : {}),
        ...(stageState.holdSecOverride !== undefined
          ? { holdSecOverride: stageState.holdSecOverride }
          : {}),
      }),
      promotedStage: null,
      reason: "허리 밀착과 천천히 내리기에 집중하며 현재 1단계를 유지해요.",
    };
  }

  // 2. Check whether all prescribed working sets met target reps / hold seconds.
  const completedSetCount = orderedSets.length >= requiredSets;
  const workingSets = orderedSets.slice(0, requiredSets);
  const allSetsMetTarget =
    completedSetCount &&
    workingSets.every((s) => {
      if (def.measurement === "hold_sec" && targetHoldSec !== null) {
        return (s.holdSec ?? 0) >= targetHoldSec;
      }
      if (targetReps !== null) {
        return (s.reps ?? 0) >= targetReps;
      }
      return false;
    });

  if (!allSetsMetTarget) {
    const nextFailCount = stageState.consecutiveFails + 1;
    if (nextFailCount >= 2) {
      const prevVar = getPreviousProgressionVariation(exercise, variation.key);
      if (prevVar) {
        const demoted = preservePersistentPrefs(stageState, {
          variation: prevVar.key,
          consecutiveFails: 0,
        });
        return {
          exercise,
          currentStage: stageState,
          action: "demote_variation",
          requiresConfirmation: false,
          autoNextStage: demoted,
          promotedStage: null,
          reason: `목표 세트를 2회 연속 채우지 못해 한 단계 아래(${prevVar.shortLabel})로 조정해요.`,
        };
      }
    }

    const updatedFailStage: ExerciseStageState = {
      ...stageState,
      consecutiveFails: nextFailCount,
    };
    return {
      exercise,
      currentStage: stageState,
      action: "hold",
      requiresConfirmation: false,
      autoNextStage: updatedFailStage,
      promotedStage: null,
      reason:
        nextFailCount >= 2
          ? "가장 기본 단계이므로 횟수 욕심 없이 현재 단계를 유지해요."
          : "목표 세트에 조금 못 미쳤어요. 다음 세션에서 같은 단계로 다시 도전해요.",
    };
  }

  // Target sets completed cleanly -> reset consecutive failure counter while preserving overrides.
  const cleanCurrentStage = preservePersistentPrefs(stageState, {
    variation: stageState.variation,
    consecutiveFails: 0,
    ...(stageState.setsOverride !== undefined
      ? { setsOverride: stageState.setsOverride }
      : {}),
    ...(stageState.repsOverride !== undefined
      ? { repsOverride: stageState.repsOverride }
      : {}),
    ...(stageState.holdSecOverride !== undefined
      ? { holdSecOverride: stageState.holdSecOverride }
      : {}),
  });

  if (isMaintenance) {
    return {
      exercise,
      currentStage: stageState,
      action: "hold",
      requiresConfirmation: false,
      autoNextStage: cleanCurrentStage,
      promotedStage: null,
      reason: "유지 모드 세트를 깔끔하게 마쳤어요.",
    };
  }

  // 3. Barely completed / high effort (`RPE >= 9`) -> hold current stage.
  const maxRpe = workingSets.reduce<number>(
    (acc, s) => (s.rpe !== null && s.rpe > acc ? s.rpe : acc),
    0,
  );
  if (maxRpe >= 9) {
    return {
      exercise,
      currentStage: stageState,
      action: "hold",
      requiresConfirmation: false,
      autoNextStage: cleanCurrentStage,
      promotedStage: null,
      reason:
        "목표 횟수는 채웠지만 체감 강도가 꽤 높았어요. 무리하지 않고 현재 단계를 한 번 더 다져요.",
    };
  }

  // 4. For 2-RIR final-set exercises, check final set headroom (`target + 2`).
  if (variation.finalSetRule === "max_2_rir" && targetReps !== null) {
    const finalSet = workingSets[workingSets.length - 1];
    const finalReps = finalSet?.reps ?? 0;
    const promotionThreshold = targetReps + 2;
    if (finalReps < promotionThreshold) {
      return {
        exercise,
        currentStage: stageState,
        action: "hold",
        requiresConfirmation: false,
        autoNextStage: cleanCurrentStage,
        promotedStage: null,
        reason: `목표 세트를 안정적으로 마쳤어요. 마지막 세트에서 2개 여유 남기고 ${promotionThreshold}회 이상 나오면 다음 동작을 제안해요.`,
      };
    }
  }

  // 5. Sub-progression steps inside a variation (e.g., side plank 2->3 sets, Bulgarian 8->10->12 reps).
  if (variation.setProgressionSteps && variation.setProgressionSteps.length > 1) {
    const stepIdx = variation.setProgressionSteps.indexOf(requiredSets);
    if (stepIdx !== -1 && stepIdx < variation.setProgressionSteps.length - 1) {
      const nextSets = variation.setProgressionSteps[stepIdx + 1];
      const nextSubStage = preservePersistentPrefs(stageState, {
        variation: variation.key,
        consecutiveFails: 0,
        setsOverride: nextSets,
      });
      return {
        exercise,
        currentStage: stageState,
        action: "step_up_prescription",
        requiresConfirmation: true,
        autoNextStage: cleanCurrentStage,
        promotedStage: nextSubStage,
        reason: `기준 달성 — 다음 세션부터 ${nextSets}세트로 늘릴까요?`,
      };
    }
  }

  if (
    variation.repProgressionSteps &&
    variation.repProgressionSteps.length > 1 &&
    targetReps !== null
  ) {
    const stepIdx = variation.repProgressionSteps.indexOf(targetReps);
    if (stepIdx !== -1 && stepIdx < variation.repProgressionSteps.length - 1) {
      const nextReps = variation.repProgressionSteps[stepIdx + 1];
      const nextSubStage = preservePersistentPrefs(stageState, {
        variation: variation.key,
        consecutiveFails: 0,
        repsOverride: nextReps,
      });
      return {
        exercise,
        currentStage: stageState,
        action: "step_up_prescription",
        requiresConfirmation: true,
        autoNextStage: cleanCurrentStage,
        promotedStage: nextSubStage,
        reason: `기준 달성 — 다음 세션부터 ${requiredSets} × ${nextReps}회로 올릴까요?`,
      };
    }
  }

  // 6. Advance to next variation on the ladder if available.
  const nextVar = getNextProgressionVariation(exercise, variation.key);
  if (!nextVar) {
    return {
      exercise,
      currentStage: stageState,
      action: "hold",
      requiresConfirmation: false,
      autoNextStage: cleanCurrentStage,
      promotedStage: null,
      reason: "최상위 단계 기준을 안정적으로 수행했어요.",
    };
  }

  const promotedStage = preservePersistentPrefs(stageState, {
    variation: nextVar.key,
    consecutiveFails: 0,
  });

  return {
    exercise,
    currentStage: stageState,
    action: "promote_variation",
    requiresConfirmation: true,
    autoNextStage: cleanCurrentStage,
    promotedStage,
    reason: `기준 달성 — 다음 세션부터 ${nextVar.shortLabel} 단계로 올릴까요?`,
  };
}

/**
 * Resolves the new `ExerciseStageState` from an evaluation and the user's choice (`confirmPromotion`).
 */
export function resolvePostSessionStage(
  evaluation: ExerciseSessionEvaluation,
  confirmPromotion: boolean,
): ExerciseStageState {
  if (confirmPromotion && evaluation.promotedStage !== null) {
    return evaluation.promotedStage;
  }
  return evaluation.autoNextStage;
}

export interface UpperBodyGoalStatus {
  pullupMax: number;
  pullupGoal: number;
  pullupReached: boolean;
  pushupMax: number;
  pushupGoal: number;
  pushupReached: boolean;
  bothGoalsReached: boolean;
}

export function evaluateUpperBodyGoals(
  records: readonly Pick<PersonalRecord, "metric" | "valueNum">[],
  goals?: Partial<Pick<UserGoals, "pullupTargetReps" | "pushupTargetReps">>,
): UpperBodyGoalStatus {
  const pullupGoal = goals?.pullupTargetReps ?? UPPER_BODY_MAX_GOALS.pullup;
  const pushupGoal = goals?.pushupTargetReps ?? UPPER_BODY_MAX_GOALS.pushup;

  const pullupMax = records
    .filter((r) => r.metric === "pullup_max_reps")
    .reduce((max, r) => Math.max(max, r.valueNum), 0);
  const pushupMax = records
    .filter((r) => r.metric === "pushup_max_reps")
    .reduce((max, r) => Math.max(max, r.valueNum), 0);

  const pullupReached = pullupMax >= pullupGoal;
  const pushupReached = pushupMax >= pushupGoal;

  return {
    pullupMax,
    pullupGoal,
    pullupReached,
    pushupMax,
    pushupGoal,
    pushupReached,
    bothGoalsReached: pullupReached && pushupReached,
  };
}

/**
 * Transitions upper body (`pullup` + `pushup`) into maintenance mode while keeping
 * lower-body, core, and running progressions untouched.
 */
export function transitionUpperBodyToMaintenance(
  state: ProgramState,
): ProgramState {
  return {
    ...state,
    upperBodyMode: "maintenance",
    exerciseStages: {
      ...state.exerciseStages,
      pullup: preservePersistentPrefs(state.exerciseStages.pullup, {
        variation: "maintenance",
        consecutiveFails: 0,
      }),
      pushup: preservePersistentPrefs(state.exerciseStages.pushup, {
        variation: "maintenance",
        consecutiveFails: 0,
      }),
    },
  };
}
