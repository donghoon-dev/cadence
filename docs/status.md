# Current Status & Next Steps

- **Last Updated**: 2026-11-30
- **Current Version**: **0.1.0-rc (Phase 1 All 4 Code Steps Complete — Cloud Provisioning In Progress)**
- **Current Phase**: **Phase 1 — Cloud Provisioning & Deployment** — All Phase 1 application code (`/today`, `/program`, `/history`, `/sign-in`, `/privacy`, Supabase SQL migration, Google OAuth SSR proxy, cloud sync, CSV/Markdown export) is built and verified. **Next: Provision Supabase (Seoul), Google Cloud OAuth, and Vercel (`icn1`).**

---

## 1. Completed

### Phase 0 — Product & Architecture Foundation (2026-11-30)
- [x] Project naming finalized as **`Cadence`** (`cadence`) ([naming.md](product/naming.md)).
- [x] Scope & privacy split locked: `cadence` tracks pure workouts & running only; medical/checkup/InBody records stay local in `../health` ([ADR 0001](adr/0001-pure-workout-scope-and-privacy-split.md)).
- [x] Progression mechanics locked: minimal exercise list, variation difficulty ladders, 2-RIR final sets, upper-body maintenance mode, 8-week running cadence ([program-spec.md](product/program-spec.md), [ADR 0002](adr/0002-difficulty-first-progression-engine.md)).
- [x] Tech stack aligned with workspace conventions (`staple`): Next.js 16 + React 19 + Tailwind v4 + Supabase Google OAuth & owner-only RLS + Vercel `icn1` ([ADR 0003](adr/0003-nextjs-pwa-supabase-vercel-stack.md)).
- [x] Cross-agent documentation suite (`AGENTS.md`, `CLAUDE.md`, `docs/`) initialized.

### Phase 1 — MVP Implementation (2026-11-30)
- [x] **Step 1 — Pure Domain Engine (`src/domain/`) + Vitest Suite**: Next.js 16.4 / React 19 / Tailwind CSS v4 / Zod / Vitest toolchain (`vercel.json` pinned to `icn1`), full 5-exercise variation ladders, 8-week alternating interval/tempo running cycle, timezone-safe weekday schedule resolver (`rest_override` + Heavy-Legs Tuesday→Wednesday shift + 4–6 week max-test reminder), 2-RIR promotion / form-issue & 2-session-fail demotion / upper-body maintenance rules, PR detection (`5km`, `10km`, `pullup`, `pushup`), creator baseline seeds, and 18 passing deterministic unit tests.
- [x] **Step 2 — Next.js 16 Mobile PWA Shell & Interactive `Today` Prototype**: PWA `manifest.ts` + zero-dependency generated PNG/SVG icons (`scripts/generate-icons.mjs`), safe-area 3-tab bottom nav (`오늘` / `단계` / `기록`), Screen Wake Lock hook (`src/hooks/use-wake-lock.ts`), reactive local store (`src/lib/workout-store.ts`), and interactive `/today` UI with Mon–Sun week strip, one-tap set pills, auto 90–120s rest timer, embedded side-plank hold countdown timer, 2-RIR final-set `±` stepper, leg-raise form check, running log sheet with live pace & PR detection, Heavy-Legs shift, and `오늘 쉬어가기` toggle.
- [x] **Step 3 (Code) — Supabase Schema, Google Auth & Creator Baseline Seed**: Added hardened SQL migration (`supabase/migrations/20261130000000_initial_cadence_schema.sql` with owner-only RLS, `FORCE ROW LEVEL SECURITY`, revoked `anon`/`TRUNCATE` privileges, and `delete_my_account()` RPC), `@supabase/ssr` client/server/proxy (`src/lib/supabase/`, `src/proxy.ts`), `/sign-in`, `/auth/callback`, `/privacy`, and idempotent first-login baseline seed + background cloud sync (`src/server/workout-actions.ts`, `src/components/cloud-sync-bridge.tsx`).
- [x] **Step 4 — `Program` Ladder View, `History` Streak/PR View & CSV/Markdown Export**: Built `/program` (upper-body goal gauge + maintenance toggle, 4–6 week max-test form, full 5-exercise variation ladders, interactive 8-week running cycle board) and `/history` (monthly adherence dot calendar, 4-metric PR board, `+10%` weekly running volume guide, upper-body rep trend, CSV/Markdown file & clipboard export via `src/domain/export.ts`, and two-step self-service account deletion).

---

## 2. Human Action Items (Needed by Phase 1 Step 3 — Supabase Wiring)

> Steps 1 and 2 below can be built and verified locally before Supabase is created.

- [ ] Create a new Supabase project in **Seoul (`ap-northeast-2`)** for `cadence`.
- [ ] Enable **Google OAuth** in Supabase Auth (`Authentication → Providers → Google`) and add `http://localhost:3000/auth/callback` (plus Vercel production URL later) to Redirect URLs.
- [ ] Copy `.env.example` → `.env.local` and fill in `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.

---

## 3. Prioritized Next Steps (Phase 1 — MVP)

1. ~~**Step 1 — Pure Domain Engine (`src/domain/`) + Vitest Suite**~~ *(Completed)*
2. ~~**Step 2 — Next.js 16 Mobile PWA Shell & Interactive `Today` Prototype**~~ *(Completed)*
3. **Step 3 (Cloud Provisioning) — Supabase Project, Google Cloud OAuth & Vercel (`icn1`)**
   - Apply `supabase/migrations/20261130000000_initial_cadence_schema.sql`, configure Google OAuth provider & Redirect URLs, save public Supabase keys in `.env.local` and Vercel, and verify end-to-end login + seed.
4. ~~**Step 4 — `Program` Ladder View, `History` Streak/PR View & CSV/Markdown Export**~~ *(Completed)*
