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
import { hasSupabaseEnv } from "@/lib/supabase/env";
import {
  EMPTY_PENDING_QUEUE,
  type PendingSyncOp,
  type PendingSyncQueueState,
  type WorkoutDataSnapshot,
  ackPendingOp,
  canSyncQueueForUser,
  enqueuePendingOp,
  makeDurationOpKey,
  makeRunOpKey,
  makeSetsOpKey,
  mergeCloudWithPendingOps,
  parsePendingQueue,
} from "@/lib/sync-queue";
import {
  type CloudActionResult,
  deleteRunningLogCloudAction,
  loadAndBootstrapCloudDataAction,
  replaceExerciseSetsForDateCloudAction,
  upsertExerciseDurationCloudAction,
  upsertRunningLogCloudAction,
} from "@/server/workout-actions";

const STORAGE_KEY = "cadence:store:v3";
const LEGACY_V2_KEY = "cadence:store:v2";
export const PENDING_QUEUE_STORAGE_KEY = "cadence:pending-sync:v1";

export type CloudSyncStatus =
  | "idle"
  | "syncing"
  | "synced"
  | "auth_required"
  | "error";

export interface CloudSyncState {
  status: CloudSyncStatus;
  pendingCount: number;
  lastError: string | null;
  lastSyncedAt: string | null;
}

export interface CloudAccountStatus {
  configured: boolean;
  signedIn: boolean;
  userId: string | null;
  email: string | null;
  hydrated: boolean;
}

export interface CadenceStoreSnapshot {
  sessions: WorkoutSession[];
  sets: WorkoutSet[];
  durations: ExerciseDuration[];
  runningLogs: RunningLog[];
  account: CloudAccountStatus;
  sync: CloudSyncState;
}

const DEFAULT_ACCOUNT: CloudAccountStatus = {
  configured: false,
  signedIn: false,
  userId: null,
  email: null,
  hydrated: false,
};

const DEFAULT_SYNC: CloudSyncState = {
  status: "idle",
  pendingCount: 0,
  lastError: null,
  lastSyncedAt: null,
};

const DEFAULT_SNAPSHOT: CadenceStoreSnapshot = {
  sessions: [],
  sets: [],
  durations: [],
  runningLogs: [],
  account: DEFAULT_ACCOUNT,
  sync: DEFAULT_SYNC,
};

let memorySnapshot: CadenceStoreSnapshot | null = null;
let memoryPendingQueue: PendingSyncQueueState | null = null;
const listeners = new Set<() => void>();

// Single serialized promise chain ensures at most one Server Action runs at a
// time, preventing concurrent Supabase refresh-token rotation races and
// interleaved delete->insert mutations.
let syncChain: Promise<void> = Promise.resolve();

function emitChange(): void {
  for (const listener of listeners) {
    listener();
  }
}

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

function readPendingQueue(): PendingSyncQueueState {
  if (typeof window === "undefined") {
    return EMPTY_PENDING_QUEUE;
  }
  if (memoryPendingQueue) {
    return memoryPendingQueue;
  }
  try {
    const raw = window.localStorage.getItem(PENDING_QUEUE_STORAGE_KEY);
    if (raw) {
      memoryPendingQueue = parsePendingQueue(raw);
      return memoryPendingQueue;
    }
  } catch {
    // Ignore storage read errors.
  }
  memoryPendingQueue = EMPTY_PENDING_QUEUE;
  return memoryPendingQueue;
}

function writePendingQueue(next: PendingSyncQueueState): void {
  memoryPendingQueue = next;
  if (typeof window !== "undefined") {
    try {
      if (next.ops.length === 0) {
        window.localStorage.removeItem(PENDING_QUEUE_STORAGE_KEY);
      } else {
        window.localStorage.setItem(
          PENDING_QUEUE_STORAGE_KEY,
          JSON.stringify(next),
        );
      }
    } catch {
      // Ignore quota errors.
    }
  }
}

