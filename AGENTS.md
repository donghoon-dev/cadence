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

- **What This Is**: A mobile-first PWA workout & running routine tracker built around low-friction daily set checkboxes, automatic rest/hold timers, and difficulty-ladder progression (advancing exercise variations rather than inflating rep counts).
- **Target Audience**: Built primarily for daily personal use by the creator ("매일 쓰고 싶은가: 마찰 최소화 + 체크하는 손맛 + 단계 승급 체감"), while architected from Day 1 with multi-user isolation (`user_id` + Supabase RLS).
- **Strict Privacy Boundary ([ADR 0001](docs/adr/0001-pure-workout-scope-and-privacy-split.md))**:
  - **Zero medical PII in Cadence.** Health checkup PDFs, blood panels, blood pressure, gastroscopy, vaccinations, and InBody sheets stay strictly in the local private archive (`../health`) and must **never** be stored in Cadence's codebase, database, or docs.
  - When a real-life event (checkup, trip, fatigue) interrupts training, Cadence handles it via a neutral one-tap **Rest Override (`오늘 쉬어가기`)** with no medical reason required.
- **Core Training Principles ([program-spec.md](docs/product/program-spec.md), [ADR 0002](docs/adr/0002-difficulty-first-progression-engine.md), [ADR 0005](docs/adr/0005-customizable-schedule-goals-and-onboarding.md))**:
  1. **Minimal exercises & fixed low rep targets**: Increase difficulty by advancing the exercise **variation** (including beginner assisted entries up to weighted/unilateral stages), never by endlessly adding reps; allow per-exercise enable/disable and set/rep/hold/rest overrides.
  2. **2-RIR final set**: Unassisted pull-ups and push-ups use fixed working sets followed by a final set performed to "max with ~2 reps in reserve" to drive max-rep capacity safely.
  3. **Maintenance mode**: Once the user's configured pull-up and push-up max goals (default `18` / `35`) are reached, switch upper body to maintenance mode while continuing to progress running and core.
  4. **Customizable weekly schedule & running 8-week cadence**: User-configurable weekday slots (`strength`, `point_run`, `long_run`, `easy_run`, `rest`) + on-the-fly single-day overrides and weekday swaps on `/today`; running pace zones and 8-week long-run distances derive dynamically from user 5km/10km goals and `baseLongRunKm` (`+10%` weekly cap, Week 4/8 recovery weeks).
- **UI & Copy Tone**:
  - Korean-first, calm, concise, emoji-free editorial UI (`해요체` for prompts/guidance, clean noun labels for controls; `word-break: keep-all`). No childish gamification ("레벨업!", confetti, points, XP). Motivation comes from crisp tactile set checks, streak dots, PR deltas, and variation promotions.
  - Mobile thumb ergonomics: ≥44px touch targets, fixed safe-area bottom nav (`오늘` / `단계` / `기록`), Screen Wake Lock during active timers, optimistic check state.
- **Environment & Stack ([ADR 0003](docs/adr/0003-nextjs-pwa-supabase-vercel-stack.md))**:
  - Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS v4 + Zod + Vitest + `@supabase/ssr` + Vercel (`icn1` Seoul region).
  - Only the two public Supabase keys (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) belong in `.env.example` / app config. Never introduce `sb_secret_`, `service_role`, or DB passwords into the app.
  - Run `npm test`, `npm run lint`, and `npm run build` before committing code changes.
