"use client";

import { useSyncExternalStore } from "react";
import {
  type ExerciseKey,
  type ExerciseStageState,
  type PersonalRecord,
  type PrCandidate,
  type ProgramState,
  type RunType,
  type RunningLog,
  type UpperBodyGoalStatus,
  type WeeklyVolumeGuardrail,
  type WorkoutSession,
  type WorkoutSet,
  addCalendarDays,
  advanceRunningWeek,
  calculatePaceSecPerKm,
  createBaselinePersonalRecords,
  createBaselineRunningLogs,
  createInitialProgramState,
  detectRunningPrs,
  detectStrengthPrs,
  evaluateUpperBodyGoals,
  evaluateWeeklyVolumeGuardrail,
  getDayOfWeekIndex,
  sumWeeklyRunningKm,
  togglePointRunType,
  transitionUpperBodyToMaintenance,
} from "@/domain";

const STORAGE_KEY = "cadence:store:v1";

export interface CadenceStoreSnapshot {
  programState: ProgramState;
  sessions: WorkoutSession[];
  sets: WorkoutSet[];
  runningLogs: RunningLog[];
  personalRecords: PersonalRecord[];
  shiftedTuesdays: string[];
}

const DEFAULT_SNAPSHOT: CadenceStoreSnapshot = {
  programState: createInitialProgramState(),
  sessions: [],
  sets: [],
  runningLogs: createBaselineRunningLogs(),
  personalRecords: createBaselinePersonalRecords(),
  shiftedTuesdays: [],
};

let memorySnapshot: CadenceStoreSnapshot | null = null;
const listeners = new Set<() => void>();

function readSnapshot(): CadenceStoreSnapshot {
  if (typeof window === "undefined") {
    return DEFAULT_SNAPSHOT;
  }
  if (memorySnapshot) {
    return memorySnapshot;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      memorySnapshot = DEFAULT_SNAPSHOT;
      return memorySnapshot;
    }
    const parsed = JSON.parse(raw) as Partial<CadenceStoreSnapshot>;
    memorySnapshot = {
      programState: parsed.programState ?? createInitialProgramState(),
      sessions: parsed.sessions ?? [],
      sets: parsed.sets ?? [],
      runningLogs: parsed.runningLogs ?? createBaselineRunningLogs(),
      personalRecords:
        parsed.personalRecords ?? createBaselinePersonalRecords(),
      shiftedTuesdays: parsed.shiftedTuesdays ?? [],
    };
    return memorySnapshot;
  } catch {
    memorySnapshot = DEFAULT_SNAPSHOT;
    return memorySnapshot;
  }
}

function writeSnapshot(next: CadenceStoreSnapshot): void {
  memorySnapshot = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors in private browsing.
    }
  }
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useCadenceStore(): CadenceStoreSnapshot {
  return useSyncExternalStore(
    subscribe,
    readSnapshot,
    () => DEFAULT_SNAPSHOT,
  );
}

/**
 * Hydrates the client store from server-fetched Supabase records when signed in.
 */
export function hydrateCadenceStore(remote: Partial<CadenceStoreSnapshot>): void {
  const current = readSnapshot();
  writeSnapshot({
    ...current,
    ...remote,
  });
}

function makeId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function getTodayKstIso(): string {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10);
}

export function getMondayOfIsoWeek(isoDate: string): string {
  const dow = getDayOfWeekIndex(isoDate);
  const deltaToMonday = dow === 0 ? -6 : 1 - dow;
  return addCalendarDays(isoDate, deltaToMonday);
}

export function toggleRestOverrideForDate(dateIso: string): boolean {
  const curr = readSnapshot();
  const existing = curr.sessions.find(
    (s) => s.date === dateIso && s.sessionType === "rest_override",
  );
  if (existing) {
    writeSnapshot({
      ...curr,
      sessions: curr.sessions.filter((s) => s.id !== existing.id),
    });
    return false;
  }

  const nextSession: WorkoutSession = {
    id: makeId("session"),
    date: dateIso,
    sessionType: "rest_override",
    status: "rest_override",
    notes: null,
    completedAt: new Date().toISOString(),
  };
  writeSnapshot({
    ...curr,
    sessions: [...curr.sessions, nextSession],
  });
  return true;
}