function parseStoredSnapshot(raw: string): WorkoutDataSnapshot | null {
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
      const rawElapsed = Number(rec.elapsedSec ?? 0);
      const res = workoutSetSchema.safeParse({
        id: String(rec.id ?? makeId()),
        sessionId: String(rec.sessionId ?? "local-session"),
        date: String(rec.date ?? ""),
        exercise: ex,
        setNo: Number(rec.setNo ?? 1),
        reps: Math.round(reps),
        entryKind: rec.entryKind === "total" ? "total" : "set",
        elapsedSec:
          Number.isFinite(rawElapsed) && rawElapsed > 0
            ? Math.min(32767, Math.round(rawElapsed))
            : null,
        createdAt: typeof rec.createdAt === "string" ? rec.createdAt : null,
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
        createdAt: typeof rec.createdAt === "string" ? rec.createdAt : null,
      });
      return res.success ? [res.data] : [];
    });

    return {
      sessions,
      sets,
      durations,
      runningLogs,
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

  const queue = readPendingQueue();
  const baseSync: CloudSyncState = {
    ...DEFAULT_SYNC,
    pendingCount: queue.ops.length,
  };

  try {
    const v3Raw = window.localStorage.getItem(STORAGE_KEY);
    if (v3Raw) {
      const parsed = parseStoredSnapshot(v3Raw);
      if (parsed) {
        memorySnapshot = {
          ...parsed,
          account: DEFAULT_ACCOUNT,
          sync: baseSync,
        };
        return memorySnapshot;
      }
    }

    const v2Raw = window.localStorage.getItem(LEGACY_V2_KEY);
    if (v2Raw) {
      const migrated = parseStoredSnapshot(v2Raw);
      if (migrated) {
        memorySnapshot = {
          ...migrated,
          account: DEFAULT_ACCOUNT,
          sync: baseSync,
        };
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
        return memorySnapshot;
      }
    }
  } catch {
    // Ignore storage read errors.
  }

  memorySnapshot = {
    ...DEFAULT_SNAPSHOT,
    sync: baseSync,
  };
  return memorySnapshot;
}

