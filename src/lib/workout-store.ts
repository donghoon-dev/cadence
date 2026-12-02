"use client";

import { useSyncExternalStore } from "react";
import {
  type ExerciseDuration,
  type RunningLog,
  type StrengthKey,
  type WorkoutEntryKind,
  type WorkoutSession,
  type WorkoutSet,
  calculatePaceSecPerKm,
  exerciseDurationSchema,
  normalizeStrengthKey,
  runningLogSchema,
  workoutSessionSchema,
  workoutSetSchema,
} from "@/domain";
import {
  deleteRunningLogCloudAction,
  insertRunningLogCloudAction,
  replaceExerciseSetsForDateCloudAction,
  updateRunningLogCloudAction,
  upsertExerciseDurationCloudAction,
} from "@/server/workout-actions";

const STORAGE_KEY = "cadence:store:v3";
const LEGACY_V2_KEY = "cadence:store:v2";

export interface CloudAccountStatus {
  configured: boolean;
  signedIn: boolean;
  email: string | null;
  hydrated: boolean;
}

export interface CadenceStoreSnapshot {
  sessions: WorkoutSession[];
  sets: WorkoutSet[];
  durations: ExerciseDuration[];
  runningLogs: RunningLog[];
  account: CloudAccountStatus;
}

const DEFAULT_ACCOUNT: CloudAccountStatus = {
  configured: false,
  signedIn: false,
  email: null,
  hydrated: false,
};

const DEFAULT_SNAPSHOT: CadenceStoreSnapshot = {
  sessions: [],
  sets: [],
  durations: [],
  runningLogs: [],
  account: DEFAULT_ACCOUNT,
};

let memorySnapshot: CadenceStoreSnapshot | null = null;
const listeners = new Set<() => void>();

function makeId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function parseStoredSnapshot(raw: string): CadenceStoreSnapshot | null {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const rawSessions = Array.isArray(parsed.sessions) ? parsed.sessions : [];
    const rawSets = Array.isArray(parsed.sets) ? parsed.sets : [];
    const rawDurations = Array.isArray(parsed.durations)
      ? parsed.durations
      : [];
    const rawRuns = Array.isArray(parsed.runningLogs) ? parsed.runningLogs : [];

    const sessions = rawSessions.flatMap((item) => {
      const res = workoutSessionSchema.safeParse(item);
      return res.success ? [res.data] : [];
    });

    const sets = rawSets.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const rec = item as Record<string, unknown>;
      const ex = normalizeStrengthKey(String(rec.exercise ?? ""));
      const reps = Number(rec.reps ?? 0);
      if (!ex || !Number.isFinite(reps) || reps <= 0) return [];
      const res = workoutSetSchema.safeParse({
        id: String(rec.id ?? makeId()),
        sessionId: String(rec.sessionId ?? "local-session"),
        date: String(rec.date ?? ""),
        exercise: ex,
        setNo: Number(rec.setNo ?? 1),
        reps: Math.round(reps),
        entryKind: rec.entryKind === "total" ? "total" : "set",
      });
      return res.success ? [res.data] : [];
    });

    const durations = rawDurations.flatMap((item) => {
      const res = exerciseDurationSchema.safeParse(item);
      return res.success && res.data.durationSec > 0 ? [res.data] : [];
    });

    const runningLogs = rawRuns.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const rec = item as Record<string, unknown>;
      const distanceKm = Number(rec.distanceKm ?? 0);
      const durationSec = Math.max(0, Math.round(Number(rec.durationSec ?? 0)));
      const rawPace = Number(rec.paceSecKm ?? 0);
      const paceSecKm =
        durationSec > 0
          ? Number.isFinite(rawPace) && rawPace > 0
            ? Math.round(rawPace)
            : calculatePaceSecPerKm(distanceKm, durationSec)
          : null;
      const res = runningLogSchema.safeParse({
        id: String(rec.id ?? makeId()),
        sessionId: rec.sessionId ? String(rec.sessionId) : null,
        date: String(rec.date ?? ""),
        distanceKm,
        durationSec,
        paceSecKm,
        notes: rec.notes ? String(rec.notes) : null,
      });
      return res.success ? [res.data] : [];
    });

    return {
      sessions,
      sets,
      durations,
      runningLogs,
      account: DEFAULT_ACCOUNT,
    };
  } catch {
    return null;
  }
}

