"use client";

import { useSyncExternalStore } from "react";
import {
  type ExerciseKey,
  type ExerciseStageState,
  type OnboardingSetupInput,
  type PersonalRecord,
  type PersonalRecordMetric,
  type PrCandidate,
  type ProgramState,
  type RoutineSlotKind,
  type RunType,
  type RunningLog,
  type UpperBodyGoalStatus,
  type UserGoals,
  type WeeklyScheduleMap,
  type WeeklyVolumeGuardrail,
  type WorkoutSession,
  type WorkoutSet,
  STRENGTH_EXERCISE_ORDER,
  addCalendarDays,
  advanceRunningWeek,
  applySingleDateSlotOverride,
  buildProgramFromOnboarding,
  calculatePaceSecPerKm,
  createCleanProgramState,
  detectRunningPrs,
  detectStrengthPrs,
  evaluateUpperBodyGoals,
  evaluateWeeklyVolumeGuardrail,
  getDayOfWeekIndex,
  getDefaultLongRunKmForWeek,
  isExerciseEnabled,
  replacePersonalRecordForMetric,
  resolvePreferences,
  sumWeeklyRunningKm,
  swapDateSlots,
  togglePointRunType,
  transitionUpperBodyToMaintenance,
} from "@/domain";
import {
  deleteAllStrengthForDateCloudAction,
  deleteRunningLogCloudAction,
  deleteSessionCloudAction,
  deleteStrengthSetCloudAction,
  insertPersonalRecordsCloudAction,
  insertRunningLogCloudAction,
  replacePersonalRecordMetricCloudAction,
  saveProgramStateCloudAction,
  updateExerciseSetsMetaCloudAction,
  updateRunningLogCloudAction,
  upsertSessionCloudAction,
  upsertStrengthSetCloudAction,
} from "@/server/workout-actions";

const STORAGE_KEY = "cadence:store:v2";

export interface CloudAccountStatus {
  configured: boolean;
  signedIn: boolean;
  email: string | null;
  hydrated: boolean;
}

export interface CadenceStoreSnapshot {
  programState: ProgramState;
  sessions: WorkoutSession[];
  sets: WorkoutSet[];
  runningLogs: RunningLog[];
  personalRecords: PersonalRecord[];
  shiftedTuesdays: string[];
  account: CloudAccountStatus;
}

const DEFAULT_ACCOUNT: CloudAccountStatus = {
  configured: false,
  signedIn: false,
  email: null,
  hydrated: false,
};

const DEFAULT_SNAPSHOT: CadenceStoreSnapshot = {
  programState: createCleanProgramState(),
  sessions: [],
  sets: [],
  runningLogs: [],
  personalRecords: [],
  shiftedTuesdays: [],
  account: DEFAULT_ACCOUNT,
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
      programState: parsed.programState ?? createCleanProgramState(),
      sessions: parsed.sessions ?? [],
      sets: parsed.sets ?? [],
      runningLogs: parsed.runningLogs ?? [],
      personalRecords: parsed.personalRecords ?? [],
      shiftedTuesdays: parsed.shiftedTuesdays ?? [],
      account: DEFAULT_ACCOUNT,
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
      const { account: _omitAccount, ...persistable } = next;
      void _omitAccount;
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(persistable));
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

export function setCloudAccountStatus(account: CloudAccountStatus): void {
  const current = readSnapshot();
  memorySnapshot = { ...current, account };
  for (const listener of listeners) {
    listener();
  }
}

export function hydrateCadenceStore(
  remote: Omit<Partial<CadenceStoreSnapshot>, "account">,
): void {
  const current = readSnapshot();
  writeSnapshot({
    ...current,
    ...remote,
  });
}

