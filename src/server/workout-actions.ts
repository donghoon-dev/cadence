"use server";

import {
  type ExerciseStagesMap,
  type PersonalRecord,
  type ProgramState,
  type RunningLog,
  type WorkoutSession,
  type WorkoutSet,
  createBaselinePersonalRecords,
  createBaselineRunningLogs,
  createInitialProgramState,
  exerciseStagesMapSchema,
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

  // 1. Check program_states; bootstrap baseline seed on first login if absent.
  const { data: existingState } = await supabase
    .from("program_states")
    .select("*")
    .eq("user_id", uid)
    .maybeSingle();

  if (!existingState) {
    const seedState = createInitialProgramState();
    await supabase.from("program_states").upsert({
      user_id: uid,
      run_cycle_week: seedState.runCycleWeek,
      next_point_type: seedState.nextPointType,
      long_run_km: seedState.longRunKm,
      exercise_stages: seedState.exerciseStages,
      upper_body_mode: seedState.upperBodyMode,
      last_max_test_date: seedState.lastMaxTestDate,
    });

    const { count: runCount } = await supabase
      .from("running_logs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", uid);

    if ((runCount ?? 0) === 0) {
      const seedRuns = createBaselineRunningLogs();
      await supabase.from("running_logs").insert(
        seedRuns.map((r) => ({
          user_id: uid,
          date: r.date,
          run_type: r.runType,
          distance_km: r.distanceKm,
          duration_sec: r.durationSec,
          pace_sec_km: r.paceSecKm,
          avg_hr: r.avgHr,
          max_hr: r.maxHr,
          cadence_spm: r.cadenceSpm,
          hr_drop_1min: r.hrDrop1Min,
          split_5k_sec: r.split5kSec,
          rpe: r.rpe,
          is_pr: r.isPr,
          notes: r.notes,
        })),
      );
    }

    const { count: prCount } = await supabase
      .from("personal_records")
      .select("id", { count: "exact", head: true })
      .eq("user_id", uid);

    if ((prCount ?? 0) === 0) {
      const seedPrs = createBaselinePersonalRecords();
      await supabase.from("personal_records").insert(
        seedPrs.map((pr) => ({
          user_id: uid,
          metric: pr.metric,
          value_num: pr.valueNum,
          achieved_on: pr.achievedOn,
          context_note: pr.contextNote,
        })),
      );
    }
  }

  const [stateRes, sessionsRes, setsRes, runsRes, prsRes] = await Promise.all([
    supabase.from("program_states").select("*").eq("user_id", uid).single(),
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

  const fallbackState = createInitialProgramState();
  const parsedStages = exerciseStagesMapSchema.safeParse(
    stateRes.data?.exercise_stages,
  );
  const exerciseStages: ExerciseStagesMap = parsedStages.success
    ? parsedStages.data
    : fallbackState.exerciseStages;

  const programState: ProgramState = stateRes.data
    ? {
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
      }
    : fallbackState;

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

  await supabase.from("program_states").upsert({
    user_id: user.id,
    run_cycle_week: state.runCycleWeek,
    next_point_type: state.nextPointType,
    long_run_km: state.longRunKm,
    exercise_stages: state.exerciseStages,
    upper_body_mode: state.upperBodyMode,
    last_max_test_date: state.lastMaxTestDate,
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

export async function insertRunningLogCloudAction(
  sessionType: "point_run" | "long_run" | "easy_run",
  log: Omit<RunningLog, "id" | "sessionId">,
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

export async function insertPersonalRecordsCloudAction(
  records: readonly Omit<PersonalRecord, "id">[],
): Promise<void> {
  if (!hasSupabaseEnv() || records.length === 0) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  await supabase.from("personal_records").insert(
    records.map((pr) => ({
      user_id: user.id,
      metric: pr.metric,
      value_num: pr.valueNum,
      achieved_on: pr.achievedOn,
      context_note: pr.contextNote,
    })),
  );
}

export async function deleteMyAccountCloudAction(): Promise<{ ok: boolean; error?: string }> {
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
