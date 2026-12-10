"use server";

import {
  type ExerciseDuration,
  type RunningLog,
  type StrengthKey,
  type WorkoutSession,
  type WorkoutSet,
  isStrengthKey,
  normalizeStrengthKey,
  sessionStatusSchema,
  sessionTypeSchema,
} from "@/domain";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isValidUuid(id: string | null | undefined): id is string {
  return Boolean(id && UUID_RE.test(id));
}

export type CloudActionResult =
  | { ok: true }
  | {
      ok: false;
      reason: "unconfigured" | "unauthenticated" | "error";
      message?: string;
    };

export interface LoadedCloudData {
  configured: boolean;
  signedIn: boolean;
  userId: string | null;
  email: string | null;
  error?: string | null;
  snapshot: {
    sessions: WorkoutSession[];
    sets: WorkoutSet[];
    durations: ExerciseDuration[];
    runningLogs: RunningLog[];
  } | null;
}

export async function loadAndBootstrapCloudDataAction(): Promise<LoadedCloudData> {
  if (!hasSupabaseEnv()) {
    return {
      configured: false,
      signedIn: false,
      userId: null,
      email: null,
      snapshot: null,
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      configured: true,
      signedIn: false,
      userId: null,
      email: null,
      snapshot: null,
    };
  }

  const uid = user.id;

  const [sessionsRes, setsRes, durationsRes, runsRes] = await Promise.all([
    supabase
      .from("workout_sessions")
      .select("*")
      .eq("user_id", uid)
      .order("date", { ascending: false }),
    supabase
      .from("workout_sets")
      .select("*")
      .eq("user_id", uid)
      .order("date", { ascending: false })
      .order("set_no", { ascending: true }),
    supabase
      .from("exercise_durations")
      .select("*")
      .eq("user_id", uid)
      .order("date", { ascending: false }),
    supabase
      .from("running_logs")
      .select("*")
      .eq("user_id", uid)
      .order("date", { ascending: false }),
  ]);

  const firstReadError =
    sessionsRes.error ??
    setsRes.error ??
    durationsRes.error ??
    runsRes.error;

  if (firstReadError) {
    return {
      configured: true,
      signedIn: true,
      userId: uid,
      email: user.email ?? null,
      error: firstReadError.message,
      snapshot: null,
    };
  }

  const sessions: WorkoutSession[] = (sessionsRes.data ?? []).flatMap((row) => {
    const st = sessionTypeSchema.safeParse(row.session_type);
    const ss = sessionStatusSchema.safeParse(row.status);
    if (!st.success || !ss.success) return [];
    return [
      {
        id: String(row.id),
        date: String(row.date),
        sessionType: st.data,
        status: ss.data,
        notes: row.notes ? String(row.notes) : null,
        completedAt: row.completed_at ? String(row.completed_at) : null,
      },
    ];
  });

  const sets: WorkoutSet[] = (setsRes.data ?? []).flatMap((row) => {
    const normalized = normalizeStrengthKey(String(row.exercise));
    const reps =
      row.reps !== null && row.reps !== undefined ? Number(row.reps) : 0;
    if (!normalized || reps <= 0) return [];
    return [
      {
        id: String(row.id),
        sessionId: String(row.session_id),
        date: String(row.date),
        exercise: normalized,
        setNo: Number(row.set_no),
        reps,
        entryKind: row.variation === "total" ? "total" : "set",
        elapsedSec:
          row.hold_sec !== null &&
          row.hold_sec !== undefined &&
          Number(row.hold_sec) > 0
            ? Math.min(32767, Math.round(Number(row.hold_sec)))
            : null,
        createdAt: row.created_at ? String(row.created_at) : null,
      },
    ];
  });

  const durations: ExerciseDuration[] = (durationsRes.data ?? []).flatMap(
    (row) => {
      const ex = String(row.exercise);
      const sec = Number(row.duration_sec);
      if (!isStrengthKey(ex) || !Number.isFinite(sec) || sec <= 0) return [];
      return [
        {
          date: String(row.date),
          exercise: ex,
          durationSec: Math.round(sec),
        },
      ];
    },
  );

  const runningLogs: RunningLog[] = (runsRes.data ?? []).flatMap((row) => {
    const km = Number(row.distance_km);
    const sec = Math.max(0, Math.round(Number(row.duration_sec ?? 0)));
    const pace = Number(row.pace_sec_km ?? 0);
    if (!Number.isFinite(km) || km <= 0 || !Number.isFinite(sec) || sec < 0) {
      return [];
    }
    const paceSecKm =
      sec > 0
        ? Number.isFinite(pace) && pace > 0
          ? Math.round(pace)
          : Math.max(1, Math.min(3600, Math.round(sec / km)))
        : null;
    return [
      {
        id: String(row.id),
        sessionId: row.session_id ? String(row.session_id) : null,
        date: String(row.date),
        distanceKm: km,
        durationSec: sec,
        paceSecKm,
        notes: row.notes ? String(row.notes) : null,
        createdAt: row.created_at ? String(row.created_at) : null,
      },
    ];
  });

  return {
    configured: true,
    signedIn: true,
    userId: uid,
    email: user.email ?? null,
    error: null,
    snapshot: {
      sessions,
      sets,
      durations,
      runningLogs,
    },
  };
}