function makeId(_prefix?: string): string {
  void _prefix;
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = Math.floor(Math.random() * 16);
    const v = ch === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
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

export function completeOnboardingSetup(input: OnboardingSetupInput): void {
  const curr = readSnapshot();
  const { programState, initialRecords } = buildProgramFromOnboarding(input);

  const pullInit = initialRecords.find((r) => r.metric === "pullup_max_reps");
  const pushInit = initialRecords.find((r) => r.metric === "pushup_max_reps");

  const pullRecord: PersonalRecord | null = pullInit
    ? { id: makeId("pr"), ...pullInit }
    : null;
  const pushRecord: PersonalRecord | null = pushInit
    ? { id: makeId("pr"), ...pushInit }
    : null;

  let nextRecords = replacePersonalRecordForMetric(
    curr.personalRecords,
    "pullup_max_reps",
    pullRecord,
  );
  nextRecords = replacePersonalRecordForMetric(
    nextRecords,
    "pushup_max_reps",
    pushRecord,
  );

  writeSnapshot({
    ...curr,
    programState,
    personalRecords: nextRecords,
  });

  if (curr.account.signedIn) {
    void saveProgramStateCloudAction(programState);
    void replacePersonalRecordMetricCloudAction("pullup_max_reps", pullRecord);
    void replacePersonalRecordMetricCloudAction("pushup_max_reps", pushRecord);
  }
}

export function reopenOnboardingSetup(): void {
  const curr = readSnapshot();
  const nextProgramState: ProgramState = {
    ...curr.programState,
    onboardingCompleted: false,
  };
  writeSnapshot({
    ...curr,
    programState: nextProgramState,
  });
  if (curr.account.signedIn) {
    void saveProgramStateCloudAction(nextProgramState);
  }
}

export function skipOnboardingWithDefaults(): void {
  const curr = readSnapshot();
  const nextProgramState: ProgramState = {
    ...curr.programState,
    onboardingCompleted: true,
  };
  writeSnapshot({
    ...curr,
    programState: nextProgramState,
  });
  if (curr.account.signedIn) {
    void saveProgramStateCloudAction(nextProgramState);
  }
}

export function updateWeeklySchedule(nextSchedule: WeeklyScheduleMap): void {
  const curr = readSnapshot();
  const prefs = resolvePreferences(curr.programState);
  const nextProgramState: ProgramState = {
    ...curr.programState,
    preferences: {
      ...prefs,
      weeklySchedule: { ...nextSchedule },
    },
    onboardingCompleted: true,
  };
  writeSnapshot({
    ...curr,
    programState: nextProgramState,
  });
  if (curr.account.signedIn) {
    void saveProgramStateCloudAction(nextProgramState);
  }
}

export function overrideRoutineForDate(
  dateIso: string,
  nextSlot: RoutineSlotKind | null,
): void {
  const curr = readSnapshot();
  const prefs = resolvePreferences(curr.programState);
  const nextPrefs = applySingleDateSlotOverride(prefs, dateIso, nextSlot);
  const nextProgramState: ProgramState = {
    ...curr.programState,
    preferences: nextPrefs,
  };
  // Also clear rest_override session if user explicitly picks an active workout slot
  let nextSessions = curr.sessions;
  if (nextSlot !== null) {
    const hadRestOverride = curr.sessions.some(
      (s) => s.date === dateIso && s.sessionType === "rest_override",
    );
    if (hadRestOverride) {
      nextSessions = curr.sessions.filter(
        (s) => !(s.date === dateIso && s.sessionType === "rest_override"),
      );
      if (curr.account.signedIn) {
        void deleteSessionCloudAction(dateIso, "rest_override");
      }
    }
  }

  writeSnapshot({
    ...curr,
    programState: nextProgramState,
    sessions: nextSessions,
  });
  if (curr.account.signedIn) {
    void saveProgramStateCloudAction(nextProgramState);
  }
}

export function swapRoutineDates(dateA: string, dateB: string): void {
  const curr = readSnapshot();
  const prefs = resolvePreferences(curr.programState);
  const nextPrefs = swapDateSlots(prefs, dateA, dateB);
  const nextProgramState: ProgramState = {
    ...curr.programState,
    preferences: nextPrefs,
  };
  writeSnapshot({
    ...curr,
    programState: nextProgramState,
  });
  if (curr.account.signedIn) {
    void saveProgramStateCloudAction(nextProgramState);
  }
}

export function updateUserGoals(goalPatch: Partial<UserGoals>): void {
  const curr = readSnapshot();
  const prefs = resolvePreferences(curr.programState);
  const nextGoals: UserGoals = {
    ...prefs.goals,
    ...goalPatch,
  };
  const nextLongRunKm =
    goalPatch.baseLongRunKm !== undefined
      ? getDefaultLongRunKmForWeek(
          curr.programState.runCycleWeek,
          nextGoals.baseLongRunKm,
        )
      : curr.programState.longRunKm;

  const nextProgramState: ProgramState = {
    ...curr.programState,
    longRunKm: nextLongRunKm,
    preferences: {
      ...prefs,
      goals: nextGoals,
    },
    onboardingCompleted: true,
  };
  writeSnapshot({
    ...curr,
    programState: nextProgramState,
  });
  if (curr.account.signedIn) {
    void saveProgramStateCloudAction(nextProgramState);
  }
}

export function updateExerciseCustomization(
  exercise: ExerciseKey,
  patch: {
    enabled?: boolean;
    setsOverride?: number | undefined;
    repsOverride?: number | undefined;
    holdSecOverride?: number | undefined;
    restSecOverride?: number | undefined;
  },
): void {
  const curr = readSnapshot();
  const currentStage = curr.programState.exerciseStages[exercise];

  // Prevent disabling every exercise at once so strength days always have >= 1 exercise
  if (patch.enabled === false) {
    const enabledCount = STRENGTH_EXERCISE_ORDER.filter((key) =>
      isExerciseEnabled(curr.programState.exerciseStages[key]),
    ).length;
    if (enabledCount <= 1 && isExerciseEnabled(currentStage)) {
      return;
    }
  }

  const nextStage: ExerciseStageState = { ...currentStage };
  if ("enabled" in patch) {
    if (patch.enabled === undefined || patch.enabled === true) {
      delete nextStage.enabled;
    } else {
      nextStage.enabled = false;
    }
  }
  if ("setsOverride" in patch) {
    if (patch.setsOverride === undefined) delete nextStage.setsOverride;
    else nextStage.setsOverride = patch.setsOverride;
  }
  if ("repsOverride" in patch) {
    if (patch.repsOverride === undefined) delete nextStage.repsOverride;
    else nextStage.repsOverride = patch.repsOverride;
  }
  if ("holdSecOverride" in patch) {
    if (patch.holdSecOverride === undefined) delete nextStage.holdSecOverride;
    else nextStage.holdSecOverride = patch.holdSecOverride;
  }
  if ("restSecOverride" in patch) {
    if (patch.restSecOverride === undefined) delete nextStage.restSecOverride;
    else nextStage.restSecOverride = patch.restSecOverride;
  }

  const nextProgramState: ProgramState = {
    ...curr.programState,
    exerciseStages: {
      ...curr.programState.exerciseStages,
      [exercise]: nextStage,
    },
  };
  writeSnapshot({
    ...curr,
    programState: nextProgramState,
  });
  if (curr.account.signedIn) {
    void saveProgramStateCloudAction(nextProgramState);
  }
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
    if (curr.account.signedIn) {
      void deleteSessionCloudAction(dateIso, "rest_override");
    }
    return false;
  }

  const completedAt = new Date().toISOString();
  const nextSession: WorkoutSession = {
    id: makeId("session"),
    date: dateIso,
    sessionType: "rest_override",
    status: "rest_override",
    notes: null,
    completedAt,
  };
  writeSnapshot({
    ...curr,
    sessions: [...curr.sessions, nextSession],
  });
  if (curr.account.signedIn) {
    void upsertSessionCloudAction({
      date: dateIso,
      sessionType: "rest_override",
      status: "rest_override",
      notes: null,
      completedAt,
    });
  }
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

  if (curr.account.signedIn) {
    void upsertStrengthSetCloudAction({
      date: nextSet.date,
      exercise: nextSet.exercise,
      variation: nextSet.variation,
      setNo: nextSet.setNo,
      reps: nextSet.reps,
      holdSec: nextSet.holdSec,
      addedKg: nextSet.addedKg,
      rpe: nextSet.rpe,
      formIssue: nextSet.formIssue,
      notes: nextSet.notes,
    });
  }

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
  if (curr.account.signedIn) {
    void deleteStrengthSetCloudAction(date, exercise, setNo);
  }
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
  if (curr.account.signedIn) {
    void updateExerciseSetsMetaCloudAction(date, exercise, patch);
  }
}

