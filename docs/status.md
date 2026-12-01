# Current Status & Next Steps

- **Last Updated**: 2026-12-01
- **Current Version**: **`v0.3.0` (Calm Progressive-Disclosure UI, Full Record Edit/Delete, Offline Shell & Changelog)**
- **Production URL**: **https://cadence-coral-eta.vercel.app** (`main` push → Vercel `icn1` Seoul auto-deploy)
- **Repository**: **https://github.com/donghoon-dev/cadence**
- **Current Phase**: **`v0.3.0` Deployed (All Phase 1 & Phase 2 Roadmap Items Complete)** — Full user personalization ([ADR 0005](adr/0005-customizable-schedule-goals-and-onboarding.md)), low-burden progressive-disclosure mobile UI, complete edit/delete across PRs, running logs, and strength sets, offline app-shell Service Worker (`public/sw.js` + `public/offline.html`), in-app `/changelog`, pull-only zero-notification architecture ([ADR 0006](adr/0006-pull-only-calm-ux-without-push-notifications.md)), and isolated `cadence` Postgres schema ([ADR 0004](adr/0004-shared-supabase-schema-isolation.md)).

---

## 1. Completed

### Phase 0 — Product & Architecture Foundation (2026-11-30)
- [x] Project naming finalized as **`Cadence`** (`cadence`) ([naming.md](product/naming.md)).
- [x] Scope & privacy split locked: `cadence` tracks pure workouts & running only; medical/checkup/InBody records stay local in `../health` ([ADR 0001](adr/0001-pure-workout-scope-and-privacy-split.md)).
- [x] Progression mechanics locked: minimal exercise list, variation difficulty ladders, 2-RIR final sets, upper-body maintenance mode, 8-week running cadence ([program-spec.md](product/program-spec.md), [ADR 0002](adr/0002-difficulty-first-progression-engine.md)).
- [x] Tech stack aligned with workspace conventions (`staple`): Next.js 16 + React 19 + Tailwind v4 + Supabase Google OAuth & owner-only RLS + Vercel `icn1` ([ADR 0003](adr/0003-nextjs-pwa-supabase-vercel-stack.md)).
- [x] Cross-agent documentation suite (`AGENTS.md`, `CLAUDE.md`, `docs/`) initialized.

### Phase 1 — MVP Implementation & Cloud Launch (`v0.1.0`–`v0.1.1`, 2026-11-30)
- [x] **Step 1 — Pure Domain Engine (`src/domain/`) + Vitest Suite**: Variation ladders, 8-week alternating interval/tempo running cycle, timezone-safe weekday schedule resolver, 2-RIR promotion / form-issue & 2-session-fail demotion / upper-body maintenance rules, PR detection, and CSV/Markdown export formatters.
- [x] **Step 2 — Next.js 16 Mobile PWA Shell & Interactive `Today` View**: PWA `manifest.ts` + icon generator, safe-area 3-tab bottom nav (`오늘` / `단계` / `기록`), Screen Wake Lock hook, tactile set pills, floating rest timer, embedded side-plank hold timer, running completion sheet, and `오늘 쉬어가기` toggle.
- [x] **Step 3 — Shared Supabase `cadence` Schema, Google OAuth & Vercel `icn1` Launch**: Isolated all tables, grants, RLS policies, and `cadence.delete_my_cadence_data()` inside dedicated schema `cadence` on the Seoul Supabase hub ([ADR 0004](adr/0004-shared-supabase-schema-isolation.md)) and launched `https://cadence-coral-eta.vercel.app`.
- [x] **Step 4 — `Program` Ladder View, `History` Streak/PR View & CSV/Markdown Export**: Built `/program` and `/history` with monthly dot calendar, PR board, `+10%` weekly distance guide, CSV/Markdown export, and two-step data deletion.
- [x] **`v0.1.1` — Post-Login Redirect Allowlist & Korean 404 Page**: Added `isKnownAppPath` allowlist in `src/lib/safe-next.ts` & `src/lib/supabase/proxy.ts` and `src/app/not-found.tsx`.

### `v0.2.0` — Full Routine, Goal & Schedule Personalization (2026-12-01)
- [x] **ADR 0005 & Supabase Schema Update**: Recorded [ADR 0005](adr/0005-customizable-schedule-goals-and-onboarding.md) and applied `supabase/migrations/20261201000000_personalization_preferences.sql` (`preferences` JSONB + `onboarding_completed` boolean on `cadence.program_states`).
- [x] **First-Login 1-Minute Onboarding (`OnboardingCard`)**: Removed hardcoded creator PR/running auto-seed for new users; added 1-minute setup for weekly schedule, current max reps & goals, active exercises, and 5km/10km goals + starting long-run distance.
- [x] **Beginner Entry Variations & Per-Exercise Controls**: Added `negative`, `band_assisted`, `standard_low` pull-ups; `incline`, `knee`, `standard_low` push-ups; `assisted_split_squat`; and `knee_side_plank_20s`, plus per-exercise ON/OFF and set/rep/hold/rest steppers.
- [x] **Dynamic Running Pace Zones & Two-Layer Schedule Swaps**: Derived Interval, Tempo, and Easy pace zones + scaled 8-week long-run distances from user goals; added recurring weekly schedule presets/editor and daily slot overrides + weekday swaps.

### `v0.3.0` — Calm Progressive-Disclosure UI, Full Record Editing, Offline Shell & Changelog (2026-12-01)
- [x] **Full Record Edit & Delete**: Added `replacePersonalRecordForMetric` + `saveManualPersonalRecord` (edit, lower, or clear any of the 4 PR metrics), `updateRunningLogEntry` & `deleteRunningLogEntry` (with RFC 4122 client UUID parity so newly logged runs edit/delete immediately), per-set rep/hold adjustment across all checked strength sets, `resetStrengthSessionForDate`, tappable `/history` calendar date inspection (`열기 · 수정` → `/today?date=...`), Week 4/8 manual `longRunKm` override support, and re-openable onboarding wizard.
- [x] **Low-Burden Progressive-Disclosure UI**: Stripped verbose copy across `/today`, `/program`, `/history`, `RunLogSheet`, and `OnboardingCard`; tucked exercise cues/safety notes behind `자세 팁`, collapsed optional running telemetry behind `선택 항목`, turned the 5 exercise ladders and 8-week running schedule into compact accordions, and replaced blind 5-click weekday cycling with a direct 1-tap day slot picker.
- [x] **Offline Navigation Service Worker (`public/sw.js` + `public/offline.html`)**: Added safe app-shell caching and Korean offline fallback strictly bypassing `/auth/*`, `/sign-in`, `/api/*`, RSC flight requests, and Server Actions.
- [x] **In-App Release Notes (`/changelog` + `CHANGELOG.md`)**: Added structured version history linked from `/history` (`24/24` unit tests passing).
- [x] **ADR 0006 (Pull-Only Calm UX — No Push Notifications)**: Closed Open Decision #5 by intentionally excluding scheduled Web Push notifications to prevent notification fatigue and keep Vercel free of `service_role` / VAPID secret keys ([ADR 0006](adr/0006-pull-only-calm-ux-without-push-notifications.md)).

---

## 2. Prioritized Next Steps (Iterative Real-World Use)

1. **Real-World Workout Dogfooding**: Fine-tune set-adjustment ergonomics, rest/hold timer cues, or variation progression thresholds based on hands-on training feedback.
