import {
  EXERCISE_CATALOG,
  STRENGTH_EXERCISE_ORDER,
  resolveEffectivePrescription,
} from "./catalog";
import { resolvePreferences } from "./preferences";
import { formatDuration, formatPace } from "./running";
import type {
  PersonalRecord,
  ProgramState,
  RunningLog,
  WorkoutSession,
  WorkoutSet,
} from "./types";

function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Exports strength sets and running logs into a single portable UTF-8 CSV table.
 */
export function formatWorkoutsCsv(
  sets: readonly WorkoutSet[],
  runningLogs: readonly RunningLog[],
): string {
  const header = [
    "record_type",
    "date",
    "exercise_or_run_type",
    "variation",
    "set_no",
    "reps",
    "hold_sec",
    "added_kg",
    "distance_km",
    "duration_sec",
    "pace_sec_km",
    "cadence_spm",
    "avg_hr",
    "hr_drop_1min",
    "split_5k_sec",
    "rpe",
    "form_issue",
    "is_pr",
    "notes",
  ].join(",");

  const setRows = [...sets]
    .sort((a, b) => (a.date !== b.date ? b.date.localeCompare(a.date) : a.setNo - b.setNo))
    .map((s) =>
      [
        "strength_set",
        s.date,
        s.exercise,
        s.variation,
        s.setNo,
        s.reps,
        s.holdSec,
        s.addedKg,
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        s.rpe,
        s.formIssue,
        "",
        s.notes,
      ]
        .map(csvCell)
        .join(","),
    );

  const runRows = [...runningLogs]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((r) =>
      [
        "running_log",
        r.date,
        r.runType,
        "",
        "",
        "",
        "",
        "",
        r.distanceKm,
        r.durationSec,
        r.paceSecKm,
        r.cadenceSpm,
        r.avgHr,
        r.hrDrop1Min,
        r.split5kSec,
        r.rpe,
        "",
        r.isPr,
        r.notes,
      ]
        .map(csvCell)
        .join(","),
    );

  return [header, ...runRows, ...setRows].join("\n");
}

/**
 * Exports a human- and AI-readable Markdown summary of current stages, PRs, runs, and strength sets.
 */
export function formatWorkoutsMarkdown(params: {
  exportedOn: string;
  programState: ProgramState;
  personalRecords: readonly PersonalRecord[];
  sessions: readonly WorkoutSession[];
  sets: readonly WorkoutSet[];
  runningLogs: readonly RunningLog[];
}): string {
  const {
    exportedOn,
    programState,
    personalRecords,
    sessions,
    sets,
    runningLogs,
  } = params;

  const prefs = resolvePreferences(programState);

  const lines: string[] = [
    "# Cadence 운동 · 러닝 요약 리포트",
    "",
    `- 내보낸 날짜: ${exportedOn}`,
    `- 러닝 주기: ${programState.runCycleWeek}주차 (다음 포인트: ${
      programState.nextPointType === "interval" ? "인터벌" : "템포"
    }, 기준 장거리: ${programState.longRunKm}km)`,
    `- 목표: 10km ${formatDuration(prefs.goals.run10kTargetSec)} · 5km ${formatDuration(prefs.goals.run5kTargetSec)} · 턱걸이 ${prefs.goals.pullupTargetReps}회 · 팔굽혀펴기 ${prefs.goals.pushupTargetReps}회`,
    `- 상체 모드: ${
      programState.upperBodyMode === "maintenance" ? "유지 모드" : "진행 모드"
    }`,
    "",
    "## 1. 현재 근력 · 코어 단계",
    "",
  ];

  for (const key of STRENGTH_EXERCISE_ORDER) {
    const def = EXERCISE_CATALOG[key];
    const st = programState.exerciseStages[key];
    const eff = resolveEffectivePrescription(key, st);
    if (!eff.enabled) {
      lines.push(`- **${def.label}**: 비활성 (루틴 제외)`);
      continue;
    }
    lines.push(
      `- **${def.label}**: ${eff.variation.label} (${eff.displayLabel}, 휴식 ${eff.restSec}초)`,
    );
  }

  lines.push("", "## 2. 개인 최고 기록 (PR)", "");

  const metricLabels: Record<PersonalRecord["metric"], string> = {
    run_10k_sec: "10km 최고 기록",
    run_5k_sec: "5km 최고 기록",
    pullup_max_reps: "턱걸이 1세트 최대",
    pushup_max_reps: "팔굽혀펴기 1세트 최대",
  };

  for (const metric of [
    "run_10k_sec",
    "run_5k_sec",
    "pullup_max_reps",
    "pushup_max_reps",
  ] as const) {
    const matching = personalRecords.filter((r) => r.metric === metric);
    if (matching.length === 0) continue;
    const best = matching.reduce((acc, item) => {
      if (metric === "run_10k_sec" || metric === "run_5k_sec") {
        return item.valueNum < acc.valueNum ? item : acc;
      }
      return item.valueNum > acc.valueNum ? item : acc;
    });
    const formatted =
      metric === "run_10k_sec" || metric === "run_5k_sec"
        ? formatDuration(best.valueNum)
        : `${best.valueNum}회`;
    lines.push(`- **${metricLabels[metric]}**: ${formatted} (${best.achievedOn})`);
  }

  lines.push("", "## 3. 달리기 기록", "");
  if (runningLogs.length === 0) {
    lines.push("- 기록된 달리기가 없습니다.");
  } else {
    lines.push("| 날짜 | 유형 | 거리 | 시간 | 페이스 | 케이던스 | 심박(회복) |");
    lines.push("|---|---|---|---|---|---|---|");
    for (const r of [...runningLogs]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 30)) {
      const hrCol = r.avgHr
        ? `${r.avgHr}bpm${r.hrDrop1Min ? ` (-${r.hrDrop1Min})` : ""}`
        : "-";
      lines.push(
        `| ${r.date} | ${r.runType} | ${r.distanceKm}km | ${formatDuration(
          r.durationSec,
        )} | ${formatPace(r.paceSecKm)} | ${
          r.cadenceSpm ? `${r.cadenceSpm}spm` : "-"
        } | ${hrCol} |`,
      );
    }
  }

  const restOverrides = sessions.filter(
    (s) => s.sessionType === "rest_override",
  ).length;
  const completedStrength = sessions.filter(
    (s) => s.sessionType === "strength" && s.status === "completed",
  ).length;

  lines.push(
    "",
    "## 4. 근력 수행 요약",
    "",
    `- 완료된 근력 세션: ${completedStrength}회 · 의도적 쉬어가기: ${restOverrides}회 · 누적 세트 기록: ${sets.length}세트`,
    "",
  );

  return lines.join("\n");
}
