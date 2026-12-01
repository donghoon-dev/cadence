"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  addCalendarDays,
  evaluateWeeklyVolumeGuardrail,
  formatDuration,
  formatPace,
  formatWorkoutsCsv,
  formatWorkoutsMarkdown,
  getDayOfWeekIndex,
  resolvePreferences,
  sumWeeklyRunningKm,
} from "@/domain";
import { createClient } from "@/lib/supabase/client";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import {
  getMondayOfIsoWeek,
  getTodayKstIso,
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
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteChecked, setDeleteChecked] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Calendar grid (Mon-first)
  const calendarCells = useMemo(() => {
    const firstIso = `${activeMonth}-01`;
    const firstDow = getDayOfWeekIndex(firstIso); // 0=Sun..6=Sat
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

  // Recent final-set strength trend
  const upperBodyTrend = useMemo(() => {
    const grouped = new Map<
      string,
      { date: string; pullupReps: number | null; pushupReps: number | null }
    >();
    for (const s of store.sets) {
      if (s.exercise !== "pullup" && s.exercise !== "pushup") continue;
      if (s.reps === null) continue;
      const prev = grouped.get(s.date) ?? {
        date: s.date,
        pullupReps: null,
        pushupReps: null,
      };
      if (s.exercise === "pullup") {
        prev.pullupReps = Math.max(prev.pullupReps ?? 0, s.reps);
      } else {
        prev.pushupReps = Math.max(prev.pushupReps ?? 0, s.reps);
      }
      grouped.set(s.date, prev);
    }
    return [...grouped.values()]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 6);
  }, [store.sets]);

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
      setCopiedNotice("요약 마크다운을 클립보드에 복사했어요.");
      window.setTimeout(() => setCopiedNotice(null), 2500);
    } catch {
      setCopiedNotice("복사에 실패했어요. 파일 내보내기를 이용해 주세요.");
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

  const orderedRuns = useMemo(
    () => [...store.runningLogs].sort((a, b) => b.date.localeCompare(a.date)),
    [store.runningLogs],
  );

  return (
    <div className="mx-auto max-w-md space-y-5 px-4 pt-5 pb-32">
      <header>
        <p className="text-xs font-medium tracking-wide text-muted uppercase">
          Cadence · 운동 기록
        </p>
        <h1 className="mt-0.5 text-xl font-semibold tracking-tight">
          수행 기록 및 최고 기록
        </h1>
      </header>

      {/* Monthly Adherence Dot Calendar */}
      <section className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-center justify-between">
          <button
            type="button"
            aria-label="이전 달"
            onClick={() => setActiveMonth((m) => shiftYearMonth(m, -1))}
            className="min-h-[44px] min-w-[44px] rounded-xl border border-border bg-background font-mono text-sm"
          >
            &lt;
          </button>
          <div className="text-center">
            <h2 className="font-mono text-sm font-semibold">{activeMonth}</h2>
            <p className="mt-0.5 text-[11px] text-muted">
              근력 {monthStats.strengthDays}일 · 러닝 {monthStats.runDays}일 · 쉬어가기{" "}
              {monthStats.restOverrides}일
            </p>
          </div>
          <button
            type="button"
            aria-label="다음 달"
            onClick={() => setActiveMonth((m) => shiftYearMonth(m, 1))}
            className="min-h-[44px] min-w-[44px] rounded-xl border border-border bg-background font-mono text-sm"
          >
            &gt;
          </button>
        </div>

        <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[11px] text-muted">
          {WEEKDAY_HEADERS.map((w) => (
            <span key={w} className="py-1">
              {w}
            </span>
          ))}
        </div>

        <div className="mt-1 grid grid-cols-7 gap-1">
          {calendarCells.map((cell, idx) => {
            if (!cell.date) {
              return <div key={`blank-${idx}`} className="h-11" />;
            }
            const isToday = cell.date === todayIso;
            return (
              <div
                key={cell.date}
                className={`flex h-11 flex-col items-center justify-center rounded-xl border text-xs ${
                  isToday
                    ? "border-accent bg-surface-muted/70 font-semibold"
                    : "border-transparent bg-background/50"
                }`}
              >
                <span className="font-mono text-xs">{cell.dayNum}</span>
                <div className="mt-1 flex items-center gap-1">
                  {cell.hasStrength && (
                    <span
                      title="근력"
                      className="h-1.5 w-1.5 rounded-full bg-accent"
                    />
                  )}
                  {cell.hasRun && (
                    <span
                      title="러닝"
                      className="h-1.5 w-3 rounded-full bg-foreground/70"
                    />
                  )}
                  {cell.hasRestOverride &&
                    !cell.hasStrength &&
                    !cell.hasRun && (
                      <span
                        title="쉬어가기"
                        className="h-1.5 w-1.5 rounded-full border border-muted"
                      />
                    )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-3 flex items-center justify-center gap-4 border-t border-border pt-2.5 text-[11px] text-muted">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-accent" /> 근력
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-3.5 rounded-full bg-foreground/70" /> 러닝
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full border border-muted" /> 쉬어가기
          </span>
        </div>
      </section>

      {/* Personal Record Board */}
      <section className="rounded-2xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">개인 최고 기록 (PR)</h2>
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <div className="rounded-xl bg-background p-3">
            <p className="text-xs text-muted">10km 최고 기록</p>
            <p className="mt-1 font-mono text-lg font-semibold">
              {prSummary.best10k ? formatDuration(prSummary.best10k) : "-"}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-muted">
              목표 {formatDuration(userGoals.run10kTargetSec)}
            </p>
          </div>

          <div className="rounded-xl bg-background p-3">
            <p className="text-xs text-muted">5km 최고 기록</p>
            <p className="mt-1 font-mono text-lg font-semibold">
              {prSummary.best5k ? formatDuration(prSummary.best5k) : "-"}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-muted">
              목표 {formatDuration(userGoals.run5kTargetSec)}
            </p>
          </div>

          <div className="rounded-xl bg-background p-3">
            <p className="text-xs text-muted">턱걸이 1세트 최대</p>
            <p className="mt-1 font-mono text-lg font-semibold">
              {prSummary.bestPullup ? `${prSummary.bestPullup}회` : "-"}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-muted">
              목표 {userGoals.pullupTargetReps}회
            </p>
          </div>

          <div className="rounded-xl bg-background p-3">
            <p className="text-xs text-muted">팔굽혀펴기 1세트 최대</p>
            <p className="mt-1 font-mono text-lg font-semibold">
              {prSummary.bestPushup ? `${prSummary.bestPushup}회` : "-"}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-muted">
              목표 {userGoals.pushupTargetReps}회
            </p>
          </div>
        </div>
      </section>

      {/* Weekly Running Volume + Running Log List */}
      <section className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-semibold">주간 러닝 거리 및 기록</h2>
          <span className="font-mono text-xs text-muted">
            이번 주 {volumeStatus.currentWeekKm}km
            {volumeStatus.safeCapKm !== null
              ? ` / 권장 상한 ${volumeStatus.safeCapKm}km (+10%)`
              : ""}
          </span>
        </div>

        {volumeStatus.message && (
          <p className="mt-2 rounded-xl bg-warning-bg px-3 py-2 text-xs text-warning-fg">
            {volumeStatus.message}
          </p>
        )}

        {orderedRuns.length === 0 ? (
          <p className="mt-3 rounded-xl bg-background/70 px-3 py-4 text-center text-xs text-muted">
            아직 저장된 러닝 기록이 없어요. 오늘 탭에서 첫 러닝을 기록해 보세요.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {orderedRuns.map((run) => (
              <li
                key={run.id}
                className="rounded-xl border border-border bg-background/70 p-3 text-xs"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-muted">{run.date}</span>
                    <span className="font-semibold text-foreground">
                      {run.distanceKm}km · {formatDuration(run.durationSec)}
                    </span>
                    {run.isPr && (
                      <span className="rounded-md bg-accent px-1.5 py-0.5 text-[10px] font-semibold text-accent-foreground">
                        PR
                      </span>
                    )}
                  </div>
                  <span className="font-mono font-semibold">
                    {formatPace(run.paceSecKm)}
                  </span>
                </div>

                <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted">
                  {run.cadenceSpm && <span>케이던스 {run.cadenceSpm}spm</span>}
                  {run.avgHr && <span>평균 심박 {run.avgHr}bpm</span>}
                  {run.hrDrop1Min && (
                    <span>1분 회복 -{run.hrDrop1Min}bpm</span>
                  )}
                  {run.split5kSec && (
                    <span>5km 구간 {formatDuration(run.split5kSec)}</span>
                  )}
                </div>
                {run.notes && (
                  <p className="mt-1 text-[11px] text-muted">{run.notes}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Upper-Body Trend */}
      {upperBodyTrend.length > 0 && (
        <section className="rounded-2xl border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold">최근 상체 세트 최고 횟수 추이</h2>
          <ul className="mt-2.5 space-y-1.5 text-xs">
            {upperBodyTrend.map((row) => (
              <li
                key={row.date}
                className="flex items-center justify-between rounded-xl bg-background px-3 py-2"
              >
                <span className="font-mono text-muted">{row.date}</span>
                <span className="font-mono font-medium">
                  턱걸이 {row.pullupReps ?? "-"}회 · 팔굽혀펴기{" "}
                  {row.pushupReps ?? "-"}회
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Portable Data Export */}
      <section className="rounded-2xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">데이터 내보내기</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          개인 백업이나 스프레드시트·외부 코칭 분석에 활용할 수 있도록 운동
          기록을 CSV 또는 Markdown 파일로 내보냅니다.
        </p>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[44px] rounded-xl border border-border bg-background text-xs font-semibold"
          >
            CSV 다운로드
          </button>
          <button
            type="button"
            onClick={handleExportMarkdown}
            className="min-h-[44px] rounded-xl border border-border bg-background text-xs font-semibold"
          >
            Markdown 다운로드
          </button>
          <button
            type="button"
            onClick={() => void handleCopyMarkdown()}
            className="col-span-2 min-h-[44px] rounded-xl bg-surface-muted text-xs font-medium text-foreground"
          >
            요약 Markdown 클립보드 복사
          </button>
        </div>

        {copiedNotice && (
          <p className="mt-2 text-xs font-medium text-accent">{copiedNotice}</p>
        )}
      </section>

      {/* Account & Privacy */}
      <section className="rounded-2xl border border-border bg-surface p-4 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">계정 및 개인정보</h2>
            <p className="mt-0.5 text-muted">
              {store.account.signedIn
                ? `클라우드 동기화 중 (${store.account.email ?? "Google 계정"})`
                : "로컬 브라우저 저장 모드"}
            </p>
          </div>
          {store.account.signedIn ? (
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="min-h-[44px] rounded-xl border border-border px-3 font-medium"
            >
              로그아웃
            </button>
          ) : (
            <Link
              href="/sign-in"
              className="inline-flex min-h-[44px] items-center rounded-xl border border-border px-3 font-medium"
            >
              로그인
            </Link>
          )}
        </div>

        <div className="mt-3 flex items-center justify-between border-t border-border pt-3 text-muted">
          <Link href="/privacy" className="underline underline-offset-4">
            개인정보 처리방침
          </Link>

          {store.account.signedIn && (
            <button
              type="button"
              onClick={() => setShowDeleteConfirm((v) => !v)}
              className="min-h-[44px] text-warning-fg underline underline-offset-4"
            >
              운동 데이터 영구 삭제
            </button>
          )}
        </div>

        {showDeleteConfirm && store.account.signedIn && (
          <div className="mt-3 space-y-2.5 rounded-xl bg-warning-bg p-3 text-warning-fg">
            <p>
              실행하면 Cadence에 저장된 모든 운동 데이터(근력·러닝 기록, 최고
              기록, 루틴 설정)가 즉시 영구 삭제되며 복구할 수 없어요.
            </p>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={deleteChecked}
                onChange={(e) => setDeleteChecked(e.target.checked)}
                className="h-4 w-4"
              />
              <span>모든 Cadence 운동 기록 영구 삭제에 동의합니다</span>
            </label>
            <button
              type="button"
              disabled={!deleteChecked || deleting}
              onClick={() => void handleConfirmDeleteAccount()}
              className="min-h-[44px] w-full rounded-xl bg-foreground font-semibold text-background disabled:opacity-40"
            >
              {deleting ? "삭제 처리 중..." : "운동 데이터 영구 삭제 실행"}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
