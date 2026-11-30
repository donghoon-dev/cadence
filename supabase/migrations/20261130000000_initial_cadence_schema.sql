-- Cadence Phase 1 schema isolated inside dedicated `cadence` Postgres schema (ADR 0004).
-- Zero DDL or privilege mutations on `public.*` so sibling apps sharing this Supabase hub remain untouched.
-- Strictly pure workout & running records only (zero medical PII per ADR 0001).
-- After running this migration, ensure `cadence` is added under Project Settings -> Data API -> Exposed schemas.

create schema if not exists cadence;

revoke all on schema cadence from public, anon;
grant usage on schema cadence to authenticated;

create table if not exists cadence.program_states (
  user_id uuid primary key references auth.users(id) on delete cascade,
  run_cycle_week smallint not null default 1 check (run_cycle_week between 1 and 8),
  next_point_type text not null default 'interval' check (next_point_type in ('interval', 'tempo')),
  long_run_km numeric(4,1) not null default 12.0 check (long_run_km between 4 and 35),
  exercise_stages jsonb not null default '{}'::jsonb,
  upper_body_mode text not null default 'progressing' check (upper_body_mode in ('progressing', 'maintenance')),
  last_max_test_date date,
  updated_at timestamptz not null default now()
);

create table if not exists cadence.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  session_type text not null check (
    session_type in ('strength', 'point_run', 'long_run', 'easy_run', 'max_test', 'rest_override')
  ),
  status text not null check (
    status in ('planned', 'in_progress', 'completed', 'rest_override', 'skipped')
  ),
  notes text,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, date, session_type)
);

create index if not exists workout_sessions_user_date_idx
  on cadence.workout_sessions (user_id, date desc);

create table if not exists cadence.workout_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null references cadence.workout_sessions(id) on delete cascade,
  date date not null,
  exercise text not null check (
    exercise in ('pullup', 'pushup', 'split_squat', 'leg_raise', 'side_plank')
  ),
  variation text not null,
  set_no smallint not null check (set_no between 1 and 10),
  reps smallint check (reps is null or (reps between 0 and 200)),
  hold_sec smallint check (hold_sec is null or (hold_sec between 0 and 600)),
  added_kg numeric(5,2) check (added_kg is null or (added_kg between 0 and 100)),
  rpe numeric(3,1) check (rpe is null or (rpe between 1 and 10)),
  form_issue boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  unique (user_id, date, exercise, set_no)
);

create index if not exists workout_sets_user_date_idx
  on cadence.workout_sets (user_id, date desc);

create table if not exists cadence.running_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid references cadence.workout_sessions(id) on delete set null,
  date date not null,
  run_type text not null check (
    run_type in ('easy', 'long', 'interval', 'tempo', 'race_effort')
  ),
  distance_km numeric(5,2) not null check (distance_km > 0 and distance_km <= 100),
  duration_sec integer not null check (duration_sec > 0 and duration_sec <= 36000),
  pace_sec_km integer not null check (pace_sec_km > 0 and pace_sec_km <= 1800),
  avg_hr smallint check (avg_hr is null or (avg_hr between 40 and 230)),
  max_hr smallint check (max_hr is null or (max_hr between 40 and 240)),
  cadence_spm smallint check (cadence_spm is null or (cadence_spm between 100 and 250)),
  hr_drop_1min smallint check (hr_drop_1min is null or (hr_drop_1min between 0 and 120)),
  split_5k_sec integer check (split_5k_sec is null or (split_5k_sec between 600 and 7200)),
  rpe numeric(3,1) check (rpe is null or (rpe between 1 and 10)),
  is_pr boolean not null default false,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists running_logs_user_date_idx
  on cadence.running_logs (user_id, date desc);

create table if not exists cadence.personal_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  metric text not null check (
    metric in ('run_5k_sec', 'run_10k_sec', 'pullup_max_reps', 'pushup_max_reps')
  ),
  value_num numeric(8,2) not null check (value_num > 0),
  achieved_on date not null,
  context_note text,
  created_at timestamptz not null default now()
);

create index if not exists personal_records_user_metric_idx
  on cadence.personal_records (user_id, metric, achieved_on desc);

-- Enable & force RLS on every Cadence table
alter table cadence.program_states enable row level security;
alter table cadence.program_states force row level security;

alter table cadence.workout_sessions enable row level security;
alter table cadence.workout_sessions force row level security;

alter table cadence.workout_sets enable row level security;
alter table cadence.workout_sets force row level security;

alter table cadence.running_logs enable row level security;
alter table cadence.running_logs force row level security;

alter table cadence.personal_records enable row level security;
alter table cadence.personal_records force row level security;

-- Revoke broad default privileges strictly within schema `cadence` and grant CRUD only to authenticated
revoke all on all tables in schema cadence from public, anon, authenticated;
alter default privileges in schema cadence revoke all on tables from public, anon, authenticated;

grant select, insert, update, delete on table
  cadence.program_states,
  cadence.workout_sessions,
  cadence.workout_sets,
  cadence.running_logs,
  cadence.personal_records
to authenticated;

-- Owner-only RLS policies
drop policy if exists "program_states_owner_all" on cadence.program_states;
create policy "program_states_owner_all"
  on cadence.program_states
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "workout_sessions_owner_all" on cadence.workout_sessions;
create policy "workout_sessions_owner_all"
  on cadence.workout_sessions
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "workout_sets_owner_all" on cadence.workout_sets;
create policy "workout_sets_owner_all"
  on cadence.workout_sets
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "running_logs_owner_all" on cadence.running_logs;
create policy "running_logs_owner_all"
  on cadence.running_logs
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "personal_records_owner_all" on cadence.personal_records;
create policy "personal_records_owner_all"
  on cadence.personal_records
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Scoped self-service deletion: removes ONLY Cadence schema rows for auth.uid()
-- so sibling apps sharing auth.users on the hub are never affected (ADR 0004).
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

  delete from cadence.workout_sets where user_id = uid;
  delete from cadence.running_logs where user_id = uid;
  delete from cadence.workout_sessions where user_id = uid;
  delete from cadence.personal_records where user_id = uid;
  delete from cadence.program_states where user_id = uid;
end;
$$;

revoke all on function cadence.delete_my_cadence_data() from public, anon;
grant execute on function cadence.delete_my_cadence_data() to authenticated;