function readSnapshot(): CadenceStoreSnapshot {
  if (typeof window === "undefined") {
    return DEFAULT_SNAPSHOT;
  }
  if (memorySnapshot) {
    return memorySnapshot;
  }

  try {
    const v3Raw = window.localStorage.getItem(STORAGE_KEY);
    if (v3Raw) {
      const parsed = parseStoredSnapshot(v3Raw);
      if (parsed) {
        memorySnapshot = parsed;
        return memorySnapshot;
      }
    }

    const v2Raw = window.localStorage.getItem(LEGACY_V2_KEY);
    if (v2Raw) {
      const migrated = parseStoredSnapshot(v2Raw);
      if (migrated) {
        memorySnapshot = migrated;
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
        return memorySnapshot;
      }
    }
  } catch {
    // Ignore storage read errors.
  }

  memorySnapshot = DEFAULT_SNAPSHOT;
  return memorySnapshot;
}

function writeSnapshot(next: CadenceStoreSnapshot): void {
  memorySnapshot = next;
  if (typeof window !== "undefined") {
    try {
      const { account: _account, ...persisted } = next;
      void _account;
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
    } catch {
      // Ignore quota errors.
    }
  }
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useCadenceStore(): CadenceStoreSnapshot {
  return useSyncExternalStore(
    subscribe,
    readSnapshot,
    () => DEFAULT_SNAPSHOT,
  );
}

export function hydrateCadenceStore(cloud: {
  sessions: WorkoutSession[];
  sets: WorkoutSet[];
  durations: ExerciseDuration[];
  runningLogs: RunningLog[];
}): void {
  const current = readSnapshot();
  writeSnapshot({
    sessions: cloud.sessions,
    sets: cloud.sets,
    durations: cloud.durations,
    runningLogs: cloud.runningLogs,
    account: current.account,
  });
}

export function setCloudAccountStatus(status: CloudAccountStatus): void {
  const current = readSnapshot();
  memorySnapshot = {
    ...current,
    account: status,
  };
  for (const listener of listeners) {
    listener();
  }
}

export function clearLocalStoreCache(): void {
  memorySnapshot = DEFAULT_SNAPSHOT;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      window.localStorage.removeItem(LEGACY_V2_KEY);
      window.localStorage.removeItem("cadence:store:v1");
    } catch {
      // Ignore storage errors.
    }
  }
  for (const listener of listeners) {
    listener();
  }
}

function ensureStrengthSession(
  sessions: WorkoutSession[],
  date: string,
): { session: WorkoutSession; nextSessions: WorkoutSession[] } {
  const existing = sessions.find(
    (s) => s.date === date && s.sessionType === "strength",
  );
  const nowIso = new Date().toISOString();
  if (existing) {
    const updated: WorkoutSession = {
      ...existing,
      status: "completed",
      completedAt: existing.completedAt ?? nowIso,
    };
    return {
      session: updated,
      nextSessions: sessions.map((s) => (s.id === existing.id ? updated : s)),
    };
  }
  const created: WorkoutSession = {
    id: makeId(),
    date,
    sessionType: "strength",
    status: "completed",
    notes: null,
    completedAt: nowIso,
  };
  return {
    session: created,
    nextSessions: [created, ...sessions],
  };
}

function commitExerciseSetsForDate(
  date: string,
  exercise: StrengthKey,
  orderedExerciseSets: Array<{
    id: string;
    reps: number;
    entryKind: WorkoutEntryKind;
  }>,
): void {
  const current = readSnapshot();
  const { session, nextSessions } = ensureStrengthSession(
    current.sessions,
    date,
  );

  const renumbered: WorkoutSet[] = orderedExerciseSets
    .filter((s) => s.reps > 0)
    .map((s, idx) => ({
      id: s.id,
      sessionId: session.id,
      date,
      exercise,
      setNo: idx + 1,
      reps: Math.max(1, Math.min(5000, Math.round(s.reps))),
      entryKind: s.entryKind,
    }));

  const otherSets = current.sets.filter(
    (s) => !(s.date === date && s.exercise === exercise),
  );
  const nextSets = [...otherSets, ...renumbered];
  const hasRemainingOnDate = nextSets.some((s) => s.date === date);

  const cleanedSessions = hasRemainingOnDate
    ? nextSessions
    : nextSessions.filter(
        (s) => !(s.date === date && s.sessionType === "strength"),
      );

  writeSnapshot({
    ...current,
    sessions: cleanedSessions,
    sets: nextSets,
  });

  if (current.account.signedIn) {
    void replaceExerciseSetsForDateCloudAction({
      session,
      date,
      exercise,
      sets: renumbered,
      hasRemainingStrengthSetsOnDate: hasRemainingOnDate,
    });
  }
}

