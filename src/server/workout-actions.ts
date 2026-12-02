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

export interface LoadedCloudData {
  configured: boolean;
  signedIn: boolean;
  email: string | null;
  snapshot: {
    sessions: WorkoutSession[];
    sets: WorkoutSet[];
    durations: ExerciseDuration[];
    runningLogs: RunningLog[];
  } | null;
}

export async function loadAndBootstrapCloudDataAction(): Promise<LoadedCloudData> {
  if (!hasSupabaseEnv()) {
    return { configured: false, signedIn: false, email: null, snapshot: null };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { configured: true, signedIn: false, email: null, snapshot: null };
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
    const reps = row.reps !== null && row.reps !== undefined ? Number(row.reps) : 0;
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
      },
    ];
  });

  return {
    configured: true,
    signedIn: true,
    email: user.email ?? null,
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
}): Promise<void> {
  if (!hasSupabaseEnv()) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const { session, date, exercise, sets, hasRemainingStrengthSetsOnDate } =
    params;

  const targetKeys =
    exercise === "squat" ? ["squat", "split_squat"] : [exercise];

  await supabase
    .from("workout_sets")
    .delete()
    .eq("user_id", user.id)
    .eq("date", date)
    .in("exercise", targetKeys);

  if (sets.length === 0) {
    if (!hasRemainingStrengthSetsOnDate) {
      await supabase
        .from("workout_sessions")
        .delete()
        .eq("user_id", user.id)
        .eq("date", date)
        .eq("session_type", "strength");
    }
    return;
  }

  const { data: sessionRow } = await supabase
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

  if (!sessionRow?.id) return;

  await supabase.from("workout_sets").insert(
    sets.map((s, idx) => ({
      ...(isValidUuid(s.id) ? { id: s.id } : {}),
      user_id: user.id,
      session_id: sessionRow.id,
      date,
      exercise,
      variation: s.entryKind === "total" ? "total" : "standard",
      set_no: idx + 1,
      reps: s.reps,
      hold_sec: null,
      form_issue: false,
    })),
  );
}

export async function upsertExerciseDurationCloudAction(
  date: string,
  exercise: StrengthKey,
  durationSec: number,
): Promise<void> {
  if (!hasSupabaseEnv()) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const clamped = Math.max(0, Math.min(86400, Math.round(durationSec)));
  if (clamped <= 0) {
    await supabase
      .from("exercise_durations")
      .delete()
      .eq("user_id", user.id)
      .eq("date", date)
      .eq("exercise", exercise);
    return;
  }

  await supabase.from("exercise_durations").upsert(
    {
      user_id: user.id,
      date,
      exercise,
      duration_sec: clamped,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,date,exercise" },
  );
}

export async function insertRunningLogCloudAction(
  session: WorkoutSession,
  log: RunningLog,
): Promise<void> {
  if (!hasSupabaseEnv()) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const { data: sessionRow } = await supabase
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

  const durationSec = Math.max(0, Math.round(log.durationSec));
  const paceSecKm =
    durationSec > 0 && log.paceSecKm !== null && log.paceSecKm > 0
      ? log.paceSecKm
      : 0;

  await supabase.from("running_logs").insert({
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
  });
}

export async function updateRunningLogCloudAction(
  log: RunningLog,
): Promise<void> {
  if (!hasSupabaseEnv() || !isValidUuid(log.id)) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const durationSec = Math.max(0, Math.round(log.durationSec));
  const paceSecKm =
    durationSec > 0 && log.paceSecKm !== null && log.paceSecKm > 0
      ? log.paceSecKm
      : 0;

  await supabase
    .from("running_logs")
    .update({
      date: log.date,
      distance_km: log.distanceKm,
      duration_sec: durationSec,
      pace_sec_km: paceSecKm,
      notes: log.notes,
    })
    .eq("id", log.id)
    .eq("user_id", user.id);
}

export async function deleteRunningLogCloudAction(
  id: string,
  cleanupRunSessionsOnDate: string | null,
): Promise<void> {
  if (!hasSupabaseEnv()) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  if (isValidUuid(id)) {
    await supabase
      .from("running_logs")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);
  }

  if (cleanupRunSessionsOnDate) {
    await supabase
      .from("workout_sessions")
      .delete()
      .eq("user_id", user.id)
      .eq("date", cleanupRunSessionsOnDate)
      .in("session_type", ["point_run", "long_run", "easy_run"]);
  }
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