export function setExerciseStage(
  exercise: ExerciseKey,
  nextStage: ExerciseStageState,
): void {
  const curr = readSnapshot();
  const prevStage = curr.programState.exerciseStages[exercise];
  const mergedStage: ExerciseStageState = {
    ...nextStage,
    ...(prevStage.enabled !== undefined && nextStage.enabled === undefined
      ? { enabled: prevStage.enabled }
      : {}),
    ...(prevStage.restSecOverride !== undefined &&
    nextStage.restSecOverride === undefined
      ? { restSecOverride: prevStage.restSecOverride }
      : {}),
  };
  const nextProgramState: ProgramState = {
    ...curr.programState,
    exerciseStages: {
      ...curr.programState.exerciseStages,
      [exercise]: mergedStage,
    },
  };
  writeSnapshot({
    ...curr,
    programState: nextProgramState,
  });
  if (curr.account.signedIn) {
    void saveProgramStateCloudAction(nextProgramState);
  }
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
  const goals = resolvePreferences(curr.programState).goals;
  const todaysSets = curr.sets.filter((s) => s.date === date);
  const newPrs = detectStrengthPrs(todaysSets, curr.personalRecords, goals);

  const appendedRecords: PersonalRecord[] = newPrs.map((pr) => ({
    id: makeId("pr"),
    metric: pr.metric,
    valueNum: pr.newValue,
    achievedOn: pr.achievedOn,
    contextNote: pr.contextNote,
  }));

  const mergedRecords = [...curr.personalRecords, ...appendedRecords];
  const upperBodyGoals = evaluateUpperBodyGoals(mergedRecords, goals);
  const completedAt = new Date().toISOString();

  const existingSession = curr.sessions.find(
    (s) => s.date === date && s.sessionType === "strength",
  );
  const completedSession: WorkoutSession = existingSession
    ? {
        ...existingSession,
        status: "completed",
        notes: notes?.trim() ? notes.trim() : existingSession.notes,
        completedAt,
      }
    : {
        id: makeId("session"),
        date,
        sessionType: "strength",
        status: "completed",
        notes: notes?.trim() ? notes.trim() : null,
        completedAt,
      };

  const nextSessions = existingSession
    ? curr.sessions.map((s) =>
        s.id === existingSession.id ? completedSession : s,
      )
    : [...curr.sessions, completedSession];

  const nextProgramState: ProgramState = {
    ...curr.programState,
    exerciseStages: {
      ...curr.programState.exerciseStages,
      ...stageUpdates,
    },
  };

  writeSnapshot({
    ...curr,
    programState: nextProgramState,
    sessions: nextSessions,
    personalRecords: mergedRecords,
  });

  if (curr.account.signedIn) {
    void upsertSessionCloudAction({
      date,
      sessionType: "strength",
      status: "completed",
      notes: completedSession.notes,
      completedAt,
    });
    void saveProgramStateCloudAction(nextProgramState);
    if (appendedRecords.length > 0) {
      void insertPersonalRecordsCloudAction(appendedRecords);
    }
  }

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
  const goals = resolvePreferences(curr.programState).goals;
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
    goals,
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

  if (curr.account.signedIn) {
    void insertRunningLogCloudAction(input.sessionType, {
      id: log.id,
      date: log.date,
      runType: log.runType,
      distanceKm: log.distanceKm,
      durationSec: log.durationSec,
      paceSecKm: log.paceSecKm,
      avgHr: log.avgHr,
      maxHr: log.maxHr,
      cadenceSpm: log.cadenceSpm,
      hrDrop1Min: log.hrDrop1Min,
      split5kSec: log.split5kSec,
      rpe: log.rpe,
      isPr: log.isPr,
      notes: log.notes,
    });
    void saveProgramStateCloudAction(nextProgramState);
    if (appendedRecords.length > 0) {
      void insertPersonalRecordsCloudAction(appendedRecords);
    }
  }

  return { log, newPrs, volumeGuardrail };
}