export async function replaceExerciseSetsForDateCloudAction(params: {
  session: WorkoutSession;
  date: string;
  exercise: StrengthKey;
  sets: readonly WorkoutSet[];
  hasRemainingStrengthSetsOnDate: boolean;
}): Promise<CloudActionResult> {
  if (!hasSupabaseEnv()) return { ok: false, reason: "unconfigured" };

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return { ok: false, reason: "unauthenticated" };
  }

  const { session, date, exercise, sets, hasRemainingStrengthSetsOnDate } =
    params;

  const targetKeys =
    exercise === "squat" ? ["squat", "split_squat"] : [exercise];

  if (sets.length === 0) {
    const { error: deleteErr } = await supabase
      .from("workout_sets")
      .delete()
      .eq("user_id", user.id)
      .eq("date", date)
      .in("exercise", targetKeys);
    if (deleteErr) {
      return { ok: false, reason: "error", message: deleteErr.message };
    }

    if (!hasRemainingStrengthSetsOnDate) {
      const { error: sessionDelErr } = await supabase
        .from("workout_sessions")
        .delete()
        .eq("user_id", user.id)
        .eq("date", date)
        .eq("session_type", "strength");
      if (sessionDelErr) {
        return { ok: false, reason: "error", message: sessionDelErr.message };
      }
    }
    return { ok: true };
  }

  // Upsert parent session first so existing sets are never deleted if session upsert fails.
  const { data: sessionRow, error: sessionErr } = await supabase
    .from("workout_sessions")
    .upsert(
      {
        user_id: user.id,
        date,
        session_type: "strength",
        status: session.status,
        notes: session.notes,
        completed_at: session.completedAt,
      },
      { onConflict: "user_id,date,session_type" },
    )
    .select("id")
    .single();

  if (sessionErr || !sessionRow?.id) {
    return {
      ok: false,
      reason: "error",
      message: sessionErr?.message ?? "운동 세션 저장에 실패했어요.",
    };
  }

  const { error: deleteErr } = await supabase
    .from("workout_sets")
    .delete()
    .eq("user_id", user.id)
    .eq("date", date)
    .in("exercise", targetKeys);
  if (deleteErr) {
    return { ok: false, reason: "error", message: deleteErr.message };
  }

  const { error: insertErr } = await supabase.from("workout_sets").insert(
    sets.map((s, idx) => ({
      ...(isValidUuid(s.id) ? { id: s.id } : {}),
      user_id: user.id,
      session_id: sessionRow.id,
      date,
      exercise,
      variation: s.entryKind === "total" ? "total" : "standard",
      set_no: idx + 1,
      reps: s.reps,
      hold_sec:
        s.elapsedSec && s.elapsedSec > 0
          ? Math.min(32767, Math.round(s.elapsedSec))
          : null,
      form_issue: false,
      ...(s.createdAt ? { created_at: s.createdAt } : {}),
    })),
  );
  if (insertErr) {
    return { ok: false, reason: "error", message: insertErr.message };
  }

  return { ok: true };
}

