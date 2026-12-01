# Workout & Running Program Specification

This document makes `cadence` 100% self-contained regarding the creator's training rules, progression ladders, and initial seed data.

---

## 1. Core Principles

1. **Leave 2–3 Reps in Reserve (`RPE 7–8`)**: Consistency beats single-session exhaustion.
2. **Difficulty Over Volume**: Keep exercise count (`5`) and rep targets compact. When a variation feels solid, advance to a harder variation rather than adding more sets or high-rep endurance sets.
3. **Upper-Body Cap → Maintenance**: Once strict 1-set max reaches **18 pull-ups** and **35 push-ups**, switch upper body to maintenance mode. Running and core continue progressing indefinitely.

---

## 2. Weekly Default Cadence ("최소 버전")

| Day | Default Plan | Est. Duration |
|---|---|---|
| **Mon** | Strength (5 exercises) | ~35 min |
| **Tue** | Point Run — alternates weekly: **Interval** ↔ **Tempo** | ~50–55 min |
| **Wed** | Rest *(optional Easy Run 6km)* | — |
| **Thu** | Strength (5 exercises, identical to Mon) | ~35 min |
| **Fri** | Rest | — |
| **Sat** | Long Run (starts at `12km` @ Easy pace `5'45–6'15`) | ~70–75 min |
| **Sun** | Rest & weekly progression review | — |

> **Heavy-Legs Rule**: If Monday split squats leave legs heavy on Tuesday, Tuesday's Point Run can be shifted to Wednesday (or Monday's lower-body intensity reduced).

---

## 3. Strength & Core Exercises & Progression Ladders

Rest between sets: **90–120 seconds**.

### A. Upper Body (Goal → Maintenance)

| Exercise (`exercise`) | Working Sets | Final-Set Rule | Progression Ladder (`variation`) | Goal (1-Set Strict Max) |
|---|---|---|---|---|
| **턱걸이** (`pullup`) | `3 × 8` | Set 3 = max w/ 2 RIR | `standard` → `weighted_3_5kg` (`3×6`) or `l_sit` → `maintenance` | **18 reps** (baseline: `13–14`) |
| **팔굽혀펴기** (`pushup`) | `3 × 12` | Set 3 = max w/ 2 RIR | `standard` → `decline` (`3×10`) → `diamond` (`3×10`) → `archer` → `maintenance` | **35 reps** (baseline: `20`) |

- **Max-Rep Test (`max_test`)**: Prompt every **4–6 weeks** when rested; updates `personal_records` and recalibrates working variation.

### B. Single-Leg Lower Body (`split_squat`)

| Stage | Variation Key | Korean Label | Prescription | Promotion Criterion |
|---|---|---|---|---|
| 1 *(initial)* | `split_squat` | 스플릿 스쿼트 (뒷발 바닥) | `3 × 8 / 다리` | 3×8 completed smoothly w/ 2 RIR |
| 2 | `bulgarian` | 불가리안 스플릿 스쿼트 (고정된 소파·침대 끝) | `3 × 8 / 다리` | 3×8 → `3×10` → `3×12` clean |
| 3 | `bulgarian_weighted` | 중량 불가리안 스플릿 스쿼트 (배낭) | `3 × 8 / 다리` | Add load gradually |

> Safety note shown in UI: Elevate rear foot **only** on stable, non-rolling surfaces (sofa, bed edge, stairs—never swivel/wheeled chairs).

### C. Anterior Core — Leg Raise Ladder (`leg_raise`)

All stages require pressing lower back flat into the floor and exhaling without breath-holding.

| Stage | Variation Key | Korean Label | Prescription | Promotion Criterion |
|---|---|---|---|---|
| 1 | `reverse_crunch` | 리버스 크런치 | `3 × 10` (천천히) | Clean control, no lower-back lift |
| 2 *(initial)* | `bent_knee_3s` | 무릎 굽힌 레그레이즈 (3초 내리기) | `3 × 10` | 3×10 w/o early shaking or back arch |
| 3 | `one_leg_straight` | 한 다리씩 편 레그레이즈 | `3 × 10 / 다리` | 3×10 / side w/ flat lower back |
| 4 | `straight_leg_3s` | 두 다리 편 레그레이즈 (3초 내리기) | `3 × 10` | **Primary Core Goal** |
| 5 | `hanging_knee_raise` | 행잉 니 레이즈 (철봉) | `3 × 10` | Controlled pelvic tilt, no swing |
| 6 | `hanging_leg_raise` | 행잉 레그 레이즈 (철봉) | `3 × 8` | Strict straight legs |

