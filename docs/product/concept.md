# Cadence — Product Concept

## 1. Vision

**Cadence** is a calm, zero-setup mobile PWA for accumulating daily reps, distance, and workout time across four core movements — **`팔굽혀펴기` (`pushup`), `스쿼트` (`squat`), `풀업` (`pullup`), and `달리기` (`run`)** ([ADR 0007](../adr/0007-four-exercise-cumulative-tracker-pivot.md)).

Instead of assigning weekday homework or complex multi-stage mesocycles, Cadence opens straight to today's 4-movement board: tap whichever exercise you are doing today, accumulate sets/distance and optional workout duration, and immediately see whether today's total went up or down compared with your previous session and previous week.

## 2. Two-Tab Mobile Architecture

1. **`오늘` (`/today`)**:
   - Date switcher (`‹` `12월 2일 수요일` `›`) + tappable Monday–Sunday activity dot strip.
   - **2×2 Movement Selector** (`팔굽혀펴기`, `스쿼트`, `풀업`, `달리기`) showing today's accumulated total, duration, and 1-line delta vs. the last active date for that movement.
   - **Focused Recording Card** for the selected movement:
     - Strength (`팔굽혀펴기`, `스쿼트`, `풀업`): 1-tap quick-add rep buttons (`+3`..`+30` + `직접`), optional live workout stopwatch (with Screen Wake Lock) + manual `분:초` time entry, optional rest countdown (`1:00` / `1:30` / `2:00` + auto-rest toggle), and tappable set chips for inline rep edits, single-tap undo (`마지막 취소`), or clear.
     - Running (`달리기`): quick distance presets (`3km`, `5km`, `7km`, `10km`), optional live running stopwatch, `거리 (km)` + `시간 (분:초)` inputs with live `/km` pace preview, optional 1-line note, and inline edit/delete for logged runs.
2. **`기록` (`/history`)**:
   - **이번 주 누적**: Mon–Sun active days, total workout duration, and 2×2 cumulative totals with deltas vs. last week.
   - **종목별 추이 & 최고 기록**: Segmented 4-movement selector showing all-time cumulative volume/time, best single-day total, best single set (or best `/km` pace for runs ≥ 1km), a 10-session vertical bar chart, and reverse-chronological daily entries linking directly to `/today?date=YYYY-MM-DD`.
   - **월간 캘린더**: Tappable monthly dot calendar with date summary and `열기 · 수정` deep link.
   - **데이터 관리**: CSV & Markdown export, account status, instant self-service data deletion (`cadence.delete_my_cadence_data()`), `/changelog`, and `/privacy`.

## 3. Explicit Non-Goals

- **Zero medical PII ([ADR 0001](../adr/0001-pure-workout-scope-and-privacy-split.md))**: No blood panels, health checkups, blood pressure, or InBody records.
- **Zero push notifications ([ADR 0006](../adr/0006-pull-only-calm-ux-without-push-notifications.md))**: Strictly pull-only, zero guilt or nagging.
- **Zero prescribed schedules or gamified clutter ([ADR 0007](../adr/0007-four-exercise-cumulative-tracker-pivot.md))**: No mandatory weekday slots, onboarding wizards, XP, badges, or confetti.
