import { DEFAULT_USER_GOALS, resolvePreferences } from "./preferences";
import type {
  PointRunType,
  ProgramState,
  RunType,
  RunningLog,
  UserGoals,
} from "./types";

export interface PaceZoneSpec {
  key: "easy" | "tempo" | "interval";
  label: string;
  minSecPerKm: number;
  maxSecPerKm: number;
  formattedRange: string;
  description: string;
}

export const RUNNING_GOALS = {
  run10kTargetSec: DEFAULT_USER_GOALS.run10kTargetSec, // 47:59 (4'47"/km)
  run10kStretchSec: 46 * 60 + 59, // 46:59
  run5kTargetSec: DEFAULT_USER_GOALS.run5kTargetSec, // 22:59 (4'35"/km)
} as const;

export function formatPace(paceSecPerKm: number): string {
  if (!Number.isFinite(paceSecPerKm) || paceSecPerKm <= 0) {
    return "-'--\"/km";
  }
  const rounded = Math.round(paceSecPerKm);
  const minutes = Math.floor(rounded / 60);
  const seconds = rounded % 60;
  return `${minutes}'${String(seconds).padStart(2, "0")}"/km`;
}

function formatPaceNoUnit(paceSecPerKm: number): string {
  const rounded = Math.max(60, Math.round(paceSecPerKm));
  const minutes = Math.floor(rounded / 60);
  const seconds = rounded % 60;
  return `${minutes}'${String(seconds).padStart(2, "0")}"`;
}

function formatPaceRange(minSec: number, maxSec: number): string {
  return `${formatPaceNoUnit(minSec)}~${formatPace(maxSec)}`;
}

/**
 * Recommends a realistic 5km target duration (sec) from a 10km target duration (sec).
 */
export function derive5kTargetFrom10k(run10kTargetSec: number): number {
  return Math.max(720, Math.round(run10kTargetSec / 2.087));
}

/**
 * Computes personalized Interval, Tempo, and Easy/Long pace zones from user 5km & 10km goals.
 */
export function derivePaceZones(
  goals?: Partial<Pick<UserGoals, "run5kTargetSec" | "run10kTargetSec">>,
): Record<PaceZoneSpec["key"], PaceZoneSpec> {
  const run5kSec = goals?.run5kTargetSec ?? DEFAULT_USER_GOALS.run5kTargetSec;
  const run10kSec =
    goals?.run10kTargetSec ?? DEFAULT_USER_GOALS.run10kTargetSec;

  const fiveKPace = Math.max(150, Math.floor(run5kSec / 5));
  const tenKPace = Math.max(160, Math.round(run10kSec / 10));

  const intervalMin = fiveKPace - 5;
  const intervalMax = fiveKPace + 3;
  const tempoMin = tenKPace + 2;
  const tempoMax = tenKPace + 12;
  const easyMin = tenKPace + 57;
  const easyMax = tenKPace + 87;

  return {
    easy: {
      key: "easy",
      label: "편한 조깅 · 장거리",
      minSecPerKm: easyMin,
      maxSecPerKm: easyMax,
      formattedRange: formatPaceRange(easyMin, easyMax),
      description: "대화가 편한 강도 (주간 거리 약 80%)",
    },
    tempo: {
      key: "tempo",
      label: "템포 (역치주)",
      minSecPerKm: tempoMin,
      maxSecPerKm: tempoMax,
      formattedRange: formatPaceRange(tempoMin, tempoMax),
      description: "기분 좋게 힘든 지속 강도",
    },
    interval: {
      key: "interval",
      label: "인터벌",
      minSecPerKm: intervalMin,
      maxSecPerKm: intervalMax,
      formattedRange: formatPaceRange(intervalMin, intervalMax),
      description: "5km 목표 페이스 부근 자극",
    },
  };
}

export const REFERENCE_PACE_ZONES: Record<PaceZoneSpec["key"], PaceZoneSpec> =
  derivePaceZones(DEFAULT_USER_GOALS);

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