export function toggleHeavyLegsShift(tuesdayIso: string): boolean {
  const curr = readSnapshot();
  const isShifted = curr.shiftedTuesdays.includes(tuesdayIso);
  if (isShifted) {
    writeSnapshot({
      ...curr,
      shiftedTuesdays: curr.shiftedTuesdays.filter((d) => d !== tuesdayIso),
      sessions: curr.sessions.filter(
        (s) =>
          !(
            s.date === tuesdayIso &&
            s.sessionType === "point_run" &&
            s.status === "skipped"
          ),
      ),
    });
    return false;
  }

  const skippedSession: WorkoutSession = {
    id: makeId("session"),
    date: tuesdayIso,
    sessionType: "point_run",
    status: "skipped",
    notes: "하체 피로 고려 수요일 이동",
    completedAt: null,
  };

  writeSnapshot({
    ...curr,
    shiftedTuesdays: [...curr.shiftedTuesdays, tuesdayIso],
    sessions: [
      ...curr.sessions.filter(
        (s) => !(s.date === tuesdayIso && s.sessionType === "point_run"),
      ),
      skippedSession,
    ],
  });
  return true;
}

export interface UpsertSetParams {
  date: string;
  exercise: ExerciseKey;
  variation: string;
  setNo: number;
  reps: number | null;
  holdSec: number | null;
  rpe?: number | null;
  formIssue?: boolean;
}

export function upsertStrengthSetLog(params: UpsertSetParams): WorkoutSet {
  const curr = readSnapshot();
  let strengthSession = curr.sessions.find(
    (s) => s.date === params.date && s.sessionType === "strength",
  );
  let nextSessions = curr.sessions;
  if (!strengthSession) {
    strengthSession = {
      id: makeId("session"),
      date: params.date,
      sessionType: "strength",
      status: "in_progress",
      notes: null,
      completedAt: null,
    };
    nextSessions = [...curr.sessions, strengthSession];
  }

  const existingIdx = curr.sets.findIndex(
    (s) =>
      s.date === params.date &&
      s.exercise === params.exercise &&
      s.setNo === params.setNo,
  );

  const nextSet: WorkoutSet = {
    id: existingIdx >= 0 ? curr.sets[existingIdx].id : makeId("set"),
    sessionId: strengthSession.id,
    date: params.date,
    exercise: params.exercise,
    variation: params.variation,
    setNo: params.setNo,
    reps: params.reps,
    holdSec: params.holdSec,
    addedKg: params.variation === "weighted_3_5kg" ? 4 : null,
    rpe:
      params.rpe !== undefined
        ? params.rpe
        : existingIdx >= 0
          ? curr.sets[existingIdx].rpe
          : null,
    formIssue:
      params.formIssue !== undefined
        ? params.formIssue
        : existingIdx >= 0
          ? curr.sets[existingIdx].formIssue
          : false,
    notes: null,
  };

  const nextSets =
    existingIdx >= 0
      ? curr.sets.map((s, idx) => (idx === existingIdx ? nextSet : s))
      : [...curr.sets, nextSet];

  writeSnapshot({
    ...curr,
    sessions: nextSessions,
    sets: nextSets,
  });

  return nextSet;
}

export function removeStrengthSetLog(
  date: string,
  exercise: ExerciseKey,
  setNo: number,
): void {
  const curr = readSnapshot();
  writeSnapshot({
    ...curr,
    sets: curr.sets.filter(
      (s) =>
        !(s.date === date && s.exercise === exercise && s.setNo === setNo),
    ),
  });
}

export function updateExerciseMetaForDate(
  date: string,
  exercise: ExerciseKey,
  patch: { rpe?: number | null; formIssue?: boolean },
): void {
  const curr = readSnapshot();
  writeSnapshot({
    ...curr,
    sets: curr.sets.map((s) => {
      if (s.date !== date || s.exercise !== exercise) return s;
      return {
        ...s,
        ...(patch.rpe !== undefined ? { rpe: patch.rpe } : {}),
        ...(patch.formIssue !== undefined ? { formIssue: patch.formIssue } : {}),
      };
    }),
  });
}

