# Cadence — Four-Exercise Tracking & Delta Specification

> Updated in `v0.4.0` per [ADR 0007](../adr/0007-four-exercise-cumulative-tracker-pivot.md) (superseding the earlier variation-ladder and 8-week cycle spec).

## 1. Supported Movements

| Key | Korean Label | Primary Metric | Composer Quick Chips | Default Rest |
|---|---|---|---|---|
| `pushup` | 팔굽혀펴기 | Reps (`개`) + optional Duration (`초`) | `+5`, `+10`, `+20`, `+50` + `−/+` & direct input | `60s` (`01:00`) |
| `squat` | 스쿼트 | Reps (`개`) + optional Duration (`초`) | `+5`, `+10`, `+20`, `+50` + `−/+` & direct input | `60s` (`01:00`) |
| `pullup` | 풀업 | Reps (`개`) + optional Duration (`초`) | `+1`, `+3`, `+5`, `+10` + `−/+` & direct input | `90s` (`01:30`) |
| `run` | 달리기 | Distance (`km`) + optional Duration (`초`) → Pace (`/km`) | `3km`, `5km`, `7km`, `10km` | — |

Legacy `split_squat` rows in local storage or `cadence.workout_sets` normalize automatically to `squat`.

## 2. Daily Accumulation Rules

- **Strength (`pushup`, `squat`, `pullup`)**:
  - **Set Composer (`세트 기록`)**: Tapping quick-add chips (`+5`, `+10`, `+20`, `+50`) accumulates into a draft counter first (e.g., `+20` twice → `40개`), then tapping `기록` commits that draft as **1 set** (`entryKind = "set"`, persisted with `variation = "standard"`). Includes a 1-tap repeat shortcut for the previous set.
  - **Retroactive / Total-Only Mode (`총합 기록`)**: Lets users log or replace a day's total reps in one step (`entryKind = "total"`, persisted with `variation = "total"`) without creating artificial sets or skewing `단일 세트 최고` PRs.
  - `todayReps` is the sum of all logged entries on `date` for `exercise`.
  - Deleting or editing any set renumbers remaining sets `1..N` deterministically.
  - `durationSec` (`0..86400`) is optional and stored per `(date, exercise)` in `cadence.exercise_durations`, accumulated either via the count-up workout **스톱워치** (holding Screen Wake Lock and auto-checkpointing elapsed seconds on set/total commit without pausing) or manual `분:초` entry with `+5/+10/+15/+30분` quick buttons. Count-down **휴식 타이머** (`1:00` / `1:30` / `2:00`, plus optional `세트 후 자동` start) is kept cleanly separate from the workout stopwatch.
- **Running (`run`)**:
  - Duration is **optional** (`durationSec = 0`, `paceSecKm = null` when omitted) so users can log distance-only runs retroactively when they forget to start a timer.
  - Multiple runs on the same `date` sum into `totalDistanceKm` and `totalDurationSec`, with `avgPaceSecKm` calculated across timed runs (`durationSec > 0`).

## 3. Comparison & Delta Baselines ("늘었는지 줄었는지")

1. **Previous Active Day Delta (`computeStrengthDelta` / `computeRunDelta`)**:
   - Because users rotate among the 4 movements across days, daily comparison looks up the **most recent date strictly prior to `targetDate` where that movement had positive volume** (`prevDate < targetDate`).
   - Before logging on `targetDate` (`todayValue === 0`), UI displays the calm reference `직전 {previousValue}` without a misleading negative delta.
   - Once logged (`todayValue > 0`), UI displays `todayValue - previousValue` (`+10개`, `-5개`, `+1.0km`, pace delta `-0'10"/km`) and highlights `최고 기록` / `최장 거리` when `todayValue` strictly exceeds all other active days.
2. **Weekly Cumulative Comparison (`computeWeeklyComparison`)**:
   - Compares ISO Monday–Sunday totals (`thisWeekTotal` vs `lastWeekTotal`) for each of the 4 movements alongside active workout days and total duration.
3. **Derived All-Time Bests (`computeActivitySeries`)**:
   - Strength: cumulative reps, active days, total duration, **best single-day reps**, and **best single-set reps**.
   - Running: cumulative distance, active days, total duration, **longest single-day distance**, and **fastest daily average pace** (for days with `≥ 1.0km`).