export function getDefaultLongRunKmForWeek(
  cycleWeek: number,
  baseLongRunKm: number = DEFAULT_USER_GOALS.baseLongRunKm,
): number {
  const week = clampCycleWeek(cycleWeek);
  const base = Math.min(30, Math.max(3, Math.round(baseLongRunKm * 2) / 2));

  if (base < 8) {
    switch (week) {
      case 1:
        return base;
      case 2:
        return Math.round((base + 0.5) * 2) / 2;
      case 3:
        return base + 1;
      case 4:
        return Math.max(3, Math.round((base * 0.8) * 2) / 2);
      case 5:
        return Math.round((base + 1.5) * 2) / 2;
      case 6:
        return base + 2;
      case 7:
        return base + 1;
      case 8:
      default:
        return Math.max(3, Math.round((base * 0.75) * 2) / 2);
    }
  }

  switch (week) {
    case 1:
      return base;
    case 2:
      return base + 1;
    case 3:
      return base + 2;
    case 4:
      return Math.max(5, Math.round(base * 0.83));
    case 5:
      return base + 3;
    case 6:
      return base + 4;
    case 7:
      return base + 2;
    case 8:
    default:
      return Math.max(5, Math.round(base * 0.75));
  }
}

function clampCycleWeek(cycleWeek: number): number {
  if (!Number.isFinite(cycleWeek)) return 1;
  return Math.min(8, Math.max(1, Math.trunc(cycleWeek)));
}

