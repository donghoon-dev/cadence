# 0006. Pull-Only Calm UX Without Server Web Push Notifications

- **Date**: 2026-12-01
- **Category**: Product & Security Architecture
- **Status**: Accepted

## Context

`docs/README.md` Open Decision #5 tracked whether Phase 2 should add daily Web Push routine reminder notifications (`cadence.push_subscriptions` + VAPID keys + Vercel Hobby daily Cron).

Implementing scheduled Web Push in a multi-user Supabase app requires:
1. Introducing privileged server-side credentials (`sb_secret_` / `service_role` key, `VAPID_PRIVATE_KEY`, and `CRON_SECRET`) into Vercel production environment variables so an unauthenticated Cron job can read all users' schedules and push endpoints across RLS boundaries.
2. Sending recurring daily notifications that can create notification fatigue and guilt on busy or recovery days—running counter to Cadence's calm, low-burden philosophy ("부담 없이 내가 앱을 열 때만 확인").

## Options Considered

1. **Daily Scheduled Web Push via Vercel Cron (`08:00` or `19:00 KST`)**:
   - *Pros*: Proactive reminder on training days.
   - *Cons*: Requires storing `sb_secret_` / `service_role` and VAPID private keys on Vercel (expanding secret surface beyond ADR 0003's publishable-key-only model), adds `push_subscriptions` schema/UI permission prompts, and introduces daily notification pressure.
2. **Pull-Only Calm UX — Intentionally Exclude Push Notifications**:
   - *Pros*: Zero notification fatigue, zero permission popups, and preserves ADR 0003's strict publishable-key-only security posture (`NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` only, with no server-side RLS-bypassing secrets). Users check their Home Screen PWA icon on their own terms, and local OS Calendar/Reminders remain available if a user ever wants an alarm.
   - *Cons*: No automated push ping from Cadence itself.

## Decision

Adopt **Option 2**: Intentionally exclude server Web Push notifications from Cadence and close Open Decision #5.

## Consequences

- Cadence remains 100% pull-based: opening the Home Screen PWA shows today's routine immediately (including offline shell support via `sw.js`), while active workout timers continue to work foregrounded via Screen Wake Lock.
- Production environment variables remain strictly limited to the two public Supabase values (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`), with zero `service_role` / `sb_secret_` keys deployed anywhere.
