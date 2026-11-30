# 0004. Shared Supabase Hub with Dedicated `cadence` Postgres Schema

- **Date**: 2026-11-30
- **Category**: Architecture & Infrastructure
- **Status**: Accepted

## Context

Supabase Free Plan restricts each account/organization (`1031nice's Org`) to **2 active projects**, which are already occupied by live production apps (`hankkeut` and `staple`, both in `ap-northeast-2` Seoul). Creating a third standalone free project would require either pausing a live app or paying \$25/month for Supabase Pro. At the same time, the creator plans additional lightweight personal apps in this workspace and wants `cadence` to remain trivially portable to its own standalone Supabase project if needed later.

## Options Considered

1. **Pause `hankkeut` or `staple` to Free a Slot**: Free, but takes an active production app offline.
2. **Upgrade to Supabase Pro (\$25/mo)**: Full instance isolation, but unnecessary recurring cost for low-traffic personal daily trackers.
3. **Shared Supabase Hub (`hankkeut` Seoul Instance) + App-Per-Schema Isolation (`cadence.*`)**: Keep `hankkeut`'s `public` schema and existing Google OAuth (`In production`) untouched, place all Cadence tables/RLS/RPCs inside a dedicated `cadence` Postgres schema, bind `@supabase/ssr` to `{ db: { schema: "cadence" } }`, and scope self-service deletion to `cadence.*` rows rather than deleting the shared `auth.users` row.

## Decision

Adopt **Option 3**:
- **Dedicated Schema (`cadence`)**: All tables (`program_states`, `workout_sessions`, `workout_sets`, `running_logs`, `personal_records`), indexes, RLS policies, privilege grants, and RPCs live exclusively under `cadence.*`. Zero DDL or privilege changes touch `public.*`.
- **Client Schema Binding**: `@supabase/ssr` clients read `NEXT_PUBLIC_SUPABASE_DB_SCHEMA` (defaulting to `"cadence"`) and pass `{ db: { schema } }`, while Supabase Data API exposes `public, cadence`.
- **Safe Shared-Auth Deletion**: `cadence.delete_my_cadence_data()` deletes only `cadence.*` records for `auth.uid()` and signs the user out, preserving `auth.users` and sibling app records (`hankkeut`).
- **Shared Google OAuth + Multi-Origin Redirects**: Reuse the already-verified Google OAuth provider on the Seoul Supabase hub (retaining existing consent screen branding) and append `http://localhost:3000/**` plus Cadence's Vercel production domain to Supabase Auth Redirect URLs.
- **Zero-Friction Standalone Graduation Path**: Moving `cadence` to a dedicated Supabase project later requires only `pg_dump --schema=cadence` → restore into the new project (exposing `cadence` in Data API) and updating `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`—zero TypeScript or SQL rewrites.

## Consequences

- `hankkeut`, `staple`, and `cadence` (plus future lightweight personal apps using `<app_name>` schemas) all run concurrently in Seoul (`ap-northeast-2`) at \$0 infrastructure cost.
- Same Google account shares a consistent `auth.users.id` UUID across apps on the hub while RLS and schema boundaries strictly isolate each app's tables.
