import type { PointRunType, ProgramState, RunType, RunningLog } from "./types";

export interface PaceZoneSpec {
  key: "easy" | "tempo" | "interval";
  label: string;
  minSecPerKm: number;
  maxSecPerKm: number;
  formattedRange: string;
  description: string;
}

export const RUNNING_GOALS = {
  run10kTargetSec: 47 * 60 + 59, // 47:59 (4'47"/km)
  run10kStretchSec: 46 * 60 + 59, // 46:59
  run5kTargetSec: 22 * 60 + 59, // 22:59 (4'35"/km)
} as const;

export const REFERENCE_PACE_ZONES: Record<PaceZoneSpec["key"], PaceZoneSpec> = {
  easy: {
    key: "easy",
    label: "편한 조깅 · 장거리",
    minSecPerKm: 5 * 60 + 45,
    maxSecPerKm: 6 * 60 + 15,
    formattedRange: "5'45\"~6'15\"/km",
    description: "대화가 편한 강도 (주간 거리 약 80%)",
  },
  tempo: {
    key: "tempo",
    label: "템포 (역치주)",
    minSecPerKm: 4 * 60 + 50,
    maxSecPerKm: 5 * 60,
    formattedRange: "4'50\"~5'00\"/km",
    description: "기분 좋게 힘든 지속 강도",
  },
  interval: {
    key: "interval",
    label: "인터벌",
    minSecPerKm: 4 * 60 + 30,
    maxSecPerKm: 4 * 60 + 38,
    formattedRange: "4'30\"~4'38\"/km",
    description: "5km 목표 페이스 부근 자극",
  },
};

export interface PointRunPrescription {
  runType: RunType;
  title: string;
  summary: string;
  targetPaceLabel: string;
  estimatedDistanceKm: number;
  estimatedDurationMin: readonly [number, number];
  warmupCooldownNote: string;
}

export interface LongRunPrescription {
  runType: "long" | "easy";
  title: string;
  distanceKm: number;
  targetPaceLabel: string;
  estimatedDurationMin: readonly [number, number];
  guidance: string;
}

export interface CycleWeekPlan {
  week: number;
  label: string;
  isRecoveryWeek: boolean;
  isTestWeek: boolean;
  pointRun: PointRunPrescription;
  longRun: LongRunPrescription;
  defaultLongRunKm: number;
}

const DEFAULT_LONG_RUN_BY_WEEK: Record<number, number> = {
  1: 12,
  2: 13,
  3: 14,
  4: 10,
  5: 15,
  6: 16,
  7: 14,
  8: 9,
};

export function getDefaultLongRunKmForWeek(cycleWeek: number): number {
  const clamped = clampCycleWeek(cycleWeek);
  return DEFAULT_LONG_RUN_BY_WEEK[clamped] ?? 12;
}

function clampCycleWeek(cycleWeek: number): number {
  if (!Number.isFinite(cycleWeek)) return 1;
  return Math.min(8, Math.max(1, Math.trunc(cycleWeek)));
}

export function resolveCycleWeekPlan(
  cycleWeek: number,
  pointType: PointRunType,
  overrideLongRunKm?: number,
): CycleWeekPlan {
  const week = clampCycleWeek(cycleWeek);
  const defaultLongRunKm = getDefaultLongRunKmForWeek(week);
  // Recovery (Week 4) and Test (Week 8) weeks enforce their reduced long-run cap.
  const isRecoveryWeek = week === 4;
  const isTestWeek = week === 8;
  const longRunDistance =
    isRecoveryWeek || isTestWeek
      ? defaultLongRunKm
      : (overrideLongRunKm ?? defaultLongRunKm);

  const pointRun = resolvePointRunForWeek(week, pointType);
  const longRun: LongRunPrescription = isTestWeek
    ? {
        runType: "easy",
        title: `회복 조깅 ${longRunDistance}km`,
        distanceKm: longRunDistance,
        targetPaceLabel: REFERENCE_PACE_ZONES.easy.formattedRange,
        estimatedDurationMin: [50, 60],
        guidance: "측정주 토요일은 8~10km 범위에서 가볍게 다리를 풀어 주세요.",
      }
    : {
        runType: "long",
        title: isRecoveryWeek
          ? `회복주 장거리 ${longRunDistance}km`
          : `장거리 달리기 ${longRunDistance}km`,
        distanceKm: longRunDistance,
        targetPaceLabel: REFERENCE_PACE_ZONES.easy.formattedRange,
        estimatedDurationMin: estimateEasyDurationRangeMin(longRunDistance),
        guidance: isRecoveryWeek
          ? "4주차 회복주에는 볼륨을 약 30% 낮춰 피로를 비워냅니다."
          : "심박 숫자에 집착하기보다 호흡이 편한 페이스를 끝까지 지키세요.",
      };

  const label = isRecoveryWeek
    ? `${week}주차 · 회복주`
    : isTestWeek
      ? `${week}주차 · 측정주`
      : `${week}주차`;

  return {
    week,
    label,
    isRecoveryWeek,
    isTestWeek,
    pointRun,
    longRun,
    defaultLongRunKm,
  };
}

