# Cadence — Project Rules (All AI Tools)

This is the single project-level instruction file for all AI coding agents (`CLAUDE.md` simply points here).

## 1. Shared Workspace Rules (Mandatory First Read)

Read **[../AGENTS.md](../AGENTS.md)** (`/Users/a1234/workspace/AGENTS.md`) first for workspace-wide rules on repository self-containment, documentation-first commits, ADR governance, secret hygiene, and commit conventions.

> **Standalone Clone Fallback**: If `../AGENTS.md` is not present (e.g., cloned standalone in CI or a cloud environment), strictly follow these rules:
> 1. Read `docs/status.md` first, then `docs/README.md` and `docs/adr/README.md`.
> 2. Update `docs/` (`status.md`, `journal.md`, specs, and `docs/adr/` for technical or product/business decisions) **in the same commit** as code changes.
> 3. Escalate non-trivial backend/security/cost decisions to the user with options + recommendation (`docs/README.md` → Open Decisions).
> 4. Never commit secrets/API keys. Commit autonomously in small logical units at natural checkpoints (ask before pushing). English imperative subject; optional body of short `-` bullets with meaningful content only; **no** `Co-Authored-By` or AI footers.

---

## 2. Cadence Domain Rules

- **What This Is**: A zero-setup, mobile-first PWA cumulative workout tracker for 4 daily staples — **`팔굽혀펴기` (`pushup`), `스쿼트` (`squat`), `풀업` (`pullup`), and `달리기` (`run`)** ([ADR 0007](docs/adr/0007-four-exercise-cumulative-tracker-pivot.md)). Users open `/today`, pick whichever movement they are doing, accumulate reps/distance and optional workout time in a few taps, and immediately see whether today's volume increased or decreased vs. the last time they did that movement and vs. last week.
- **Target Audience**: Built primarily for daily personal use by the creator ("매일 쓰고 싶은가: 숙제 같은 시간표 없이, 오늘 한 운동의 개수·시간을 바로 쌓고 늘었는지 줄었는지 한눈에 확인"), while architected from Day 1 with multi-user isolation (`user_id` + Supabase RLS in isolated schema `cadence`).
- **Strict Privacy Boundary ([ADR 0001](docs/adr/0001-pure-workout-scope-and-privacy-split.md))**:
  - **Zero medical PII in Cadence.** Health checkup PDFs, blood panels, blood pressure, gastroscopy, vaccinations, and InBody sheets stay strictly in the local private archive (`../health`) and must **never** be stored in Cadence's codebase, database, or docs.
- **Core Product Mechanics ([program-spec.md](docs/product/program-spec.md), [ADR 0006](docs/adr/0006-pull-only-calm-ux-without-push-notifications.md), [ADR 0007](docs/adr/0007-four-exercise-cumulative-tracker-pivot.md))**:
  1. **Fixed 4-exercise focus, zero prescribed schedule**: No onboarding wizard, no mandatory weekday assignments, and no nagging push notifications. Resting on a day requires zero taps because nothing is "overdue."
  2. **Fast cumulative logging + optional timers**: Strength movements (`pushup`, `squat`, `pullup`) accumulate sets via 1-tap quick-add buttons (`+3`..`+30` or custom input) with full inline set editing/undo, optional live workout stopwatch (with Screen Wake Lock) or manual `분:초` duration entry, and optional rest countdowns. Running (`run`) logs distance (`km`) + duration (`분:초`) with live pace calculation and optional run stopwatch.
  3. **Meaningful comparison baselines**: Because users typically rotate among the 4 movements across days, daily deltas compare against the **most recent prior active day for that movement** (not yesterday's `0`), paired with **This Week vs. Last Week** cumulative volume/duration and 10-session trend bars on `/history`.
- **UI & Copy Tone**:
  - Korean-first, calm, concise, emoji-free editorial UI (`해요체` for prompts/guidance, clean noun labels for controls; `word-break: keep-all`). No childish gamification ("레벨업!", confetti, points, XP).
  - Mobile thumb ergonomics: ≥44px primary touch targets, fixed safe-area 2-tab bottom nav (`오늘` / `기록`), Screen Wake Lock during active timers, optimistic state updates.
- **Environment & Stack ([ADR 0003](docs/adr/0003-nextjs-pwa-supabase-vercel-stack.md), [ADR 0004](docs/adr/0004-shared-supabase-schema-isolation.md))**:
  - Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS v4 + Zod + Vitest + `@supabase/ssr` + Vercel (`icn1` Seoul region).
  - Only the two public Supabase keys (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) belong in `.env.example` / app config. Never introduce `sb_secret_`, `service_role`, or DB passwords into the app.
  - Run `npm test`, `npm run lint`, and `npm run build` before committing code changes.
