import {
  type ExerciseDuration,
  type RunningLog,
  type StrengthKey,
  type WorkoutSession,
  type WorkoutSet,
  exerciseDurationSchema,
  isStrengthKey,
  runningLogSchema,
  workoutSessionSchema,
  workoutSetSchema,
} from "@/domain";

export interface WorkoutDataSnapshot {
  sessions: WorkoutSession[];
  sets: WorkoutSet[];
  durations: ExerciseDuration[];
  runningLogs: RunningLog[];
}

export type PendingSyncOp =
  | {
      kind: "sets_replace";
      key: string;
      revision: number;
      updatedAt: string;
      session: WorkoutSession;
      date: string;
      exercise: StrengthKey;
      sets: WorkoutSet[];
      hasRemainingStrengthSetsOnDate: boolean;
    }
  | {
      kind: "duration_upsert";
      key: string;
      revision: number;
      updatedAt: string;
      date: string;
      exercise: StrengthKey;
      durationSec: number;
    }
  | {
      kind: "run_upsert";
      key: string;
      revision: number;
      updatedAt: string;
      session: WorkoutSession;
      log: RunningLog;
    }
  | {
      kind: "run_delete";
      key: string;
      revision: number;
      updatedAt: string;
      id: string;
      date: string;
      cleanupRunSessionsOnDate: string | null;
    };

export interface PendingSyncQueueState {
  ownerId: string | null;
  nextRevision: number;
  ops: PendingSyncOp[];
}

export const EMPTY_PENDING_QUEUE: PendingSyncQueueState = {
  ownerId: null,
  nextRevision: 1,
  ops: [],
};

export function makeSetsOpKey(date: string, exercise: StrengthKey): string {
  return `sets:${date}:${exercise}`;
}

export function makeDurationOpKey(date: string, exercise: StrengthKey): string {
  return `duration:${date}:${exercise}`;
}

export function makeRunOpKey(id: string): string {
  return `run:${id}`;
}

type NewPendingOpInput =
  | Omit<Extract<PendingSyncOp, { kind: "sets_replace" }>, "revision" | "updatedAt">
  | Omit<Extract<PendingSyncOp, { kind: "duration_upsert" }>, "revision" | "updatedAt">
  | Omit<Extract<PendingSyncOp, { kind: "run_upsert" }>, "revision" | "updatedAt">
  | Omit<Extract<PendingSyncOp, { kind: "run_delete" }>, "revision" | "updatedAt">;

/**
 * Coalesces a new local mutation into the pending queue by operation key.
 * Later edits to the same (date, exercise) or running log id replace earlier
 * unsynced ops with a strictly increasing revision number.
 */
export function enqueuePendingOp(
  queue: PendingSyncQueueState,
  input: NewPendingOpInput,
  ownerId: string | null,
  nowIso = new Date().toISOString(),
): PendingSyncQueueState {
  const revision = Math.max(1, queue.nextRevision);
  const op = {
    ...input,
    revision,
    updatedAt: nowIso,
  } as PendingSyncOp;

  const rest = queue.ops.filter((existing) => existing.key !== input.key);
  return {
    ownerId: queue.ownerId ?? ownerId,
    nextRevision: revision + 1,
    ops: [...rest, op],
  };
}

/**
 * Removes an operation only if its revision still matches what was flushed.
 * If the user made another edit to the same key while the request was in flight,
 * the newer op stays in the queue so it will be flushed on the next pass.
 */
export function ackPendingOp(
  queue: PendingSyncQueueState,
  key: string,
  flushedRevision: number,
): PendingSyncQueueState {
  const ops = queue.ops.filter(
    (op) => !(op.key === key && op.revision === flushedRevision),
  );
  return {
    ownerId: ops.length > 0 ? queue.ownerId : null,
    nextRevision: queue.nextRevision,
    ops,
  };
}

/**
 * Checks whether queued local edits belong to the currently signed-in account.
 * Unowned local edits (made before account id was hydrated) are eligible to
 * merge into the signed-in account; edits owned by a different user id are not.
 */
export function canSyncQueueForUser(
  queue: PendingSyncQueueState,
  userId: string,
): boolean {
  if (queue.ops.length === 0) return true;
  return queue.ownerId === null || queue.ownerId === userId;
}

/**
 * Deterministically overlays any unsynced local pending operations on top of a
 * cloud snapshot so cloud hydration can never wipe out local unsynced workouts.
 */