function estimateEasyDurationRangeMin(distanceKm: number): readonly [number, number] {
  const lowMin = Math.round((distanceKm * 5.75) / 5) * 5;
  const highMin = Math.round((distanceKm * 6.25) / 5) * 5;
  return [Math.max(30, lowMin), Math.max(lowMin + 5, highMin)];
}

function resolvePointRunForWeek(
  week: number,
  pointType: PointRunType,
): PointRunPrescription {
  const warmupNote = "웜업 1.5~2km 조깅 후 본 세트 진행, 마무리 1~1.5km 쿨다운";

  if (week === 8) {
    return {
      runType: "race_effort",
      title: "10km 기록 측정",
      summary: "앞 5km 4'45\"/km → 뒤 5km 4'38\"/km 네거티브 스플릿",
      targetPaceLabel: "4'45\" → 4'38\"/km",
      estimatedDistanceKm: 10,
      estimatedDurationMin: [47, 50],
      warmupCooldownNote: "출발 전 1.5km 가벼운 조깅과 스트라이드 2~3회로 예열하세요.",
    };
  }

  if (pointType === "interval") {
    switch (week) {
      case 1:
      case 2:
        return {
          runType: "interval",
          title: "인터벌 1km × 5",
          summary: "1km × 5세트 @4'35\"/km (세트 사이 2분 조깅 회복)",
          targetPaceLabel: "4'35\"/km",
          estimatedDistanceKm: 8.5,
          estimatedDurationMin: [50, 55],
          warmupCooldownNote: warmupNote,
        };
      case 3:
        return {
          runType: "interval",
          title: "인터벌 1km × 6",
          summary: "1km × 6세트 @4'35\"/km (세트 사이 2분 조깅 회복)",
          targetPaceLabel: "4'35\"/km",
          estimatedDistanceKm: 9.5,
          estimatedDurationMin: [52, 58],
          warmupCooldownNote: warmupNote,
        };
      case 4:
        return {
          runType: "interval",
          title: "회복주 인터벌 1km × 4",
          summary: "1km × 4세트 @4'35\"/km (세트 사이 2분 조깅 회복)",
          targetPaceLabel: "4'35\"/km",
          estimatedDistanceKm: 7.5,
          estimatedDurationMin: [45, 50],
          warmupCooldownNote: warmupNote,
        };
      case 5:
      case 6:
        return {
          runType: "interval",
          title: "인터벌 2km × 4",
          summary: "2km × 4세트 @4'40\"/km (세트 사이 3분 조깅 회복)",
          targetPaceLabel: "4'40\"/km",
          estimatedDistanceKm: 11,
          estimatedDurationMin: [55, 62],
          warmupCooldownNote: warmupNote,
        };
      case 7:
      default:
        return {
          runType: "interval",
          title: "인터벌 3km × 3",
          summary: "3km × 3세트 @4'42\"/km (세트 사이 3분 조깅 회복)",
          targetPaceLabel: "4'42\"/km",
          estimatedDistanceKm: 12,
          estimatedDurationMin: [58, 65],
          warmupCooldownNote: warmupNote,
        };
    }
  }

  // Tempo week prescriptions
  switch (week) {
    case 1:
    case 2:
      return {
        runType: "tempo",
        title: "크루즈 템포 3km × 2",
        summary: "3km × 2세트 @4'55\"/km (세트 사이 2분 조깅 회복)",
        targetPaceLabel: "4'55\"/km",
        estimatedDistanceKm: 9,
        estimatedDurationMin: [50, 55],
        warmupCooldownNote: warmupNote,
      };
    case 3:
      return {
        runType: "tempo",
        title: "지속주 5km",
        summary: "5km 지속주 @4'55\"/km",
        targetPaceLabel: "4'55\"/km",
        estimatedDistanceKm: 8.5,
        estimatedDurationMin: [48, 53],
        warmupCooldownNote: warmupNote,
      };
    case 4:
      return {
        runType: "tempo",
        title: "회복주 템포 4km",
        summary: "4km 템포 @4'55\"/km",
        targetPaceLabel: "4'55\"/km",
        estimatedDistanceKm: 7,
        estimatedDurationMin: [42, 48],
        warmupCooldownNote: warmupNote,
      };
    case 5:
    case 6:
      return {
        runType: "tempo",
        title: "지속주 6km",
        summary: "6km 지속주 @4'50\"/km",
        targetPaceLabel: "4'50\"/km",
        estimatedDistanceKm: 9.5,
        estimatedDurationMin: [50, 56],
        warmupCooldownNote: warmupNote,
      };
    case 7:
    default:
      return {
        runType: "tempo",
        title: "빌드업 8km (마지막 3km 템포)",
        summary: "8km 중 앞 5km 편하게 → 마지막 3km @4'45\"/km",
        targetPaceLabel: "마무리 4'45\"/km",
        estimatedDistanceKm: 9.5,
        estimatedDurationMin: [50, 56],
        warmupCooldownNote: warmupNote,
      };
  }
}

