import {
  EXERCISE_CATALOG,
  STRENGTH_EXERCISE_ORDER,
  resolveEffectivePrescription,
} from "./catalog";
import {
  type LongRunPrescription,
  type PointRunPrescription,
  REFERENCE_PACE_ZONES,
  resolveCycleWeekPlan,
} from "./running";
import type {
  ExerciseKey,
  ProgramState,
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
  headline: string;
  subheadline: string;
  estimatedDurationLabel: string | null;
  isRestOverrideActive: boolean;
  isShiftedPointRun: boolean;
  strengthCards: readonly PlannedExerciseCard[];
  pointRun: PointRunPrescription | null;
  longRun: LongRunPrescription | null;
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
      message: "컨디션이 좋은 날 턱걸이·팔굽혀펴기 1세트 최대 횟수를 측정해 기준점을 기록해 보세요.",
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
  return STRENGTH_EXERCISE_ORDER.map((exerciseKey) => {
    const def = EXERCISE_CATALOG[exerciseKey];
    const rawStage = state.exerciseStages[exerciseKey];
    const effectiveStage =
      (exerciseKey === "pullup" || exerciseKey === "pushup") &&
      state.upperBodyMode === "maintenance"
        ? { variation: "maintenance", consecutiveFails: 0 }
        : rawStage;

    const prescription = resolveEffectivePrescription(exerciseKey, effectiveStage);
    const { variation, sets: setCount, targetReps, targetHoldSec } = prescription;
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
      defaultRestSec: def.defaultRestSec,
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
 * Resolves the complete `/today` plan from calendar date, `ProgramState`, and active overrides.
 */
export function resolveTodayRoutine(
  isoDate: string,
  state: ProgramState,
  options: ResolveTodayOptions = {},
): TodayRoutinePlan {
  const dayOfWeek = getDayOfWeekIndex(isoDate);
  const weekdayLabel = KOREAN_WEEKDAY_LABELS[dayOfWeek];
  const sessions = options.sessions ?? [];
  const maxTestReminder = evaluateMaxTestReminder(
    state.lastMaxTestDate,
    isoDate,
    state.upperBodyMode,
  );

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
      headline: "오늘은 쉬어가기로 표시했어요",
      subheadline:
        "일정이나 컨디션에 맞춰 쉬어가는 날도 루틴의 일부예요. 연속성과 단계는 그대로 유지됩니다.",
      estimatedDurationLabel: null,
      isRestOverrideActive: true,
      isShiftedPointRun: false,
      strengthCards: [],
      pointRun: null,
      longRun: null,
      optionalEasyRunLabel: null,
      maxTestReminder,
    };
  }

  const cyclePlan = resolveCycleWeekPlan(
    state.runCycleWeek,
    state.nextPointType,
    state.longRunKm,
  );

  // Heavy-Legs Rule: Tuesday shifted to Wednesday (either via explicit flag or skipped Tuesday point_run).
  const tuesdayIso =
    dayOfWeek === 3 ? addCalendarDays(isoDate, -1) : null;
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

  // Mon (1) & Thu (4): Strength (5 exercises)
  if (dayOfWeek === 1 || dayOfWeek === 4) {
    const strengthCards = buildStrengthCards(state, options.recentStrengthSets);
    return {
      date: isoDate,
      dayOfWeek,
      weekdayLabel,
      kind: "strength",
      headline: "맨몸 근력 · 코어 5종",
      subheadline:
        state.upperBodyMode === "maintenance"
          ? "상체는 유지 모드로 가볍게, 하체와 코어는 정확한 자세로 진행해요."
          : "세트마다 2~3개 여유를 남기고 정확한 동작에 집중하세요.",
      estimatedDurationLabel: "약 35분",
      isRestOverrideActive: false,
      isShiftedPointRun: false,
      strengthCards,
      pointRun: null,
      longRun: null,
      optionalEasyRunLabel: null,
      maxTestReminder,
    };
  }

  // Tue (2): Point Run (unless shifted to Wednesday)
  if (dayOfWeek === 2 && !options.shiftTuesdayPointRunToWednesday) {
    const [minDur, maxDur] = cyclePlan.pointRun.estimatedDurationMin;
    return {
      date: isoDate,
      dayOfWeek,
      weekdayLabel,
      kind: "point_run",
      headline: cyclePlan.pointRun.title,
      subheadline: `${cyclePlan.label} · ${cyclePlan.pointRun.summary}`,
      estimatedDurationLabel: `약 ${minDur}~${maxDur}분`,
      isRestOverrideActive: false,
      isShiftedPointRun: false,
      strengthCards: [],
      pointRun: cyclePlan.pointRun,
      longRun: null,
      optionalEasyRunLabel: null,
      maxTestReminder,
    };
  }

  // Wed (3) with Heavy-Legs shift: Point Run moved from Tuesday
  if (dayOfWeek === 3 && shiftPointToWed) {
    const [minDur, maxDur] = cyclePlan.pointRun.estimatedDurationMin;
    return {
      date: isoDate,
      dayOfWeek,
      weekdayLabel,
      kind: "point_run",
      headline: `${cyclePlan.pointRun.title} (수요일 이동)`,
      subheadline: `하체 피로를 고려해 화요일 포인트 러닝을 오늘 진행해요 · ${cyclePlan.pointRun.summary}`,
      estimatedDurationLabel: `약 ${minDur}~${maxDur}분`,
      isRestOverrideActive: false,
      isShiftedPointRun: true,
      strengthCards: [],
      pointRun: cyclePlan.pointRun,
      longRun: null,
      optionalEasyRunLabel: null,
      maxTestReminder,
    };
  }

  // Sat (6): Long Run
  if (dayOfWeek === 6) {
    const [minDur, maxDur] = cyclePlan.longRun.estimatedDurationMin;
    return {
      date: isoDate,
      dayOfWeek,
      weekdayLabel,
      kind: "long_run",
      headline: cyclePlan.longRun.title,
      subheadline: `${cyclePlan.label} · 목표 페이스 ${cyclePlan.longRun.targetPaceLabel}`,
      estimatedDurationLabel: `약 ${minDur}~${maxDur}분`,
      isRestOverrideActive: false,
      isShiftedPointRun: false,
      strengthCards: [],
      pointRun: null,
      longRun: cyclePlan.longRun,
      optionalEasyRunLabel: null,
      maxTestReminder,
    };
  }

  // Wed (3), Fri (5), Sun (0), or Tuesday when shifted away -> Rest Day
  const subheadlineByRestDay: Record<number, string> = {
    0: "일요일은 회복하며 한 주의 단계 변화와 주간 거리를 가볍게 점검해요.",
    2: "월요일 하체 피로 회복을 위해 포인트 러닝을 수요일로 옮겼어요.",
    3: "회복일이에요. 몸이 가벼우면 대화 가능한 속도로 6km 편한 조깅을 더해도 좋아요.",
    5: "내일 토요일 장거리 달리기를 위해 다리를 충분히 쉬어 주세요.",
  };

  return {
    date: isoDate,
    dayOfWeek,
    weekdayLabel,
    kind: "rest",
    headline: "회복 및 휴식",
    subheadline:
      subheadlineByRestDay[dayOfWeek] ??
      "무리하지 않고 다음 세션을 위해 회복하는 날이에요.",
    estimatedDurationLabel: null,
    isRestOverrideActive: false,
    isShiftedPointRun: false,
    strengthCards: [],
    pointRun: null,
    longRun: null,
    optionalEasyRunLabel:
      dayOfWeek === 3
        ? `선택 조깅 6km (${REFERENCE_PACE_ZONES.easy.formattedRange})`
        : null,
    maxTestReminder,
  };
}