export interface UpdateRunInput {
  date?: string;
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

export function updateRunningLogEntry(
  id: string,
  input: UpdateRunInput,
): RunningLog | null {
  const curr = readSnapshot();
  const existing = curr.runningLogs.find((r) => r.id === id);
  if (!existing) return null;

  const nextDate = input.date ?? existing.date;
  const goals = resolvePreferences(curr.programState).goals;
  const newPrs = detectRunningPrs(
    {
      date: nextDate,
      runType: input.runType,
      distanceKm: input.distanceKm,
      durationSec: input.durationSec,
      split5kSec: input.split5kSec,
    },
    curr.personalRecords,
    goals,
  );

  const updated: RunningLog = {
    ...existing,
    date: nextDate,
    runType: input.runType,
    distanceKm: input.distanceKm,
    durationSec: input.durationSec,
    paceSecKm: calculatePaceSecPerKm(input.distanceKm, input.durationSec),
    avgHr: input.avgHr,
    cadenceSpm: input.cadenceSpm,
    hrDrop1Min: input.hrDrop1Min,
    split5kSec: input.split5kSec,
    rpe: input.rpe,
    isPr: existing.isPr || newPrs.length > 0,
    notes: input.notes?.trim() ? input.notes.trim() : null,
  };

  const appendedRecords: PersonalRecord[] = newPrs.map((pr) => ({
    id: makeId("pr"),
    metric: pr.metric,
    valueNum: pr.newValue,
    achievedOn: pr.achievedOn,
    contextNote: pr.contextNote,
  }));

  writeSnapshot({
    ...curr,
    runningLogs: curr.runningLogs.map((r) => (r.id === id ? updated : r)),
    personalRecords: [...curr.personalRecords, ...appendedRecords],
  });

  if (curr.account.signedIn) {
    void updateRunningLogCloudAction(id, {
      date: updated.date,
      runType: updated.runType,
      distanceKm: updated.distanceKm,
      durationSec: updated.durationSec,
      paceSecKm: updated.paceSecKm,
      avgHr: updated.avgHr,
      cadenceSpm: updated.cadenceSpm,
      hrDrop1Min: updated.hrDrop1Min,
      split5kSec: updated.split5kSec,
      rpe: updated.rpe,
      isPr: updated.isPr,
      notes: updated.notes,
    });
    if (appendedRecords.length > 0) {
      void insertPersonalRecordsCloudAction(appendedRecords);
    }
  }

  return updated;
}

export function deleteRunningLogEntry(id: string): void {
  const curr = readSnapshot();
  const target = curr.runningLogs.find((r) => r.id === id);
  if (!target) return;

  const remainingLogs = curr.runningLogs.filter((r) => r.id !== id);
  const stillHasRunOnDate = remainingLogs.some((r) => r.date === target.date);

  const nextSessions = stillHasRunOnDate
    ? curr.sessions
    : curr.sessions.filter(
        (s) =>
          !(
            s.date === target.date &&
            (s.sessionType === "point_run" ||
              s.sessionType === "long_run" ||
              s.sessionType === "easy_run")
          ),
      );

  writeSnapshot({
    ...curr,
    runningLogs: remainingLogs,
    sessions: nextSessions,
  });

  if (curr.account.signedIn) {
    void deleteRunningLogCloudAction(
      id,
      stillHasRunOnDate ? undefined : target.date,
    );
  }
}

export function resetStrengthSessionForDate(dateIso: string): void {
  const curr = readSnapshot();
  writeSnapshot({
    ...curr,
    sets: curr.sets.filter((s) => s.date !== dateIso),
    sessions: curr.sessions.filter(
      (s) => !(s.date === dateIso && s.sessionType === "strength"),
    ),
  });
  if (curr.account.signedIn) {
    void deleteAllStrengthForDateCloudAction(dateIso);
  }
}

export function saveManualPersonalRecord(
  metric: PersonalRecordMetric,
  valueNum: number | null,
  achievedOn?: string,
  contextNote = "직접 수정",
): void {
  const curr = readSnapshot();
  const dateToUse = achievedOn ?? getTodayKstIso();
  const nextRecord: PersonalRecord | null =
    valueNum !== null && Number.isFinite(valueNum) && valueNum > 0
      ? {
          id: makeId("pr"),
          metric,
          valueNum: Math.round(valueNum * 100) / 100,
          achievedOn: dateToUse,
          contextNote,
        }
      : null;

  const nextRecords = replacePersonalRecordForMetric(
    curr.personalRecords,
    metric,
    nextRecord,
  );

  const isStrengthMetric =
    metric === "pullup_max_reps" || metric === "pushup_max_reps";
  const nextProgramState: ProgramState =
    isStrengthMetric && nextRecord
      ? { ...curr.programState, lastMaxTestDate: dateToUse }
      : curr.programState;

  writeSnapshot({
    ...curr,
    programState: nextProgramState,
    personalRecords: nextRecords,
  });

  if (curr.account.signedIn) {
    void replacePersonalRecordMetricCloudAction(metric, nextRecord);
    if (nextProgramState !== curr.programState) {
      void saveProgramStateCloudAction(nextProgramState);
    }
  }
}

export function enableUpperBodyMaintenanceMode(): void {
  const curr = readSnapshot();
  const nextProgramState = transitionUpperBodyToMaintenance(curr.programState);
  writeSnapshot({
    ...curr,
    programState: nextProgramState,
  });
  if (curr.account.signedIn) {
    void saveProgramStateCloudAction(nextProgramState);
  }
}

export function recordMaxRepTestResult(
  dateIso: string,
  pullupMax: number,
  pushupMax: number,
): PrCandidate[] {
  const curr = readSnapshot();
  const goals = resolvePreferences(curr.programState).goals;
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

  const newPrs = detectStrengthPrs(syntheticSets, curr.personalRecords, goals);

  const pullRecord: PersonalRecord | null =
    pullupMax > 0
      ? {
          id: makeId("pr"),
          metric: "pullup_max_reps",
          valueNum: pullupMax,
          achievedOn: dateIso,
          contextNote: "1세트 최대 측정",
        }
      : null;
  const pushRecord: PersonalRecord | null =
    pushupMax > 0
      ? {
          id: makeId("pr"),
          metric: "pushup_max_reps",
          valueNum: pushupMax,
          achievedOn: dateIso,
          contextNote: "1세트 최대 측정",
        }
      : null;

  let nextRecords = replacePersonalRecordForMetric(
    curr.personalRecords,
    "pullup_max_reps",
    pullRecord,
  );
  nextRecords = replacePersonalRecordForMetric(
    nextRecords,
    "pushup_max_reps",
    pushRecord,
  );

  const completedAt = new Date().toISOString();
  const session: WorkoutSession = {
    id: makeId("session"),
    date: dateIso,
    sessionType: "max_test",
    status: "completed",
    notes: `턱걸이 ${pullupMax}회 · 팔굽혀펴기 ${pushupMax}회`,
    completedAt,
  };

  const nextProgramState: ProgramState = {
    ...curr.programState,
    lastMaxTestDate: dateIso,
  };

  writeSnapshot({
    ...curr,
    programState: nextProgramState,
    sessions: [
      ...curr.sessions.filter(
        (s) => !(s.date === dateIso && s.sessionType === "max_test"),
      ),
      session,
    ],
    personalRecords: nextRecords,
  });

  if (curr.account.signedIn) {
    void upsertSessionCloudAction({
      date: dateIso,
      sessionType: "max_test",
      status: "completed",
      notes: session.notes,
      completedAt,
    });
    void saveProgramStateCloudAction(nextProgramState);
    void replacePersonalRecordMetricCloudAction("pullup_max_reps", pullRecord);
    void replacePersonalRecordMetricCloudAction("pushup_max_reps", pushRecord);
  }

  return newPrs;
}

export function updateCyclePreferences(patch: {
  runCycleWeek?: number;
  nextPointType?: ProgramState["nextPointType"];
  longRunKm?: number;
  upperBodyMode?: ProgramState["upperBodyMode"];
}): void {
  const curr = readSnapshot();
  const nextProgramState: ProgramState = {
    ...curr.programState,
    ...patch,
  };
  writeSnapshot({
    ...curr,
    programState: nextProgramState,
  });
  if (curr.account.signedIn) {
    void saveProgramStateCloudAction(nextProgramState);
  }
}
