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
import {
  clearLocalStoreCache,
  syncWithCloud,
  useCadenceStore,
} from "@/lib/workout-store";
import { deleteMyAccountCloudAction } from "@/server/workout-actions";

const WEEKDAY_HEADERS = ["월", "화", "수", "목", "금", "토", "일"] as const;

const SHORT_ACTIVITY_LABELS: Record<ActivityKey, string> = {
  pushup: "팔굽",
  squat: "스쿼트",
  pullup: "풀업",
  run: "달리기",
};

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
  const [visibleHistoryCount, setVisibleHistoryCount] = useState(6);

  const [calendarOpen, setCalendarOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);

  const [calYear, setCalYear] = useState<number>(now.getFullYear());
  const [calMonth0, setCalMonth0] = useState<number>(now.getMonth());
  const [selectedCalDate, setSelectedCalDate] = useState<string>(todayIso);

  const [confirmDeleteStep, setConfirmDeleteStep] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);

  const activeActivityIndex = Math.max(
    0,
    ACTIVITY_KEYS.indexOf(selectedActivity),
  );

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
  const maxChartVal = Math.max(1, ...chartPoints.map((pt) => pt.value));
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
      if (store.sync.pendingCount > 0) {
        const res = await syncWithCloud();
        if (res.pendingCount > 0) {
          setAccountError(
            "클라우드에 아직 올라가지 않은 기록이 있어요. 연결을 확인한 뒤 동기화를 마치고 로그아웃해 주세요.",
          );
          return;
        }
      }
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

  const activeDayDelta = weekly.thisWeekActiveDays - weekly.lastWeekActiveDays;

  return (
    <div className="mx-auto max-w-md space-y-6 px-5 pt-5 pb-28">
      {/* 1. Weekly Summary Header + Flat 2x2 Grid */}
      <section className="space-y-3">
        <header className="flex items-baseline justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">이번 주</h1>
            <p className="text-xs text-muted">
              {formatShortMonthDay(weekly.weekStart)} ~{" "}
              {formatShortMonthDay(weekly.weekEnd)}
            </p>
          </div>
          <p className="text-right text-xs tabular-nums text-muted">
            <span className="font-semibold text-foreground">
              {weekly.thisWeekActiveDays}일
            </span>{" "}
            운동
            {weekly.thisWeekTotalDurationSec > 0
              ? ` · ${formatDurationCompact(weekly.thisWeekTotalDurationSec)}`
              : ""}
            {weekly.lastWeekActiveDays > 0
              ? ` · 지난주 ${activeDayDelta > 0 ? `+${activeDayDelta}` : activeDayDelta}일`
              : ""}
          </p>
        </header>

        <div className="grid grid-cols-2 gap-x-6 gap-y-4 border-y border-hairline py-4">
          {weekly.items.map((item) => {
            const hasThisWeek = item.thisWeekTotal > 0;
            const hasEither =
              item.thisWeekTotal > 0 || item.lastWeekTotal > 0;
            const sign = item.delta > 0 ? "+" : "";
            const isSelected = selectedActivity === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setSelectedActivity(item.key);
                  setVisibleHistoryCount(6);
                }}
                className="pressable text-left"
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`flex items-center gap-1.5 text-xs ${
                      isSelected ? "font-semibold text-foreground" : "text-muted"
                    }`}
                  >
                    <span>{item.label}</span>
                    {isSelected && (
                      <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                    )}
                  </span>
                  {item.thisWeekDurationSec > 0 && (
                    <span className="text-[11px] tabular-nums text-muted">
                      {formatDurationCompact(item.thisWeekDurationSec)}
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span
                    className={`text-[26px] leading-tight font-semibold tracking-[-0.03em] tabular-nums ${
                      hasThisWeek ? "text-foreground" : "text-foreground/22"
                    }`}
                  >
                    {item.thisWeekTotal}
                    <span className="ml-0.5 text-xs font-normal text-muted">
                      {item.unit}
                    </span>
                  </span>
                  {hasEither && (
                    <span
                      className={`text-xs tabular-nums ${
                        item.delta > 0
                          ? "font-semibold text-accent"
                          : "text-muted"
                      }`}
                    >
                      {item.delta === 0
                        ? "동일"
                        : `${sign}${item.delta}${item.unit}`}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Per-Activity Trend & Personal Bests */}
      <section className="space-y-4">
        {/* Sliding iOS-Style Segmented Control */}
        <div
          role="tablist"
          aria-label="종목별 추이 선택"
          className="relative grid grid-cols-4 rounded-2xl bg-surface-muted/90 p-1"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/4)] rounded-[12px] bg-surface shadow-[var(--shadow-soft)] transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]"
            style={{
              transform: `translateX(${activeActivityIndex * 100}%)`,
            }}
          />
          {ACTIVITY_KEYS.map((key) => {
            const active = selectedActivity === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={ACTIVITY_META[key].label}
                onClick={() => {
                  setSelectedActivity(key);
                  setVisibleHistoryCount(6);
                }}
                className={`relative z-10 min-h-[38px] rounded-[12px] text-[13px] transition-colors duration-200 ${
                  active
                    ? "font-semibold text-foreground"
                    : "font-medium text-muted hover:text-foreground"
                }`}
              >
                {SHORT_ACTIVITY_LABELS[key]}
              </button>
            );
          })}
        </div>

        {/* Flat 3-Column KPI Strip */}
        <div className="grid grid-cols-3 text-center">
          <div className="px-2">
            <p className="text-[11px] text-muted">누적</p>
            <p className="mt-0.5 text-[20px] font-semibold tracking-[-0.02em] tabular-nums">
              {series.cumulativeValue.toLocaleString()}
              <span className="ml-0.5 text-xs font-normal text-muted">
                {series.unit}
              </span>
            </p>
            <p className="text-[11px] text-muted">{series.activeDays}일</p>
          </div>

          <div className="border-x border-hairline px-2">
            <p className="text-[11px] text-muted">
              {selectedActivity === "run" ? "최장 거리" : "하루 최다"}
            </p>
            <p className="mt-0.5 text-[20px] font-semibold tracking-[-0.02em] tabular-nums">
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

          <div className="px-2">
            <p className="text-[11px] text-muted">
              {selectedActivity === "run" ? "최고 페이스" : "1세트 최고"}
            </p>
            <p className="mt-0.5 text-[20px] font-semibold tracking-[-0.02em] tabular-nums">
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
                  : "1km 이상"
                : series.bestSingleSetReps !== null
                  ? "단일 세트"
                  : "기록 전"}
            </p>
          </div>
        </div>

        {/* Clean High-Contrast Bar Chart */}
        {chartPoints.length > 0 ? (
          <div className="flex h-32 items-end gap-2 px-1 pt-4 pb-1">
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
                  className="pressable flex h-full flex-1 flex-col items-center justify-end gap-1.5"
                >
                  <span
                    className={`text-[10px] tabular-nums ${
                      isLatest
                        ? "font-semibold text-accent"
                        : "font-medium text-muted"
                    }`}
                  >
                    {pt.value}
                  </span>
                  <div className="flex w-full flex-1 items-end justify-center border-b border-hairline">
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={`w-full max-w-[24px] rounded-t-md transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        isLatest
                          ? "bg-accent"
                          : "bg-foreground/15 dark:bg-foreground/18"
                      }`}
                    />
                  </div>
                  <span
                    className={`text-[10px] tabular-nums ${
                      isLatest ? "font-medium text-foreground" : "text-muted"
                    }`}
                  >
                    {formatShortMonthDay(pt.date)}
                  </span>
                </Link>
              );
            })}
          </div>
        ) : (
          <p className="py-6 text-center text-xs text-muted">
            아직 {ACTIVITY_META[selectedActivity].label} 기록이 없어요
          </p>
        )}

        {/* Full-Row Interactive Date Rows */}
        {recentReversed.length > 0 && (
          <div className="divide-y divide-hairline border-t border-hairline">
            {recentReversed.slice(0, visibleHistoryCount).map((pt) => {
              const sign =
                pt.deltaFromPrev !== null && pt.deltaFromPrev > 0 ? "+" : "";
              const detailText =
                selectedActivity === "run"
                  ? pt.durationSec > 0
                    ? `${formatDuration(pt.durationSec)}${
                        pt.paceSecKm !== null
                          ? ` · ${formatPace(pt.paceSecKm)}`
                          : ""
                      }`
                    : ""
                  : `${pt.isTotalOnly ? "총합" : `${pt.entryCount}세트`}${
                      pt.durationSec > 0
                        ? ` · ${formatDurationCompact(pt.durationSec)}`
                        : ""
                    }`;

              return (
                <Link
                  key={pt.date}
                  href={`/today?date=${pt.date}&activity=${selectedActivity}`}
                  className="flex min-h-[54px] items-center justify-between gap-2 px-0.5 py-2.5 transition-colors active:bg-surface-muted/40"
                >
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2">
                      <span className="w-[38px] shrink-0 text-xs tabular-nums text-muted">
                        {formatShortMonthDay(pt.date)}
                      </span>
                      <span className="text-[15px] font-semibold tabular-nums">
                        {pt.value}
                        <span className="ml-0.5 text-xs font-normal text-muted">
                          {series.unit}
                        </span>
                      </span>
                      {pt.deltaFromPrev !== null && (
                        <span
                          className={`text-xs tabular-nums ${
                            pt.deltaFromPrev > 0
                              ? "font-semibold text-accent"
                              : "text-muted"
                          }`}
                        >
                          {pt.deltaFromPrev === 0
                            ? "동일"
                            : `${sign}${pt.deltaFromPrev}${series.unit}`}
                        </span>
                      )}
                    </div>
                    {detailText && (
                      <p className="mt-0.5 pl-[46px] text-xs text-muted">
                        {detailText}
                      </p>
                    )}
                  </div>

                  <span
                    aria-hidden="true"
                    className="shrink-0 pl-2 text-base text-muted/45"
                  >
                    ›
                  </span>
                </Link>
              );
            })}

            {recentReversed.length > visibleHistoryCount && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setVisibleHistoryCount((c) => c + 10)}
                  className="pressable min-h-[42px] w-full text-xs font-medium text-muted hover:text-foreground"
                >
                  이전 내역 더 보기 ({recentReversed.length - visibleHistoryCount}
                  건)
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 3. Collapsible Monthly Calendar & Data/Account Footer */}
      <section className="divide-y divide-hairline border-t border-hairline">
        {/* Monthly Calendar Accordion */}
        <div>
          <button
            type="button"
            onClick={() => setCalendarOpen((prev) => !prev)}
            className="flex min-h-[48px] w-full items-center justify-between text-xs font-medium text-foreground"
          >
            <span>
              월간 달력 ({calYear}년 {calMonth0 + 1}월 · {activeDaysInMonth}일
              운동)
            </span>
            <span
              className={`text-muted transition-transform duration-200 ${
                calendarOpen ? "rotate-180" : ""
              }`}
            >
              ▾
            </span>
          </button>

          {calendarOpen && (
            <div className="animate-sheet-in space-y-3 pb-4">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  aria-label="이전 달"
                  onClick={() => stepMonth(-1)}
                  className="pressable flex h-9 w-9 items-center justify-center rounded-full text-lg text-muted hover:text-foreground active:bg-surface-muted"
                >
                  ‹
                </button>
                <span className="text-xs font-semibold">
                  {calYear}년 {calMonth0 + 1}월
                </span>
                <button
                  type="button"
                  aria-label="다음 달"
                  onClick={() => stepMonth(1)}
                  className="pressable flex h-9 w-9 items-center justify-center rounded-full text-lg text-muted hover:text-foreground active:bg-surface-muted"
                >
                  ›
                </button>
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
                      className={`pressable flex min-h-[42px] flex-col items-center justify-center rounded-xl text-xs transition-colors ${
                        isSelected
                          ? "bg-accent font-semibold text-accent-foreground"
                          : !cell.inCurrentMonth
                            ? "text-muted/35"
                            : isToday
                              ? "bg-surface-muted font-medium text-foreground"
                              : "text-foreground active:bg-surface-muted"
                      }`}
                    >
                      <span className="tabular-nums">{cell.dayNumber}</span>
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

              <div className="flex items-center justify-between gap-3 rounded-2xl bg-surface p-3.5 shadow-[var(--shadow-soft)] ring-1 ring-hairline">
                <div className="min-w-0 space-y-0.5">
                  <p className="text-xs font-semibold">
                    {formatKoreanDateHeader(selectedCalDate)}
                  </p>
                  {selectedDateOverview.hasAnyActivity ? (
                    selectedDateOverview.items.map((item) => (
                      <p key={item.key} className="text-xs text-muted">
                        <span className="font-medium text-foreground">
                          {item.label} {item.primaryText}
                        </span>
                        {item.secondaryText ? ` · ${item.secondaryText}` : ""}
                      </p>
                    ))
                  ) : (
                    <p className="text-xs text-muted">기록된 운동이 없어요</p>
                  )}
                </div>

                <Link
                  href={`/today?date=${selectedCalDate}`}
                  className="pressable flex min-h-[36px] shrink-0 items-center rounded-full bg-accent px-3.5 text-xs font-semibold text-accent-foreground"
                >
                  열기
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* Data Export & Account Accordion */}
        <div>
          <button
            type="button"
            onClick={() => setManageOpen((prev) => !prev)}
            className="flex min-h-[48px] w-full items-center justify-between text-xs font-medium text-muted"
          >
            <span>데이터 내보내기 · 계정</span>
            <span
              className={`transition-transform duration-200 ${
                manageOpen ? "rotate-180" : ""
              }`}
            >
              ▾
            </span>
          </button>

          {manageOpen && (
            <div className="animate-sheet-in space-y-3 pb-4">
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
                  className="pressable min-h-[42px] rounded-xl bg-surface-muted/75 text-xs font-medium text-foreground"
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
                  className="pressable min-h-[42px] rounded-xl bg-surface-muted/75 text-xs font-medium text-foreground"
                >
                  Markdown 내보내기
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-muted">
                <div className="min-w-0">
                  <span className="block truncate">
                    {store.account.signedIn
                      ? (store.account.email ?? "클라우드 동기화 연결됨")
                      : store.account.configured &&
                          store.sync.status === "auth_required"
                        ? "세션 만료 · 다시 로그인 필요"
                        : "로컬 저장 모드"}
                  </span>
                  {store.sync.pendingCount > 0 && (
                    <span className="mt-0.5 block text-[11px] font-medium text-accent">
                      기기에 미동기화 기록 {store.sync.pendingCount}건 보관 중
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {store.sync.pendingCount > 0 && store.account.signedIn && (
                    <button
                      type="button"
                      onClick={() => void syncWithCloud()}
                      className="pressable min-h-[34px] rounded-full bg-accent-soft px-3 font-semibold text-accent"
                    >
                      지금 동기화
                    </button>
                  )}
                  {store.account.signedIn ? (
                    <button
                      type="button"
                      onClick={() => void handleSignOut()}
                      className="pressable min-h-[34px] rounded-full bg-surface-muted/75 px-3 font-medium text-foreground"
                    >
                      로그아웃
                    </button>
                  ) : (
                    store.account.configured && (
                      <Link
                        href="/sign-in"
                        className="pressable flex min-h-[34px] items-center rounded-full bg-surface-muted/75 px-3 font-medium text-foreground"
                      >
                        로그인
                      </Link>
                    )
                  )}

                  {!confirmDeleteStep ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteStep(true)}
                      className="min-h-[34px] rounded-full px-2 text-muted hover:text-foreground"
                    >
                      전체 삭제
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={() => void handleDeleteAllData()}
                        className="pressable min-h-[34px] rounded-full bg-warning-bg px-3 font-semibold text-warning-fg disabled:opacity-50"
                      >
                        {deleting ? "삭제 중..." : "영구 삭제 확인"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteStep(false)}
                        className="min-h-[34px] rounded-full bg-surface-muted px-2.5 text-muted"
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

              <div className="flex items-center gap-4 pt-1 text-xs text-muted">
                <Link
                  href="/changelog"
                  className="underline underline-offset-4"
                >
                  변경 이력
                </Link>
                <Link href="/privacy" className="underline underline-offset-4">
                  개인정보 처리방침
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
