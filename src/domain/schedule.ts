import {
  EXERCISE_CATALOG,
  STRENGTH_EXERCISE_ORDER,
  isExerciseEnabled,
  resolveEffectivePrescription,
} from "./catalog";
import { getEffectiveSlotForDate, resolvePreferences } from "./preferences";
import {
  type LongRunPrescription,
  type PaceZoneSpec,
  type PointRunPrescription,
  derivePaceZones,
  resolveCycleWeekPlan,
} from "./running";
import type {
  ExerciseKey,
  ProgramState,
  RoutineSlotKind,
  WorkoutSession,
  WorkoutSet,
} from "./types";

export type DayOfWeekIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6;

const KOREAN_WEEKDAY_LABELS: Record<DayOfWeekIndex, string> = {
  0: "일요일",
  1: "월요일",
  2: "화요일",
  3: "수요일",
  4: "목요일",
  5: "금요일",
  6: "토요일",
};

export interface PlannedSetItem {
  setNo: number;
  targetReps: number | null;
  targetHoldSec: number | null;
  isMaxTwoRirSet: boolean;
  /** Seeded value for the quick `±` stepper on 2-RIR final sets. */
  suggestedReps: number | null;
}

export interface PlannedExerciseCard {
  exercise: ExerciseKey;
  label: string;
  variationKey: string;
  variationLabel: string;
  stageNumber: number;
  totalStages: number;
  unilateral: "bilateral" | "per_leg" | "per_side";
  prescriptionLabel: string;
  defaultRestSec: number;
  restSecRange: readonly [number, number];
  cue?: string;
  safetyNote?: string;
  formCheckLabel?: string;
  isMaintenance: boolean;
  sets: readonly PlannedSetItem[];
}

export type TodayPlanKind =
  | "strength"
  | "point_run"
  | "long_run"
  | "easy_run"
  | "rest"
  | "rest_override";

export interface MaxTestReminder {
  isDue: boolean;
  isOverdue: boolean;
  daysSinceLastTest: number | null;
  message: string | null;
}

export interface TodayRoutinePlan {
  date: string;
  dayOfWeek: DayOfWeekIndex;
  weekdayLabel: string;
  kind: TodayPlanKind;
  defaultSlot: RoutineSlotKind;
  activeSlot: RoutineSlotKind;
  isDateOverridden: boolean;
  headline: string;
  subheadline: string;
  estimatedDurationLabel: string | null;
  isRestOverrideActive: boolean;
  isShiftedPointRun: boolean;
  strengthCards: readonly PlannedExerciseCard[];
  pointRun: PointRunPrescription | null;
  longRun: LongRunPrescription | null;
  easyRun: LongRunPrescription | null;
  paceZones: Record<PaceZoneSpec["key"], PaceZoneSpec>;
  optionalEasyRunLabel: string | null;
  maxTestReminder: MaxTestReminder;
}

export interface ResolveTodayOptions {
  /** Sessions recorded in the same ISO week (or at minimum on `date` and Tuesday). */
  sessions?: readonly Pick<WorkoutSession, "date" | "sessionType" | "status">[];
  /** Previous strength sets used to seed final-set 2-RIR steppers. */
  recentStrengthSets?: readonly Pick<
    WorkoutSet,
    "date" | "exercise" | "setNo" | "reps"
  >[];
  /** Explicit Heavy-Legs shift: move Tuesday's point run to Wednesday. */
  shiftTuesdayPointRunToWednesday?: boolean;
}

/**
 * Parses `YYYY-MM-DD` strictly in UTC calendar math so server (UTC) and client (KST)
 * never disagree on weekday or day-delta calculations.
 */
export function parseIsoDateUTC(isoDate: string): Date {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1));
}

export function getDayOfWeekIndex(isoDate: string): DayOfWeekIndex {
  return parseIsoDateUTC(isoDate).getUTCDay() as DayOfWeekIndex;
}

export function diffCalendarDays(earlierIso: string, laterIso: string): number {
  const msPerDay = 86_400_000;
  const a = parseIsoDateUTC(earlierIso).getTime();
  const b = parseIsoDateUTC(laterIso).getTime();
  return Math.round((b - a) / msPerDay);
}

