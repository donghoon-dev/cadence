import { describe, expect, it } from "vitest";
import type { RunningLog, WorkoutSession, WorkoutSet } from "@/domain";
import {
  EMPTY_PENDING_QUEUE,
  type WorkoutDataSnapshot,
  ackPendingOp,
  canSyncQueueForUser,
  enqueuePendingOp,
  makeDurationOpKey,
  makeRunOpKey,
  makeSetsOpKey,
  mergeCloudWithPendingOps,
  parsePendingQueue,
} from "./sync-queue";

const BASE_SESSION_DEC4: WorkoutSession = {
  id: "11111111-1111-4111-8111-111111111111",
  date: "2026-12-04",
  sessionType: "strength",
  status: "completed",
  notes: null,
  completedAt: "2026-12-04T10:00:00.000Z",
};

const BASE_SET_DEC4: WorkoutSet = {
  id: "22222222-2222-4222-8222-222222222222",
  sessionId: BASE_SESSION_DEC4.id,
  date: "2026-12-04",
  exercise: "pushup",
  setNo: 1,
  reps: 30,
  entryKind: "set",
};

const SESSION_DEC7: WorkoutSession = {
  id: "33333333-3333-4333-8333-333333333333",
  date: "2026-12-07",
  sessionType: "strength",
  status: "completed",
  notes: null,
  completedAt: "2026-12-07T10:00:00.000Z",
};

const SET_DEC7_A: WorkoutSet = {
  id: "44444444-4444-4444-8444-444444444444",
  sessionId: SESSION_DEC7.id,
  date: "2026-12-07",
  exercise: "pushup",
  setNo: 1,
  reps: 40,
  entryKind: "set",
};

const SET_DEC7_B: WorkoutSet = {
  id: "55555555-5555-4555-8555-555555555555",
  sessionId: SESSION_DEC7.id,
  date: "2026-12-07",
  exercise: "pushup",
  setNo: 2,
  reps: 35,
  entryKind: "set",
};

const RUN_SESSION_DEC7: WorkoutSession = {
  id: "66666666-6666-4666-8666-666666666666",
  date: "2026-12-07",
  sessionType: "easy_run",
  status: "completed",
  notes: null,
  completedAt: "2026-12-07T11:00:00.000Z",
};

const RUN_LOG_DEC7: RunningLog = {
  id: "77777777-7777-4777-8777-777777777777",
  sessionId: RUN_SESSION_DEC7.id,
  date: "2026-12-07",
  distanceKm: 5.2,
  durationSec: 1620,
  paceSecKm: 312,
  notes: "가볍게",
};

