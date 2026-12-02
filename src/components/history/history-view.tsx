"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ACTIVITY_KEYS,
  ACTIVITY_META,
  type ActivityKey,
  collectActiveDatesSet,
  computeActivitySeries,
  computeWeeklyComparison,
  exportDailySummariesCsv,
  exportSummaryMarkdown,
  formatDuration,
  formatDurationCompact,
  formatKoreanDateHeader,
  formatPace,
  formatShortMonthDay,
  getMonthCalendarGrid,
  summarizeDateOverview,
  toIsoDate,
} from "@/domain";
import { createClient } from "@/lib/supabase/client";
import { clearLocalStoreCache, useCadenceStore } from "@/lib/workout-store";
import { deleteMyAccountCloudAction } from "@/server/workout-actions";

const WEEKDAY_HEADERS = ["월", "화", "수", "목", "금", "토", "일"] as const;

function downloadTextFile(filename: string, content: string, mime: string) {
  if (typeof window === "undefined") return;
  const blob = new Blob([content], { type: `${mime};charset=utf-8;` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function HistoryView() {
  const router = useRouter();
  const store = useCadenceStore();
  const now = new Date();
  const todayIso = toIsoDate(now);

  const [selectedActivity, setSelectedActivity] =
    useState<ActivityKey>("pushup");
  const [visibleHistoryCount, setVisibleHistoryCount] = useState(8);

  const [calYear, setCalYear] = useState<number>(now.getFullYear());
  const [calMonth0, setCalMonth0] = useState<number>(now.getMonth());
  const [selectedCalDate, setSelectedCalDate] = useState<string>(todayIso);

  const [confirmDeleteStep, setConfirmDeleteStep] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);

  const weekly = computeWeeklyComparison(
    todayIso,
    store.sets,
    store.durations,
    store.runningLogs,
  );

  const series = computeActivitySeries(
    selectedActivity,
    store.sets,
    store.durations,
    store.runningLogs,
  );

  const chartPoints = series.pointsChronological.slice(-10);
  const maxChartVal = Math.max(
    1,
    ...chartPoints.map((pt) => pt.value),
  );
  const recentReversed = [...series.pointsChronological].reverse();

  const calendarCells = getMonthCalendarGrid(calYear, calMonth0);
  const activeDatesSet = collectActiveDatesSet(store.sets, store.runningLogs);
  const monthPrefix = `${calYear}-${String(calMonth0 + 1).padStart(2, "0")}-`;
  const activeDaysInMonth = Array.from(activeDatesSet).filter((d) =>
    d.startsWith(monthPrefix),
  ).length;

  const selectedDateOverview = summarizeDateOverview(
    selectedCalDate,
    store.sets,
    store.durations,
    store.runningLogs,
  );

  function stepMonth(delta: number) {
    const dt = new Date(calYear, calMonth0 + delta, 1, 12, 0, 0, 0);
    setCalYear(dt.getFullYear());
    setCalMonth0(dt.getMonth());
  }

  async function handleSignOut() {
    setAccountError(null);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      clearLocalStoreCache();
      router.push("/sign-in");
      router.refresh();
    } catch (err) {
      setAccountError(
        err instanceof Error ? err.message : "로그아웃에 실패했어요.",
      );
    }
  }

  async function handleDeleteAllData() {
    setDeleting(true);
    setAccountError(null);
    if (store.account.signedIn) {
      const res = await deleteMyAccountCloudAction();
      if (!res.ok) {
        setAccountError(res.error ?? "데이터 삭제에 실패했어요.");
        setDeleting(false);
        return;
      }
      clearLocalStoreCache();
      router.push("/sign-in?deleted=1");
      router.refresh();
      return;
    }

    clearLocalStoreCache();
    setConfirmDeleteStep(false);
    setDeleting(false);
  }

  return (
    <div className="mx-auto max-w-md space-y-5 px-4 pt-5 pb-32">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">기록</h1>
        <p className="mt-0.5 text-xs text-muted">
          주간 누적 비교와 종목별 증감 추이를 확인해요
        </p>
      </header>

      {/* 1. Weekly Cumulative Comparison */}
      <section className="space-y-3 rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">이번 주 누적</h2>
            <p className="text-xs text-muted">
              {formatShortMonthDay(weekly.weekStart)} ~{" "}
              {formatShortMonthDay(weekly.weekEnd)}
            </p>
          </div>
          <div className="text-right">
            <p className="font-mono text-xs font-semibold tabular-nums">
              {weekly.thisWeekActiveDays}일 운동
              {weekly.thisWeekTotalDurationSec > 0
                ? ` · ${formatDurationCompact(weekly.thisWeekTotalDurationSec)}`
                : ""}
            </p>
            <p className="text-[11px] text-muted">
              지난주 {weekly.lastWeekActiveDays}일
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {weekly.items.map((item) => {
            const hasThisWeek = item.thisWeekTotal > 0;
            const hasEither =
              item.thisWeekTotal > 0 || item.lastWeekTotal > 0;
            const sign = item.delta > 0 ? "+" : "";
            return (
              <div
                key={item.key}
                className="rounded-xl border border-border bg-background p-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-muted">
                    {item.label}
                  </span>
                  {item.thisWeekDurationSec > 0 && (
                    <span className="font-mono text-[11px] tabular-nums text-muted">
                      {formatDurationCompact(item.thisWeekDurationSec)}
                    </span>
                  )}
                </div>
                <p
                  className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
                    hasThisWeek ? "text-foreground" : "text-muted/60"
                  }`}
                >
                  {item.thisWeekTotal}
                  <span className="ml-0.5 text-xs font-normal text-muted">
                    {item.unit}
                  </span>
                </p>
                <p
                  className={`mt-0.5 text-[11px] ${
                    item.delta > 0 ? "font-medium text-accent" : "text-muted"
                  }`}
                >
                  {!hasEither
                    ? "기록 없음"
                    : item.delta === 0
                      ? `지난주와 동일 (${item.lastWeekTotal}${item.unit})`
                      : `지난주 대비 ${sign}${item.delta}${item.unit}`}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Per-Activity Trend & Personal Bests */}
      <section className="space-y-4 rounded-2xl border border-border bg-surface p-4">
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-surface-muted p-1">
          {ACTIVITY_KEYS.map((key) => {
            const active = selectedActivity === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setSelectedActivity(key);
                  setVisibleHistoryCount(8);
                }}
                className={`min-h-[38px] rounded-lg text-xs font-medium transition-colors ${
                  active
                    ? "bg-surface font-semibold text-foreground shadow-xs"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {ACTIVITY_META[key].label}
              </button>
            );
          })}
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-background p-2.5">
            <p className="text-[11px] text-muted">누적 합계</p>
            <p className="mt-0.5 font-mono text-base font-semibold tabular-nums">
              {series.cumulativeValue.toLocaleString()}
              <span className="ml-0.5 text-xs font-normal text-muted">
                {series.unit}
              </span>
            </p>
            <p className="text-[11px] text-muted">
              {series.activeDays}일
              {series.cumulativeDurationSec > 0
                ? ` · ${formatDurationCompact(series.cumulativeDurationSec)}`
                : ""}
            </p>
          </div>

          <div className="rounded-xl bg-background p-2.5">
            <p className="text-[11px] text-muted">
              {selectedActivity === "run" ? "최장 일일 거리" : "하루 최다"}
            </p>
            <p className="mt-0.5 font-mono text-base font-semibold tabular-nums">
              {series.bestDailyValue !== null ? (
                <>
                  {series.bestDailyValue}
                  <span className="ml-0.5 text-xs font-normal text-muted">
                    {series.unit}
                  </span>
                </>
              ) : (
                "—"
              )}
            </p>
            <p className="text-[11px] text-muted">
              {series.bestDailyDate
                ? formatShortMonthDay(series.bestDailyDate)
                : "기록 전"}
            </p>
          </div>

          <div className="rounded-xl bg-background p-2.5">
            <p className="text-[11px] text-muted">
              {selectedActivity === "run" ? "최고 페이스" : "단일 세트 최고"}
            </p>
            <p className="mt-0.5 font-mono text-base font-semibold tabular-nums">
              {selectedActivity === "run" ? (
                series.bestPaceSecKm !== null ? (
                  formatPace(series.bestPaceSecKm)
                ) : (
                  "—"
                )
              ) : series.bestSingleSetReps !== null ? (
                <>
                  {series.bestSingleSetReps}
                  <span className="ml-0.5 text-xs font-normal text-muted">
                    개
                  </span>
                </>
              ) : (
                "—"
              )}
            </p>
            <p className="text-[11px] text-muted">
              {selectedActivity === "run"
                ? series.bestPaceDate
                  ? formatShortMonthDay(series.bestPaceDate)
                  : "1km 이상 기준"
                : series.bestSingleSetReps !== null
                  ? "1세트 기준"
                  : "기록 전"}
            </p>
          </div>
        </div>

        {/* Visual Bar Chart of last 10 active days */}
        {chartPoints.length > 0 ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>최근 {chartPoints.length}회 추이</span>
              <span>탭하면 해당 날짜로 이동</span>
            </div>
            <div className="flex h-36 items-end gap-1.5 rounded-xl border border-border bg-background px-2.5 pt-5 pb-2">
              {chartPoints.map((pt, idx) => {
                const heightPct = Math.max(
                  12,
                  Math.round((pt.value / maxChartVal) * 100),
                );
                const isLatest = idx === chartPoints.length - 1;
                return (
                  <Link
                    key={pt.date}
                    href={`/today?date=${pt.date}&activity=${selectedActivity}`}
                    className="flex h-full flex-1 flex-col items-center justify-end gap-1"
                  >
                    <span className="font-mono text-[10px] font-medium tabular-nums text-foreground">
                      {pt.value}
                    </span>
                    <div className="flex w-full flex-1 items-end justify-center">
                      <div
                        style={{ height: `${heightPct}%` }}
                        className={`w-full max-w-[26px] rounded-t-md transition-all ${
                          isLatest ? "bg-accent" : "bg-accent/45"
                        }`}
                      />
                    </div>
                    <span className="font-mono text-[10px] tabular-nums text-muted">
                      {formatShortMonthDay(pt.date)}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        ) : (
          <p className="rounded-xl bg-background py-6 text-center text-xs text-muted">
            아직 {ACTIVITY_META[selectedActivity].label} 기록이 없어요
          </p>
        )}

        {/* Recent Activity Dates List */}
        {recentReversed.length > 0 && (
          <div className="space-y-2 border-t border-border pt-3">
            <span className="text-xs font-medium text-muted">일자별 내역</span>
            <div className="space-y-1.5">
              {recentReversed.slice(0, visibleHistoryCount).map((pt) => {
                const sign =
                  pt.deltaFromPrev !== null && pt.deltaFromPrev > 0 ? "+" : "";
                return (
                  <div
                    key={pt.date}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-muted">
                          {pt.date}
                        </span>
                        <span className="font-mono text-sm font-semibold tabular-nums">
                          {pt.value}
                          {series.unit}
                        </span>
                        {pt.deltaFromPrev !== null && (
                          <span
                            className={`font-mono text-xs tabular-nums ${
                              pt.deltaFromPrev > 0
                                ? "font-medium text-accent"
                                : "text-muted"
                            }`}
                          >
                            ({pt.deltaFromPrev === 0
                              ? "동일"
                              : `${sign}${pt.deltaFromPrev}${series.unit}`})
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-muted">
                        {selectedActivity === "run"
                          ? pt.durationSec > 0
                            ? `${formatDuration(pt.durationSec)}${
                                pt.paceSecKm !== null
                                  ? ` · ${formatPace(pt.paceSecKm)}`
                                  : ""
                              }`
                            : "시간 미입력"
                          : `${
                              pt.isTotalOnly ? "총합 기록" : `${pt.entryCount}세트`
                            }${
                              pt.durationSec > 0
                                ? ` · ${formatDurationCompact(pt.durationSec)}`
                                : ""
                            }`}
                      </p>
                    </div>

                    <Link
                      href={`/today?date=${pt.date}&activity=${selectedActivity}`}
                      className="flex min-h-[36px] shrink-0 items-center rounded-lg border border-border bg-surface px-2.5 text-xs font-medium text-foreground"
                    >
                      수정
                    </Link>
                  </div>
                );
              })}
            </div>

            {recentReversed.length > visibleHistoryCount && (
              <button
                type="button"
                onClick={() => setVisibleHistoryCount((c) => c + 10)}
                className="min-h-[40px] w-full rounded-xl border border-border bg-background text-xs font-medium text-muted"
              >
                이전 내역 더 보기 ({recentReversed.length - visibleHistoryCount}
                건)
              </button>
            )}
          </div>
        )}
      </section>

      {/* 3. Monthly Calendar */}
      <section className="space-y-3 rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="이전 달"
              onClick={() => stepMonth(-1)}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-background text-sm"
            >
              ‹
            </button>
            <h2 className="px-1 text-sm font-semibold">
              {calYear}년 {calMonth0 + 1}월
            </h2>
            <button
              type="button"
              aria-label="다음 달"
              onClick={() => stepMonth(1)}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-background text-sm"
            >
              ›
            </button>
          </div>
          <span className="text-xs font-medium text-muted">
            이번 달 {activeDaysInMonth}일 운동
          </span>
        </div>

        <div className="grid grid-cols-7 text-center text-[11px] font-medium text-muted">
          {WEEKDAY_HEADERS.map((w) => (
            <span key={w} className="py-1">
              {w}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1">
          {calendarCells.map((cell) => {
            const active = activeDatesSet.has(cell.date);
            const isSelected = cell.date === selectedCalDate;
            const isToday = cell.date === todayIso;
            return (
              <button
                key={cell.date}
                type="button"
                onClick={() => setSelectedCalDate(cell.date)}
                className={`flex min-h-[42px] flex-col items-center justify-center rounded-xl text-xs transition-colors ${
                  isSelected
                    ? "bg-accent font-semibold text-accent-foreground"
                    : !cell.inCurrentMonth
                      ? "text-muted/40"
                      : isToday
                        ? "bg-surface-muted font-medium text-foreground"
                        : "text-foreground active:bg-surface-muted"
                }`}
              >
                <span className="font-mono tabular-nums">{cell.dayNumber}</span>
                <span
                  className={`mt-0.5 h-1.5 w-1.5 rounded-full ${
                    active
                      ? isSelected
                        ? "bg-accent-foreground"
                        : "bg-accent"
                      : "bg-transparent"
                  }`}
                />
              </button>
            );
          })}
        </div>

        {/* Tapped date summary */}
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background p-3">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-semibold">
              {formatKoreanDateHeader(selectedCalDate)}
            </p>
            {selectedDateOverview.hasAnyActivity ? (
              <div className="space-y-0.5">
                {selectedDateOverview.items.map((item) => (
                  <p key={item.key} className="text-xs text-muted">
                    <span className="font-medium text-foreground">
                      {item.label} {item.primaryText}
                    </span>
                    {item.secondaryText ? ` · ${item.secondaryText}` : ""}
                  </p>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted">기록된 운동이 없어요</p>
            )}
          </div>

          <Link
            href={`/today?date=${selectedCalDate}`}
            className="flex min-h-[40px] shrink-0 items-center rounded-xl bg-accent px-3 text-xs font-semibold text-accent-foreground"
          >
            열기 · 수정
          </Link>
        </div>
      </section>

      {/* 4. Export & Account Footer */}
      <section className="space-y-3 rounded-2xl border border-border bg-surface p-4">
        <h2 className="text-xs font-semibold text-muted">데이터 관리</h2>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                `cadence-${todayIso}.csv`,
                exportDailySummariesCsv(
                  store.sets,
                  store.durations,
                  store.runningLogs,
                ),
                "text/csv",
              )
            }
            className="min-h-[42px] rounded-xl border border-border bg-background text-xs font-medium text-foreground active:bg-surface-muted"
          >
            CSV 내보내기
          </button>
          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                `cadence-${todayIso}.md`,
                exportSummaryMarkdown(
                  todayIso,
                  store.sets,
                  store.durations,
                  store.runningLogs,
                ),
                "text/markdown",
              )
            }
            className="min-h-[42px] rounded-xl border border-border bg-background text-xs font-medium text-foreground active:bg-surface-muted"
          >
            Markdown 내보내기
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted">
          <span className="truncate">
            {store.account.signedIn
              ? store.account.email ?? "클라우드 동기화 연결됨"
              : "로컬 저장 모드"}
          </span>

          <div className="flex items-center gap-2">
            {store.account.signedIn ? (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="min-h-[36px] rounded-lg border border-border px-2.5 font-medium text-foreground"
              >
                로그아웃
              </button>
            ) : (
              store.account.configured && (
                <Link
                  href="/sign-in"
                  className="flex min-h-[36px] items-center rounded-lg border border-border px-2.5 font-medium text-foreground"
                >
                  로그인
                </Link>
              )
            )}

            {!confirmDeleteStep ? (
              <button
                type="button"
                onClick={() => setConfirmDeleteStep(true)}
                className="min-h-[36px] rounded-lg px-2 text-muted hover:text-foreground"
              >
                전체 삭제
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleDeleteAllData()}
                  className="min-h-[36px] rounded-lg bg-warning-bg px-2.5 font-semibold text-warning-fg disabled:opacity-50"
                >
                  {deleting ? "삭제 중..." : "영구 삭제 확인"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteStep(false)}
                  className="min-h-[36px] rounded-lg border border-border px-2 text-muted"
                >
                  취소
                </button>
              </div>
            )}
          </div>
        </div>

        {accountError && (
          <p className="text-xs text-warning-fg">{accountError}</p>
        )}

        <div className="flex items-center gap-4 border-t border-border/70 pt-2.5 text-xs text-muted">
          <Link href="/changelog" className="underline underline-offset-4">
            변경 이력
          </Link>
          <Link href="/privacy" className="underline underline-offset-4">
            개인정보 처리방침
          </Link>
        </div>
      </section>
    </div>
  );
}