export function appendStrengthSet(
  date: string,
  exercise: StrengthKey,
  reps: number,
): void {
  const clamped = Math.max(1, Math.min(5000, Math.round(reps)));
  if (!Number.isFinite(clamped) || clamped <= 0) return;

  const current = readSnapshot();
  const existing = current.sets
    .filter((s) => s.date === date && s.exercise === exercise && s.reps > 0)
    .sort((a, b) => a.setNo - b.setNo)
    .map((s) => ({
      id: s.id,
      reps: s.reps,
      entryKind: s.entryKind ?? ("set" as WorkoutEntryKind),
    }));

  commitExerciseSetsForDate(date, exercise, [
    ...existing,
    { id: makeId(), reps: clamped, entryKind: "set" },
  ]);
}

export function setStrengthDailyTotal(
  date: string,
  exercise: StrengthKey,
  totalReps: number,
): void {
  const rounded = Math.round(totalReps);
  if (!Number.isFinite(rounded) || rounded <= 0) {
    commitExerciseSetsForDate(date, exercise, []);
    return;
  }
  const clamped = Math.max(1, Math.min(5000, rounded));
  commitExerciseSetsForDate(date, exercise, [
    { id: makeId(), reps: clamped, entryKind: "total" },
  ]);
}

export function updateStrengthSetReps(
  date: string,
  exercise: StrengthKey,
  setId: string,
  nextReps: number,
): void {
  const current = readSnapshot();
  const existing = current.sets
    .filter((s) => s.date === date && s.exercise === exercise && s.reps > 0)
    .sort((a, b) => a.setNo - b.setNo);

  const rounded = Math.round(nextReps);
  const updated =
    rounded <= 0
      ? existing
          .filter((s) => s.id !== setId)
          .map((s) => ({
            id: s.id,
            reps: s.reps,
            entryKind: s.entryKind ?? ("set" as WorkoutEntryKind),
          }))
      : existing.map((s) =>
          s.id === setId
            ? {
                id: s.id,
                reps: Math.min(5000, rounded),
                entryKind: s.entryKind ?? ("set" as WorkoutEntryKind),
              }
            : {
                id: s.id,
                reps: s.reps,
                entryKind: s.entryKind ?? ("set" as WorkoutEntryKind),
              },
        );

  commitExerciseSetsForDate(date, exercise, updated);
}

export function removeStrengthSet(
  date: string,
  exercise: StrengthKey,
  setId?: string,
): void {
  const current = readSnapshot();
  const existing = current.sets
    .filter((s) => s.date === date && s.exercise === exercise && s.reps > 0)
    .sort((a, b) => a.setNo - b.setNo);

  if (existing.length === 0) return;
  const targetId = setId ?? existing[existing.length - 1]?.id;
  if (!targetId) return;

  const remaining = existing
    .filter((s) => s.id !== targetId)
    .map((s) => ({
      id: s.id,
      reps: s.reps,
      entryKind: s.entryKind ?? ("set" as WorkoutEntryKind),
    }));

  commitExerciseSetsForDate(date, exercise, remaining);
}

export function saveExerciseDuration(
  date: string,
  exercise: StrengthKey,
  durationSec: number,
): void {
  const current = readSnapshot();
  const clamped = Math.max(0, Math.min(86400, Math.round(durationSec)));
  const others = current.durations.filter(
    (d) => !(d.date === date && d.exercise === exercise),
  );
  const nextDurations: ExerciseDuration[] =
    clamped > 0
      ? [{ date, exercise, durationSec: clamped }, ...others]
      : others;

  writeSnapshot({
    ...current,
    durations: nextDurations,
  });

  if (current.account.signedIn) {
    void upsertExerciseDurationCloudAction(date, exercise, clamped);
  }
}