export function mergeCloudWithPendingOps(
  cloud: WorkoutDataSnapshot,
  ops: readonly PendingSyncOp[],
): WorkoutDataSnapshot {
  if (ops.length === 0) {
    return cloud;
  }

  let sessions = [...cloud.sessions];
  let sets = [...cloud.sets];
  let durations = [...cloud.durations];
  let runningLogs = [...cloud.runningLogs];

  const orderedOps = [...ops].sort((a, b) => a.revision - b.revision);

  for (const op of orderedOps) {
    if (op.kind === "sets_replace") {
      sets = [
        ...sets.filter(
          (s) => !(s.date === op.date && s.exercise === op.exercise),
        ),
        ...op.sets,
      ];

      const hasRemainingStrengthOnDate = sets.some((s) => s.date === op.date);
      if (hasRemainingStrengthOnDate) {
        const hasSession = sessions.some(
          (s) => s.date === op.date && s.sessionType === "strength",
        );
        if (!hasSession) {
          sessions = [op.session, ...sessions];
        } else {
          sessions = sessions.map((s) =>
            s.date === op.date && s.sessionType === "strength"
              ? {
                  ...s,
                  status: op.session.status,
                  completedAt: s.completedAt ?? op.session.completedAt,
                }
              : s,
          );
        }
      } else {
        sessions = sessions.filter(
          (s) => !(s.date === op.date && s.sessionType === "strength"),
        );
      }
      continue;
    }

    if (op.kind === "duration_upsert") {
      const others = durations.filter(
        (d) => !(d.date === op.date && d.exercise === op.exercise),
      );
      durations =
        op.durationSec > 0
          ? [
              {
                date: op.date,
                exercise: op.exercise,
                durationSec: op.durationSec,
              },
              ...others,
            ]
          : others;
      continue;
    }

    if (op.kind === "run_upsert") {
      const exists = runningLogs.some((r) => r.id === op.log.id);
      runningLogs = exists
        ? runningLogs.map((r) => (r.id === op.log.id ? op.log : r))
        : [op.log, ...runningLogs];

      const hasRunSession = sessions.some(
        (s) =>
          s.date === op.log.date &&
          (s.sessionType === "easy_run" ||
            s.sessionType === "point_run" ||
            s.sessionType === "long_run"),
      );
      if (!hasRunSession) {
        sessions = [op.session, ...sessions];
      }
      continue;
    }

    if (op.kind === "run_delete") {
      runningLogs = runningLogs.filter((r) => r.id !== op.id);
      const stillHasRunOnDate = runningLogs.some((r) => r.date === op.date);
      if (!stillHasRunOnDate) {
        sessions = sessions.filter(
          (s) =>
            !(
              s.date === op.date &&
              (s.sessionType === "easy_run" ||
                s.sessionType === "point_run" ||
                s.sessionType === "long_run")
            ),
        );
      }
    }
  }

  return {
    sessions,
    sets,
    durations,
    runningLogs,
  };
}

export function parsePendingQueue(raw: string): PendingSyncQueueState {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const ownerId =
      typeof parsed.ownerId === "string" && parsed.ownerId.length > 0
        ? parsed.ownerId
        : null;
    const rawOps = Array.isArray(parsed.ops) ? parsed.ops : [];

    const ops: PendingSyncOp[] = [];
    let maxRevision = 0;

    for (const item of rawOps) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const kind = String(rec.kind ?? "");
      const key = String(rec.key ?? "");
      const revision = Number(rec.revision ?? 0);
      const updatedAt =
        typeof rec.updatedAt === "string"
          ? rec.updatedAt
          : new Date().toISOString();

      if (!key || !Number.isInteger(revision) || revision <= 0) continue;

      if (kind === "sets_replace") {
        const sessionRes = workoutSessionSchema.safeParse(rec.session);
        const date = String(rec.date ?? "");
        const exercise = String(rec.exercise ?? "");
        if (!sessionRes.success || !date || !isStrengthKey(exercise)) continue;

        const rawSets = Array.isArray(rec.sets) ? rec.sets : [];
        const sets = rawSets.flatMap((s) => {
          const parsedSet = workoutSetSchema.safeParse(s);
          return parsedSet.success ? [parsedSet.data] : [];
        });

        ops.push({
          kind: "sets_replace",
          key,
          revision,
          updatedAt,
          session: sessionRes.data,
          date,
          exercise,
          sets,
          hasRemainingStrengthSetsOnDate: Boolean(
            rec.hasRemainingStrengthSetsOnDate,
          ),
        });
        maxRevision = Math.max(maxRevision, revision);
        continue;
      }

      if (kind === "duration_upsert") {
        const date = String(rec.date ?? "");
        const exercise = String(rec.exercise ?? "");
        const durationSec = Math.round(Number(rec.durationSec ?? -1));
        if (
          !date ||
          !isStrengthKey(exercise) ||
          !Number.isFinite(durationSec) ||
          durationSec < 0 ||
          durationSec > 86400
        ) {
          continue;
        }
        // Validate non-zero durations against schema shape too
        if (
          durationSec > 0 &&
          !exerciseDurationSchema.safeParse({ date, exercise, durationSec })
            .success
        ) {
          continue;
        }
        ops.push({
          kind: "duration_upsert",
          key,
          revision,
          updatedAt,
          date,
          exercise,
          durationSec,
        });
        maxRevision = Math.max(maxRevision, revision);
        continue;
      }

      if (kind === "run_upsert") {
        const sessionRes = workoutSessionSchema.safeParse(rec.session);
        const logRes = runningLogSchema.safeParse(rec.log);
        if (!sessionRes.success || !logRes.success) continue;
        ops.push({
          kind: "run_upsert",
          key,
          revision,
          updatedAt,
          session: sessionRes.data,
          log: logRes.data,
        });
        maxRevision = Math.max(maxRevision, revision);
        continue;
      }

      if (kind === "run_delete") {
        const id = String(rec.id ?? "");
        const date = String(rec.date ?? "");
        const cleanupRunSessionsOnDate =
          typeof rec.cleanupRunSessionsOnDate === "string"
            ? rec.cleanupRunSessionsOnDate
            : null;
        if (!id || !date) continue;
        ops.push({
          kind: "run_delete",
          key,
          revision,
          updatedAt,
          id,
          date,
          cleanupRunSessionsOnDate,
        });
        maxRevision = Math.max(maxRevision, revision);
      }
    }

    const storedNext = Number(parsed.nextRevision ?? 1);
    const nextRevision = Math.max(
      maxRevision + 1,
      Number.isInteger(storedNext) && storedNext > 0 ? storedNext : 1,
    );

    return {
      ownerId: ops.length > 0 ? ownerId : null,
      nextRevision,
      ops,
    };
  } catch {
    return EMPTY_PENDING_QUEUE;
  }
}
