"use server";

import {
  type ExerciseStagesMap,
  type PersonalRecord,
  type ProgramPreferences,
  type ProgramState,
  type RunningLog,
  type WorkoutSession,
  type WorkoutSet,
  createCleanProgramState,
  exerciseStagesMapSchema,
  programPreferencesSchema,
  resolvePreferences,
} from "@/domain";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export interface LoadedCloudData {
  configured: boolean;
  signedIn: boolean;
  email: string | null;
  snapshot: {
    programState: ProgramState;
    sessions: WorkoutSession[];
    sets: WorkoutSet[];
    runningLogs: RunningLog[];
    personalRecords: PersonalRecord[];
    shiftedTuesdays: string[];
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

  // Fetch all user rows in parallel; brand-new users start clean and enter 1-min onboarding (ADR 0005).
  const [stateRes, sessionsRes, setsRes, runsRes, prsRes] = await Promise.all([
    supabase.from("program_states").select("*").eq("user_id", uid).maybeSingle(),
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
      .from("running_logs")
      .select("*")
      .eq("user_id", uid)
      .order("date", { ascending: false }),
    supabase
      .from("personal_records")
      .select("*")
      .eq("user_id", uid)
      .order("achieved_on", { ascending: false }),
  ]);

  const cleanFallback = createCleanProgramState();

  let programState: ProgramState;
  if (!stateRes.data) {
    programState = cleanFallback;
  } else {
    const parsedStages = exerciseStagesMapSchema.safeParse(
      stateRes.data.exercise_stages,
    );
    const exerciseStages: ExerciseStagesMap = parsedStages.success
      ? parsedStages.data
      : cleanFallback.exerciseStages;

    const rawPrefs = stateRes.data.preferences;
    const parsedPrefs = programPreferencesSchema.safeParse(rawPrefs);
    const preferences: ProgramPreferences = parsedPrefs.success
      ? parsedPrefs.data
      : resolvePreferences({
          preferences:
            rawPrefs && typeof rawPrefs === "object"
              ? (rawPrefs as ProgramPreferences)
              : undefined,
        });

    const onboardingCompleted =
      typeof stateRes.data.onboarding_completed === "boolean"
        ? stateRes.data.onboarding_completed
        : true;

    programState = {
      runCycleWeek: Number(stateRes.data.run_cycle_week),
      nextPointType:
        stateRes.data.next_point_type === "tempo" ? "tempo" : "interval",
      longRunKm: Number(stateRes.data.long_run_km),
      exerciseStages,
      upperBodyMode:
        stateRes.data.upper_body_mode === "maintenance"
          ? "maintenance"
          : "progressing",
      lastMaxTestDate: stateRes.data.last_max_test_date ?? null,
      preferences,
      onboardingCompleted,
    };
  }

  const sessions: WorkoutSession[] = (sessionsRes.data ?? []).map((row) => ({
    id: String(row.id),
    date: String(row.date),
    sessionType: row.session_type as WorkoutSession["sessionType"],
    status: row.status as WorkoutSession["status"],
    notes: row.notes ?? null,
    completedAt: row.completed_at ?? null,
  }));

  const sets: WorkoutSet[] = (setsRes.data ?? []).map((row) => ({
    id: String(row.id),
    sessionId: String(row.session_id),
    date: String(row.date),
    exercise: row.exercise as WorkoutSet["exercise"],
    variation: String(row.variation),
    setNo: Number(row.set_no),
    reps: row.reps !== null ? Number(row.reps) : null,
    holdSec: row.hold_sec !== null ? Number(row.hold_sec) : null,
    addedKg: row.added_kg !== null ? Number(row.added_kg) : null,
    rpe: row.rpe !== null ? Number(row.rpe) : null,
    formIssue: Boolean(row.form_issue),
    notes: row.notes ?? null,
  }));

  const runningLogs: RunningLog[] = (runsRes.data ?? []).map((row) => ({
    id: String(row.id),
    sessionId: row.session_id ? String(row.session_id) : null,
    date: String(row.date),
    runType: row.run_type as RunningLog["runType"],
    distanceKm: Number(row.distance_km),
    durationSec: Number(row.duration_sec),
    paceSecKm: Number(row.pace_sec_km),
    avgHr: row.avg_hr !== null ? Number(row.avg_hr) : null,
    maxHr: row.max_hr !== null ? Number(row.max_hr) : null,
    cadenceSpm: row.cadence_spm !== null ? Number(row.cadence_spm) : null,
    hrDrop1Min: row.hr_drop_1min !== null ? Number(row.hr_drop_1min) : null,
    split5kSec: row.split_5k_sec !== null ? Number(row.split_5k_sec) : null,
    rpe: row.rpe !== null ? Number(row.rpe) : null,
    isPr: Boolean(row.is_pr),
    notes: row.notes ?? null,
  }));

  const personalRecords: PersonalRecord[] = (prsRes.data ?? []).map((row) => ({
    id: String(row.id),
    metric: row.metric as PersonalRecord["metric"],
    valueNum: Number(row.value_num),
    achievedOn: String(row.achieved_on),
    contextNote: row.context_note ?? null,
  }));

  const shiftedTuesdays = sessions
    .filter((s) => s.sessionType === "point_run" && s.status === "skipped")
    .map((s) => s.date);

  return {
    configured: true,
    signedIn: true,
    email: user.email ?? null,
    snapshot: {
      programState,
      sessions,
      sets,
      runningLogs,
      personalRecords,
      shiftedTuesdays,
    },
  };
}

export async function saveProgramStateCloudAction(
  state: ProgramState,
): Promise<void> {
  if (!hasSupabaseEnv()) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const preferences = resolvePreferences(state);

  await supabase.from("program_states").upsert({
    user_id: user.id,
    run_cycle_week: state.runCycleWeek,
    next_point_type: state.nextPointType,
    long_run_km: state.longRunKm,
    exercise_stages: state.exerciseStages,
    upper_body_mode: state.upperBodyMode,
    last_max_test_date: state.lastMaxTestDate,
    preferences,
    onboarding_completed: state.onboardingCompleted ?? true,
    updated_at: new Date().toISOString(),
  });
}

export async function upsertSessionCloudAction(
  session: Omit<WorkoutSession, "id">,
): Promise<string | null> {
  if (!hasSupabaseEnv()) return null;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await supabase
    .from("workout_sessions")
    .upsert(
      {
        user_id: user.id,
        date: session.date,
        session_type: session.sessionType,
        status: session.status,
        notes: session.notes,
        completed_at: session.completedAt,
      },
      { onConflict: "user_id,date,session_type" },
    )
    .select("id")
    .single();

  return data?.id ? String(data.id) : null;
}

export async function deleteSessionCloudAction(
  date: string,
  sessionType: WorkoutSession["sessionType"],
): Promise<void> {
  if (!hasSupabaseEnv()) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  await supabase
    .from("workout_sessions")
    .delete()
    .eq("user_id", user.id)
    .eq("date", date)
    .eq("session_type", sessionType);
}

export async function upsertStrengthSetCloudAction(
  setItem: Omit<WorkoutSet, "id" | "sessionId">,
): Promise<void> {
  if (!hasSupabaseEnv()) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const sessionId = await upsertSessionCloudAction({
    date: setItem.date,
    sessionType: "strength",
    status: "in_progress",
    notes: null,
    completedAt: null,
  });
  if (!sessionId) return;

  await supabase.from("workout_sets").upsert(
    {
      user_id: user.id,
      session_id: sessionId,
      date: setItem.date,
      exercise: setItem.exercise,
      variation: setItem.variation,
      set_no: setItem.setNo,
      reps: setItem.reps,
      hold_sec: setItem.holdSec,
      added_kg: setItem.addedKg,
      rpe: setItem.rpe,
      form_issue: setItem.formIssue,
      notes: setItem.notes,
    },
    { onConflict: "user_id,date,exercise,set_no" },
  );
}

export async function deleteStrengthSetCloudAction(
  date: string,
  exercise: WorkoutSet["exercise"],
  setNo: number,
): Promise<void> {
  if (!hasSupabaseEnv()) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  await supabase
    .from("workout_sets")
    .delete()
    .eq("user_id", user.id)
    .eq("date", date)
    .eq("exercise", exercise)
    .eq("set_no", setNo);
}

export async function updateExerciseSetsMetaCloudAction(
  date: string,
  exercise: WorkoutSet["exercise"],
  patch: { rpe?: number | null; formIssue?: boolean },
): Promise<void> {
  if (!hasSupabaseEnv()) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const dbPatch: Record<string, unknown> = {};
  if (patch.rpe !== undefined) dbPatch.rpe = patch.rpe;
  if (patch.formIssue !== undefined) dbPatch.form_issue = patch.formIssue;
  if (Object.keys(dbPatch).length === 0) return;

  await supabase
    .from("workout_sets")
    .update(dbPatch)
    .eq("user_id", user.id)
    .eq("date", date)
    .eq("exercise", exercise);
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isValidUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export async function insertRunningLogCloudAction(
  sessionType: "point_run" | "long_run" | "easy_run",
  log: Omit<RunningLog, "sessionId">,
): Promise<void> {
  if (!hasSupabaseEnv()) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const sessionId = await upsertSessionCloudAction({
    date: log.date,
    sessionType,
    status: "completed",
    notes: log.notes,
    completedAt: new Date().toISOString(),
  });

  await supabase.from("running_logs").insert({
    ...(isValidUuid(log.id) ? { id: log.id } : {}),
    user_id: user.id,
    session_id: sessionId,
    date: log.date,
    run_type: log.runType,
    distance_km: log.distanceKm,
    duration_sec: log.durationSec,
    pace_sec_km: log.paceSecKm,
    avg_hr: log.avgHr,
    max_hr: log.maxHr,
    cadence_spm: log.cadenceSpm,
    hr_drop_1min: log.hrDrop1Min,
    split_5k_sec: log.split5kSec,
    rpe: log.rpe,
    is_pr: log.isPr,
    notes: log.notes,
  });
}

export async function updateRunningLogCloudAction(
  id: string,
  patch: {
    date: string;
    runType: RunningLog["runType"];
    distanceKm: number;
    durationSec: number;
    paceSecKm: number;
    avgHr: number | null;
    cadenceSpm: number | null;
    hrDrop1Min: number | null;
    split5kSec: number | null;
    rpe: number | null;
    isPr: boolean;
    notes: string | null;
  },
): Promise<void> {
  if (!hasSupabaseEnv() || !isValidUuid(id)) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  await supabase
    .from("running_logs")
    .update({
      date: patch.date,
      run_type: patch.runType,
      distance_km: patch.distanceKm,
      duration_sec: patch.durationSec,
      pace_sec_km: patch.paceSecKm,
      avg_hr: patch.avgHr,
      cadence_spm: patch.cadenceSpm,
      hr_drop_1min: patch.hrDrop1Min,
      split_5k_sec: patch.split5kSec,
      rpe: patch.rpe,
      is_pr: patch.isPr,
      notes: patch.notes,
    })
    .eq("id", id)
    .eq("user_id", user.id);
}

export async function deleteRunningLogCloudAction(
  id: string,
  cleanupRunSessionsOnDate?: string,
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

export async function deleteAllStrengthForDateCloudAction(
  date: string,
): Promise<void> {
  if (!hasSupabaseEnv()) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  await Promise.all([
    supabase
      .from("workout_sets")
      .delete()
      .eq("user_id", user.id)
      .eq("date", date),
    supabase
      .from("workout_sessions")
      .delete()
      .eq("user_id", user.id)
      .eq("date", date)
      .eq("session_type", "strength"),
  ]);
}

export async function insertPersonalRecordsCloudAction(
  records: readonly PersonalRecord[],
): Promise<void> {
  if (!hasSupabaseEnv() || records.length === 0) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  await supabase.from("personal_records").insert(
    records.map((pr) => ({
      ...(isValidUuid(pr.id) ? { id: pr.id } : {}),
      user_id: user.id,
      metric: pr.metric,
      value_num: pr.valueNum,
      achieved_on: pr.achievedOn,
      context_note: pr.contextNote,
    })),
  );
}

export async function replacePersonalRecordMetricCloudAction(
  metric: PersonalRecord["metric"],
  record: PersonalRecord | null,
): Promise<void> {
  if (!hasSupabaseEnv()) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  await supabase
    .from("personal_records")
    .delete()
    .eq("user_id", user.id)
    .eq("metric", metric);

  if (record && record.valueNum > 0) {
    await supabase.from("personal_records").insert({
      ...(isValidUuid(record.id) ? { id: record.id } : {}),
      user_id: user.id,
      metric: record.metric,
      value_num: record.valueNum,
      achieved_on: record.achievedOn,
      context_note: record.contextNote,
    });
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
