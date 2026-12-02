# 0007. Pivot to Zero-Setup Four-Exercise Cumulative Tracker

- **Date**: 2026-12-02
- **Category**: Product & Domain Architecture
- **Status**: Accepted (Supersedes [0002](0002-difficulty-first-progression-engine.md) and [0005](0005-customizable-schedule-goals-and-onboarding.md))

## Context

Through `v0.1.0`–`v0.3.0`, Cadence modeled a prescribed weekly training program: weekday routine slots (`strength`, `point_run`, `long_run`, `easy_run`, `rest`), a first-login onboarding wizard, 5 bodyweight/core variation ladders with 2-RIR promotion rules, upper-body maintenance mode, and an 8-week alternating interval/tempo running cycle.

Even after progressive-disclosure UI simplifications in `v0.3.0`, a prescribed program mismatched the creator's actual daily training habit:
1. Rather than following a pre-assigned weekday syllabus, the creator naturally picks **one (or occasionally two) of four core staples each day — `팔굽혀펴기` (`pushup`), `스쿼트` (`squat`), `풀업` (`pullup`), or `달리기` (`run`)** — and performs sets on the spot.
2. What matters immediately after moving is **how much accumulated today (reps/distance + elapsed time)** and **whether it went up or down compared with the previous session and previous week**, not managing variation stages, 8-week mesocycles, or schedule swaps.

## Options Considered

1. **Fixed 4-Exercise Cumulative Tracker (`오늘` / `기록` 2-Tab Pivot)** *(Selected)*:
   - Remove onboarding, weekday schedules, `/program` variation ladders, and 8-week running cycles (`redirect("/today")` on `/program`).
   - Present a 2×2 selector for `팔굽혀펴기`, `스쿼트`, `풀업`, and `달리기` on `/today` with 1-tap quick-add rep buttons (`+3`..`+30` + custom input), optional workout stopwatch (with Screen Wake Lock) + manual `분:초` input, optional rest countdown, and clean distance + time running entry.
   - Derive daily deltas against the **most recent prior active day for that movement** (avoiding misleading `+N from 0` comparisons when rotating movements across days), plus weekly (`이번 주` vs `지난주`) cumulative comparisons and 10-session trend bars on `/history`.
2. **4 Default Exercises + Custom User-Created Exercise List**:
   - Adds list management UI, custom units, and ordering state before validating whether anything beyond the 4 staples is needed.
3. **Dual-Mode Toggle (Program Ladder Mode + Simple Tracker Mode)**:
   - Doubles domain/store surface area and keeps cognitive overhead in settings and navigation.

## Decision

Adopt **Option 1**: pivot Cadence in `v0.4.0` to a zero-setup 2-tab (`오늘` / `기록`) cumulative tracker dedicated to `팔굽혀펴기`, `스쿼트`, `풀업`, and `달리기`.

Database changes inside isolated schema `cadence` (`supabase/migrations/20261202000000_simple_tracker_schema.sql`):
- Normalize legacy `split_squat` rows in `cadence.workout_sets` to `squat` and relax `workout_sets` constraints (`set_no` up to `500`, `reps` up to `5000`, `hold_sec` up to `86400`) so grease-the-groove multi-set days never hit arbitrary limits.
- Add `cadence.exercise_durations (user_id, date, exercise, duration_sec)` with forced owner-only RLS and include it in `cadence.delete_my_cadence_data()`.

## Consequences

- **Zero setup friction**: New and returning users land directly on `/today` and can log sets or runs in one tap without completing onboarding or configuring schedules.
- **Zero stale PR state**: Daily totals, previous-session deltas, weekly comparisons, and all-time bests (`하루 최다`, `단일 세트 최고`, `최장 일일 거리`, `최고 페이스`) derive deterministically from `workout_sets`, `exercise_durations`, and `running_logs`, so editing or deleting any entry updates every metric immediately.
- **Much leaner codebase**: Eliminates ~65KB of ladder/schedule/onboarding domain & UI code while preserving Google OAuth, isolated `cadence` RLS, Screen Wake Lock timers, offline app shell, CSV/Markdown export, and instant self-service data deletion.