- **Demotion / Hold Rule**:
  - If `form_issue` is flagged (shaking from rep 1 or lower back lifting off floor) **or** target sets fail **2 sessions in a row**, step down 1 stage.
  - If barely completed / hard (`RPE ≥ 9`), keep current stage.

### D. Lateral Core — Side Plank Ladder (`side_plank`)

| Stage | Variation Key | Korean Label | Prescription | Promotion Criterion |
|---|---|---|---|---|
| 1 *(initial)* | `standard_30s` | 사이드 플랭크 | `2 × 30초 / 쪽` → `3 × 30초 / 쪽` | Solid hip line both sides |
| 2 | `standard_45s` | 사이드 플랭크 (45초) | `3 × 45초 / 쪽` | Clean 45s holds |
| 3 | `top_leg_raise_30s` | 사이드 플랭크 + 위쪽 다리 들기 | `3 × 30초 / 쪽` | Stable pelvis |
| 4 | `copenhagen_20s` | 코펜하겐 플랭크 | `3 × 20초 / 쪽` | Adductor + lateral stability |

---

## 4. Running Program & Paces

### Target Goals & Reference Paces (calibrated to 10km `49:32`)

- **Goals**: `10km ≤ 47:59` (4'47/km, next `46:59`) · `5km ≤ 22:59` (4'35/km)
- **Easy / Long**: `5'45 ~ 6'15 /km` (conversational, ~80% of weekly volume)
- **Tempo (Threshold)**: `4'50 ~ 5'00 /km` ("comfortably hard")
- **Interval**: `4'30 ~ 4'38 /km` (~5km goal pace)

### 8-Week Point Run Cycle (Alternating Interval ↔ Tempo)

| Cycle Week | If Interval Week | If Tempo Week | Saturday Long Run |
|---|---|---|---|
| **Week 1–2** | `5 × 1km @4'35` (2m jog) | `2 × 3km @4'55` (2m jog) | `12km` → `13km` |
| **Week 3** | `6 × 1km @4'35` (2m jog) | `5km 지속주 @4'55` | `14km` |
| **Week 4 (회복주)** | `4 × 1km @4'35` | `4km 템포 @4'55` | `10km` (-30% volume) |
| **Week 5–6** | `4 × 2km @4'40` (3m jog) | `6km 지속주 @4'50` | `15km` → `16km` |
| **Week 7** | `3 × 3km @4'42` (3m jog) | `8km 중 마지막 3km @4'45` | `14km` |
| **Week 8 (측정주)** | **10km 기록 측정** (앞 5km `4'45` → 뒤 5km `4'38` 네거티브 스플릿) | — | Easy `8–10km` |

- **Weekly Volume Guardrail**: Warn gently if total weekly distance jumps `> 10%` above the prior non-recovery week.
- **HR Note**: Judge effort primarily by pace and RPE rather than chasing a fixed high HR (creator's 10km PR averaged `160 bpm` with a strong `37 bpm` 1-min recovery drop `173 → 136`).

---

## 5. Onboarding & Creator Reference Preset (`ADR 0005`)

- **New Accounts (`v0.2.0+`)**: Do **not** auto-seed creator workouts or PRs. Instead, new users start clean (`createCleanProgramState()`) and complete a 1-minute Onboarding setup (`buildProgramFromOnboarding`) that:
  1. Assigns their preferred `weeklySchedule` (`strength`, `point_run`, `long_run`, `easy_run`, `rest`) and active exercises.
  2. Recommends entry variations from current pull-up/push-up capacity (including beginner stages: `negative` → `band_assisted` → `standard_low` → `standard` for pull-ups; `incline` → `knee` → `standard_low` → `standard` for push-ups; `assisted_split_squat`; `knee_side_plank_20s`).
  3. Derives personalized Interval, Tempo, and Easy pace zones (`derivePaceZones`) and 8-week scaled long-run distances from `run5kTargetSec`, `run10kTargetSec`, and `baseLongRunKm`.
- **Creator Reference Baseline** (preserved in `src/domain/seed.ts` for deterministic unit tests and existing creator account):
  - `run_cycle_week`: `1`, `next_point_type`: `interval`, `long_run_km`: `12`
  - `exercise_stages`: `pullup: standard`, `pushup: standard`, `split_squat: split_squat`, `leg_raise: bent_knee_3s`, `side_plank: standard_30s`
  - Reference PRs: `10km 49:32` (`2026-05-10`), `5km 23:26` (`2026-10-30`), `pullup_max_reps: 14`, `pushup_max_reps: 20` (goals `18` / `35`).
