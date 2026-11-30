# Work Journal

Chronological log of engineering and product milestones.

## 2026-11-30

- Initialized `cadence` Phase 0 repository and documentation suite (`AGENTS.md`, `CLAUDE.md`, `README.md`, `docs/`).
- Locked core product boundary ([ADR 0001](adr/0001-pure-workout-scope-and-privacy-split.md)): `cadence` handles pure daily/weekly workouts and running routines in a mobile PWA, keeping sensitive medical checkup/InBody archives strictly local in `../health`.
- Documented complete training program specification, variation ladders, 8-week running cycle, and initial baseline PR seeds in [program-spec.md](product/program-spec.md) ([ADR 0002](adr/0002-difficulty-first-progression-engine.md)).
- Aligned stack and security architecture with workspace standards ([ADR 0003](adr/0003-nextjs-pwa-supabase-vercel-stack.md)).
