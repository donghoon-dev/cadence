# Changelog

All notable changes to **Cadence** are documented here.

## [0.7.0] — 2026-12-10

### Added
- **Set-Linked Stopwatch & Automatic Duration Summation (`elapsedSec` / `workout_sets.hold_sec`)**: Timing an individual set now attaches the measured seconds directly to that set row on commit, automatically stops/resets the stopwatch for the next set, and sums measured set times into daily, weekly, series, and export durations without requiring any database schema migration.
- **Graphic Results & Growth Studio (`/history`)**: Added horizontal `이번 주 vs 지난주` comparison tracks with dashed last-week baseline markers, an interactive 4-week (`28-day`) consistency rhythm heatmap, a dashed personal-average line on the 10-session trend chart, and per-date proportional segmented set strata bars.

### Changed
- **Spatial 2×2 Bento Home → Full-Screen Focus Poster (`/today`)**: Replaced the permanent bottom button grid and top tab bar with an edge-to-edge 2×2 living Bento Home (showing all 4 staples, mini previous-day threshold bars, and 1-tap `+N` adaptive badges) that zooms into a clutter-free full-screen Focus Poster with a 1-tap adaptive repeat pill and a Toss-style pure 3×4 numeric keypad sheet + personal recent chips.

## [0.6.0] — 2026-12-08

### Added
- **Per-Set & Per-Run Recorded Timestamps (`HH:mm`)**: Preserved `created_at` (`createdAt`) across local store mutations, Supabase inserts/upserts, and cloud hydration, displaying aligned 24-hour clock times beside each set and run in the Stopwatch Lap list.

### Changed
- **Decluttered Unified Composer Dock (`/today`)**: Consolidated 7+ shadowed/ringed bottom controls into a single sculptural composer dock (`rounded-[24px]`) with flat tonal quick-add keys, promoted 1-tap repeat (`+{last} 기록`) directly into the primary accent CTA (removing the extra `+N 바로` pill), removed duplicate hero/stopwatch pills, and flattened the bottom utility strip into 3 quiet borderless text links.
- **Stronger Visual Hierarchy & Accent Contrast (`globals.css`, `/today`, `/history`)**: Upgraded light/dark accent contrast (`#156346` / `#4ec492`), strengthened hero numerals (`72–80px` semibold with dim zero-state and single-line typographic delta), replaced 6 repetitive `열기` pills on `/history` with full-row chevron links, boosted bar-chart contrast, and fixed the dark rest-timer completion indicator.

## [0.5.2] — 2026-12-08

### Fixed
- **Zero-Loss Pending Sync Queue & Safe Cloud Merge (`src/lib/sync-queue.ts`, `src/lib/workout-store.ts`)**: Persisted every local strength/duration/running mutation in a coalescing revisioned queue (`cadence:pending-sync:v1`). Re-authenticating or reconnecting now flushes pending local edits to Supabase first and always overlays remaining unsynced ops on top of cloud snapshots so cloud hydration can never overwrite unsynced local records.
- **Serialized Cloud Writes & Explicit Auth/DB Error Handling (`src/server/workout-actions.ts`, `src/lib/supabase/proxy.ts`)**: Serialized all cloud Server Actions through a single promise chain to eliminate concurrent Supabase refresh-token rotation races and interleaved set mutations, excluded `Next-Action` / non-GET requests from 307 redirects in `proxy.ts`, added idempotent running-log upserts, and checked all auth/DB errors instead of silently returning `void`.
- **Foreground Session Refresh & Visible Sync Banner (`src/components/cloud-sync-bridge.tsx`, `src/components/history/history-view.tsx`)**: Added `visibilitychange` and `online` sync triggers for backgrounded mobile PWAs, a top floating status banner whenever re-login or retry sync is required, and a pre-signout pending-sync guard in `/history`.

## [0.5.1] — 2026-12-03

### Changed
- **Apple-Grade Hero & Stopwatch Lap List (`/today`)**: Enlarged the primary hero numeral (`76–84px` light tabular typography with vertical centering when empty and a subtle spring pop animation on update) and replaced circular set chips with a scrollable iOS Stopwatch-style lap list (newest set at the top, running cumulative totals, subtle best-lap highlight, fade-out scroll mask, and tap-to-edit inline rows).
- **Tactile Micro-Interactions & Floating Rest Capsule**: Added a sliding iOS-style segmented control indicator on `/today` and `/history`, hairline dividers with soft surface elevation, spring press physics (`pressable`), subtle haptic taps, and moved `RestTimerBar` to a top floating capsule so it never blocks the thumb keypad.

## [0.5.0] — 2026-12-03

### Changed
- **Focus Canvas Minimalist UI (`/today`)**: Replaced the duplicate 2×2 exercise tile grid and nested cards with a single-screen Focus Canvas: compact date header (collapsible 7-day strip + date jumper), 4-activity pill switcher with active dots, calm open-whitespace hero counter + delta, inline editable set chips, and bottom thumb-zone composer (`+5/+10/+20/+50` or `+1/+3/+5/+10` + `세트 입력` / `총합 입력` toggle).
- **Workout Stopwatch vs. Rest Countdown Split**: Clearly separated count-up workout `스톱워치` (live running pill under hero count, auto-checkpoint on set/total save so elapsed time persists without stopping, plus `+5/+10/+15/+30분` and `분:초` manual backfill) from count-down `휴식 타이머` (`1:00` / `1:30` / `2:00` + `세트 후 자동` toggle). Running follows the same clean layout with collapsible `+ 시간 · 스톱워치` and `+ 메모` drawers.
- **Calm Editorial `/history`**: Flattened nested card boxes into clean hairline-divided weekly summary, 4-activity pill trend chart, and collapsible `월간 달력` and `데이터 내보내기 · 계정` accordions with zero data or schema changes.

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