export function addCalendarDays(isoDate: string, deltaDays: number): string {
  const dt = parseIsoDateUTC(isoDate);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

/**
 * Evaluates the 4–6 week (`28`–`42` days) strict max-rep test reminder for pull-ups & push-ups.
 */
export function evaluateMaxTestReminder(
  lastMaxTestDate: string | null,
  todayIso: string,
  upperBodyMode: ProgramState["upperBodyMode"],
): MaxTestReminder {
  if (upperBodyMode === "maintenance") {
    return {
      isDue: false,
      isOverdue: false,
      daysSinceLastTest: lastMaxTestDate
        ? diffCalendarDays(lastMaxTestDate, todayIso)
        : null,
      message: null,
    };
  }

  if (!lastMaxTestDate) {
    return {
      isDue: true,
      isOverdue: false,
      daysSinceLastTest: null,
      message:
        "컨디션이 좋은 날 턱걸이·팔굽혀펴기 1세트 최대 횟수를 측정해 기준점을 기록해 보세요.",
    };
  }

  const days = diffCalendarDays(lastMaxTestDate, todayIso);
  if (days < 28) {
    return {
      isDue: false,
      isOverdue: false,
      daysSinceLastTest: days,
      message: null,
    };
  }

  const isOverdue = days >= 42;
  return {
    isDue: true,
    isOverdue,
    daysSinceLastTest: days,
    message: isOverdue
      ? `마지막 최대 횟수 측정 후 ${days}일이 지났어요. 휴식 후 개운한 날 재측정을 권장해요.`
      : `마지막 최대 횟수 측정 후 ${Math.floor(days / 7)}주가 지났어요. 컨디션 좋은 날 재측정할 수 있어요.`,
  };
}

export function buildStrengthCards(
  state: ProgramState,
  recentStrengthSets: readonly Pick<
    WorkoutSet,
    "date" | "exercise" | "setNo" | "reps"
  >[] = [],
): PlannedExerciseCard[] {
  const enabledKeys = STRENGTH_EXERCISE_ORDER.filter((key) =>
    isExerciseEnabled(state.exerciseStages[key]),
  );

  return enabledKeys.map((exerciseKey) => {
    const def = EXERCISE_CATALOG[exerciseKey];
    const rawStage = state.exerciseStages[exerciseKey];
    const effectiveStage =
      (exerciseKey === "pullup" || exerciseKey === "pushup") &&
      state.upperBodyMode === "maintenance"
        ? {
            variation: "maintenance",
            consecutiveFails: 0,
            enabled: rawStage.enabled,
            restSecOverride: rawStage.restSecOverride,
          }
        : rawStage;

    const prescription = resolveEffectivePrescription(
      exerciseKey,
      effectiveStage,
    );
    const {
      variation,
      sets: setCount,
      targetReps,
      targetHoldSec,
      restSec,
    } = prescription;
    const nonMaintenanceCount = def.variations.filter(
      (v) => !v.isMaintenanceStage,
    ).length;

    const lastFinalSetReps = findMostRecentFinalSetReps(
      recentStrengthSets,
      exerciseKey,
    );

    const sets: PlannedSetItem[] = Array.from({ length: setCount }, (_, i) => {
      const setNo = i + 1;
      const isFinal = setNo === setCount;
      const isMaxTwoRirSet = isFinal && variation.finalSetRule === "max_2_rir";
      return {
        setNo,
        targetReps,
        targetHoldSec,
        isMaxTwoRirSet,
        suggestedReps: isMaxTwoRirSet
          ? (lastFinalSetReps ?? targetReps)
          : targetReps,
      };
    });

    return {
      exercise: exerciseKey,
      label: def.label,
      variationKey: variation.key,
      variationLabel: variation.label,
      stageNumber: variation.stageNumber,
      totalStages: nonMaintenanceCount,
      unilateral: variation.unilateral,
      prescriptionLabel: prescription.displayLabel,
      defaultRestSec: restSec,
      restSecRange: def.restSecRange,
      cue: variation.cue,
      safetyNote: def.safetyNote,
      formCheckLabel: def.formCheckLabel,
      isMaintenance: Boolean(variation.isMaintenanceStage),
      sets,
    };
  });
}

function findMostRecentFinalSetReps(
  sets: readonly Pick<WorkoutSet, "date" | "exercise" | "setNo" | "reps">[],
  exercise: ExerciseKey,
): number | null {
  const matching = sets.filter(
    (s) => s.exercise === exercise && s.reps !== null && s.reps > 0,
  );
  if (matching.length === 0) return null;

  const sorted = [...matching].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return b.setNo - a.setNo;
  });
  return sorted[0]?.reps ?? null;
}

