import type {
  ProgramPreferences,
  ProgramState,
  RoutineSlotKind,
  UserGoals,
  WeekdayKey,
  WeeklyScheduleMap,
} from "./types";

export const DEFAULT_USER_GOALS: UserGoals = {
  pullupTargetReps: 18,
  pushupTargetReps: 35,
  run5kTargetSec: 22 * 60 + 59,
  run10kTargetSec: 47 * 60 + 59,
  baseLongRunKm: 12,
};

export const DEFAULT_WEEKLY_SCHEDULE: WeeklyScheduleMap = {
  "0": "rest",
  "1": "strength",
  "2": "point_run",
  "3": "rest",
  "4": "strength",
  "5": "rest",
  "6": "long_run",
};

export const DEFAULT_PROGRAM_PREFERENCES: ProgramPreferences = {
  weeklySchedule: DEFAULT_WEEKLY_SCHEDULE,
  dateOverrides: {},
  goals: DEFAULT_USER_GOALS,
};

export const ROUTINE_SLOT_LABELS: Record<
  RoutineSlotKind,
  { label: string; shortLabel: string }
> = {
  strength: { label: "근력 · 코어", shortLabel: "근력" },
  point_run: { label: "포인트 러닝", shortLabel: "포인트" },
  long_run: { label: "장거리 러닝", shortLabel: "장거리" },
  easy_run: { label: "편한 조깅", shortLabel: "조깅" },
  rest: { label: "회복 · 휴식", shortLabel: "휴식" },
};

export interface WeeklySchedulePreset {
  id: string;
  label: string;
  summary: string;
  schedule: WeeklyScheduleMap;
}

export const WEEKLY_SCHEDULE_PRESETS: readonly WeeklySchedulePreset[] = [
  {
    id: "balanced_4d",
    label: "주 4회 균형 (기본)",
    summary: "월·목 근력 / 화 포인트 / 토 장거리",
    schedule: {
      "0": "rest",
      "1": "strength",
      "2": "point_run",
      "3": "rest",
      "4": "strength",
      "5": "rest",
      "6": "long_run",
    },
  },
  {
    id: "tue_fri_4d",
    label: "주 4회 (화·금 근력 / 목·일 러닝)",
    summary: "화·금 근력 / 목 포인트 / 일 장거리",
    schedule: {
      "0": "long_run",
      "1": "rest",
      "2": "strength",
      "3": "rest",
      "4": "point_run",
      "5": "strength",
      "6": "rest",
    },
  },
  {
    id: "strength_3d_run_1d",
    label: "근력 3회 + 주말 러닝",
    summary: "월·수·금 근력 / 토 장거리",
    schedule: {
      "0": "rest",
      "1": "strength",
      "2": "rest",
      "3": "strength",
      "4": "rest",
      "5": "strength",
      "6": "long_run",
    },
  },
  {
    id: "run_3d_strength_1d",
    label: "러닝 3회 + 근력 1회",
    summary: "화 포인트 / 목 조깅 / 금 근력 / 일 장거리",
    schedule: {
      "0": "long_run",
      "1": "rest",
      "2": "point_run",
      "3": "rest",
      "4": "easy_run",
      "5": "strength",
      "6": "rest",
    },
  },
  {
    id: "strength_only_3d",
    label: "주 3회 근력 전용",
    summary: "월·수·금 근력 (러닝 없음)",
    schedule: {
      "0": "rest",
      "1": "strength",
      "2": "rest",
      "3": "strength",
      "4": "rest",
      "5": "strength",
      "6": "rest",
    },
  },
] as const;

function getUtcWeekdayKey(isoDate: string): WeekdayKey {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dow = new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1)).getUTCDay();
  return String(dow) as WeekdayKey;
}

function pruneOldOverrides(
  overrides: Record<string, RoutineSlotKind>,
  referenceIso: string,
): Record<string, RoutineSlotKind> {
  const [y, m, d] = referenceIso.split("-").map(Number);
  const cutoff = new Date(Date.UTC(y, (m ?? 1) - 1, (d ?? 1) - 60))
    .toISOString()
    .slice(0, 10);
  const next: Record<string, RoutineSlotKind> = {};
  for (const [dateKey, slot] of Object.entries(overrides)) {
    if (dateKey >= cutoff) {
      next[dateKey] = slot;
    }
  }
  return next;
}

export function resolvePreferences(
  state?: Partial<Pick<ProgramState, "preferences">> | null,
): ProgramPreferences {
  const raw = state?.preferences;
  if (!raw) {
    return {
      weeklySchedule: { ...DEFAULT_WEEKLY_SCHEDULE },
      dateOverrides: {},
      goals: { ...DEFAULT_USER_GOALS },
    };
  }
  return {
    weeklySchedule: {
      ...DEFAULT_WEEKLY_SCHEDULE,
      ...raw.weeklySchedule,
    },
    dateOverrides: { ...(raw.dateOverrides ?? {}) },
    goals: {
      ...DEFAULT_USER_GOALS,
      ...raw.goals,
    },
  };
}

export function getEffectiveSlotForDate(
  isoDate: string,
  prefs: ProgramPreferences,
): {
  slot: RoutineSlotKind;
  defaultSlot: RoutineSlotKind;
  isOverridden: boolean;
} {
  const weekdayKey = getUtcWeekdayKey(isoDate);
  const defaultSlot = prefs.weeklySchedule[weekdayKey] ?? "rest";
  const override = prefs.dateOverrides[isoDate];
  if (override !== undefined) {
    return {
      slot: override,
      defaultSlot,
      isOverridden: override !== defaultSlot,
    };
  }
  return {
    slot: defaultSlot,
    defaultSlot,
    isOverridden: false,
  };
}

export function applySingleDateSlotOverride(
  prefs: ProgramPreferences,
  isoDate: string,
  nextSlot: RoutineSlotKind | null,
): ProgramPreferences {
  const weekdayKey = getUtcWeekdayKey(isoDate);
  const defaultSlot = prefs.weeklySchedule[weekdayKey] ?? "rest";
  const cleaned = pruneOldOverrides({ ...prefs.dateOverrides }, isoDate);

  if (nextSlot === null || nextSlot === defaultSlot) {
    delete cleaned[isoDate];
  } else {
    cleaned[isoDate] = nextSlot;
  }

  return {
    ...prefs,
    dateOverrides: cleaned,
  };
}

export function swapDateSlots(
  prefs: ProgramPreferences,
  dateA: string,
  dateB: string,
): ProgramPreferences {
  if (dateA === dateB) return prefs;
  const effA = getEffectiveSlotForDate(dateA, prefs).slot;
  const effB = getEffectiveSlotForDate(dateB, prefs).slot;

  const afterA = applySingleDateSlotOverride(prefs, dateA, effB);
  return applySingleDateSlotOverride(afterA, dateB, effA);
}
