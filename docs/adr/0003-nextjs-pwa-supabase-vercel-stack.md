# 0003. Mobile-First Next.js 16 PWA, Supabase Google Auth & Vercel Seoul Stack

- **Date**: 2026-11-30
- **Category**: Engineering
- **Status**: Accepted

## Context

`cadence` needs to work reliably on an iPhone at a pull-up bar or outdoors after a run, sync across phone and desktop, and follow the exact engineering conventions established in sibling workspace apps (`staple`, `hankkeut`) so humans and AI agents switch between projects effortlessly.

## Options Considered

1. **Local-Only Browser Storage (`IndexedDB` / `localStorage`)**: Zero backend setup, but data is trapped on one device and lost if Safari evicts storage.
2. **Next.js 16 App Router PWA + Supabase (`@supabase/ssr`, Google OAuth, Owner RLS) + Vercel (`icn1`)**: Matches `staple`'s proven architecture.

## Decision

Adopt **Option 2**:
- **Framework**: Next.js 16 (App Router, `cacheComponents`, `src/proxy.ts`), React 19, TypeScript, Tailwind CSS v4, Zod, Vitest.
- **Auth & Security**: Supabase Auth with Google OAuth; every table scoped by `user_id` with owner-only RLS (`auth.uid() = user_id`), default `anon` privileges revoked, in-app account deletion via `security definer` RPC (`delete_my_account()`), and **only** `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` used by the app.
- **Co-Located Region**: Pin Vercel Functions to Seoul (`"regions": ["icn1"]` in `vercel.json`) alongside Supabase `ap-northeast-2` for snappy mobile taps.
- **PWA Ergonomics**: Web App Manifest, home-screen icons, safe-area bottom navigation, optimistic set toggles, Screen Wake Lock during active timers, and Phase 2 Web Push via Vercel daily Cron.

## Consequences

- Zero architectural drift across `/Users/a1234/workspace` projects.
- Requires a one-time Supabase project + Google OAuth setup before wiring Step 3 persistence.
