"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  EXERCISE_CATALOG,
  PERSONAL_RECORD_LABELS,
  type PersonalRecordMetric,
  addCalendarDays,
  evaluateWeeklyVolumeGuardrail,
  formatDuration,
  formatPace,
  formatWorkoutsCsv,
  formatWorkoutsMarkdown,
  getDayOfWeekIndex,
  parseDurationInput,
  resolvePreferences,
  sumWeeklyRunningKm,
} from "@/domain";
import { RunLogSheet } from "@/components/today/run-log-sheet";
import { createClient } from "@/lib/supabase/client";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import {
  getMondayOfIsoWeek,
  getTodayKstIso,
  saveManualPersonalRecord,
  useCadenceStore,
} from "@/lib/workout-store";
import { deleteMyAccountCloudAction } from "@/server/workout-actions";

const WEEKDAY_HEADERS = ["월", "화", "수", "목", "금", "토", "일"] as const;

function shiftYearMonth(ym: string, deltaMonths: number): string {
  const [y, m] = ym.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m ?? 1) - 1 + deltaMonths, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
}

function getDaysInYearMonth(ym: string): number {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m ?? 1, 0)).getUTCDate();
}

function triggerTextDownload(
  filename: string,
  content: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function HistoryView() {
  const router = useRouter();
  const store = useCadenceStore();
  const todayIso = getTodayKstIso();
  const userGoals = useMemo(
    () => resolvePreferences(store.programState).goals,
    [store.programState],
  );

  const [activeMonth, setActiveMonth] = useState<string>(todayIso.slice(0, 7));
  const [selectedCalDate, setSelectedCalDate] = useState<string | null>(null);

  // Inline PR Editing
  const [editingPrMetric, setEditingPrMetric] =
    useState<PersonalRecordMetric | null>(null);
  const [prInputDraft, setPrInputDraft] = useState<string>("");
  const [prError, setPrError] = useState<string | null>(null);

  // Inline Run Editing & Pagination
  const [editingRunId, setEditingRunId] = useState<string | null>(null);
  const [showAllRuns, setShowAllRuns] = useState(false);

  const [copiedNotice, setCopiedNotice] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteChecked, setDeleteChecked] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Calendar grid (Mon-first)
  const calendarCells = useMemo(() => {
    const firstIso = `${activeMonth}-01`;
    const firstDow = getDayOfWeekIndex(firstIso);
    const leadingBlanks = firstDow === 0 ? 6 : firstDow - 1;
    const totalDays = getDaysInYearMonth(activeMonth);

    const cells: Array<{
      date: string | null;
      dayNum: number | null;
      hasStrength: boolean;
      hasRun: boolean;
      hasRestOverride: boolean;
    }> = Array.from({ length: leadingBlanks }, () => ({
      date: null,
      dayNum: null,
      hasStrength: false,
      hasRun: false,
      hasRestOverride: false,
    }));

    for (let d = 1; d <= totalDays; d += 1) {
      const date = `${activeMonth}-${String(d).padStart(2, "0")}`;
      const hasStrength =
        store.sessions.some(
          (s) =>
            s.date === date &&
            s.sessionType === "strength" &&
            s.status === "completed",
        ) || store.sets.some((s) => s.date === date);
      const hasRun = store.runningLogs.some((r) => r.date === date);
      const hasRestOverride = store.sessions.some(
        (s) => s.date === date && s.sessionType === "rest_override",
      );
      cells.push({
        date,
        dayNum: d,
        hasStrength,
        hasRun,
        hasRestOverride,
      });
    }
    return cells;
  }, [activeMonth, store.sessions, store.sets, store.runningLogs]);

  const monthStats = useMemo(() => {
    const activeDays = calendarCells.filter((c) => c.date !== null);
    return {
      strengthDays: activeDays.filter((c) => c.hasStrength).length,
      runDays: activeDays.filter((c) => c.hasRun).length,
      restOverrides: activeDays.filter((c) => c.hasRestOverride).length,
    };
  }, [calendarCells]);

  // Personal Record Summary
  const prSummary = useMemo(() => {
    const best10k = store.personalRecords
      .filter((r) => r.metric === "run_10k_sec")
      .reduce<number | null>(
        (min, r) => (min === null || r.valueNum < min ? r.valueNum : min),
        null,
      );
    const best5k = store.personalRecords
      .filter((r) => r.metric === "run_5k_sec")
      .reduce<number | null>(
        (min, r) => (min === null || r.valueNum < min ? r.valueNum : min),
        null,
      );
    const bestPullup = store.personalRecords
      .filter((r) => r.metric === "pullup_max_reps")
      .reduce<number | null>(
        (max, r) => (max === null || r.valueNum > max ? r.valueNum : max),
        null,
      );
    const bestPushup = store.personalRecords
      .filter((r) => r.metric === "pushup_max_reps")
      .reduce<number | null>(
        (max, r) => (max === null || r.valueNum > max ? r.valueNum : max),
        null,
      );
    return { best10k, best5k, bestPullup, bestPushup };
  }, [store.personalRecords]);

  function handleOpenPrEditor(metric: PersonalRecordMetric) {
    setPrError(null);
    if (editingPrMetric === metric) {
      setEditingPrMetric(null);
      return;
    }
    setEditingPrMetric(metric);
    if (metric === "run_10k_sec") {
      setPrInputDraft(prSummary.best10k ? formatDuration(prSummary.best10k) : "");
    } else if (metric === "run_5k_sec") {
      setPrInputDraft(prSummary.best5k ? formatDuration(prSummary.best5k) : "");
    } else if (metric === "pullup_max_reps") {
      setPrInputDraft(prSummary.bestPullup ? String(prSummary.bestPullup) : "");
    } else {
      setPrInputDraft(prSummary.bestPushup ? String(prSummary.bestPushup) : "");
    }
  }

  function handleSavePr(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPrMetric) return;
    setPrError(null);

    const trimmed = prInputDraft.trim();
    if (!trimmed) {
      saveManualPersonalRecord(editingPrMetric, null);
      setEditingPrMetric(null);
      return;
    }

    const meta = PERSONAL_RECORD_LABELS[editingPrMetric];
    if (meta.unit === "time") {
      const sec = parseDurationInput(trimmed);
      if (sec === null || sec < 300 || sec > 14400) {
        setPrError("분:초 형식(예: 48:11 또는 23:20)으로 입력해 주세요.");
        return;
      }
      saveManualPersonalRecord(editingPrMetric, sec);
      setEditingPrMetric(null);
      return;
    }

    const reps = Math.trunc(Number(trimmed));
    if (!Number.isFinite(reps) || reps < 0 || reps > 300) {
      setPrError("0~300 사이의 횟수를 입력해 주세요.");
      return;
    }
    saveManualPersonalRecord(editingPrMetric, reps > 0 ? reps : null);
    setEditingPrMetric(null);
  }

  // Weekly running volume vs +10% guide
  const volumeStatus = useMemo(() => {
    const monday = getMondayOfIsoWeek(todayIso);
    const sunday = addCalendarDays(monday, 6);
    const prevMonday = addCalendarDays(monday, -7);
    const prevSunday = addCalendarDays(monday, -1);

    const thisWeekKm = sumWeeklyRunningKm(store.runningLogs, monday, sunday);
    const prevWeekKm = sumWeeklyRunningKm(
      store.runningLogs,
      prevMonday,
      prevSunday,
    );
    return evaluateWeeklyVolumeGuardrail(
      thisWeekKm,
      prevWeekKm > 0 ? prevWeekKm : null,
    );
  }, [store.runningLogs, todayIso]);

  const orderedRuns = useMemo(
    () => [...store.runningLogs].sort((a, b) => b.date.localeCompare(a.date)),
    [store.runningLogs],
  );
  const visibleRuns = showAllRuns ? orderedRuns : orderedRuns.slice(0, 5);

  const selectedDaySummary = useMemo(() => {
    if (!selectedCalDate) return null;
    const daySets = store.sets.filter((s) => s.date === selectedCalDate);
    const dayRuns = store.runningLogs.filter((r) => r.date === selectedCalDate);
    const isRestOverride = store.sessions.some(
      (s) => s.date === selectedCalDate && s.sessionType === "rest_override",
    );

    const exerciseSummary = Array.from(
      new Set(daySets.map((s) => s.exercise)),
    ).map((ex) => {
      const count = daySets.filter((s) => s.exercise === ex).length;
      return `${EXERCISE_CATALOG[ex].label} ${count}세트`;
    });

    return {
      date: selectedCalDate,
      exerciseSummary,
      dayRuns,
      isRestOverride,
    };
  }, [selectedCalDate, store.sets, store.runningLogs, store.sessions]);

  function handleExportCsv() {
    const csv = formatWorkoutsCsv(store.sets, store.runningLogs);
    triggerTextDownload(
      `cadence-workouts-${todayIso}.csv`,
      csv,
      "text/csv;charset=utf-8",
    );
  }

  function handleExportMarkdown() {
    const md = formatWorkoutsMarkdown({
      exportedOn: todayIso,
      programState: store.programState,
      personalRecords: store.personalRecords,
      sessions: store.sessions,
      sets: store.sets,
      runningLogs: store.runningLogs,
    });
    triggerTextDownload(
      `cadence-summary-${todayIso}.md`,
      md,
      "text/markdown;charset=utf-8",
    );
  }

  async function handleCopyMarkdown() {
    const md = formatWorkoutsMarkdown({
      exportedOn: todayIso,
      programState: store.programState,
      personalRecords: store.personalRecords,
      sessions: store.sessions,
      sets: store.sets,
      runningLogs: store.runningLogs,
    });
    try {
      await navigator.clipboard.writeText(md);
      setCopiedNotice("클립보드에 복사했어요.");
      window.setTimeout(() => setCopiedNotice(null), 2500);
    } catch {
      setCopiedNotice("파일 다운로드를 이용해 주세요.");
    }
  }

  async function handleSignOut() {
    if (!hasSupabaseEnv()) return;
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/sign-in");
    router.refresh();
  }

  async function handleConfirmDeleteAccount() {
    if (!deleteChecked) return;
    setDeleting(true);
    const res = await deleteMyAccountCloudAction();
    if (res.ok) {
      router.push("/sign-in?deleted=1");
      router.refresh();
    } else {
      setDeleting(false);
    }
  }

  const prCards: ReadonlyArray<{
    metric: PersonalRecordMetric;
    title: string;
    valueText: string;
    goalText: string;
  }> = [
    {
      metric: "run_10k_sec",
      title: "10km 최고",
      valueText: prSummary.best10k ? formatDuration(prSummary.best10k) : "-",
      goalText: `목표 ${formatDuration(userGoals.run10kTargetSec)}`,
    },
    {
      metric: "run_5k_sec",
      title: "5km 최고",
      valueText: prSummary.best5k ? formatDuration(prSummary.best5k) : "-",
      goalText: `목표 ${formatDuration(userGoals.run5kTargetSec)}`,
    },
    {
      metric: "pullup_max_reps",
      title: "턱걸이 최대",
      valueText: prSummary.bestPullup ? `${prSummary.bestPullup}회` : "-",
      goalText: `목표 ${userGoals.pullupTargetReps}회`,
    },
    {
      metric: "pushup_max_reps",
      title: "팔굽혀펴기 최대",
      valueText: prSummary.bestPushup ? `${prSummary.bestPushup}회` : "-",
      goalText: `목표 ${userGoals.pushupTargetReps}회`,
    },
  ];

  return (
    <div className="mx-auto max-w-md space-y-4 px-4 pt-4 pb-32">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">기록</h1>
      </header>

      {/* 1. Editable Personal Record Board */}
      <section className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-semibold">최고 기록</h2>
          <span className="text-[11px] text-muted">항목을 눌러 수정</span>
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-2">
          {prCards.map((item) => {
            const active = editingPrMetric === item.metric;
            return (
              <button
                key={item.metric}
                type="button"
                onClick={() => handleOpenPrEditor(item.metric)}
                className={`rounded-xl border p-3 text-left transition-colors ${
                  active
                    ? "border-accent bg-surface-muted"
                    : "border-transparent bg-background hover:border-border"
                }`}
              >
                <p className="text-xs text-muted">{item.title}</p>
                <p className="mt-0.5 font-mono text-lg font-semibold">
                  {item.valueText}
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-muted">
                  {item.goalText}
                </p>
              </button>
            );
          })}
        </div>

        {editingPrMetric && (
          <form
            onSubmit={handleSavePr}
            className="mt-3 space-y-2 border-t border-border pt-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold">
                {PERSONAL_RECORD_LABELS[editingPrMetric].label} 수정
              </span>
              <button
                type="button"
                onClick={() => {
                  saveManualPersonalRecord(editingPrMetric, null);
                  setEditingPrMetric(null);
                }}
                className="text-warning-fg underline underline-offset-4"
              >
                기록 비우기
              </button>
            </div>

            <div className="flex items-center gap-2">
              <input
                type={
                  PERSONAL_RECORD_LABELS[editingPrMetric].unit === "reps"
                    ? "number"
                    : "text"
                }
                inputMode={
                  PERSONAL_RECORD_LABELS[editingPrMetric].unit === "reps"
                    ? "numeric"
                    : "text"
                }
                placeholder={
                  PERSONAL_RECORD_LABELS[editingPrMetric].unit === "reps"
                    ? "횟수 입력 (예: 12)"
                    : "분:초 입력 (예: 48:30)"
                }
                value={prInputDraft}
                onChange={(e) => setPrInputDraft(e.target.value)}
                className="min-h-[42px] flex-1 rounded-xl border border-border bg-background px-3 font-mono text-sm"
              />
              <button
                type="submit"
                className="min-h-[42px] rounded-xl bg-accent px-4 font-semibold text-accent-foreground"
              >
                저장
              </button>
            </div>

            {prError && (
              <p className="rounded-xl bg-warning-bg px-3 py-2 text-warning-fg">
                {prError}
              </p>
            )}
          </form>
        )}
      </section>

      {/* 2. Tappable Monthly Calendar */}
      <section className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-center justify-between">
          <button
            type="button"
            aria-label="이전 달"
            onClick={() => {
              setActiveMonth((m) => shiftYearMonth(m, -1));
              setSelectedCalDate(null);
            }}
            className="min-h-[40px] min-w-[40px] rounded-xl border border-border bg-background font-mono text-sm"
          >
            &lt;
          </button>
          <div className="text-center">
            <h2 className="font-mono text-sm font-semibold">{activeMonth}</h2>
            <p className="mt-0.5 text-[11px] text-muted">
              근력 {monthStats.strengthDays} · 러닝 {monthStats.runDays} · 쉼{" "}
              {monthStats.restOverrides}
            </p>
          </div>
          <button
            type="button"
            aria-label="다음 달"
            onClick={() => {
              setActiveMonth((m) => shiftYearMonth(m, 1));
              setSelectedCalDate(null);
            }}
            className="min-h-[40px] min-w-[40px] rounded-xl border border-border bg-background font-mono text-sm"
          >
            &gt;
          </button>
        </div>

        <div className="mt-2.5 grid grid-cols-7 gap-1 text-center text-[11px] text-muted">
          {WEEKDAY_HEADERS.map((w) => (
            <span key={w} className="py-1">
              {w}
            </span>
          ))}
        </div>

        <div className="mt-1 grid grid-cols-7 gap-1">
          {calendarCells.map((cell, idx) => {
            if (!cell.date) {
              return <div key={`blank-${idx}`} className="h-10" />;
            }
            const isToday = cell.date === todayIso;
            const isSelected = cell.date === selectedCalDate;
            return (
              <button
                key={cell.date}
                type="button"
                onClick={() =>
                  setSelectedCalDate((prev) =>
                    prev === cell.date ? null : cell.date,
                  )
                }
                className={`flex h-10 flex-col items-center justify-center rounded-xl border text-xs transition-colors ${
                  isSelected
                    ? "border-accent bg-accent text-accent-foreground"
                    : isToday
                      ? "border-accent/60 bg-surface-muted/70 font-semibold"
                      : "border-transparent bg-background/50"
                }`}
              >
                <span className="font-mono text-xs">{cell.dayNum}</span>
                <div className="mt-0.5 flex items-center gap-1">
                  {cell.hasStrength && (
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        isSelected ? "bg-accent-foreground" : "bg-accent"
                      }`}
                    />
                  )}
                  {cell.hasRun && (
                    <span
                      className={`h-1.5 w-2.5 rounded-full ${
                        isSelected
                          ? "bg-accent-foreground/85"
                          : "bg-foreground/70"
                      }`}
                    />
                  )}
                  {cell.hasRestOverride &&
                    !cell.hasStrength &&
                    !cell.hasRun && (
                      <span className="h-1.5 w-1.5 rounded-full border border-muted" />
                    )}
                </div>
              </button>
            );
          })}
        </div>

        {selectedDaySummary && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-surface-muted/70 px-3 py-2.5 text-xs">
            <div className="min-w-0">
              <p className="font-mono font-semibold">{selectedDaySummary.date}</p>
              <p className="mt-0.5 truncate text-muted">
                {selectedDaySummary.exerciseSummary.length > 0 ||
                selectedDaySummary.dayRuns.length > 0
                  ? [
                      ...selectedDaySummary.exerciseSummary,
                      ...selectedDaySummary.dayRuns.map(
                        (r) => `러닝 ${r.distanceKm}km`,
                      ),
                    ].join(" · ")
                  : selectedDaySummary.isRestOverride
                    ? "쉬어가기"
                    : "기록 없음"}
              </p>
            </div>
            <Link
              href={`/today?date=${selectedDaySummary.date}`}
              className="inline-flex min-h-[36px] shrink-0 items-center rounded-lg border border-border bg-surface px-2.5 font-medium text-foreground"
            >
              열기 · 수정
            </Link>
          </div>
        )}
      </section>

      {/* 3. Running Log List with Inline Edit/Delete */}
      <section className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-semibold">러닝 기록</h2>
          <span className="font-mono text-xs text-muted">
            이번 주 {volumeStatus.currentWeekKm}km
            {volumeStatus.safeCapKm !== null
              ? ` / 상한 ${volumeStatus.safeCapKm}km`
              : ""}
          </span>
        </div>

        {volumeStatus.message && (
          <p className="mt-2 rounded-xl bg-warning-bg px-3 py-2 text-xs text-warning-fg">
            {volumeStatus.message}
          </p>
        )}

        {orderedRuns.length === 0 ? (
          <p className="mt-2.5 rounded-xl bg-background/70 px-3 py-3.5 text-center text-xs text-muted">
            저장된 러닝 기록이 없어요.
          </p>
        ) : (
          <ul className="mt-2.5 space-y-2">
            {visibleRuns.map((run) => {
              const isEditing = editingRunId === run.id;
              return (
                <li key={run.id} className="space-y-2">
                  <div className="rounded-xl border border-border bg-background/70 p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-muted">{run.date}</span>
                        <span className="font-semibold text-foreground">
                          {run.distanceKm}km · {formatDuration(run.durationSec)}
                        </span>
                        <span className="font-mono text-muted">
                          {formatPace(run.paceSecKm)}
                        </span>
                        {run.isPr && (
                          <span className="rounded-md bg-accent px-1.5 py-0.5 text-[10px] font-semibold text-accent-foreground">
                            PR
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setEditingRunId(isEditing ? null : run.id)
                        }
                        className="min-h-[34px] shrink-0 rounded-lg border border-border bg-surface px-2.5 font-medium text-foreground"
                      >
                        {isEditing ? "닫기" : "수정"}
                      </button>
                    </div>

                    {(run.avgHr || run.cadenceSpm || run.split5kSec || run.notes) && (
                      <div className="mt-1 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[11px] text-muted">
                        {run.avgHr && <span>심박 {run.avgHr}</span>}
                        {run.cadenceSpm && <span>케이던스 {run.cadenceSpm}</span>}
                        {run.split5kSec && (
                          <span>5k {formatDuration(run.split5kSec)}</span>
                        )}
                        {run.notes && <span>{run.notes}</span>}
                      </div>
                    )}
                  </div>

                  {isEditing && (
                    <RunLogSheet
                      date={run.date}
                      sessionType="easy_run"
                      defaultRunType={run.runType}
                      defaultDistanceKm={run.distanceKm}
                      existingLog={run}
                      onUpdated={() => setEditingRunId(null)}
                      onDeleted={() => setEditingRunId(null)}
                      onCancel={() => setEditingRunId(null)}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {orderedRuns.length > 5 && (
          <button
            type="button"
            onClick={() => setShowAllRuns((v) => !v)}
            className="mt-2.5 min-h-[38px] w-full rounded-xl border border-border bg-background text-xs font-medium text-muted"
          >
            {showAllRuns
              ? "최근 5개만 보기"
              : `이전 기록 더보기 (${orderedRuns.length - 5}개)`}
          </button>
        )}
      </section>

      {/* 4. Compact Export & Account */}
      <section className="space-y-3 rounded-2xl border border-border bg-surface p-4 text-xs">
        <div>
          <h2 className="text-sm font-semibold">데이터 · 계정</h2>
          <div className="mt-2 grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={handleExportCsv}
              className="min-h-[40px] rounded-xl border border-border bg-background font-medium"
            >
              CSV 저장
            </button>
            <button
              type="button"
              onClick={handleExportMarkdown}
              className="min-h-[40px] rounded-xl border border-border bg-background font-medium"
            >
              MD 저장
            </button>
            <button
              type="button"
              onClick={() => void handleCopyMarkdown()}
              className="min-h-[40px] rounded-xl border border-border bg-background font-medium"
            >
              요약 복사
            </button>
          </div>
          {copiedNotice && (
            <p className="mt-1.5 font-medium text-accent">{copiedNotice}</p>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
          <span className="truncate text-muted">
            {store.account.signedIn
              ? (store.account.email ?? "Google 계정 연동됨")
              : "로컬 저장 모드"}
          </span>
          {store.account.signedIn ? (
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="min-h-[38px] shrink-0 rounded-xl border border-border px-3 font-medium"
            >
              로그아웃
            </button>
          ) : (
            <Link
              href="/sign-in"
              className="inline-flex min-h-[38px] shrink-0 items-center rounded-xl border border-border px-3 font-medium"
            >
              로그인
            </Link>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-muted">
          <div className="flex items-center gap-3">
            <Link href="/changelog" className="underline underline-offset-4">
              업데이트 내역
            </Link>
            <Link href="/privacy" className="underline underline-offset-4">
              개인정보 처리방침
            </Link>
          </div>

          {store.account.signedIn && (
            <button
              type="button"
              onClick={() => setShowDeleteConfirm((v) => !v)}
              className="min-h-[36px] text-warning-fg underline underline-offset-4"
            >
              데이터 삭제
            </button>
          )}
        </div>

        {showDeleteConfirm && store.account.signedIn && (
          <div className="space-y-2.5 rounded-xl bg-warning-bg p-3 text-warning-fg">
            <p>
              모든 운동·러닝·최고 기록과 설정이 즉시 영구 삭제되며 복구할 수
              없어요.
            </p>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={deleteChecked}
                onChange={(e) => setDeleteChecked(e.target.checked)}
                className="h-4 w-4"
              />
              <span>영구 삭제에 동의합니다</span>
            </label>
            <button
              type="button"
              disabled={!deleteChecked || deleting}
              onClick={() => void handleConfirmDeleteAccount()}
              className="min-h-[42px] w-full rounded-xl bg-foreground font-semibold text-background disabled:opacity-40"
            >
              {deleting ? "삭제 중..." : "영구 삭제 실행"}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
