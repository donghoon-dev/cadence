# Cadence — Four-Exercise Tracking & Delta Specification

> Updated in `v0.4.0` per [ADR 0007](../adr/0007-four-exercise-cumulative-tracker-pivot.md) (superseding the earlier variation-ladder and 8-week cycle spec).

## 1. Supported Movements

| Key | Korean Label | Primary Metric | Quick Presets | Default Rest |
|---|---|---|---|---|
| `pushup` | 팔굽혀펴기 | Reps (`개`) + optional Duration (`초`) | `+5`, `+10`, `+15`, `+20`, custom | `60s` (`01:00`) |
| `squat` | 스쿼트 | Reps (`개`) + optional Duration (`초`) | `+10`, `+15`, `+20`, `+30`, custom | `60s` (`01:00`) |
| `pullup` | 풀업 | Reps (`개`) + optional Duration (`초`) | `+3`, `+5`, `+8`, `+10`, custom | `90s` (`01:30`) |
| `run` | 달리기 | Distance (`km`) + Duration (`초`) → Pace (`/km`) | `3km`, `5km`, `7km`, `10km` | — |

Legacy `split_squat` rows in local storage or `cadence.workout_sets` normalize automatically to `squat`.

## 2. Daily Accumulation Rules

- **Strength (`pushup`, `squat`, `pullup`)**:
  - Every quick-add tap appends a numbered set (`1..500`, `1..5000` reps) for `(date, exercise)`.
  - `todayReps` is the sum of all sets logged on `date` for `exercise`.
  - Deleting or editing any set renumbers remaining sets `1..N` deterministically.
  - `durationSec` (`0..86400`) is stored per `(date, exercise)` in `cadence.exercise_durations`, accumulated either via the live workout stopwatch (holding Screen Wake Lock) or manual `분:초` entry.
- **Running (`run`)**:
  - Multiple runs on the same `date` sum into `totalDistanceKm` and `totalDurationSec`, with `avgPaceSecKm = round(totalDurationSec / totalDistanceKm)`.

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