export function resolveCycleWeekPlan(
  cycleWeek: number,
  pointType: PointRunType,
  overrideLongRunKm?: number,
  goals?: Partial<UserGoals>,
): CycleWeekPlan {
  const week = clampCycleWeek(cycleWeek);
  const effectiveGoals: UserGoals = {
    ...DEFAULT_USER_GOALS,
    ...goals,
  };
  const zones = derivePaceZones(effectiveGoals);
  const defaultLongRunKm = getDefaultLongRunKmForWeek(
    week,
    effectiveGoals.baseLongRunKm,
  );
  // Recovery (Week 4) and Test (Week 8) weeks enforce their reduced long-run cap.
  const isRecoveryWeek = week === 4;
  const isTestWeek = week === 8;
  const longRunDistance =
    isRecoveryWeek || isTestWeek
      ? defaultLongRunKm
      : (overrideLongRunKm ?? defaultLongRunKm);

  const pointRun = resolvePointRunForWeek(week, pointType, effectiveGoals);
  const longRun: LongRunPrescription = isTestWeek
    ? {
        runType: "easy",
        title: `회복 조깅 ${longRunDistance}km`,
        distanceKm: longRunDistance,
        targetPaceLabel: zones.easy.formattedRange,
        estimatedDurationMin: estimateDurationRangeFromEasyZone(
          longRunDistance,
          zones.easy,
        ),
        guidance: "측정주 주말에는 가볍게 다리를 풀며 피로를 남기지 마세요.",
      }
    : {
        runType: "long",
        title: isRecoveryWeek
          ? `회복주 장거리 ${longRunDistance}km`
          : `장거리 달리기 ${longRunDistance}km`,
        distanceKm: longRunDistance,
        targetPaceLabel: zones.easy.formattedRange,
        estimatedDurationMin: estimateDurationRangeFromEasyZone(
          longRunDistance,
          zones.easy,
        ),
        guidance: isRecoveryWeek
          ? "4주차 회복주에는 볼륨을 낮춰 누적 피로를 비워냅니다."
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

function estimateDurationRangeFromEasyZone(
  distanceKm: number,
  easyZone: PaceZoneSpec,
): readonly [number, number] {
  const lowMin =
    Math.round(((distanceKm * easyZone.minSecPerKm) / 60) / 5) * 5;
  const highMin =
    Math.round(((distanceKm * easyZone.maxSecPerKm) / 60) / 5) * 5;
  return [Math.max(20, lowMin), Math.max(lowMin + 5, highMin)];
}

function resolvePointRunForWeek(
  week: number,
  pointType: PointRunType,
  goals: UserGoals,
): PointRunPrescription {
  const fiveKPace = Math.max(150, Math.floor(goals.run5kTargetSec / 5));
  const tenKPace = Math.max(160, Math.round(goals.run10kTargetSec / 10));
  const warmupNote = "웜업 1.5~2km 조깅 후 본 세트 진행, 마무리 1~1.5km 쿨다운";

  if (week === 8) {
    const first5k = formatPaceNoUnit(tenKPace - 3);
    const second5k = formatPace(Math.max(fiveKPace + 3, tenKPace - 10));
    const estMin = Math.max(25, Math.floor(goals.run10kTargetSec / 60) - 1);
    return {
      runType: "race_effort",
      title: "10km 기록 측정",
      summary: `앞 5km ${first5k}/km → 뒤 5km ${second5k} 네거티브 스플릿`,
      targetPaceLabel: `${first5k} → ${second5k}`,
      estimatedDistanceKm: 10,
      estimatedDurationMin: [estMin, estMin + 4],
      warmupCooldownNote: "출발 전 1.5km 가벼운 조깅과 스트라이드 2~3회로 예열하세요.",
    };
  }

  if (pointType === "interval") {
    const pace1k = formatPace(fiveKPace);
    const pace2k = formatPace(fiveKPace + 5);
    const pace3k = formatPace(fiveKPace + 7);
    switch (week) {
      case 1:
      case 2:
        return {
          runType: "interval",
          title: "인터벌 1km × 5",
          summary: `1km × 5세트 @${pace1k} (세트 사이 2분 조깅 회복)`,
          targetPaceLabel: pace1k,
          estimatedDistanceKm: 8.5,
          estimatedDurationMin: [48, 55],
          warmupCooldownNote: warmupNote,
        };
      case 3:
        return {
          runType: "interval",
          title: "인터벌 1km × 6",
          summary: `1km × 6세트 @${pace1k} (세트 사이 2분 조깅 회복)`,
          targetPaceLabel: pace1k,
          estimatedDistanceKm: 9.5,
          estimatedDurationMin: [50, 58],
          warmupCooldownNote: warmupNote,
        };
      case 4:
        return {
          runType: "interval",
          title: "회복주 인터벌 1km × 4",
          summary: `1km × 4세트 @${pace1k} (세트 사이 2분 조깅 회복)`,
          targetPaceLabel: pace1k,
          estimatedDistanceKm: 7.5,
          estimatedDurationMin: [42, 50],
          warmupCooldownNote: warmupNote,
        };
      case 5:
      case 6:
        return {
          runType: "interval",
          title: "인터벌 2km × 4",
          summary: `2km × 4세트 @${pace2k} (세트 사이 3분 조깅 회복)`,
          targetPaceLabel: pace2k,
          estimatedDistanceKm: 11,
          estimatedDurationMin: [54, 64],
          warmupCooldownNote: warmupNote,
        };
      case 7:
      default:
        return {
          runType: "interval",
          title: "인터벌 3km × 3",
          summary: `3km × 3세트 @${pace3k} (세트 사이 3분 조깅 회복)`,
          targetPaceLabel: pace3k,
          estimatedDistanceKm: 12,
          estimatedDurationMin: [56, 66],
          warmupCooldownNote: warmupNote,
        };
    }
  }

  // Tempo week prescriptions
  const tempoBase = formatPace(tenKPace + 7);
  const tempoFast = formatPace(tenKPace + 2);
  const tempoFinish = formatPace(tenKPace - 3);
  switch (week) {
    case 1:
    case 2:
      return {
        runType: "tempo",
        title: "크루즈 템포 3km × 2",
        summary: `3km × 2세트 @${tempoBase} (세트 사이 2분 조깅 회복)`,
        targetPaceLabel: tempoBase,
        estimatedDistanceKm: 9,
        estimatedDurationMin: [48, 56],
        warmupCooldownNote: warmupNote,
      };
    case 3:
      return {
        runType: "tempo",
        title: "지속주 5km",
        summary: `5km 지속주 @${tempoBase}`,
        targetPaceLabel: tempoBase,
        estimatedDistanceKm: 8.5,
        estimatedDurationMin: [46, 54],
        warmupCooldownNote: warmupNote,
      };
    case 4:
      return {
        runType: "tempo",
        title: "회복주 템포 4km",
        summary: `4km 템포 @${tempoBase}`,
        targetPaceLabel: tempoBase,
        estimatedDistanceKm: 7,
        estimatedDurationMin: [40, 48],
        warmupCooldownNote: warmupNote,
      };
    case 5:
    case 6:
      return {
        runType: "tempo",
        title: "지속주 6km",
        summary: `6km 지속주 @${tempoFast}`,
        targetPaceLabel: tempoFast,
        estimatedDistanceKm: 9.5,
        estimatedDurationMin: [48, 58],
        warmupCooldownNote: warmupNote,
      };
    case 7:
    default:
      return {
        runType: "tempo",
        title: "빌드업 8km (마지막 3km 템포)",
        summary: `8km 중 앞 5km 편하게 → 마지막 3km @${tempoFinish}`,
        targetPaceLabel: `마무리 ${tempoFinish}`,
        estimatedDistanceKm: 9.5,
        estimatedDurationMin: [48, 58],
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
  const prefs = resolvePreferences(state);
  return {
    ...state,
    runCycleWeek: nextWeek,
    nextPointType: togglePointRunType(state.nextPointType),
    longRunKm: getDefaultLongRunKmForWeek(nextWeek, prefs.goals.baseLongRunKm),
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
  const match = /^(\d{1,3}):([0-5]\d)(?::([0-5]\d))?$/.exec(trimmed);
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
