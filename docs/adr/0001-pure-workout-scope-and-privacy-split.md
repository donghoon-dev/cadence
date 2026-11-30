# 0001. Pure Workout Scope and Local Medical Privacy Split

- **Date**: 2026-11-30
- **Category**: Product & Security
- **Status**: Accepted

## Context

The creator originally managed all health records—annual medical checkup PDFs, blood panels, blood pressure, vaccinations, InBody sheets, sleep/alcohol habits, bodyweight strength, and running—inside a single local markdown/CSV folder (`../health`). Moving daily workout checklists to a mobile cloud PWA raised two questions:
1. Should sensitive medical checkup and body-composition records be uploaded to a cloud database?
2. Should daily lifestyle metrics (sleep, alcohol) also require manual entry inside the workout app?

## Options Considered

1. **All-in-One Health Cloud App**: Store medical checkups, InBody, sleep/alcohol, strength sets, and running logs together in Supabase.
2. **Strict Domain & Privacy Split**: Keep `../health` as the local-only private archive for medical/checkup/InBody records, and scope `cadence` strictly to **pure workout & running routines** (excluding sleep/alcohol in MVP).

## Decision

Adopt **Option 2**.
- `cadence` stores **zero medical PII**. Real-life interruptions (e.g., resting before a health checkup or travel) are handled via a neutral one-tap `오늘 쉬어가기` (`rest_override`) toggle without recording medical reasons.
- Sleep (already auto-tracked by Apple Watch) and alcohol (rare ~monthly events) are excluded from MVP to keep daily app friction near zero.
- `cadence` provides CSV/Markdown export so workout summaries can still be brought into local `../health` reviews whenever desired.

## Consequences

- Eliminates sensitive health-data exposure risk in cloud storage/database.
- Simplifies navigation to three focused mobile tabs (`오늘` / `단계` / `기록`) that match the `Cadence` brand identity.
- Keeps `cadence` safe to demo, share, or open to multi-user accounts without medical compliance overhead.
