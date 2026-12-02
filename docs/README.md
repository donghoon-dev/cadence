# Documentation Index

Documentation is treated with the same rigor as source code. Any change to product behavior, data schemas, or domain rules must update the relevant docs in the **same commit**.

## Contents

| Document | Description |
|---|---|
| [status.md](status.md) | **Current status, human action items, and next steps.** Start here when resuming work |
| [product/concept.md](product/concept.md) | Vision, 2-tab mobile UX (`오늘` / `기록`), non-goals, and architecture |
| [product/naming.md](product/naming.md) | Naming rationale (`Cadence`) and evaluated alternatives |
| [product/program-spec.md](product/program-spec.md) | 4-exercise cumulative logging rules (`팔굽혀펴기 · 스쿼트 · 풀업 · 달리기`) and delta baselines |
| [adr/README.md](adr/README.md) | Architecture & Product Decision Records (`0001`–`0007`) |
| [journal.md](journal.md) | Chronological work log |

## Open Decisions

Once decided, record a numbered ADR under `docs/adr/` and strike/remove the item here.

1. ~~Project Name~~: Finalized as **`Cadence`** (`cadence`). ([naming.md](product/naming.md))
2. ~~Product Scope & Privacy Boundary~~: Pure workout & running tracker in `cadence`; medical/checkup/InBody data remains local-only in `../health`. ([ADR 0001](adr/0001-pure-workout-scope-and-privacy-split.md))
3. ~~Progression vs. Simple Cumulative Tracking~~: Pivoted in `v0.4.0` from prescribed schedules & variation ladders ([ADR 0002](adr/0002-difficulty-first-progression-engine.md), [ADR 0005](adr/0005-customizable-schedule-goals-and-onboarding.md)) to a zero-setup 4-exercise cumulative tracker (`팔굽혀펴기 · 스쿼트 · 풀업 · 달리기`) with previous-session & weekly deltas. ([ADR 0007](adr/0007-four-exercise-cumulative-tracker-pivot.md))
4. ~~Client, Auth & Hosting Stack~~: Mobile-first Next.js 16 PWA + Supabase (Google OAuth + `user_id` RLS, publishable key only) + Vercel (`icn1`). ([ADR 0003](adr/0003-nextjs-pwa-supabase-vercel-stack.md))
5. ~~Morning Web Push Notifications~~: Intentionally excluded to preserve a calm, pull-only UX with zero notification fatigue and zero RLS-bypassing server secrets. ([ADR 0006](adr/0006-pull-only-calm-ux-without-push-notifications.md))

*(No unresolved open decisions at this time.)*
