# Current Status & Next Steps

- **Last Updated**: 2026-12-01
- **Current Version**: **`v0.2.0` (Personalization, Beginner Ladders, Schedule Swaps & 1-Min Onboarding)**
- **Production URL**: **https://cadence-coral-eta.vercel.app** (`main` push → Vercel `icn1` Seoul auto-deploy)
- **Repository**: **https://github.com/donghoon-dev/cadence**
- **Current Phase**: **`v0.2.0` Ready / Deployed** — Pure domain engine + full user personalization ([ADR 0005](adr/0005-customizable-schedule-goals-and-onboarding.md)), 1-minute first-login onboarding, beginner variation ladders, dynamic goal-based running pace zones, customizable weekly schedules + on-the-fly daily overrides & weekday swaps, per-exercise ON/OFF & set/rep/hold/rest controls, and isolated `cadence` Postgres schema ([ADR 0004](adr/0004-shared-supabase-schema-isolation.md)).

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
- [x] **Step 2 — Next.js 16 Mobile PWA Shell & Interactive `Today` View**: PWA `manifest.ts` + icon generator, safe-area 3-tab bottom nav (`오늘` / `단계` / `기록`), Screen Wake Lock hook, tactile set pills, floating rest timer, embedded side-plank hold timer, 2-RIR final-set `±` stepper, running completion sheet, and `오늘 쉬어가기` toggle.
- [x] **Step 3 — Shared Supabase `cadence` Schema, Google OAuth & Vercel `icn1` Launch**: Isolated all tables, grants, RLS policies, and `cadence.delete_my_cadence_data()` inside dedicated schema `cadence` on the Seoul Supabase hub ([ADR 0004](adr/0004-shared-supabase-schema-isolation.md)) and launched `https://cadence-coral-eta.vercel.app`.
- [x] **Step 4 — `Program` Ladder View, `History` Streak/PR View & CSV/Markdown Export**: Built `/program` and `/history` with monthly dot calendar, PR board, `+10%` weekly distance guide, CSV/Markdown export, and two-step data deletion.
- [x] **`v0.1.1` — Post-Login Redirect Allowlist & Korean 404 Page**: Added `isKnownAppPath` allowlist in `src/lib/safe-next.ts` & `src/lib/supabase/proxy.ts` and `src/app/not-found.tsx`.

### `v0.2.0` — Full Routine, Goal & Schedule Personalization (2026-12-01)
- [x] **ADR 0005 & Supabase Schema Update**: Recorded [ADR 0005](adr/0005-customizable-schedule-goals-and-onboarding.md) and applied `supabase/migrations/20261201000000_personalization_preferences.sql` (`preferences` JSONB + `onboarding_completed` boolean on `cadence.program_states`, backfilling `true` for existing accounts so active users keep their baseline untouched).
- [x] **First-Login 1-Minute Onboarding (`OnboardingCard`)**: Removed hardcoded creator PR/running auto-seed for new users; added 1-minute setup for weekly schedule, current max reps & goals, active exercises, and 5km/10km goals + starting long-run distance.
- [x] **Beginner Entry Variations & Per-Exercise Controls**: Added `negative`, `band_assisted`, and `standard_low` pull-ups; `incline`, `knee`, and `standard_low` push-ups; `assisted_split_squat`; and `knee_side_plank_20s` (excluding assisted variations from strict max PRs), plus per-exercise ON/OFF and set/rep/hold/rest steppers in `/program`.
- [x] **Dynamic Running Pace Zones & Two-Layer Schedule Swaps**: Derived Interval, Tempo, and Easy pace zones + scaled 8-week long-run distances from user goals; added recurring weekly schedule presets/editor in `/program` and one-tap daily slot override + same-week day swap (`일정 변경`) in `/today` (`23/23` unit tests passing).

---

## 2. Prioritized Next Steps (Phase 2 — Enhancements)

1. **Offline Navigation Service Worker (`public/sw.js` + `offline.html`)**: Cache app shell for instant elevator/outdoor pull-up bar startup when signal drops.
2. **Morning Web Push Schedule (`push_subscriptions` + Vercel Daily Cron)**: Decide default notification hour (`docs/README.md` Open Decision #5, e.g., `08:00 KST`) and send calm daily routine summary notifications on training days.
3. **In-App Release Notes (`/changelog`) & Fine-Tuning from Daily Use**: Polish set-edit ergonomics or timer haptics/audio after real-world workouts.