export async function upsertExerciseDurationCloudAction(
  date: string,
  exercise: StrengthKey,
  durationSec: number,
): Promise<CloudActionResult> {
  if (!hasSupabaseEnv()) return { ok: false, reason: "unconfigured" };

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return { ok: false, reason: "unauthenticated" };
  }

  const clamped = Math.max(0, Math.min(86400, Math.round(durationSec)));
  if (clamped <= 0) {
    const { error } = await supabase
      .from("exercise_durations")
      .delete()
      .eq("user_id", user.id)
      .eq("date", date)
      .eq("exercise", exercise);
    if (error) {
      return { ok: false, reason: "error", message: error.message };
    }
    return { ok: true };
  }

  const { error } = await supabase.from("exercise_durations").upsert(
    {
      user_id: user.id,
      date,
      exercise,
      duration_sec: clamped,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,date,exercise" },
  );
  if (error) {
    return { ok: false, reason: "error", message: error.message };
  }

  return { ok: true };
}

export async function upsertRunningLogCloudAction(
  session: WorkoutSession,
  log: RunningLog,
): Promise<CloudActionResult> {
  if (!hasSupabaseEnv()) return { ok: false, reason: "unconfigured" };

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return { ok: false, reason: "unauthenticated" };
  }

  const { data: sessionRow, error: sessionErr } = await supabase
    .from("workout_sessions")
    .upsert(
      {
        user_id: user.id,
        date: session.date,
        session_type: "easy_run",
        status: "completed",
        notes: session.notes,
        completed_at: session.completedAt ?? new Date().toISOString(),
      },
      { onConflict: "user_id,date,session_type" },
    )
    .select("id")
    .single();

  if (sessionErr) {
    return { ok: false, reason: "error", message: sessionErr.message };
  }

  const durationSec = Math.max(0, Math.round(log.durationSec));
  const paceSecKm =
    durationSec > 0 && log.paceSecKm !== null && log.paceSecKm > 0
      ? log.paceSecKm
      : 0;

  const payload = {
    ...(isValidUuid(log.id) ? { id: log.id } : {}),
    user_id: user.id,
    session_id: sessionRow?.id ?? null,
    date: log.date,
    run_type: "easy",
    distance_km: log.distanceKm,
    duration_sec: durationSec,
    pace_sec_km: paceSecKm,
    is_pr: false,
    notes: log.notes,
    ...(log.createdAt ? { created_at: log.createdAt } : {}),
  };

  const { error } = isValidUuid(log.id)
    ? await supabase
        .from("running_logs")
        .upsert(payload, { onConflict: "id" })
    : await supabase.from("running_logs").insert(payload);

  if (error) {
    return { ok: false, reason: "error", message: error.message };
  }

  return { ok: true };
}

export async function deleteRunningLogCloudAction(
  id: string,
  cleanupRunSessionsOnDate: string | null,
): Promise<CloudActionResult> {
  if (!hasSupabaseEnv()) return { ok: false, reason: "unconfigured" };

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return { ok: false, reason: "unauthenticated" };
  }

  if (isValidUuid(id)) {
    const { error } = await supabase
      .from("running_logs")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);
    if (error) {
      return { ok: false, reason: "error", message: error.message };
    }
  }

  if (cleanupRunSessionsOnDate) {
    const { error } = await supabase
      .from("workout_sessions")
      .delete()
      .eq("user_id", user.id)
      .eq("date", cleanupRunSessionsOnDate)
      .in("session_type", ["point_run", "long_run", "easy_run"]);
    if (error) {
      return { ok: false, reason: "error", message: error.message };
    }
  }

  return { ok: true };
}

export async function deleteMyAccountCloudAction(): Promise<{
  ok: boolean;
  error?: string;
}> {
  if (!hasSupabaseEnv()) {
    return { ok: false, error: "클라우드 연결이 설정되지 않았어요." };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_my_cadence_data");
  if (error) {
    return { ok: false, error: error.message };
  }
  await supabase.auth.signOut();
  return { ok: true };
}