export function setExerciseStage(
  exercise: ExerciseKey,
  nextStage: ExerciseStageState,
): void {
  const curr = readSnapshot();
  writeSnapshot({
    ...curr,
    programState: {
      ...curr.programState,
      exerciseStages: {
        ...curr.programState.exerciseStages,
        [exercise]: nextStage,
      },
    },
  });
}

export interface CompleteStrengthResult {
  newPrs: PrCandidate[];
  upperBodyGoals: UpperBodyGoalStatus;
}

export function completeStrengthSessionForDate(
  date: string,
  stageUpdates: Partial<Record<ExerciseKey, ExerciseStageState>>,
  notes?: string,
): CompleteStrengthResult {
  const curr = readSnapshot();
  const todaysSets = curr.sets.filter((s) => s.date === date);
  const newPrs = detectStrengthPrs(todaysSets, curr.personalRecords);

  const appendedRecords: PersonalRecord[] = newPrs.map((pr) => ({
    id: makeId("pr"),
    metric: pr.metric,
    valueNum: pr.newValue,
    achievedOn: pr.achievedOn,
    contextNote: pr.contextNote,
  }));

  const mergedRecords = [...curr.personalRecords, ...appendedRecords];
  const upperBodyGoals = evaluateUpperBodyGoals(mergedRecords);

  const existingSession = curr.sessions.find(
    (s) => s.date === date && s.sessionType === "strength",
  );
  const completedSession: WorkoutSession = existingSession
    ? {
        ...existingSession,
        status: "completed",
        notes: notes?.trim() ? notes.trim() : existingSession.notes,
        completedAt: new Date().toISOString(),
      }
    : {
        id: makeId("session"),
        date,
        sessionType: "strength",
        status: "completed",
        notes: notes?.trim() ? notes.trim() : null,
        completedAt: new Date().toISOString(),
      };

  const nextSessions = existingSession
    ? curr.sessions.map((s) =>
        s.id === existingSession.id ? completedSession : s,
      )
    : [...curr.sessions, completedSession];

  writeSnapshot({
    ...curr,
    programState: {
      ...curr.programState,
      exerciseStages: {
        ...curr.programState.exerciseStages,
        ...stageUpdates,
      },
    },
    sessions: nextSessions,
    personalRecords: mergedRecords,
  });

  return { newPrs, upperBodyGoals };
}

export interface RecordRunInput {
  date: string;
  sessionType: "point_run" | "long_run" | "easy_run";
  runType: RunType;
  distanceKm: number;
  durationSec: number;
  avgHr: number | null;
  cadenceSpm: number | null;
  hrDrop1Min: number | null;
  split5kSec: number | null;
  rpe: number | null;
  notes: string | null;
}

export interface RecordRunResult {
  log: RunningLog;
  newPrs: PrCandidate[];
  volumeGuardrail: WeeklyVolumeGuardrail;
}