/**
 * Alternates `interval` <-> `tempo` for the next point session.
 */
export function togglePointRunType(current: PointRunType): PointRunType {
  return current === "interval" ? "tempo" : "interval";
}

/**
 * Advances the 8-week running cycle to the next week (`1..8` wrapping to `1`),
 * flipping `nextPointType` (`interval` <-> `tempo`) and setting the next week's default long run.
 */
export function advanceRunningWeek(state: ProgramState): ProgramState {
  const nextWeek = state.runCycleWeek >= 8 ? 1 : state.runCycleWeek + 1;
  return {
    ...state,
    runCycleWeek: nextWeek,
    nextPointType: togglePointRunType(state.nextPointType),
    longRunKm: getDefaultLongRunKmForWeek(nextWeek),
  };
}

export function calculatePaceSecPerKm(
  distanceKm: number,
  durationSec: number,
): number {
  if (distanceKm <= 0 || durationSec <= 0) {
    return 0;
  }
  return Math.round(durationSec / distanceKm);
}

export function formatPace(paceSecPerKm: number): string {
  if (!Number.isFinite(paceSecPerKm) || paceSecPerKm <= 0) {
    return "-'--\"/km";
  }
  const rounded = Math.round(paceSecPerKm);
  const minutes = Math.floor(rounded / 60);
  const seconds = rounded % 60;
  return `${minutes}'${String(seconds).padStart(2, "0")}"/km`;
}

export function formatDuration(totalSec: number): string {
  if (!Number.isFinite(totalSec) || totalSec <= 0) {
    return "0:00";
  }
  const rounded = Math.round(totalSec);
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  const seconds = rounded % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/**
 * Parses `MM:SS` or `HH:MM:SS` into total seconds, returning null for invalid input.
 */
export function parseDurationInput(raw: string): number | null {
  const trimmed = raw.trim();
  const match = /^(\d{1,2}):([0-5]\d)(?::([0-5]\d))?$/.exec(trimmed);
  if (!match) {
    return null;
  }
  if (match[3] !== undefined) {
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    const seconds = Number(match[3]);
    return hours * 3600 + minutes * 60 + seconds;
  }
  const minutes = Number(match[1]);
  const seconds = Number(match[2]);
  const total = minutes * 60 + seconds;
  return total > 0 ? total : null;
}

export interface WeeklyVolumeGuardrail {
  currentWeekKm: number;
  baselineWeekKm: number | null;
  safeCapKm: number | null;
  exceeded: boolean;
  deltaPct: number | null;
  message: string | null;
}

/**
 * Checks the +10% weekly running volume guardrail against the prior non-recovery week.
 */
export function evaluateWeeklyVolumeGuardrail(
  currentWeekKm: number,
  priorNonRecoveryWeekKm: number | null,
): WeeklyVolumeGuardrail {
  const roundedCurrent = Math.round(currentWeekKm * 100) / 100;
  if (priorNonRecoveryWeekKm === null || priorNonRecoveryWeekKm <= 0) {
    return {
      currentWeekKm: roundedCurrent,
      baselineWeekKm: null,
      safeCapKm: null,
      exceeded: false,
      deltaPct: null,
      message: null,
    };
  }

  const safeCapKm = Math.round(priorNonRecoveryWeekKm * 1.1 * 10) / 10;
  const rawPct =
    ((roundedCurrent - priorNonRecoveryWeekKm) / priorNonRecoveryWeekKm) * 100;
  const deltaPct = Math.round(rawPct * 10) / 10;
  // Small epsilon avoids floating-point false alarms right on 10.0%.
  const exceeded = roundedCurrent > priorNonRecoveryWeekKm * 1.1 + 0.05;

  return {
    currentWeekKm: roundedCurrent,
    baselineWeekKm: priorNonRecoveryWeekKm,
    safeCapKm,
    exceeded,
    deltaPct,
    message: exceeded
      ? `직전 기준 주간 거리(${priorNonRecoveryWeekKm}km) 대비 +${deltaPct}% 증가했어요. 부상 예방을 위해 ${safeCapKm}km 안쪽으로 조절하는 편이 안전해요.`
      : null,
  };
}

export function sumWeeklyRunningKm(
  logs: readonly Pick<RunningLog, "date" | "distanceKm">[],
  weekStartMondayIso: string,
  weekEndSundayIso: string,
): number {
  const sum = logs
    .filter((l) => l.date >= weekStartMondayIso && l.date <= weekEndSundayIso)
    .reduce((acc, l) => acc + l.distanceKm, 0);
  return Math.round(sum * 100) / 100;
}