export function clearStrengthExerciseForDate(
  date: string,
  exercise: StrengthKey,
): void {
  commitExerciseSetsForDate(date, exercise, []);
  saveExerciseDuration(date, exercise, 0);
}

export function addRunningLogEntry(input: {
  date: string;
  distanceKm: number;
  durationSec: number;
  notes?: string | null;
}): RunningLog | null {
  const distanceKm = Math.round(input.distanceKm * 100) / 100;
  const durationSec = Math.round(input.durationSec);
  if (
    !Number.isFinite(distanceKm) ||
    distanceKm <= 0 ||
    distanceKm > 100 ||
    !Number.isFinite(durationSec) ||
    durationSec < 0 ||
    durationSec > 36000
  ) {
    return null;
  }

  const current = readSnapshot();
  const nowIso = new Date().toISOString();
  const existingRunSession = current.sessions.find(
    (s) => s.date === input.date && s.sessionType === "easy_run",
  );
  const session: WorkoutSession = existingRunSession ?? {
    id: makeId(),
    date: input.date,
    sessionType: "easy_run",
    status: "completed",
    notes: null,
    completedAt: nowIso,
  };

  const log: RunningLog = {
    id: makeId(),
    sessionId: session.id,
    date: input.date,
    distanceKm,
    durationSec,
    paceSecKm:
      durationSec > 0 ? calculatePaceSecPerKm(distanceKm, durationSec) : null,
    notes: input.notes?.trim() ? input.notes.trim() : null,
  };

  const nextSessions = existingRunSession
    ? current.sessions
    : [session, ...current.sessions];

  writeSnapshot({
    ...current,
    sessions: nextSessions,
    runningLogs: [log, ...current.runningLogs],
  });

  if (current.account.signedIn) {
    void insertRunningLogCloudAction(session, log);
  }

  return log;
}

export function updateRunningLogEntry(input: {
  id: string;
  date: string;
  distanceKm: number;
  durationSec: number;
  notes?: string | null;
}): boolean {
  const distanceKm = Math.round(input.distanceKm * 100) / 100;
  const durationSec = Math.round(input.durationSec);
  if (
    !Number.isFinite(distanceKm) ||
    distanceKm <= 0 ||
    distanceKm > 100 ||
    !Number.isFinite(durationSec) ||
    durationSec < 0 ||
    durationSec > 36000
  ) {
    return false;
  }

  const current = readSnapshot();
  const target = current.runningLogs.find((r) => r.id === input.id);
  if (!target) return false;

  const updated: RunningLog = {
    ...target,
    date: input.date,
    distanceKm,
    durationSec,
    paceSecKm:
      durationSec > 0 ? calculatePaceSecPerKm(distanceKm, durationSec) : null,
    notes: input.notes?.trim() ? input.notes.trim() : null,
  };

  writeSnapshot({
    ...current,
    runningLogs: current.runningLogs.map((r) =>
      r.id === input.id ? updated : r,
    ),
  });

  if (current.account.signedIn) {
    void updateRunningLogCloudAction(updated);
  }
  return true;
}

export function deleteRunningLogEntry(id: string): void {
  const current = readSnapshot();
  const target = current.runningLogs.find((r) => r.id === id);
  if (!target) return;

  const nextRuns = current.runningLogs.filter((r) => r.id !== id);
  const stillHasRunOnDate = nextRuns.some((r) => r.date === target.date);

  const nextSessions = stillHasRunOnDate
    ? current.sessions
    : current.sessions.filter(
        (s) =>
          !(
            s.date === target.date &&
            (s.sessionType === "easy_run" ||
              s.sessionType === "point_run" ||
              s.sessionType === "long_run")
          ),
      );

  writeSnapshot({
    ...current,
    sessions: nextSessions,
    runningLogs: nextRuns,
  });

  if (current.account.signedIn) {
    void deleteRunningLogCloudAction(
      id,
      stillHasRunOnDate ? null : target.date,
    );
  }
}
