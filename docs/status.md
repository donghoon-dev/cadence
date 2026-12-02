# Current Status & Next Steps

- **Last Updated**: 2026-12-02
- **Current Version**: **`v0.4.0` (Zero-Setup 4-Exercise Cumulative Tracker)**
- **Production URL**: **https://cadence-coral-eta.vercel.app** (`main` push → Vercel `icn1` Seoul auto-deploy)
- **Repository**: **https://github.com/donghoon-dev/cadence**
- **Current Phase**: **`v0.4.0` Ready / Deployed** — Pivoted from a prescribed weekday schedule & variation-ladder engine to a zero-setup 2-tab (`오늘` / `기록`) cumulative tracker focused on **`팔굽혀펴기` (`pushup`), `스쿼트` (`squat`), `풀업` (`pullup`), and `달리기` (`run`)** ([ADR 0007](adr/0007-four-exercise-cumulative-tracker-pivot.md)), backed by isolated `cadence` Postgres schema RLS ([ADR 0004](adr/0004-shared-supabase-schema-isolation.md)) and pull-only zero-notification architecture ([ADR 0006](adr/0006-pull-only-calm-ux-without-push-notifications.md)).

---

## 1. Completed

### Phase 0 — Product & Architecture Foundation (2026-11-30)
- [x] Project naming finalized as **`Cadence`** (`cadence`) ([naming.md](product/naming.md)).
- [x] Scope & privacy split locked: `cadence` tracks pure workouts & running only; medical/checkup/InBody records stay local in `../health` ([ADR 0001](adr/0001-pure-workout-scope-and-privacy-split.md)).
- [x] Tech stack aligned with workspace conventions (`staple`): Next.js 16 + React 19 + Tailwind v4 + Supabase Google OAuth & owner-only RLS + Vercel `icn1` ([ADR 0003](adr/0003-nextjs-pwa-supabase-vercel-stack.md)).

### Phase 1 & 2 — Initial Launch, Personalization & Calm Shell (`v0.1.0`–`v0.3.0`, 2026-11-30 ~ 2026-12-01)
- [x] Shared Supabase `cadence` schema isolation ([ADR 0004](adr/0004-shared-supabase-schema-isolation.md)), Google OAuth redirect allowlist (`safeNext`), offline Service Worker (`public/sw.js` + `public/offline.html`), in-app `/changelog`, and pull-only zero-notification posture ([ADR 0006](adr/0006-pull-only-calm-ux-without-push-notifications.md)).

### `v0.4.0` — Zero-Setup 4-Exercise Cumulative Tracker Pivot (2026-12-02)
- [x] **ADR 0007 & Schema Update**: Recorded [ADR 0007](adr/0007-four-exercise-cumulative-tracker-pivot.md) (superseding ADRs 0002 & 0005) and authored `supabase/migrations/20261202000000_simple_tracker_schema.sql` (`squat` normalization, relaxed `workout_sets` set/rep limits up to `500` sets / `5000` reps, and `cadence.exercise_durations` table with forced owner-only RLS + `delete_my_cadence_data()` cleanup).
- [x] **Lean Cumulative Domain Engine (`src/domain/`)**: Replaced ~65KB of ladder/schedule/onboarding code with `types.ts`, `date.ts`, `stats.ts`, and `export.ts` (`computeStrengthDelta`, `computeRunDelta`, `computeWeeklyComparison`, `computeActivitySeries`, `summarizeDateOverview`) + deterministic Vitest suite (`12/12` passing).
- [x] **2-Tab Mobile UX (`오늘` / `기록`, `/program` → `/today`)**:
  - `/today`: Date switcher + Mon–Sun dot strip, 2×2 exercise tiles (`팔굽혀펴기`, `스쿼트`, `풀업`, `달리기`) with live totals & deltas, 1-tap quick-add rep buttons (`+3`..`+30` + custom input), inline set chip edit/undo/clear, optional workout stopwatch (Screen Wake Lock) + manual `분:초` input, optional rest countdown (`1:00` / `1:30` / `2:00` + auto-rest toggle), and running distance/time logger with live `/km` pace preview + optional run stopwatch.
  - `/history`: `이번 주 누적` vs `지난주` 2×2 card, per-activity KPIs (`누적 합계`, `하루 최다` / `최장 일일 거리`, `단일 세트 최고` / `최고 페이스`), 10-session vertical bar chart, tappable monthly calendar with `열기 · 수정` deep link, CSV/Markdown export, and self-service data deletion.

---

## 2. Prioritized Next Steps

1. **Daily Real-World Dogfooding**: Use the 4-exercise quick-add buttons and optional timers in daily workouts and fine-tune quick-increment presets or chart density if needed.