export function recordRunningLogEntry(input: RecordRunInput): RecordRunResult {
  const curr = readSnapshot();
  const sessionId = makeId("session");

  const newPrs = detectRunningPrs(
    {
      date: input.date,
      runType: input.runType,
      distanceKm: input.distanceKm,
      durationSec: input.durationSec,
      split5kSec: input.split5kSec,
    },
    curr.personalRecords,
  );

  const log: RunningLog = {
    id: makeId("run"),
    sessionId,
    date: input.date,
    runType: input.runType,
    distanceKm: input.distanceKm,
    durationSec: input.durationSec,
    paceSecKm: calculatePaceSecPerKm(input.distanceKm, input.durationSec),
    avgHr: input.avgHr,
    maxHr: null,
    cadenceSpm: input.cadenceSpm,
    hrDrop1Min: input.hrDrop1Min,
    split5kSec: input.split5kSec,
    rpe: input.rpe,
    isPr: newPrs.length > 0,
    notes: input.notes?.trim() ? input.notes.trim() : null,
  };

  const session: WorkoutSession = {
    id: sessionId,
    date: input.date,
    sessionType: input.sessionType,
    status: "completed",
    notes: log.notes,
    completedAt: new Date().toISOString(),
  };

  const appendedRecords: PersonalRecord[] = newPrs.map((pr) => ({
    id: makeId("pr"),
    metric: pr.metric,
    valueNum: pr.newValue,
    achievedOn: pr.achievedOn,
    contextNote: pr.contextNote,
  }));

  const nextLogs = [log, ...curr.runningLogs];
  const mondayIso = getMondayOfIsoWeek(input.date);
  const sundayIso = addCalendarDays(mondayIso, 6);
  const prevMondayIso = addCalendarDays(mondayIso, -7);
  const prevSundayIso = addCalendarDays(mondayIso, -1);

  const currentWeekKm = sumWeeklyRunningKm(nextLogs, mondayIso, sundayIso);
  const prevWeekKm = sumWeeklyRunningKm(nextLogs, prevMondayIso, prevSundayIso);
  const volumeGuardrail = evaluateWeeklyVolumeGuardrail(
    currentWeekKm,
    prevWeekKm > 0 ? prevWeekKm : null,
  );

  // Flip nextPointType automatically when a point run is completed, or advance full week on Long Run.
  let nextProgramState = curr.programState;
  if (input.sessionType === "long_run") {
    nextProgramState = advanceRunningWeek(curr.programState);
  } else if (input.sessionType === "point_run") {
    nextProgramState = {
      ...curr.programState,
      nextPointType: togglePointRunType(curr.programState.nextPointType),
    };
  }

  writeSnapshot({
    ...curr,
    programState: nextProgramState,
    sessions: [
      ...curr.sessions.filter(
        (s) => !(s.date === input.date && s.sessionType === input.sessionType),
      ),
      session,
    ],
    runningLogs: nextLogs,
    personalRecords: [...curr.personalRecords, ...appendedRecords],
  });

  return { log, newPrs, volumeGuardrail };
}

export function enableUpperBodyMaintenanceMode(): void {
  const curr = readSnapshot();
  writeSnapshot({
    ...curr,
    programState: transitionUpperBodyToMaintenance(curr.programState),
  });
}

export function recordMaxRepTestResult(
  dateIso: string,
  pullupMax: number,
  pushupMax: number,
): PrCandidate[] {
  const curr = readSnapshot();
  const syntheticSets = [
    {
      date: dateIso,
      exercise: "pullup" as const,
      variation: "standard",
      reps: pullupMax,
      addedKg: null,
      formIssue: false,
    },
    {
      date: dateIso,
      exercise: "pushup" as const,
      variation: "standard",
      reps: pushupMax,
      addedKg: null,
      formIssue: false,
    },
  ];

  const newPrs = detectStrengthPrs(syntheticSets, curr.personalRecords);
  const appendedRecords: PersonalRecord[] = newPrs.map((pr) => ({
    id: makeId("pr"),
    metric: pr.metric,
    valueNum: pr.newValue,
    achievedOn: pr.achievedOn,
    contextNote: "1세트 최대 횟수 측정",
  }));

  const session: WorkoutSession = {
    id: makeId("session"),
    date: dateIso,
    sessionType: "max_test",
    status: "completed",
    notes: `턱걸이 ${pullupMax}회 · 팔굽혀펴기 ${pushupMax}회`,
    completedAt: new Date().toISOString(),
  };

  writeSnapshot({
    ...curr,
    programState: {
      ...curr.programState,
      lastMaxTestDate: dateIso,
    },
    sessions: [...curr.sessions, session],
    personalRecords: [...curr.personalRecords, ...appendedRecords],
  });

  return newPrs;
}

export function updateCyclePreferences(patch: {
  runCycleWeek?: number;
  nextPointType?: ProgramState["nextPointType"];
  longRunKm?: number;
  upperBodyMode?: ProgramState["upperBodyMode"];
}): void {
  const curr = readSnapshot();
  writeSnapshot({
    ...curr,
    programState: {
      ...curr.programState,
      ...patch,
    },
  });
}