/**
 * Resolves the complete `/today` plan from calendar date, personalized `ProgramState`, and overrides.
 */
export function resolveTodayRoutine(
  isoDate: string,
  state: ProgramState,
  options: ResolveTodayOptions = {},
): TodayRoutinePlan {
  const dayOfWeek = getDayOfWeekIndex(isoDate);
  const weekdayLabel = KOREAN_WEEKDAY_LABELS[dayOfWeek];
  const sessions = options.sessions ?? [];
  const prefs = resolvePreferences(state);
  const paceZones = derivePaceZones(prefs.goals);
  const maxTestReminder = evaluateMaxTestReminder(
    state.lastMaxTestDate,
    isoDate,
    state.upperBodyMode,
  );

  const slotInfo = getEffectiveSlotForDate(isoDate, prefs);
  let activeSlot: RoutineSlotKind = slotInfo.slot;
  let isDateOverridden = slotInfo.isOverridden;
  let isShiftedPointRun = false;

  // Legacy Heavy-Legs compatibility: Tuesday point_run shifted onto Wednesday
  const tuesdayIso = dayOfWeek === 3 ? addCalendarDays(isoDate, -1) : null;
  const tuesdaySkipped =
    tuesdayIso !== null &&
    sessions.some(
      (s) =>
        s.date === tuesdayIso &&
        s.sessionType === "point_run" &&
        s.status === "skipped",
    );
  const shiftPointToWed =
    Boolean(options.shiftTuesdayPointRunToWednesday) || tuesdaySkipped;

  if (!isDateOverridden) {
    if (
      dayOfWeek === 2 &&
      slotInfo.defaultSlot === "point_run" &&
      options.shiftTuesdayPointRunToWednesday
    ) {
      activeSlot = "rest";
      isDateOverridden = true;
    } else if (dayOfWeek === 3 && shiftPointToWed) {
      activeSlot = "point_run";
      isDateOverridden = true;
      isShiftedPointRun = true;
    }
  }

  const isRestOverrideActive = sessions.some(
    (s) =>
      s.date === isoDate &&
      (s.sessionType === "rest_override" || s.status === "rest_override"),
  );

  if (isRestOverrideActive) {
    return {
      date: isoDate,
      dayOfWeek,
      weekdayLabel,
      kind: "rest_override",
      defaultSlot: slotInfo.defaultSlot,
      activeSlot,
      isDateOverridden,
      headline: "오늘은 쉬어가기로 표시했어요",
      subheadline:
        "일정이나 컨디션에 맞춰 쉬어가는 날도 루틴의 일부예요. 연속성과 단계는 그대로 유지됩니다.",
      estimatedDurationLabel: null,
      isRestOverrideActive: true,
      isShiftedPointRun: false,
      strengthCards: [],
      pointRun: null,
      longRun: null,
      easyRun: null,
      paceZones,
      optionalEasyRunLabel: null,
      maxTestReminder,
    };
  }

  const cyclePlan = resolveCycleWeekPlan(
    state.runCycleWeek,
    state.nextPointType,
    state.longRunKm,
    prefs.goals,
  );

  if (activeSlot === "strength") {
    const strengthCards = buildStrengthCards(state, options.recentStrengthSets);
    const estMin = Math.max(15, strengthCards.length * 7);
    return {
      date: isoDate,
      dayOfWeek,
      weekdayLabel,
      kind: "strength",
      defaultSlot: slotInfo.defaultSlot,
      activeSlot,
      isDateOverridden,
      headline: `맨몸 근력 · 코어 ${strengthCards.length}종`,
      subheadline:
        state.upperBodyMode === "maintenance"
          ? "상체는 유지 모드로 가볍게, 하체와 코어는 정확한 자세로 진행해요."
          : "세트마다 2~3개 여유를 남기고 정확한 동작에 집중하세요.",
      estimatedDurationLabel: `약 ${estMin}분`,
      isRestOverrideActive: false,
      isShiftedPointRun: false,
      strengthCards,
      pointRun: null,
      longRun: null,
      easyRun: null,
      paceZones,
      optionalEasyRunLabel: null,
      maxTestReminder,
    };
  }

  if (activeSlot === "point_run") {
    const [minDur, maxDur] = cyclePlan.pointRun.estimatedDurationMin;
    return {
      date: isoDate,
      dayOfWeek,
      weekdayLabel,
      kind: "point_run",
      defaultSlot: slotInfo.defaultSlot,
      activeSlot,
      isDateOverridden,
      headline: isShiftedPointRun
        ? `${cyclePlan.pointRun.title} (수요일 이동)`
        : cyclePlan.pointRun.title,
      subheadline: isShiftedPointRun
        ? `하체 피로를 고려해 포인트 러닝을 오늘 진행해요 · ${cyclePlan.pointRun.summary}`
        : `${cyclePlan.label} · ${cyclePlan.pointRun.summary}`,
      estimatedDurationLabel: `약 ${minDur}~${maxDur}분`,
      isRestOverrideActive: false,
      isShiftedPointRun,
      strengthCards: [],
      pointRun: cyclePlan.pointRun,
      longRun: null,
      easyRun: null,
      paceZones,
      optionalEasyRunLabel: null,
      maxTestReminder,
    };
  }

  if (activeSlot === "long_run") {
    const [minDur, maxDur] = cyclePlan.longRun.estimatedDurationMin;
    return {
      date: isoDate,
      dayOfWeek,
      weekdayLabel,
      kind: "long_run",
      defaultSlot: slotInfo.defaultSlot,
      activeSlot,
      isDateOverridden,
      headline: cyclePlan.longRun.title,
      subheadline: `${cyclePlan.label} · 목표 페이스 ${cyclePlan.longRun.targetPaceLabel}`,
      estimatedDurationLabel: `약 ${minDur}~${maxDur}분`,
      isRestOverrideActive: false,
      isShiftedPointRun: false,
      strengthCards: [],
      pointRun: null,
      longRun: cyclePlan.longRun,
      easyRun: null,
      paceZones,
      optionalEasyRunLabel: null,
      maxTestReminder,
    };
  }

  if (activeSlot === "easy_run") {
    const easyDistance = Math.max(
      4,
      Math.min(8, Math.round(prefs.goals.baseLongRunKm * 0.5)),
    );
    const easyPrescription: LongRunPrescription = {
      runType: "easy",
      title: `편한 조깅 ${easyDistance}km`,
      distanceKm: easyDistance,
      targetPaceLabel: paceZones.easy.formattedRange,
      estimatedDurationMin: [
        Math.max(20, Math.round((easyDistance * paceZones.easy.minSecPerKm) / 60)),
        Math.max(25, Math.round((easyDistance * paceZones.easy.maxSecPerKm) / 60)),
      ],
      guidance: "대화가 편한 호흡으로 가볍게 리듬만 살려 달리세요.",
    };
    return {
      date: isoDate,
      dayOfWeek,
      weekdayLabel,
      kind: "easy_run",
      defaultSlot: slotInfo.defaultSlot,
      activeSlot,
      isDateOverridden,
      headline: easyPrescription.title,
      subheadline: `회복 유산소 · 목표 페이스 ${easyPrescription.targetPaceLabel}`,
      estimatedDurationLabel: `약 ${easyPrescription.estimatedDurationMin[0]}~${easyPrescription.estimatedDurationMin[1]}분`,
      isRestOverrideActive: false,
      isShiftedPointRun: false,
      strengthCards: [],
      pointRun: null,
      longRun: null,
      easyRun: easyPrescription,
      paceZones,
      optionalEasyRunLabel: null,
      maxTestReminder,
    };
  }

  // Rest slot
  const easyDistance = Math.max(
    4,
    Math.min(7, Math.round(prefs.goals.baseLongRunKm * 0.5)),
  );
  const subheadline = isDateOverridden
    ? "오늘 일정을 휴식으로 조정했어요. 가볍게 회복하고 다음 세션을 이어가세요."
    : "회복일이에요. 몸이 가벼우면 대화 가능한 속도로 편한 조깅을 더해도 좋아요.";

  return {
    date: isoDate,
    dayOfWeek,
    weekdayLabel,
    kind: "rest",
    defaultSlot: slotInfo.defaultSlot,
    activeSlot,
    isDateOverridden,
    headline: "회복 및 휴식",
    subheadline,
    estimatedDurationLabel: null,
    isRestOverrideActive: false,
    isShiftedPointRun: false,
    strengthCards: [],
    pointRun: null,
    longRun: null,
    easyRun: null,
    paceZones,
    optionalEasyRunLabel: `선택 조깅 ${easyDistance}km (${paceZones.easy.formattedRange})`,
    maxTestReminder,
  };
}
