-- Cadence v0.4.0 simple 4-exercise cumulative tracker schema update inside `cadence` (ADR 0007).
-- Supports pushup, squat, pullup, and running daily accumulation + per-exercise daily workout durations.
-- Strictly scoped inside schema `cadence`; `public.*` remains untouched (ADR 0004).

-- 1. Migrate any legacy `split_squat` set logs into unified `squat`
update cadence.workout_sets
  set exercise = 'squat'
  where exercise = 'split_squat';

-- 2. Relax `workout_sets` constraints so users can tap quick-add sets dozens of times per day
alter table cadence.workout_sets
  drop constraint if exists workout_sets_exercise_check,
  drop constraint if exists workout_sets_set_no_check,
  drop constraint if exists workout_sets_reps_check,
  drop constraint if exists workout_sets_hold_sec_check;

alter table cadence.workout_sets
  add constraint workout_sets_exercise_check
    check (exercise in ('pushup', 'squat', 'pullup', 'split_squat', 'leg_raise', 'side_plank')),
  add constraint workout_sets_set_no_check
    check (set_no between 1 and 500),
  add constraint workout_sets_reps_check
    check (reps is null or (reps between 0 and 5000)),
  add constraint workout_sets_hold_sec_check
    check (hold_sec is null or (hold_sec between 0 and 86400));

-- 3. Allow leisurely walk/jog paces up to 60:00/km on `running_logs`
alter table cadence.running_logs
  drop constraint if exists running_logs_pace_sec_km_check;

alter table cadence.running_logs
  add constraint running_logs_pace_sec_km_check
    check (pace_sec_km > 0 and pace_sec_km <= 3600);

-- 4. Dedicated daily workout duration table for strength exercises (`pushup`, `squat`, `pullup`)
create table if not exists cadence.exercise_durations (
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  exercise text not null check (exercise in ('pushup', 'squat', 'pullup')),
  duration_sec integer not null check (duration_sec between 0 and 86400),
  updated_at timestamptz not null default now(),
  primary key (user_id, date, exercise)
);

create index if not exists exercise_durations_user_date_idx
  on cadence.exercise_durations (user_id, date desc);

alter table cadence.exercise_durations enable row level security;
alter table cadence.exercise_durations force row level security;

revoke all on table cadence.exercise_durations from public, anon, authenticated;
grant select, insert, update, delete on table cadence.exercise_durations to authenticated;

drop policy if exists "exercise_durations_owner_all" on cadence.exercise_durations;
create policy "exercise_durations_owner_all"
  on cadence.exercise_durations
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 5. Include `exercise_durations` in scoped self-service account data deletion
create or replace function cadence.delete_my_cadence_data()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  delete from cadence.exercise_durations where user_id = uid;
  delete from cadence.workout_sets where user_id = uid;
  delete from cadence.running_logs where user_id = uid;
  delete from cadence.workout_sessions where user_id = uid;
  delete from cadence.personal_records where user_id = uid;
  delete from cadence.program_states where user_id = uid;
end;
$$;

revoke all on function cadence.delete_my_cadence_data() from public, anon;
grant execute on function cadence.delete_my_cadence_data() to authenticated;
