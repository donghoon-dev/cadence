# Product Concept — Cadence

## 1. Vision

A calm, zero-friction mobile PWA built primarily for daily personal use: open the app on your phone at the pull-up bar or right after a run, immediately see **what to do today**, tap through sets with built-in rest/hold timers, and watch exercises advance up clear difficulty ladders over time.

## 2. Non-Goals (Intentional Exclusions)

- **No medical or body-composition PII**: Checkup PDFs, blood test panels, blood pressure, vaccinations, and InBody records live exclusively in the local `../health` folder ([ADR 0001](../adr/0001-pure-workout-scope-and-privacy-split.md)).
- **No daily lifestyle nagging or push notifications**: Sleep/alcohol logging and scheduled Web Push reminders are intentionally excluded so the app is opened calmly on the user's own terms without notification fatigue ([ADR 0006](../adr/0006-pull-only-calm-ux-without-push-notifications.md)).
- **No noisy gamification**: No XP bars, coins, badges, emojis, or arcade copy. Satisfaction comes from crisp set completion, streak continuity, PR deltas, and variation promotions.
- **No bloated exercise library**: Curated around the creator's minimal bodyweight + core + running program rather than hundreds of gym machines.

## 3. Three-Tab Mobile UX

### Tab 1 — `오늘` (`/today`, default route)
- **First-Login 1-Minute Onboarding (`OnboardingCard`)**: New users select their preferred weekly routine days, current pull-up/push-up capacity & goals, active exercises, and 5km/10km running goals + starting long-run distance (`ADR 0005`), automatically setting entry variations and training pace zones without injecting another user's PRs.
- **Today's Routine Card**: Resolved from personalized `weeklySchedule` + per-date `dateOverrides` + `program_states` + any active `rest_override`:
  - **Strength Day**: Enabled bodyweight & core exercise cards (`턱걸이`, `팔굽혀펴기`, `스플릿 스쿼트`, `레그레이즈`, `사이드 플랭크`) with posture cues tucked behind an on-demand `자세 팁` toggle for low visual load.
    - Tapping a set pill marks it complete optimistically, starts the bottom **Rest Timer** (default 90–120s, customizable per exercise), and holds **Screen Wake Lock**.
    - Once any set is checked, an inline single-row stepper allows adjusting reps or hold seconds on **any** checked set (`1~N세트`), alongside compact `벅참` and `허리 뜸` toggles and a two-tap `초기화` session reset.
    - Side plank embeds a countdown timer right inside the card.
  - **Running Day (`point_run` / `long_run` / `easy_run`)**: Displays today's target workout using pace zones derived from the user's 5km/10km goals (with a collapsible `페이스 기준표`). Recording shows only `거리` + `시간` by default, keeping telemetry (`심박`, `케이던스`, `1분 회복`, `5km 구간`, `메모`) in an expandable drawer, and supports inline edit/delete on saved logs.
  - **Rest Day**: Calm recovery state + optional easy/free run logging.
- **Daily Schedule Override & Weekday Swap (`일정 변경`)**: Directly switch today's planned slot (`근력` / `포인트` / `장거리` / `조깅` / `휴식`) or swap today with any other day in the current week in two taps.
- **Neutral Rest Override (`오늘 쉬어가기`)**: One tap marks today as an intentional rest override (for checkups, travel, soreness) without breaking adherence logic or asking for medical details.
- **Post-Session Feedback**: Shows session summary and, when promotion criteria are met, an inline prompt (`기준 달성 — 다음 세션부터 다음 단계로 올릴까요? [올리기 / 유지]`).

### Tab 2 — `단계` (`/program`)
- **Weekly Schedule Customizer**: Preset templates + tap-any-weekday slot assignment (`월`–`일`).
- **Variation Ladders & Exercise Customizer**: Visualizes each exercise ladder (including beginner assisted stages) with per-exercise ON/OFF toggle and custom set, rep/hold, and rest-timer steppers.
- **Upper-Body Goal & Maintenance**: Tracks pull-up and push-up max capacity against user-editable goals (default `18` / `35`); once hit, toggles **유지 모드**.
- **Running 8-Week Cycle & Goal Board**: User-editable 5km/10km target times and Week 1 base long-run distance, derived Interval/Tempo/Easy pace zones, current week (`1`–`8`, highlighting Week 4 recovery and Week 8 race test), and alternating interval/tempo indicator.
- **Max-Rep Test Reminder**: Tracks the 4–6 week re-test cycle for pull-ups and push-ups.

### Tab 3 — `기록` (`/history`)
- **Editable Personal Record Board**: Tappable 2×2 PR cards (`10km`, `5km`, `턱걸이 최대`, `팔굽혀펴기 최대`) supporting direct edit, downward correction, and reset (`기록 비우기`).
- **Interactive Adherence Dot Calendar**: Monthly grid marking strength, running, and intentional rest days; tapping any date previews its logs and opens `/today?date=YYYY-MM-DD` for editing.
- **Editable Running History**: Weekly running distance vs `+10%` safe progression guide + paginated run list with inline edit and delete.
- **Portable Export & Release Notes**: One-tap CSV / Markdown export, `/changelog` release history, `/privacy`, and two-step data deletion.

## 4. Conceptual Data Schema (Supabase Postgres + Owner RLS)

All tables carry `user_id uuid not null references auth.users(id) on delete cascade` with strict `auth.uid() = user_id` RLS policies.

- **`program_states`**: `user_id` (PK), `run_cycle_week` (`1..8`), `next_point_type` (`interval` | `tempo`), `long_run_km`, `exercise_stages` (JSONB mapping exercise key → variation key, fail count, enabled flag, and set/rep/hold/rest overrides), `preferences` (JSONB storing `weeklySchedule`, `dateOverrides`, and `goals`), `onboarding_completed` (boolean), `upper_body_mode` (`progressing` | `maintenance`), `last_max_test_date`, `updated_at`.
- **`workout_sessions`**: `id` (UUID PK), `user_id`, `date` (`YYYY-MM-DD`), `session_type` (`strength` | `point_run` | `long_run` | `easy_run` | `max_test` | `rest_override`), `status` (`planned` | `in_progress` | `completed` | `rest_override` | `skipped`), `notes`, `completed_at`. Unique `(user_id, date, session_type)`.
- **`workout_sets`**: `id` (UUID PK), `user_id`, `session_id`, `date`, `exercise`, `variation`, `set_no`, `reps`, `hold_sec`, `added_kg`, `rpe`, `form_issue` (boolean), `notes`.
- **`running_logs`**: `id` (UUID PK), `user_id`, `session_id`, `date`, `run_type` (`easy` | `long` | `interval` | `tempo` | `race_effort`), `distance_km`, `duration_sec`, `pace_sec_km`, `avg_hr`, `max_hr`, `cadence_spm`, `hr_drop_1min`, `split_5k_sec`, `rpe`, `is_pr`, `notes`.
- **`personal_records`**: `id` (UUID PK), `user_id`, `metric` (`run_5k_sec` | `run_10k_sec` | `pullup_max_reps` | `pushup_max_reps`), `value_num`, `achieved_on`, `context_note`.
