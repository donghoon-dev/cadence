-- Cadence v0.2.0 personalization & onboarding schema update inside `cadence` (ADR 0005).
-- Strictly additive and backwards-compatible; zero mutations outside schema `cadence`.

alter table cadence.program_states
  add column if not exists preferences jsonb not null default '{}'::jsonb,
  add column if not exists onboarding_completed boolean not null default false;

-- Allow beginner base long-run distances down to 3.0km
alter table cadence.program_states
  drop constraint if exists program_states_long_run_km_check;

alter table cadence.program_states
  add constraint program_states_long_run_km_check
  check (long_run_km between 3 and 35);

-- Preserve already-bootstrapped accounts so existing users keep their baseline without forced re-onboarding
update cadence.program_states
  set onboarding_completed = true
  where onboarding_completed = false;
