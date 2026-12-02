-- Cadence v0.4.1: Allow logging runs without a recorded duration (optional time for retroactive logs).
-- Strictly scoped inside schema `cadence`; `public.*` remains untouched (ADR 0004).

alter table cadence.running_logs
  drop constraint if exists running_logs_duration_sec_check,
  drop constraint if exists running_logs_pace_sec_km_check;

alter table cadence.running_logs
  add constraint running_logs_duration_sec_check
    check (duration_sec >= 0 and duration_sec <= 36000),
  add constraint running_logs_pace_sec_km_check
    check (pace_sec_km >= 0 and pace_sec_km <= 3600);
