# Work Journal

Chronological log of engineering and product milestones.

## 2026-11-30

- Initialized `cadence` Phase 0 repository and documentation suite (`AGENTS.md`, `CLAUDE.md`, `README.md`, `docs/`).
- Locked core product boundary ([ADR 0001](adr/0001-pure-workout-scope-and-privacy-split.md)): `cadence` handles pure daily/weekly workouts and running routines in a mobile PWA, keeping sensitive medical checkup/InBody archives strictly local in `../health`.
- Documented complete training program specification, variation ladders, 8-week running cycle, and initial baseline PR seeds in [program-spec.md](product/program-spec.md) ([ADR 0002](adr/0002-difficulty-first-progression-engine.md)).
- Aligned stack and security architecture with workspace standards ([ADR 0003](adr/0003-nextjs-pwa-supabase-vercel-stack.md)).
- **Phase 1 Step 1**: Bootstrapped Next.js 16.4 (`cacheComponents`, `@tailwindcss/turbopack`, `vercel.json` `icn1`), TypeScript, ESLint, Zod, and Vitest. Implemented the pure domain engine under `src/domain/` (`types.ts`, `catalog.ts`, `running.ts`, `progression.ts`, `schedule.ts`, `pr.ts`, `seed.ts`) with 18 deterministic unit tests (`src/domain/domain.test.ts`) covering variation ladders, sub-step prescriptions (`bulgarian` 8→10→12, `side_plank` 2→3 sets), 2-RIR promotions, form-issue / 2-session-failure demotions, upper-body maintenance transitions, 8-week interval/tempo cadence, `+10%` weekly running volume guardrail, and PR detection.
- **Phase 1 Step 2**: Added PWA manifest (`src/app/manifest.ts`) and pure Node icon generator (`scripts/generate-icons.mjs`), safe-area 3-tab bottom navigation (`오늘` / `단계` / `기록`), Screen Wake Lock hook, local store adapter (`src/lib/workout-store.ts`), and interactive `/today` experience (tactile set pills, floating 90–120s rest timer, embedded side-plank hold timer, 2-RIR `±` stepper, leg-raise form toggle, inline promotion confirmation, running completion sheet with live pace & PR detection, Heavy-Legs shift, and neutral `오늘 쉬어가기` toggle).
