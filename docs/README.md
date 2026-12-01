# Documentation Index

Documentation is treated with the same rigor as source code. Any change to product behavior, data schemas, or domain rules must update the relevant docs in the **same commit**.

## Contents

| Document | Description |
|---|---|
| [status.md](status.md) | **Current status, human action items, and next steps.** Start here when resuming work |
| [product/concept.md](product/concept.md) | Vision, 3-tab mobile UX (`Today` / `Program` / `History`), non-goals, and conceptual schema |
| [product/naming.md](product/naming.md) | Naming rationale (`Cadence`) and evaluated alternatives |
| [product/program-spec.md](product/program-spec.md) | Complete workout & running rules, progression ladders, 8-week cycle, and initial seed values |
| [adr/README.md](adr/README.md) | Architecture & Product Decision Records |
| [journal.md](journal.md) | Chronological work log |

## Open Decisions

Once decided, record a numbered ADR under `docs/adr/` and strike/remove the item here.

1. ~~Project Name~~: Finalized as **`Cadence`** (`cadence`). ([naming.md](product/naming.md))
2. ~~Product Scope & Privacy Boundary~~: Pure workout & running tracker in `cadence`; medical/checkup/InBody data remains local-only in `../health`; sleep/alcohol excluded from MVP to keep daily friction minimal. ([ADR 0001](adr/0001-pure-workout-scope-and-privacy-split.md))
3. ~~Progression Mechanics~~: Fixed low rep counts + variation difficulty ladders + 2-RIR final sets + upper-body maintenance mode. ([ADR 0002](adr/0002-difficulty-first-progression-engine.md))
4. ~~Client, Auth & Hosting Stack~~: Mobile-first Next.js 16 PWA + Supabase (Google OAuth + `user_id` RLS, publishable key only) + Vercel (`icn1`). ([ADR 0003](adr/0003-nextjs-pwa-supabase-vercel-stack.md))
5. ~~Morning Web Push Notifications~~: Intentionally excluded to preserve a calm, pull-only UX with zero notification fatigue and zero RLS-bypassing server secrets. ([ADR 0006](adr/0006-pull-only-calm-ux-without-push-notifications.md))

*(No unresolved open decisions at this time.)*
