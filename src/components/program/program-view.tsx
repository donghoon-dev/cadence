"use client";

import { useState } from "react";
import {
  EXERCISE_CATALOG,
  STRENGTH_EXERCISE_ORDER,
  evaluateMaxTestReminder,
  evaluateUpperBodyGoals,
  getDefaultLongRunKmForWeek,
  resolveCycleWeekPlan,
} from "@/domain";
import {
  enableUpperBodyMaintenanceMode,
  getTodayKstIso,
  recordMaxRepTestResult,
  setExerciseStage,
  updateCyclePreferences,
  useCadenceStore,
} from "@/lib/workout-store";

export function ProgramView() {
  const store = useCadenceStore();
  const todayIso = getTodayKstIso();
  const { programState, personalRecords } = store;

  const upperGoals = evaluateUpperBodyGoals(personalRecords);
  const maxTestReminder = evaluateMaxTestReminder(
    programState.lastMaxTestDate,
    todayIso,
    programState.upperBodyMode,
  );

  const [showTestForm, setShowTestForm] = useState(false);
  const [pullupInput, setPullupInput] = useState(
    String(upperGoals.pullupMax || 14),
  );
  const [pushupInput, setPushupInput] = useState(
    String(upperGoals.pushupMax || 20),
  );

  const pullupPct = Math.min(
    100,
    Math.round((upperGoals.pullupMax / upperGoals.pullupGoal) * 100),
  );
  const pushupPct = Math.min(
    100,
    Math.round((upperGoals.pushupMax / upperGoals.pushupGoal) * 100),
  );

  function handleSaveMaxTest(e: React.FormEvent) {
    e.preventDefault();
    const pull = Math.max(0, Math.trunc(Number(pullupInput) || 0));
    const push = Math.max(0, Math.trunc(Number(pushupInput) || 0));
    if (pull <= 0 && push <= 0) return;
    recordMaxRepTestResult(todayIso, pull, push);
    setShowTestForm(false);
  }

  return (
    <div className="mx-auto max-w-md space-y-5 px-4 pt-5 pb-32">
      <header>
        <p className="text-xs font-medium tracking-wide text-muted uppercase">
          Cadence · Progression
        </p>
        <h1 className="mt-0.5 text-xl font-semibold tracking-tight">
          단계 사다리 및 러닝 주기
        </h1>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          횟수를 끝없이 늘리지 않고, 기준을 채우면 한 단계 높은 동작으로 이동합니다.
        </p>
      </header>

      {/* Upper-Body Goal & Maintenance Card */}
      <section className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">상체 목표 및 유지 모드</h2>
            <p className="mt-0.5 text-xs text-muted">
              턱걸이 18회 · 팔굽혀펴기 35회 달성 시 유지 모드로 전환
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (programState.upperBodyMode === "maintenance") {
                updateCyclePreferences({ upperBodyMode: "progressing" });
                setExerciseStage("pullup", {
                  variation: "standard",
                  consecutiveFails: 0,
                });
                setExerciseStage("pushup", {
                  variation: "standard",
                  consecutiveFails: 0,
                });
              } else {
                enableUpperBodyMaintenanceMode();
              }
            }}
            className={`min-h-[44px] shrink-0 rounded-xl border px-3 text-xs font-semibold ${
              programState.upperBodyMode === "maintenance"
                ? "border-accent bg-accent text-accent-foreground"
                : "border-border bg-background text-foreground"
            }`}
          >
            {programState.upperBodyMode === "maintenance"
              ? "유지 모드 켜짐"
              : "유지 모드 전환"}
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <div>
            <div className="flex justify-between text-xs">
              <span className="font-medium">턱걸이 1세트 최대</span>
              <span className="font-mono text-muted">
                {upperGoals.pullupMax} / {upperGoals.pullupGoal}회
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-muted">
              <div
                className="h-full rounded-full bg-accent transition-all"
                style={{ width: `${pullupPct}%` }}
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs">
              <span className="font-medium">팔굽혀펴기 1세트 최대</span>
              <span className="font-mono text-muted">
                {upperGoals.pushupMax} / {upperGoals.pushupGoal}회
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-muted">
              <div
                className="h-full rounded-full bg-accent transition-all"
                style={{ width: `${pushupPct}%` }}
              />
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-border pt-3 text-xs">
          <span className="text-muted">
            최근 측정일: {programState.lastMaxTestDate ?? "미측정"}
            {maxTestReminder.daysSinceLastTest !== null
              ? ` (${maxTestReminder.daysSinceLastTest}일 경과 · 4~6주 주기)`
              : ""}
          </span>
          <button
            type="button"
            onClick={() => setShowTestForm((v) => !v)}
            className="min-h-[44px] shrink-0 rounded-xl border border-border px-3 font-medium text-foreground"
          >
            {showTestForm ? "닫기" : "재측정 입력"}
          </button>
        </div>

        {showTestForm && (
          <form
            onSubmit={handleSaveMaxTest}
            className="mt-3 grid grid-cols-2 gap-2.5 border-t border-border pt-3"
          >
            <label className="block">
              <span className="text-xs text-muted">턱걸이 최대 (회)</span>
              <input
                type="number"
                inputMode="numeric"
                min="1"
                max="50"
                value={pullupInput}
                onChange={(e) => setPullupInput(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
              />
            </label>
            <label className="block">
              <span className="text-xs text-muted">팔굽혀펴기 최대 (회)</span>
              <input
                type="number"
                inputMode="numeric"
                min="1"
                max="100"
                value={pushupInput}
                onChange={(e) => setPushupInput(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
              />
            </label>
            <button
              type="submit"
              className="col-span-2 min-h-[44px] rounded-xl bg-accent text-xs font-semibold text-accent-foreground"
            >
              기록 업데이트
            </button>
          </form>
        )}
      </section>

      {/* Exercise Variation Ladders */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold">근력 · 코어 동작 사다리</h2>
        {STRENGTH_EXERCISE_ORDER.map((exerciseKey) => {
          const def = EXERCISE_CATALOG[exerciseKey];
          const activeStage = programState.exerciseStages[exerciseKey];

          return (
            <article
              key={exerciseKey}
              className="rounded-2xl border border-border bg-surface p-4"
            >
              <div className="flex items-baseline justify-between">
                <h3 className="text-base font-semibold">{def.label}</h3>
                <span className="text-xs text-muted">
                  휴식 {def.restSecRange[0]}~{def.restSecRange[1]}초
                </span>
              </div>

              {def.safetyNote && (
                <p className="mt-1.5 text-xs leading-relaxed text-muted">
                  {def.safetyNote}
                </p>
              )}

              <ol className="mt-3 space-y-2">
                {def.variations.map((v) => {
                  const isActive = activeStage.variation === v.key;
                  return (
                    <li
                      key={v.key}
                      className={`rounded-xl border p-3 transition-colors ${
                        isActive
                          ? "border-accent bg-surface-muted/80"
                          : "border-border bg-background/60"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-semibold text-muted">
                              {v.isMaintenanceStage
                                ? "M"
                                : `${v.stageNumber}단계`}
                            </span>
                            <span className="text-xs font-semibold text-foreground">
                              {v.label}
                            </span>
                            {v.isPrimaryGoalStage && (
                              <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-semibold text-accent">
                                1차 코어 목표
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 font-mono text-xs text-muted">
                            {v.prescriptionSummary}
                          </p>
                          <p className="mt-1 text-xs leading-relaxed text-muted">
                            기준: {v.promotionCriterion}
                          </p>
                        </div>

                        {isActive ? (
                          <span className="shrink-0 rounded-lg bg-accent px-2.5 py-1 text-[11px] font-semibold text-accent-foreground">
                            현재 단계
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setExerciseStage(exerciseKey, {
                                variation: v.key,
                                consecutiveFails: 0,
                              })
                            }
                            className="min-h-[44px] shrink-0 rounded-xl border border-border bg-surface px-2.5 text-xs font-medium text-muted hover:text-foreground"
                          >
                            선택
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </article>
          );
        })}
      </section>

      {/* 8-Week Running Cycle Board */}
      <section className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">8주 러닝 사이클 보드</h2>
            <p className="mt-0.5 text-xs text-muted">
              10km 목표 47:59 (4&apos;47&quot;/km) · 5km 목표 22:59 (4&apos;35&quot;/km)
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              updateCyclePreferences({
                nextPointType:
                  programState.nextPointType === "interval"
                    ? "tempo"
                    : "interval",
              })
            }
            className="min-h-[44px] shrink-0 rounded-xl border border-border bg-background px-3 text-xs font-semibold"
          >
            이번 주 포인트:{" "}
            {programState.nextPointType === "interval" ? "인터벌" : "템포"}
          </button>
        </div>

        <div className="mt-3 flex items-center justify-between rounded-xl bg-surface-muted/70 px-3 py-2 text-xs">
          <span className="text-muted">토요일 기준 장거리</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                updateCyclePreferences({
                  longRunKm: Math.max(8, programState.longRunKm - 1),
                })
              }
              className="min-h-[44px] min-w-[44px] rounded-xl border border-border bg-surface font-mono font-semibold"
            >
              -
            </button>
            <span className="min-w-[48px] text-center font-mono font-semibold">
              {programState.longRunKm}km
            </span>
            <button
              type="button"
              onClick={() =>
                updateCyclePreferences({
                  longRunKm: Math.min(24, programState.longRunKm + 1),
                })
              }
              className="min-h-[44px] min-w-[44px] rounded-xl border border-border bg-surface font-mono font-semibold"
            >
              +
            </button>
          </div>
        </div>

        <div className="mt-3 space-y-2">
          {Array.from({ length: 8 }, (_, idx) => {
            const weekNum = idx + 1;
            const isCurrent = programState.runCycleWeek === weekNum;
            const intervalPlan = resolveCycleWeekPlan(weekNum, "interval");
            const tempoPlan = resolveCycleWeekPlan(weekNum, "tempo");

            return (
              <div
                key={weekNum}
                className={`rounded-xl border p-3 text-xs ${
                  isCurrent
                    ? "border-accent bg-surface-muted/80"
                    : "border-border bg-background/60"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-foreground">
                      {intervalPlan.label}
                    </span>
                    <span className="font-mono text-muted">
                      토 {intervalPlan.defaultLongRunKm}km
                    </span>
                  </div>

                  {isCurrent ? (
                    <span className="rounded-lg bg-accent px-2.5 py-1 text-[11px] font-semibold text-accent-foreground">
                      진행 주차
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        updateCyclePreferences({
                          runCycleWeek: weekNum,
                          longRunKm: getDefaultLongRunKmForWeek(weekNum),
                        })
                      }
                      className="min-h-[44px] rounded-xl border border-border bg-surface px-2.5 font-medium text-muted"
                    >
                      주차 변경
                    </button>
                  )}
                </div>

                <p className="mt-1 text-muted">
                  인터벌 주: {intervalPlan.pointRun.summary}
                </p>
                {!intervalPlan.isTestWeek && (
                  <p className="mt-0.5 text-muted">
                    템포 주: {tempoPlan.pointRun.summary}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
