# Current Status & Next Steps

- **Last Updated**: 2026-11-30
- **Current Version**: **Pre-0.1.0 (Phase 0 — Specification & Repo Setup Complete)**
- **Current Phase**: **Phase 0 Complete** — Domain rules, 3-tab mobile UX spec, progression engine spec, and initial ADRs (`0001`–`0003`) are locked. **Next: Phase 1 Step 1 (Next.js 16 PWA shell + pure domain engine & unit tests).**

---

## 1. Completed

### Phase 0 — Product & Architecture Foundation (2026-11-30)
- [x] Project naming finalized as **`Cadence`** (`cadence`) ([naming.md](product/naming.md)).
- [x] Scope & privacy split locked: `cadence` tracks pure workouts & running only; medical/checkup/InBody records stay local in `../health` ([ADR 0001](adr/0001-pure-workout-scope-and-privacy-split.md)).
- [x] Progression mechanics locked: minimal exercise list, variation difficulty ladders, 2-RIR final sets, upper-body maintenance mode, 8-week running cadence ([program-spec.md](product/program-spec.md), [ADR 0002](adr/0002-difficulty-first-progression-engine.md)).
- [x] Tech stack aligned with workspace conventions (`staple`): Next.js 16 + React 19 + Tailwind v4 + Supabase Google OAuth & owner-only RLS + Vercel `icn1` ([ADR 0003](adr/0003-nextjs-pwa-supabase-vercel-stack.md)).
- [x] Cross-agent documentation suite (`AGENTS.md`, `CLAUDE.md`, `docs/`) initialized.

---

## 2. Human Action Items (Needed by Phase 1 Step 3 — Supabase Wiring)

> Steps 1 and 2 below can be built and verified locally before Supabase is created.

- [ ] Create a new Supabase project in **Seoul (`ap-northeast-2`)** for `cadence`.
- [ ] Enable **Google OAuth** in Supabase Auth (`Authentication → Providers → Google`) and add `http://localhost:3000/auth/callback` (plus Vercel production URL later) to Redirect URLs.
- [ ] Copy `.env.example` → `.env.local` and fill in `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.

---

## 3. Prioritized Next Steps (Phase 1 — MVP)

1. **Step 1 — Pure Domain Engine (`src/domain/`) + Vitest Suite**
   - Codify the exercise catalog, variation ladders (`split_squat`, `leg_raise`, `side_plank`, `pullup`, `pushup`), daily schedule resolver (Mon/Thu strength, Tue alternating interval/tempo, Sat long run, Wed/Fri/Sun rest + `rest_override`), 2-RIR promotion/demotion rules, and PR detection from [program-spec.md](product/program-spec.md) with 100% deterministic unit tests.
2. **Step 2 — Next.js 16 Mobile PWA Shell & Interactive `Today` Prototype**
   - Scaffold Next.js 16.4 (App Router, TypeScript, Tailwind CSS v4, Vitest, `vercel.json` `icn1`), PWA `manifest.ts` + generated icons, safe-area 3-tab bottom nav (`오늘` / `단계` / `기록`), calm emoji-free Korean UI, one-tap set pills, auto rest timer (90–120s), side-plank countdown timer, Screen Wake Lock hook, and `오늘 쉬어가기` toggle.
3. **Step 3 — Supabase Schema, Google Auth & Creator Baseline Seed**
   - Write SQL migration (`program_states`, `workout_sessions`, `workout_sets`, `running_logs`, `personal_records`, owner-only RLS, revoked default `anon` privileges, `delete_my_account()` RPC).
   - Wire `@supabase/ssr` (`src/lib/supabase/`, `src/proxy.ts`, `/sign-in`, `/auth/callback`).
   - First-login bootstrap action to seed the creator's initial program state and baseline PRs (`5km 23:26`, `10km 49:32`, `pullup 14`, `pushup 20`) if no state exists yet.
4. **Step 4 — `Program` Ladder View, `History` Streak/PR View & CSV/Markdown Export**
   - Build `/program` (variation ladders, upper-body goal gauge + maintenance toggle, 8-week running cycle board, 4–6 week max-test reminder) and `/history` (monthly dot calendar, max-rep & pace trends, one-click CSV/Markdown export).
