# Product Concept — Cadence

## 1. Vision

A calm, zero-friction mobile PWA built primarily for daily personal use: open the app on your phone at the pull-up bar or right after a run, immediately see **what to do today**, tap through sets with built-in rest/hold timers, and watch exercises advance up clear difficulty ladders over time.

## 2. Non-Goals (Intentional Exclusions)

- **No medical or body-composition PII**: Checkup PDFs, blood test panels, blood pressure, vaccinations, and InBody records live exclusively in the local `../health` folder ([ADR 0001](../adr/0001-pure-workout-scope-and-privacy-split.md)).
- **No daily lifestyle nagging**: Sleep and alcohol logging are excluded from MVP so the app is opened strictly for workouts, avoiding daily manual-entry fatigue.
- **No noisy gamification**: No XP bars, coins, badges, emojis, or arcade copy. Satisfaction comes from crisp set completion, streak continuity, PR deltas, and variation promotions.
- **No bloated exercise library**: Curated around the creator's minimal bodyweight + core + running program rather than hundreds of gym machines.

## 3. Three-Tab Mobile UX

### Tab 1 — `오늘` (`/today`, default route)
- **Today's Routine Card**: Automatically resolved from day-of-week + `program_states` + any active `rest_override`:
  - **Strength Day (Mon / Thu)**: 5 exercise cards (`턱걸이`, `팔굽혀펴기`, `스플릿 스쿼트`, `레그레이즈`, `사이드 플랭크`).
    - Tapping a set pill (`1세트 · 8`) marks it complete optimistically, starts the bottom **Rest Timer (`1:30`–`2:00`)**, and holds **Screen Wake Lock**.
    - Final set of pull-ups and push-ups opens a quick `±` stepper seeded from the previous session ("2개 여유 남기고 최대").
    - Side plank embeds a **30s countdown timer** right inside the card.
    - Leg raise includes a single-tap form check (`허리 뜸 / 첫 동작 떨림`) that prevents premature promotion or suggests stepping down.
  - **Running Day (Tue Point / Sat Long)**: Displays today's target workout (e.g., `인터벌 1km × 5 @4'35` or `장거리 12km @5'45~6'15`). Completing opens a clean sheet for distance, time (auto-calculates pace), cadence, avg HR, 1-min HR recovery drop, optional 5km split, and short note.
  - **Rest Day (Wed / Fri / Sun)**: Calm recovery state + optional `+ 편한 달리기 기록` / `+ 자율 운동 기록` action.
- **Neutral Rest Override (`오늘 쉬어가기`)**: One tap marks today as an intentional rest override (for checkups, travel, soreness) without breaking adherence logic or asking for medical details.
- **Post-Session Feedback**: Shows session summary and, when promotion criteria are met, an inline prompt (`기준 달성 — 다음 세션부터 다음 단계로 올릴까요? [올리기 / 유지]`).

### Tab 2 — `단계` (`/program`)
- **Variation Ladders**: Visualizes each exercise ladder (`split_squat`, `leg_raise` stages 1–6, `side_plank` stages 1–4) with current stage highlighted and pass criteria shown.
- **Upper-Body Goal & Maintenance**: Tracks pull-up (`14 → 18`) and push-up (`20 → 35`) max capacity; once hit, toggles **유지 모드**.
- **Running 8-Week Cycle Board**: Current week (`1`–`8`, highlighting Week 4 recovery and Week 8 race test), alternating interval/tempo indicator, and Saturday long-run distance progression (`12km → 16km`).
- **Max-Rep Test Reminder**: Tracks the 4–6 week re-test cycle for pull-ups and push-ups.

### Tab 3 — `기록` (`/history`)
- **Adherence Dot Calendar**: Clean weekly/monthly grid marking strength, running, and intentional rest days.
- **Core Progress Views**:
  1. Pull-up & push-up final-set / max-test trend
  2. Running PR board (`5km`, `10km`) + pace & cadence log list
  3. Weekly running distance vs `+10%` safe progression guide
- **Portable Export**: One-tap CSV / Markdown export compatible with local scripts and AI coaching sessions.

## 4. Conceptual Data Schema (Supabase Postgres + Owner RLS)

All tables carry `user_id uuid not null references auth.users(id) on delete cascade` with strict `auth.uid() = user_id` RLS policies.

- **`program_states`**: `user_id` (PK), `run_cycle_week` (`1..8`), `next_point_type` (`interval` | `tempo`), `long_run_km`, `exercise_stages` (JSONB mapping exercise key → variation key & consecutive fail count), `upper_body_mode` (`progressing` | `maintenance`), `last_max_test_date`, `updated_at`.
- **`workout_sessions`**: `id` (UUID PK), `user_id`, `date` (`YYYY-MM-DD`), `session_type` (`strength` | `point_run` | `long_run` | `easy_run` | `max_test` | `rest_override`), `status` (`planned` | `in_progress` | `completed` | `rest_override` | `skipped`), `notes`, `completed_at`. Unique `(user_id, date, session_type)`.
- **`workout_sets`**: `id` (UUID PK), `user_id`, `session_id`, `date`, `exercise`, `variation`, `set_no`, `reps`, `hold_sec`, `added_kg`, `rpe`, `form_issue` (boolean), `notes`.
- **`running_logs`**: `id` (UUID PK), `user_id`, `session_id`, `date`, `run_type` (`easy` | `long` | `interval` | `tempo` | `race_effort`), `distance_km`, `duration_sec`, `pace_sec_km`, `avg_hr`, `max_hr`, `cadence_spm`, `hr_drop_1min`, `split_5k_sec`, `rpe`, `is_pr`, `notes`.
- **`personal_records`**: `id` (UUID PK), `user_id`, `metric` (`run_5k_sec` | `run_10k_sec` | `pullup_max_reps` | `pushup_max_reps`), `value_num`, `achieved_on`, `context_note`.
- **`push_subscriptions`** *(Phase 2)*: `id`, `user_id`, `endpoint`, `p256dh`, `auth`, `notify_hour_kst`.
