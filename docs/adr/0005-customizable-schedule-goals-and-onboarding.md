# 0005. Customizable Weekly Schedule, Goals, Beginner Ladders & First-Login Onboarding

- **Date**: 2026-12-01
- **Category**: Product & Domain Architecture
- **Status**: Superseded by [0007](0007-four-exercise-cumulative-tracker-pivot.md)

## Context

Phase 1 (`v0.1.0`–`v0.1.1`) shipped with the creator's personal routine hardcoded in four places:
1. First-login cloud bootstrap automatically seeded the creator's `10km 49:32`, `5km 23:26`, `pullup 14`, and `pushup 20` PRs for any signing-in account.
2. Weekly schedule was fixed to `Mon/Thu` strength, `Tue` point run, `Sat` long run, and `Wed/Fri/Sun` rest, with only a Tuesday→Wednesday Heavy-Legs shift and `rest_override` available on `/today`.
3. Upper-body targets (`18` / `35`), running targets (`10km 47:59`, `5km 22:59`), training pace zones (`@4'35"`, `@4'55"`, `5'45"~6'15"`), and starting long run (`12km`) were static constants.
4. Exercise ladders began at intermediate bodyweight capacity (e.g., strict pull-ups `3×8` and standard push-ups `3×12`), with no toggle to disable exercises or customize sets, reps, hold duration, or rest timers.

Both for the creator's own changing weekly schedules and evolving targets, and for any user signing into the public multi-tenant PWA, routines, schedules, and goals needed user-level personalization without turning Cadence into a bloated 500-machine gym logger.

## Options Considered

1. **Full Open-Ended Custom Exercise Builder**: Allow arbitrary user-created exercises, machines, and splits. Rejected because it dilutes Cadence's core value proposition (minimalist bodyweight + core difficulty ladders paired with structured running cadence).
2. **Creator-Only Schedule/Goal Tweaks**: Keep intermediate-only ladders and hardcoded defaults while exposing only weekday/goal settings. Rejected because new users still hit intermediate starting stages (`3×8` pull-ups) and lack clean onboarding.
3. **Curated Minimal Philosophy + Full Personalization & 1-Minute Onboarding**:
   - Keep the curated 5-exercise bodyweight/core + running structure while adding accessible beginner entry variations (`negative`, `band_assisted`, `standard_low` pull-ups; `incline`, `knee`, `standard_low` push-ups; `assisted_split_squat`; `knee_side_plank_20s`) and per-exercise `enabled`, `setsOverride`, `repsOverride`, `holdSecOverride`, and `restSecOverride`.
   - Store `ProgramPreferences` (`weeklySchedule`, `dateOverrides` for single-day changes and weekday swaps, and `goals`) in `cadence.program_states.preferences` JSONB.
   - Derive Interval, Tempo, and Easy pace zones plus 8-week long-run progressions dynamically from user 5km/10km goals and `baseLongRunKm`.
   - Remove hardcoded creator PR/running seeds for new users in favor of a 1-minute first-login Onboarding flow (`onboarding_completed` flag, backfilled `true` for existing accounts).

## Decision

Adopt **Option 3**:
- **Additive Schema Migration (`20261201000000_personalization_preferences.sql`)**: Added `preferences jsonb not null default '{}'::jsonb` and `onboarding_completed boolean not null default false` to `cadence.program_states`, lowered the `long_run_km` check floor to `3km`, and backfilled `onboarding_completed = true` for existing rows so already-active accounts retain their data seamlessly.
- **Beginner Ladders & PR Guardrails**: Added assisted/eccentric entry stages to `EXERCISE_CATALOG` while preserving existing variation keys for backwards compatibility; marked assisted stages with `isAssistedBeginnerStage: true` so strict `pullup_max_reps` and `pushup_max_reps` PR detection ignores assisted reps.
- **Dynamic Running Prescriptions**: `derivePaceZones` and `resolveCycleWeekPlan` compute personalized Interval, Tempo, Easy, and Week 8 negative-split paces plus scaled 8-week long-run distances (`baseLongRunKm`), producing identical numbers to the original spec when given the creator's goals (`47:59` / `22:59` / `12km`).
- **Two-Layer Schedule Control**: Recurring weekday slots (`weeklySchedule`) are editable in Onboarding and `/program`, while `/today` exposes a one-tap `일정 변경` drawer for single-date overrides and same-week day swaps (`swapDateSlots`).

## Consequences

- New users never receive another person's workout history or PRs; a 0-pull-up beginner and a sub-48 10km runner both get calibrated starting stages and training paces within 1 minute.
- Daily real-life schedule changes (e.g., swapping Thursday strength with Friday rest, or switching today to an easy jog) take two taps on `/today` and sync across devices via `cadence.program_states.preferences`.
