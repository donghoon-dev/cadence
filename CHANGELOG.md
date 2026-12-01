# Changelog

All notable changes to **Cadence** are documented here.

## [0.3.0] — 2026-12-01

### Added
- **Full Record Edit & Delete**: Inline edit and clear controls for all 4 Personal Records (`10km`, `5km`, `pull-up max`, `push-up max`), inline edit/delete for saved running logs, per-set rep/hold adjustment across all strength sets, strength session reset, tappable monthly calendar date inspection (`열기 · 수정`), and re-openable onboarding setup.
- **Offline App Shell (`sw.js` + `offline.html`)**: Navigation fallback and static asset caching for instant startup in low-signal environments without touching OAuth or Server Action routes.
- **In-App Release Notes (`/changelog`)**: Version history accessible from the `기록` tab.

### Changed
- **Low-Burden Progressive-Disclosure UI**: Reduced copy density across `오늘`, `단계`, `기록`, and `맞춤 설정`; moved posture tips, optional running telemetry fields, 5-exercise variation ladders, and the 8-week running schedule into on-demand expandable sections.
- **Manual Long-Run Overrides on All Weeks**: Explicit `longRunKm` adjustments now apply on Recovery (Week 4) and Test (Week 8) weeks as well.

## [0.2.0] — 2026-12-01

### Added
- **1-Minute First-Run Setup & Personalization ([ADR 0005](docs/adr/0005-customizable-schedule-goals-and-onboarding.md))**: Custom weekly schedules, weekday swaps, single-day slot overrides, beginner assisted variations (`negative`, `band_assisted`, `incline`, `knee`, `assisted_split_squat`, `knee_side_plank_20s`), per-exercise ON/OFF & set/rep/hold/rest steppers, and dynamic goal-derived running pace zones.

### Changed
- **Korean Copy Polish**: Unified running terminology (`러닝`) and replaced English fitness jargon (`2RIR`, `스트릭트`, `이센트릭`) with plain Korean guidance.

## [0.1.1] — 2026-11-30

### Fixed
- **Post-Login Redirect Allowlist**: Hardened `safeNext` and auth proxy to fall back to `/today` when an unknown path was present prior to Google sign-in, and added a Korean 404 screen.

## [0.1.0] — 2026-11-30

### Added
- **Initial MVP Launch**: Pure TypeScript progression engine, 3-tab mobile PWA (`오늘` / `단계` / `기록`), automatic rest & side-plank timers with Screen Wake Lock, isolated `cadence` Postgres schema with owner-only RLS on Supabase Seoul, CSV/Markdown export, and Vercel `icn1` deployment.
