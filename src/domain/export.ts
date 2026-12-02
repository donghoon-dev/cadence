import { formatDuration, formatPace } from "./date";
import { summarizeRunDay, summarizeStrengthDay } from "./stats";
import {
  ACTIVITY_META,
  type ExerciseDuration,
  type RunningLog,
  STRENGTH_KEYS,
  type WorkoutSet,
} from "./types";

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportDailySummariesCsv(
  sets: WorkoutSet[],
  durations: ExerciseDuration[],
  runs: RunningLog[],
): string {
  const dates = new Set<string>();
  for (const s of sets) if (s.reps > 0) dates.add(s.date);
  for (const r of runs) if (r.distanceKm > 0) dates.add(r.date);

  const sortedDates = Array.from(dates).sort().reverse();
  const rows: string[] = [
    [
      "date",
      "activity",
      "total_reps",
      "set_count",
      "distance_km",
      "duration_sec",
      "duration_mmss",
      "pace_mmss_km",
      "notes",
    ].join(","),
  ];

  for (const dt of sortedDates) {
    for (const ex of STRENGTH_KEYS) {
      const s = summarizeStrengthDay(dt, ex, sets, durations);
      if (s.totalReps <= 0) continue;
      const breakdown = s.isTotalOnly
        ? "total"
        : s.sets.map((item) => item.reps).join("+");
      rows.push(
        [
          escapeCsvCell(dt),
          escapeCsvCell(ACTIVITY_META[ex].label),
          escapeCsvCell(s.totalReps),
          escapeCsvCell(s.isTotalOnly ? "" : s.setCount),
          "",
          escapeCsvCell(s.durationSec > 0 ? s.durationSec : ""),
          escapeCsvCell(s.durationSec > 0 ? formatDuration(s.durationSec) : ""),
          "",
          escapeCsvCell(breakdown),
        ].join(","),
      );
    }

    const r = summarizeRunDay(dt, runs);
    if (r.totalDistanceKm > 0) {
      const notes = r.runs
        .map((item) => item.notes)
        .filter((n): n is string => Boolean(n && n.trim()))
        .join(" / ");
      rows.push(
        [
          escapeCsvCell(dt),
          escapeCsvCell(ACTIVITY_META.run.label),
          "",
          escapeCsvCell(r.runCount),
          escapeCsvCell(r.totalDistanceKm),
          escapeCsvCell(r.totalDurationSec > 0 ? r.totalDurationSec : ""),
          escapeCsvCell(
            r.totalDurationSec > 0 ? formatDuration(r.totalDurationSec) : "",
          ),
          escapeCsvCell(
            r.avgPaceSecKm !== null ? formatPace(r.avgPaceSecKm) : "",
          ),
          escapeCsvCell(notes),
        ].join(","),
      );
    }
  }

  return rows.join("\n");
}

export function exportSummaryMarkdown(
  exportedOn: string,
  sets: WorkoutSet[],
  durations: ExerciseDuration[],
  runs: RunningLog[],
): string {
  const dates = new Set<string>();
  for (const s of sets) if (s.reps > 0) dates.add(s.date);
  for (const r of runs) if (r.distanceKm > 0) dates.add(r.date);
  const sortedDates = Array.from(dates).sort().reverse();

  const lines: string[] = [
    `# Cadence 운동 기록 요약 (${exportedOn})`,
    "",
    "## 누적 합계",
    "",
  ];

  for (const ex of STRENGTH_KEYS) {
    const exSets = sets.filter((s) => s.exercise === ex && s.reps > 0);
    const totalReps = exSets.reduce((acc, s) => acc + s.reps, 0);
    const activeDays = new Set(exSets.map((s) => s.date)).size;
    const totalDur = durations
      .filter((d) => d.exercise === ex)
      .reduce((acc, d) => acc + d.durationSec, 0);
    lines.push(
      `- **${ACTIVITY_META[ex].label}**: 총 ${totalReps.toLocaleString()}개 (${activeDays}일${
        totalDur > 0 ? ` · ${formatDuration(totalDur)}` : ""
      })`,
    );
  }

  const validRuns = runs.filter((r) => r.distanceKm > 0);
  const totalKm =
    Math.round(validRuns.reduce((acc, r) => acc + r.distanceKm, 0) * 100) / 100;
  const totalRunDur = validRuns.reduce((acc, r) => acc + r.durationSec, 0);
  const runDays = new Set(validRuns.map((r) => r.date)).size;
  lines.push(
    `- **달리기**: 총 ${totalKm}km (${runDays}일${
      totalRunDur > 0 ? ` · ${formatDuration(totalRunDur)}` : ""
    })`,
  );

  lines.push("", "## 일자별 기록", "");
  if (sortedDates.length === 0) {
    lines.push("- 기록된 운동이 없습니다.");
  } else {
    for (const dt of sortedDates) {
      const chunks: string[] = [];
      for (const ex of STRENGTH_KEYS) {
        const s = summarizeStrengthDay(dt, ex, sets, durations);
        if (s.totalReps > 0) {
          const detail = s.isTotalOnly ? "총합 기록" : `${s.setCount}세트`;
          chunks.push(
            `${ACTIVITY_META[ex].label} ${s.totalReps}개 (${detail}${
              s.durationSec > 0 ? ` · ${formatDuration(s.durationSec)}` : ""
            })`,
          );
        }
      }
      const r = summarizeRunDay(dt, runs);
      if (r.totalDistanceKm > 0) {
        const runDetail =
          r.totalDurationSec > 0
            ? ` (${formatDuration(r.totalDurationSec)}${
                r.avgPaceSecKm !== null
                  ? ` · ${formatPace(r.avgPaceSecKm)}`
                  : ""
              })`
            : "";
        chunks.push(`달리기 ${r.totalDistanceKm}km${runDetail}`);
      }
      if (chunks.length > 0) {
        lines.push(`- **${dt}**: ${chunks.join(" / ")}`);
      }
    }
  }

  return lines.join("\n");
}