function writeSnapshot(next: CadenceStoreSnapshot): void {
  memorySnapshot = next;
  if (typeof window !== "undefined") {
    try {
      const persisted: WorkoutDataSnapshot = {
        sessions: next.sessions,
        sets: next.sets,
        durations: next.durations,
        runningLogs: next.runningLogs,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
    } catch {
      // Ignore quota errors.
    }
  }
  emitChange();
}

function updateMeta(patch: {
  account?: CloudAccountStatus;
  sync?: Partial<CloudSyncState>;
}): void {
  const current = readSnapshot();
  memorySnapshot = {
    ...current,
    account: patch.account ?? current.account,
    sync: patch.sync ? { ...current.sync, ...patch.sync } : current.sync,
  };
  emitChange();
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

/**
 * Safely hydrates the local store with a cloud snapshot while overlaying any
 * remaining unsynced pending local operations so local edits are never lost.
 */
export function hydrateCadenceStore(cloud: WorkoutDataSnapshot): void {
  const current = readSnapshot();
  const queue = readPendingQueue();
  const merged = mergeCloudWithPendingOps(cloud, queue.ops);

  writeSnapshot({
    sessions: merged.sessions,
    sets: merged.sets,
    durations: merged.durations,
    runningLogs: merged.runningLogs,
    account: current.account,
    sync: {
      ...current.sync,
      pendingCount: queue.ops.length,
    },
  });
}

export function setCloudAccountStatus(status: CloudAccountStatus): void {
  updateMeta({ account: status });
}

export function hasPendingSyncOrAuthIssue(): boolean {
  const current = readSnapshot();
  return (
    readPendingQueue().ops.length > 0 ||
    current.sync.status === "auth_required" ||
    current.sync.status === "error"
  );
}

export function clearLocalStoreCache(): void {
  memorySnapshot = DEFAULT_SNAPSHOT;
  memoryPendingQueue = EMPTY_PENDING_QUEUE;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      window.localStorage.removeItem(LEGACY_V2_KEY);
      window.localStorage.removeItem("cadence:store:v1");
      window.localStorage.removeItem(PENDING_QUEUE_STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
  }
  emitChange();
}

async function executePendingOp(op: PendingSyncOp): Promise<CloudActionResult> {
  try {
    if (op.kind === "sets_replace") {
      return await replaceExerciseSetsForDateCloudAction({
        session: op.session,
        date: op.date,
        exercise: op.exercise,
        sets: op.sets,
        hasRemainingStrengthSetsOnDate: op.hasRemainingStrengthSetsOnDate,
      });
    }
    if (op.kind === "duration_upsert") {
      return await upsertExerciseDurationCloudAction(
        op.date,
        op.exercise,
        op.durationSec,
      );
    }
    if (op.kind === "run_upsert") {
      return await upsertRunningLogCloudAction(op.session, op.log);
    }
    return await deleteRunningLogCloudAction(
      op.id,
      op.cleanupRunSessionsOnDate,
    );
  } catch (err) {
    return {
      ok: false,
      reason: "error",
      message:
        err instanceof Error
          ? err.message
          : "네트워크 오류로 클라우드 저장이 보류됐어요.",
    };
  }
}

async function flushPendingQueueInternal(): Promise<{
  flushedAny: boolean;
  stoppedReason: "done" | "unconfigured" | "unauthenticated" | "error";
  errorMessage?: string;
}> {
  let flushedAny = false;

  while (true) {
    const queue = readPendingQueue();
    if (queue.ops.length === 0) {
      return { flushedAny, stoppedReason: "done" };
    }

    const nextOp = [...queue.ops].sort((a, b) => a.revision - b.revision)[0];
    if (!nextOp) {
      return { flushedAny, stoppedReason: "done" };
    }

    updateMeta({
      sync: {
        status: "syncing",
        pendingCount: queue.ops.length,
        lastError: null,
      },
    });

    const result = await executePendingOp(nextOp);

    if (result.ok) {
      const latestQueue = readPendingQueue();
      const acked = ackPendingOp(latestQueue, nextOp.key, nextOp.revision);
      writePendingQueue(acked);
      flushedAny = true;
      updateMeta({
        sync: {
          pendingCount: acked.ops.length,
          lastError: null,
        },
      });
      continue;
    }

    if (result.reason === "unconfigured") {
      writePendingQueue(EMPTY_PENDING_QUEUE);
      updateMeta({
        account: {
          configured: false,
          signedIn: false,
          userId: null,
          email: null,
          hydrated: true,
        },
        sync: {
          status: "idle",
          pendingCount: 0,
          lastError: null,
        },
      });
      return { flushedAny, stoppedReason: "unconfigured" };
    }

    if (result.reason === "unauthenticated") {
      const current = readSnapshot();
      updateMeta({
        account: {
          ...current.account,
          configured: true,
          signedIn: false,
          hydrated: true,
        },
        sync: {
          status: "auth_required",
          pendingCount: readPendingQueue().ops.length,
          lastError: null,
        },
      });
      return { flushedAny, stoppedReason: "unauthenticated" };
    }

    updateMeta({
      sync: {
        status: "error",
        pendingCount: readPendingQueue().ops.length,
        lastError:
          result.message ?? "클라우드 연결이 잠시 불안정해 기기에 보관 중이에요.",
      },
    });
    return {
      flushedAny,
      stoppedReason: "error",
      errorMessage: result.message,
    };
  }
}

function enqueueSerialized<T>(task: () => Promise<T>): Promise<T> {
  const next = syncChain.then(task, task);
  syncChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

/**
 * Flushes any queued local mutations to Supabase sequentially.
 */
export function flushPendingSyncOps(): Promise<void> {
  if (typeof window === "undefined" || !hasSupabaseEnv()) {
    return Promise.resolve();
  }

  return enqueueSerialized(async () => {
    const queue = readPendingQueue();
    if (queue.ops.length === 0) return;

    const { stoppedReason } = await flushPendingQueueInternal();
    if (stoppedReason === "done") {
      updateMeta({
        sync: {
          status: "synced",
          pendingCount: 0,
          lastError: null,
          lastSyncedAt: new Date().toISOString(),
        },
      });
    }
  });
}

/**
 * Full serialized cloud synchronization:
 * 1. Verifies authentication and fetches cloud data.
 * 2. If signed in and unsynced local operations exist for the same account,
 *    flushes them to Supabase FIRST before hydrating so re-login never wipes
 *    local workouts logged while offline or after session expiry.
 * 3. Always overlays any remaining pending operations on top of the cloud
 *    snapshot as a final safety guarantee.
 */
export function syncWithCloud(): Promise<{
  signedIn: boolean;
  pendingCount: number;
}> {
  if (typeof window === "undefined") {
    return Promise.resolve({ signedIn: false, pendingCount: 0 });
  }

  return enqueueSerialized(async () => {
    const existingQueue = readPendingQueue();
    if (existingQueue.ops.length > 0) {
      updateMeta({
        sync: {
          status: "syncing",
          pendingCount: existingQueue.ops.length,
          lastError: null,
        },
      });
    }

    let initialRes;
    try {
      initialRes = await loadAndBootstrapCloudDataAction();
    } catch {
      const current = readSnapshot();
      const pendingCount = readPendingQueue().ops.length;
      updateMeta({
        account: {
          ...current.account,
          configured: hasSupabaseEnv(),
          hydrated: true,
        },
        sync: {
          status: pendingCount > 0 ? "error" : current.sync.status,
          pendingCount,
          lastError:
            pendingCount > 0
              ? "오프라인 상태예요. 연결되면 기기에 보관된 기록을 자동으로 올릴게요."
              : null,
        },
      });
      return {
        signedIn: readSnapshot().account.signedIn,
        pendingCount,
      };
    }

    if (!initialRes.configured) {
      writePendingQueue(EMPTY_PENDING_QUEUE);
      updateMeta({
        account: {
          configured: false,
          signedIn: false,
          userId: null,
          email: null,
          hydrated: true,
        },
        sync: {
          status: "idle",
          pendingCount: 0,
          lastError: null,
        },
      });
      return { signedIn: false, pendingCount: 0 };
    }

    if (!initialRes.signedIn || !initialRes.userId) {
      const pendingCount = readPendingQueue().ops.length;
      updateMeta({
        account: {
          configured: true,
          signedIn: false,
          userId: null,
          email: null,
          hydrated: true,
        },
        sync: {
          status: "auth_required",
          pendingCount,
          lastError: null,
        },
      });
      return { signedIn: false, pendingCount };
    }

    const signedInAccount: CloudAccountStatus = {
      configured: true,
      signedIn: true,
      userId: initialRes.userId,
      email: initialRes.email,
      hydrated: true,
    };
    updateMeta({ account: signedInAccount });

    // Check pending queue ownership before flushing to prevent cross-account bleed
    let queue = readPendingQueue();
    if (queue.ops.length > 0 && !canSyncQueueForUser(queue, initialRes.userId)) {
      writePendingQueue(EMPTY_PENDING_QUEUE);
      queue = EMPTY_PENDING_QUEUE;
    }

    let cloudSnapshot = initialRes.snapshot;
    let readError = initialRes.error ?? null;

    if (queue.ops.length > 0) {
      // Tag unowned offline edits to this signed-in user before flushing
      if (queue.ownerId === null) {
        queue = { ...queue, ownerId: initialRes.userId };
        writePendingQueue(queue);
      }

      const flushRes = await flushPendingQueueInternal();
      if (flushRes.stoppedReason === "unauthenticated") {
        return {
          signedIn: false,
          pendingCount: readPendingQueue().ops.length,
        };
      }

      if (flushRes.flushedAny) {
        try {
          const refreshed = await loadAndBootstrapCloudDataAction();
          if (refreshed.signedIn && refreshed.snapshot && !refreshed.error) {
            cloudSnapshot = refreshed.snapshot;
            readError = null;
          }
        } catch {
          // Keep initial snapshot + mergeCloudWithPendingOps safety overlay below.
        }
      }
    }

    const remainingQueue = readPendingQueue();

    if (cloudSnapshot && !readError) {
      hydrateCadenceStore(cloudSnapshot);
    }

    if (remainingQueue.ops.length > 0) {
      const current = readSnapshot();
      updateMeta({
        sync: {
          status:
            current.sync.status === "auth_required" ? "auth_required" : "error",
          pendingCount: remainingQueue.ops.length,
        },
      });
    } else if (readError) {
      updateMeta({
        sync: {
          status: "error",
          pendingCount: 0,
          lastError: readError,
        },
      });
    } else {
      updateMeta({
        sync: {
          status: "synced",
          pendingCount: 0,
          lastError: null,
          lastSyncedAt: new Date().toISOString(),
        },
      });
    }

    return {
      signedIn: readSnapshot().account.signedIn,
      pendingCount: remainingQueue.ops.length,
    };
  });
}

function recordPendingOpAndScheduleFlush(
  input: Parameters<typeof enqueuePendingOp>[1],
): void {
  if (!hasSupabaseEnv()) return;

  const current = readSnapshot();
  const nextQueue = enqueuePendingOp(
    readPendingQueue(),
    input,
    current.account.userId,
  );
  writePendingQueue(nextQueue);
  updateMeta({
    sync: {
      pendingCount: nextQueue.ops.length,
    },
  });

  if (current.sync.status !== "auth_required") {
    void flushPendingSyncOps();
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
    elapsedSec?: number | null;
    createdAt?: string | null;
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
      elapsedSec:
        s.elapsedSec && s.elapsedSec > 0
          ? Math.min(32767, Math.round(s.elapsedSec))
          : null,
      createdAt: s.createdAt ?? null,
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

  recordPendingOpAndScheduleFlush({
    kind: "sets_replace",
    key: makeSetsOpKey(date, exercise),
    session,
    date,
    exercise,
    sets: renumbered,
    hasRemainingStrengthSetsOnDate: hasRemainingOnDate,
  });
}

export function appendStrengthSet(
  date: string,
  exercise: StrengthKey,
  reps: number,
  elapsedSec?: number | null,
): void {
  const clamped = Math.max(1, Math.min(5000, Math.round(reps)));
  if (!Number.isFinite(clamped) || clamped <= 0) return;

  const cleanElapsed =
    elapsedSec && Number.isFinite(elapsedSec) && elapsedSec > 0
      ? Math.min(32767, Math.round(elapsedSec))
      : null;

  const current = readSnapshot();
  const existing = current.sets
    .filter((s) => s.date === date && s.exercise === exercise && s.reps > 0)
    .sort((a, b) => a.setNo - b.setNo)
    .map((s) => ({
      id: s.id,
      reps: s.reps,
      entryKind: s.entryKind ?? ("set" as WorkoutEntryKind),
      elapsedSec: s.elapsedSec ?? null,
      createdAt: s.createdAt ?? null,
    }));

  commitExerciseSetsForDate(date, exercise, [
    ...existing,
    {
      id: makeId(),
      reps: clamped,
      entryKind: "set",
      elapsedSec: cleanElapsed,
      createdAt: new Date().toISOString(),
    },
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
    {
      id: makeId(),
      reps: clamped,
      entryKind: "total",
      elapsedSec: null,
      createdAt: new Date().toISOString(),
    },
  ]);
}

export function updateStrengthSetReps(
  date: string,
  exercise: StrengthKey,
  setId: string,
  nextReps: number,
  nextElapsedSec?: number | null,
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
            elapsedSec: s.elapsedSec ?? null,
            createdAt: s.createdAt ?? null,
          }))
      : existing.map((s) =>
          s.id === setId
            ? {
                id: s.id,
                reps: Math.min(5000, rounded),
                entryKind: s.entryKind ?? ("set" as WorkoutEntryKind),
                elapsedSec:
                  nextElapsedSec === undefined
                    ? (s.elapsedSec ?? null)
                    : nextElapsedSec && nextElapsedSec > 0
                      ? Math.min(32767, Math.round(nextElapsedSec))
                      : null,
                createdAt: s.createdAt ?? null,
              }
            : {
                id: s.id,
                reps: s.reps,
                entryKind: s.entryKind ?? ("set" as WorkoutEntryKind),
                elapsedSec: s.elapsedSec ?? null,
                createdAt: s.createdAt ?? null,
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
      elapsedSec: s.elapsedSec ?? null,
      createdAt: s.createdAt ?? null,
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

  recordPendingOpAndScheduleFlush({
    kind: "duration_upsert",
    key: makeDurationOpKey(date, exercise),
    date,
    exercise,
    durationSec: clamped,
  });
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
    createdAt: nowIso,
  };

  const nextSessions = existingRunSession
    ? current.sessions
    : [session, ...current.sessions];

  writeSnapshot({
    ...current,
    sessions: nextSessions,
    runningLogs: [log, ...current.runningLogs],
  });

  recordPendingOpAndScheduleFlush({
    kind: "run_upsert",
    key: makeRunOpKey(log.id),
    session,
    log,
  });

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

  const existingRunSession = current.sessions.find(
    (s) => s.date === input.date && s.sessionType === "easy_run",
  );
  const session: WorkoutSession = existingRunSession ?? {
    id: target.sessionId ?? makeId(),
    date: input.date,
    sessionType: "easy_run",
    status: "completed",
    notes: null,
    completedAt: new Date().toISOString(),
  };

  const updated: RunningLog = {
    ...target,
    sessionId: session.id,
    date: input.date,
    distanceKm,
    durationSec,
    paceSecKm:
      durationSec > 0 ? calculatePaceSecPerKm(distanceKm, durationSec) : null,
    notes: input.notes?.trim() ? input.notes.trim() : null,
    createdAt: target.createdAt ?? null,
  };

  const nextSessions = existingRunSession
    ? current.sessions
    : [session, ...current.sessions];

  writeSnapshot({
    ...current,
    sessions: nextSessions,
    runningLogs: current.runningLogs.map((r) =>
      r.id === input.id ? updated : r,
    ),
  });

  recordPendingOpAndScheduleFlush({
    kind: "run_upsert",
    key: makeRunOpKey(updated.id),
    session,
    log: updated,
  });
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

  recordPendingOpAndScheduleFlush({
    kind: "run_delete",
    key: makeRunOpKey(id),
    id,
    date: target.date,
    cleanupRunSessionsOnDate: stillHasRunOnDate ? null : target.date,
  });
}
