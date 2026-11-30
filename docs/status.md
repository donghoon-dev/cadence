# Current Status & Next Steps

- **Last Updated**: 2026-11-30
- **Current Version**: **`v0.1.1` (Phase 1 — MVP Deployed & Verified in Production)**
- **Production URL**: **https://cadence-coral-eta.vercel.app** (`main` push → Vercel `icn1` Seoul auto-deploy)
- **Repository**: **https://github.com/donghoon-dev/cadence**
- **Current Phase**: **Phase 1 Complete** — Pure domain engine, 3-tab mobile PWA (`/today`, `/program`, `/history`), isolated `cadence` Postgres schema on the shared Seoul Supabase hub ([ADR 0004](adr/0004-shared-supabase-schema-isolation.md)), Google OAuth (`In production`), creator baseline auto-seed, CSV/Markdown export, and Vercel deployment are all live.

---

## 1. Completed

### Phase 0 — Product & Architecture Foundation (2026-11-30)
- [x] Project naming finalized as **`Cadence`** (`cadence`) ([naming.md](product/naming.md)).
- [x] Scope & privacy split locked: `cadence` tracks pure workouts & running only; medical/checkup/InBody records stay local in `../health` ([ADR 0001](adr/0001-pure-workout-scope-and-privacy-split.md)).
- [x] Progression mechanics locked: minimal exercise list, variation difficulty ladders, 2-RIR final sets, upper-body maintenance mode, 8-week running cadence ([program-spec.md](product/program-spec.md), [ADR 0002](adr/0002-difficulty-first-progression-engine.md)).
- [x] Tech stack aligned with workspace conventions (`staple`): Next.js 16 + React 19 + Tailwind v4 + Supabase Google OAuth & owner-only RLS + Vercel `icn1` ([ADR 0003](adr/0003-nextjs-pwa-supabase-vercel-stack.md)).
- [x] Cross-agent documentation suite (`AGENTS.md`, `CLAUDE.md`, `docs/`) initialized.

### Phase 1 — MVP Implementation & Cloud Launch (`v0.1.0`, 2026-11-30)
- [x] **Step 1 — Pure Domain Engine (`src/domain/`) + Vitest Suite**: Full 5-exercise variation ladders, 8-week alternating interval/tempo running cycle, timezone-safe weekday schedule resolver (`rest_override`, Heavy-Legs Tuesday→Wednesday shift, 4–6 week max-test reminder), 2-RIR promotion / form-issue & 2-session-fail demotion / upper-body maintenance rules, PR detection (`5km`, `10km`, `pullup`, `pushup`), CSV/Markdown export formatters, and 18 deterministic Vitest unit tests.
- [x] **Step 2 — Next.js 16 Mobile PWA Shell & Interactive `Today` View**: PWA `manifest.ts` + pure Node PNG/SVG icon generator, safe-area 3-tab bottom nav (`오늘` / `단계` / `기록`), Screen Wake Lock hook, tactile set pills, floating 90–120s rest timer, embedded side-plank hold timer, 2-RIR final-set `±` stepper, leg-raise form check, running completion sheet with auto pace & PR banner, Heavy-Legs shift, and `오늘 쉬어가기` toggle.
- [x] **Step 3 — Shared Supabase `cadence` Schema, Google OAuth & Vercel `icn1` Launch**: Isolated all tables, grants, RLS policies, and `cadence.delete_my_cadence_data()` inside dedicated schema `cadence` on the Seoul Supabase hub without touching `public.*` ([ADR 0004](adr/0004-shared-supabase-schema-isolation.md)), exposed `cadence` in Data API, added `http://localhost:3000/**` and `https://cadence-coral-eta.vercel.app/**` to Supabase Auth Redirect URLs, configured `.env.local` and Vercel env vars, and deployed `https://cadence-coral-eta.vercel.app`.
- [x] **Step 4 — `Program` Ladder View, `History` Streak/PR View & CSV/Markdown Export**: Built `/program` (upper-body goal gauge + maintenance toggle, 4–6 week max-test drawer, 5 variation ladders, 8-week running cycle board) and `/history` (monthly adherence dot calendar, PR board, `+10%` weekly distance guide, upper-body rep trend, CSV/Markdown export, and two-step Cadence data deletion).
- [x] **`v0.1.1` — Post-Login Redirect Allowlist & Korean 404 Page**: Restricted `safeNext` and `src/lib/supabase/proxy.ts` `?next=` preservation to known Cadence routes (`/today`, `/program`, `/history`, `/privacy` — preventing 404 redirects when entering from a stale sibling-app path like `/closet`) and added a calm Korean `src/app/not-found.tsx` screen.

---

## 2. Human Action Items (Optional Real-Device Check)

- [ ] Open **https://cadence-coral-eta.vercel.app** on iPhone Safari → sign in with Google → Add to Home Screen (`홈 화면에 추가`) and verify first-login baseline PRs (`10km 49:32`, `5km 23:26`, `턱걸이 14회`, `팔굽혀펴기 20회`) and set timers on device.

---

## 3. Prioritized Next Steps (Phase 2 — Enhancements)

1. **Offline Navigation Service Worker (`public/sw.js` + `offline.html`)**: Cache app shell for instant elevator/outdoor pull-up bar startup when signal drops.
2. **Morning Web Push Schedule (`push_subscriptions` + Vercel Daily Cron)**: Decide default notification hour (`docs/README.md` Open Decision #5, e.g., `08:00 KST`) and send calm daily routine summary notifications on training days.
3. **In-App Release Notes (`/changelog`) & Fine-Tuning from Daily Use**: Polish set-edit ergonomics or timer haptics/audio after real-world workouts.