describe("sync-queue", () => {
  it("coalesces repeated edits to the same key and increments revision", () => {
    let q = EMPTY_PENDING_QUEUE;
    q = enqueuePendingOp(
      q,
      {
        kind: "sets_replace",
        key: makeSetsOpKey("2026-12-07", "pushup"),
        session: SESSION_DEC7,
        date: "2026-12-07",
        exercise: "pushup",
        sets: [SET_DEC7_A],
        hasRemainingStrengthSetsOnDate: true,
      },
      "user-1",
    );
    q = enqueuePendingOp(
      q,
      {
        kind: "sets_replace",
        key: makeSetsOpKey("2026-12-07", "pushup"),
        session: SESSION_DEC7,
        date: "2026-12-07",
        exercise: "pushup",
        sets: [SET_DEC7_A, SET_DEC7_B],
        hasRemainingStrengthSetsOnDate: true,
      },
      "user-1",
    );

    expect(q.ops).toHaveLength(1);
    expect(q.ops[0]?.revision).toBe(2);
    expect(q.ops[0]?.kind === "sets_replace" && q.ops[0].sets).toHaveLength(2);
    expect(q.ownerId).toBe("user-1");
  });

  it("does not drop a newer local edit when an older in-flight revision is acked", () => {
    let q = enqueuePendingOp(
      EMPTY_PENDING_QUEUE,
      {
        kind: "sets_replace",
        key: makeSetsOpKey("2026-12-07", "pushup"),
        session: SESSION_DEC7,
        date: "2026-12-07",
        exercise: "pushup",
        sets: [SET_DEC7_A],
        hasRemainingStrengthSetsOnDate: true,
      },
      "user-1",
    );
    const rev1 = q.ops[0]!.revision;

    // User logs a 2nd set while rev1 is in flight
    q = enqueuePendingOp(
      q,
      {
        kind: "sets_replace",
        key: makeSetsOpKey("2026-12-07", "pushup"),
        session: SESSION_DEC7,
        date: "2026-12-07",
        exercise: "pushup",
        sets: [SET_DEC7_A, SET_DEC7_B],
        hasRemainingStrengthSetsOnDate: true,
      },
      "user-1",
    );

    // Acking rev1 must NOT remove rev2
    const afterStaleAck = ackPendingOp(
      q,
      makeSetsOpKey("2026-12-07", "pushup"),
      rev1,
    );
    expect(afterStaleAck.ops).toHaveLength(1);
    expect(afterStaleAck.ops[0]?.revision).toBe(2);

    // Acking rev2 empties the queue and clears ownerId
    const afterCurrentAck = ackPendingOp(
      afterStaleAck,
      makeSetsOpKey("2026-12-07", "pushup"),
      2,
    );
    expect(afterCurrentAck.ops).toHaveLength(0);
    expect(afterCurrentAck.ownerId).toBeNull();
  });

  it("preserves unsynced local workouts when cloud hydration returns an older snapshot", () => {
    const staleCloud: WorkoutDataSnapshot = {
      sessions: [BASE_SESSION_DEC4],
      sets: [BASE_SET_DEC4],
      durations: [{ date: "2026-12-04", exercise: "pushup", durationSec: 300 }],
      runningLogs: [],
    };

    let q = EMPTY_PENDING_QUEUE;
    q = enqueuePendingOp(
      q,
      {
        kind: "sets_replace",
        key: makeSetsOpKey("2026-12-07", "pushup"),
        session: SESSION_DEC7,
        date: "2026-12-07",
        exercise: "pushup",
        sets: [SET_DEC7_A, SET_DEC7_B],
        hasRemainingStrengthSetsOnDate: true,
      },
      "user-1",
    );
    q = enqueuePendingOp(
      q,
      {
        kind: "duration_upsert",
        key: makeDurationOpKey("2026-12-07", "pushup"),
        date: "2026-12-07",
        exercise: "pushup",
        durationSec: 420,
      },
      "user-1",
    );
    q = enqueuePendingOp(
      q,
      {
        kind: "run_upsert",
        key: makeRunOpKey(RUN_LOG_DEC7.id),
        session: RUN_SESSION_DEC7,
        log: RUN_LOG_DEC7,
      },
      "user-1",
    );

    const merged = mergeCloudWithPendingOps(staleCloud, q.ops);

    expect(merged.sets).toHaveLength(3);
    expect(merged.sets.filter((s) => s.date === "2026-12-07")).toHaveLength(2);
    expect(merged.sets.filter((s) => s.date === "2026-12-04")).toHaveLength(1);
    expect(merged.durations).toContainEqual({
      date: "2026-12-07",
      exercise: "pushup",
      durationSec: 420,
    });
    expect(merged.runningLogs).toContainEqual(RUN_LOG_DEC7);
    expect(merged.sessions.map((s) => s.date)).toContain("2026-12-04");
    expect(merged.sessions.map((s) => s.date)).toContain("2026-12-07");
  });

  it("applies pending run deletions on top of cloud data", () => {
    const cloud: WorkoutDataSnapshot = {
      sessions: [RUN_SESSION_DEC7],
      sets: [],
      durations: [],
      runningLogs: [RUN_LOG_DEC7],
    };

    const q = enqueuePendingOp(
      EMPTY_PENDING_QUEUE,
      {
        kind: "run_delete",
        key: makeRunOpKey(RUN_LOG_DEC7.id),
        id: RUN_LOG_DEC7.id,
        date: RUN_LOG_DEC7.date,
        cleanupRunSessionsOnDate: RUN_LOG_DEC7.date,
      },
      "user-1",
    );

    const merged = mergeCloudWithPendingOps(cloud, q.ops);
    expect(merged.runningLogs).toHaveLength(0);
    expect(merged.sessions).toHaveLength(0);
  });

  it("checks user ownership before syncing pending ops across accounts", () => {
    const ownedQueue = enqueuePendingOp(
      EMPTY_PENDING_QUEUE,
      {
        kind: "duration_upsert",
        key: makeDurationOpKey("2026-12-07", "squat"),
        date: "2026-12-07",
        exercise: "squat",
        durationSec: 180,
      },
      "user-a",
    );

    expect(canSyncQueueForUser(ownedQueue, "user-a")).toBe(true);
    expect(canSyncQueueForUser(ownedQueue, "user-b")).toBe(false);

    const unownedQueue = enqueuePendingOp(
      EMPTY_PENDING_QUEUE,
      {
        kind: "duration_upsert",
        key: makeDurationOpKey("2026-12-07", "squat"),
        date: "2026-12-07",
        exercise: "squat",
        durationSec: 180,
      },
      null,
    );
    expect(canSyncQueueForUser(unownedQueue, "user-b")).toBe(true);
  });

  it("round-trips pending queue JSON cleanly and ignores malformed entries", () => {
    const q = enqueuePendingOp(
      EMPTY_PENDING_QUEUE,
      {
        kind: "sets_replace",
        key: makeSetsOpKey("2026-12-07", "pushup"),
        session: SESSION_DEC7,
        date: "2026-12-07",
        exercise: "pushup",
        sets: [SET_DEC7_A],
        hasRemainingStrengthSetsOnDate: true,
      },
      "user-1",
    );

    const parsed = parsePendingQueue(JSON.stringify(q));
    expect(parsed.ownerId).toBe("user-1");
    expect(parsed.ops).toHaveLength(1);
    expect(parsed.nextRevision).toBe(2);

    expect(parsePendingQueue("{broken-json")).toEqual(EMPTY_PENDING_QUEUE);
  });
});
