# Changelog

All notable changes to **Cadence** are documented here.

## [0.4.1] — 2026-12-02

### Changed
- **Set Draft Composer (`세트 기록`)**: Quick-add chips (`+5`, `+10`, `+20`, `+50` / pullup `+1`, `+3`, `+5`, `+10`) now accumulate into a draft counter (`+20` × 2 → `40`) before committing 1 set on `기록`, paired with `−/+` steppers, direct numeric typing, and a 1-tap repeat shortcut for the previous set.
- **Total-Only & Retroactive Logging (`총합 기록`)**: Added a dedicated total-only mode (`entryKind: "total"`, stored in `cadence.workout_sets.variation = 'total'`) so users can enter or edit a day's total reps without artificial sets or skewing single-set PRs, plus a native date picker on the date header and `?activity=` deep links from `/history`.
- **Optional Time Everywhere**: Running logs now allow distance-only entries without duration (`durationSec = 0`, `paceSecKm = null`, backed by `supabase/migrations/20261202010000_optional_run_duration.sql`), and strength manual time entry includes `+5/+10/+15/+30분` quick buttons.

## [0.4.0] — 2026-12-02

### Changed
- **4-Exercise Cumulative Tracker Pivot ([ADR 0007](docs/adr/0007-four-exercise-cumulative-tracker-pivot.md))**: Replaced prescribed weekday schedules, onboarding wizards, 8-week running cycles, and variation ladders with a zero-setup 2-tab (`오늘` / `기록`) cumulative tracker focused on four daily staples: **`팔굽혀펴기` (`pushup`), `스쿼트` (`squat`), `풀업` (`pullup`), and `달리기` (`run`)**.
- **One-Tap Rep Accumulation & Optional Timers**: Added tailored quick-add rep buttons (`+3`..`+30` + custom input), inline set chip editing/undo, optional per-exercise workout stopwatch (with Screen Wake Lock + manual `분:초` entry persisted to `cadence.exercise_durations`), and optional auto/manual rest countdowns.
- **Immediate Previous-Session & Weekly Deltas**: Automatically computes count/distance/duration/pace deltas against the previous active day for that exercise, weekly cumulative comparisons (`이번 주` vs `지난주`), 10-session trend bar charts, and derived personal bests.

## [0.3.0] — 2026-12-01

### Added
- **Full Record Edit & Delete**: Inline edit and clear controls across records, running logs, and strength sets, plus tappable monthly calendar date inspection (`열기 · 수정`).
- **Offline App Shell (`sw.js` + `offline.html`)**: Navigation fallback and static asset caching for instant startup in low-signal environments without touching OAuth or Server Action routes.
- **In-App Release Notes (`/changelog`)**: Version history accessible from the `기록` tab.

### Changed
- **Low-Burden Progressive-Disclosure UI**: Reduced copy density across screens and collapsed secondary sections on demand.

## [0.2.0] — 2026-12-01

### Added
- **1-Minute First-Run Setup & Personalization ([ADR 0005](docs/adr/0005-customizable-schedule-goals-and-onboarding.md))**: Custom weekly schedules, weekday swaps, beginner assisted variations, and dynamic goal-derived running pace zones.

## [0.1.1] — 2026-11-30

### Fixed
- **Post-Login Redirect Allowlist**: Hardened `safeNext` and auth proxy to fall back to `/today` when an unknown path was present prior to Google sign-in, and added a Korean 404 screen.

## [0.1.0] — 2026-11-30

### Added
- **Initial MVP Launch**: Mobile PWA, rest timer with Screen Wake Lock, isolated `cadence` Postgres schema with owner-only RLS on Supabase Seoul, CSV/Markdown export, and Vercel `icn1` deployment.
