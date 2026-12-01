"use client";

import { useState } from "react";
import {
  type RunType,
  type RunningLog,
  calculatePaceSecPerKm,
  formatDuration,
  formatPace,
  parseDurationInput,
} from "@/domain";
import {
  type RecordRunResult,
  deleteRunningLogEntry,
  recordRunningLogEntry,
  updateRunningLogEntry,
} from "@/lib/workout-store";

const RUN_TYPE_OPTIONS: readonly { value: RunType; label: string }[] = [
  { value: "easy", label: "편한 조깅" },
  { value: "long", label: "장거리" },
  { value: "interval", label: "인터벌" },
  { value: "tempo", label: "템포" },
  { value: "race_effort", label: "기록 측정" },
] as const;

interface RunLogSheetProps {
  date: string;
  sessionType: "point_run" | "long_run" | "easy_run";
  defaultRunType: RunType;
  defaultDistanceKm: number;
  existingLog?: RunningLog;
  onRecorded?: (result: RecordRunResult) => void;
  onUpdated?: (updated: RunningLog) => void;
  onDeleted?: () => void;
  onCancel?: () => void;
}

export function RunLogSheet({
  date,
  sessionType,
  defaultRunType,
  defaultDistanceKm,
  existingLog,
  onRecorded,
  onUpdated,
  onDeleted,
  onCancel,
}: RunLogSheetProps) {
  const isEdit = Boolean(existingLog);
  const hasInitialDetails = Boolean(
    existingLog &&
      (existingLog.cadenceSpm ||
        existingLog.avgHr ||
        existingLog.hrDrop1Min ||
        existingLog.split5kSec ||
        existingLog.notes),
  );

  const [runType, setRunType] = useState<RunType>(
    existingLog?.runType ?? defaultRunType,
  );
  const [distanceInput, setDistanceInput] = useState<string>(
    String(existingLog?.distanceKm ?? defaultDistanceKm),
  );
  const [durationInput, setDurationInput] = useState<string>(
    existingLog ? formatDuration(existingLog.durationSec) : "",
  );
  const [showDetails, setShowDetails] = useState<boolean>(hasInitialDetails);
  const [cadenceInput, setCadenceInput] = useState<string>(
    existingLog?.cadenceSpm ? String(existingLog.cadenceSpm) : "",
  );
  const [avgHrInput, setAvgHrInput] = useState<string>(
    existingLog?.avgHr ? String(existingLog.avgHr) : "",
  );
  const [hrDropInput, setHrDropInput] = useState<string>(
    existingLog?.hrDrop1Min ? String(existingLog.hrDrop1Min) : "",
  );
  const [split5kInput, setSplit5kInput] = useState<string>(
    existingLog?.split5kSec ? formatDuration(existingLog.split5kSec) : "",
  );
  const [rpeInput, setRpeInput] = useState<number | null>(
    existingLog?.rpe ?? null,
  );
  const [notesInput, setNotesInput] = useState<string>(
    existingLog?.notes ?? "",
  );
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<RecordRunResult | null>(null);

  const parsedDistance = Number(distanceInput);
  const parsedDurationSec = parseDurationInput(durationInput);
  const livePaceSec =
    Number.isFinite(parsedDistance) &&
    parsedDistance > 0 &&
    parsedDurationSec !== null
      ? calculatePaceSecPerKm(parsedDistance, parsedDurationSec)
      : 0;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);

    if (!Number.isFinite(parsedDistance) || parsedDistance <= 0) {
      setErrorMessage("거리를 km 단위로 입력해 주세요.");
      return;
    }
    if (parsedDurationSec === null) {
      setErrorMessage("시간을 분:초(예: 52:30) 형식으로 입력해 주세요.");
      return;
    }

    const split5kSec = split5kInput.trim()
      ? parseDurationInput(split5kInput)
      : null;
    if (split5kInput.trim() && split5kSec === null) {
      setErrorMessage("5km 구간 형식을 확인해 주세요 (예: 23:20).");
      return;
    }

    const payload = {
      runType,
      distanceKm: Math.round(parsedDistance * 100) / 100,
      durationSec: parsedDurationSec,
      cadenceSpm: cadenceInput.trim() ? Number(cadenceInput) : null,
      avgHr: avgHrInput.trim() ? Number(avgHrInput) : null,
      hrDrop1Min: hrDropInput.trim() ? Number(hrDropInput) : null,
      split5kSec,
      rpe: rpeInput,
      notes: notesInput,
    };

    if (existingLog) {
      const updated = updateRunningLogEntry(existingLog.id, payload);
      if (updated) {
        onUpdated?.(updated);
      }
      return;
    }

    const result = recordRunningLogEntry({
      date,
      sessionType,
      ...payload,
    });

    setLastResult(result);
    setDurationInput("");
    setNotesInput("");
    onRecorded?.(result);
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-3 rounded-2xl border border-border bg-surface p-4"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">
          {isEdit ? "러닝 기록 수정" : "러닝 기록"}
        </h3>
        <span className="font-mono text-xs text-muted">
          {livePaceSec > 0 ? formatPace(livePaceSec) : "-'--\"/km"}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <label className="block">
          <span className="text-xs text-muted">거리 (km)</span>
          <input
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0.5"
            max="60"
            value={distanceInput}
            onChange={(e) => setDistanceInput(e.target.value)}
            className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
          />
        </label>

        <label className="block">
          <span className="text-xs text-muted">시간 (분:초)</span>
          <input
            type="text"
            placeholder="52:30"
            value={durationInput}
            onChange={(e) => setDurationInput(e.target.value)}
            className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
          />
        </label>
      </div>

      <button
        type="button"
        onClick={() => setShowDetails((v) => !v)}
        className="flex min-h-[38px] w-full items-center justify-between rounded-xl bg-surface-muted/60 px-3 text-xs font-medium text-muted hover:text-foreground"
      >
        <span>선택 항목 (종류·심박·구간·메모)</span>
        <span>{showDetails ? "접기" : "펼치기"}</span>
      </button>

      {showDetails && (
        <div className="space-y-3 pt-0.5 text-xs">
          <div>
            <span className="text-muted">러닝 종류</span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {RUN_TYPE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setRunType(opt.value)}
                  className={`min-h-[38px] rounded-xl border px-2.5 font-medium ${
                    runType === opt.value
                      ? "border-accent bg-accent text-accent-foreground"
                      : "border-border bg-background text-muted"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <label className="block">
              <span className="text-muted">평균 심박</span>
              <input
                type="number"
                inputMode="numeric"
                placeholder="154"
                value={avgHrInput}
                onChange={(e) => setAvgHrInput(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-2.5 font-mono text-sm"
              />
            </label>

            <label className="block">
              <span className="text-muted">케이던스</span>
              <input
                type="number"
                inputMode="numeric"
                placeholder="180"
                value={cadenceInput}
                onChange={(e) => setCadenceInput(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-2.5 font-mono text-sm"
              />
            </label>

            <label className="block">
              <span className="text-muted">1분 회복</span>
              <input
                type="number"
                inputMode="numeric"
                placeholder="35"
                value={hrDropInput}
                onChange={(e) => setHrDropInput(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-2.5 font-mono text-sm"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="text-muted">5km 구간</span>
              <input
                type="text"
                placeholder="23:20"
                value={split5kInput}
                onChange={(e) => setSplit5kInput(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
              />
            </label>

            <div>
              <span className="text-muted">체감 강도</span>
              <div className="mt-1 grid grid-cols-4 gap-1">
                {[
                  { val: 6, label: "편함" },
                  { val: 7, label: "적당" },
                  { val: 8, label: "힘듦" },
                  { val: 9, label: "전력" },
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() =>
                      setRpeInput((prev) => (prev === opt.val ? null : opt.val))
                    }
                    className={`min-h-[42px] rounded-xl border font-medium ${
                      rpeInput === opt.val
                        ? "border-accent bg-accent text-accent-foreground"
                        : "border-border bg-background text-muted"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <label className="block">
            <span className="text-muted">메모</span>
            <input
              type="text"
              placeholder="컨디션, 코스 메모"
              value={notesInput}
              onChange={(e) => setNotesInput(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-xl border border-border bg-background px-3 text-sm"
            />
          </label>
        </div>
      )}

      {errorMessage && (
        <p className="rounded-xl bg-warning-bg px-3 py-2 text-xs text-warning-fg">
          {errorMessage}
        </p>
      )}

      {lastResult && !isEdit && (
        <div className="space-y-1 rounded-xl bg-surface-muted p-3 text-xs">
          <p className="font-medium text-foreground">
            저장됨 · {lastResult.log.distanceKm}km (
            {formatPace(lastResult.log.paceSecKm)})
          </p>
          {lastResult.newPrs.map((pr) => (
            <p key={pr.metric} className="font-semibold text-accent">
              최고 기록 경신: {pr.contextNote} {pr.formattedNewValue}
              {pr.formattedDelta ? ` (${pr.formattedDelta})` : ""}
            </p>
          ))}
          {lastResult.volumeGuardrail.message && (
            <p className="text-warning-fg">
              {lastResult.volumeGuardrail.message}
            </p>
          )}
        </div>
      )}

      {isEdit && existingLog ? (
        <div className="space-y-2 pt-1">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[44px] rounded-xl border border-border bg-background text-xs font-medium text-muted"
            >
              취소
            </button>
            <button
              type="submit"
              className="min-h-[44px] rounded-xl bg-accent text-xs font-semibold text-accent-foreground"
            >
              수정 저장
            </button>
          </div>

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="min-h-[40px] w-full rounded-xl text-xs font-medium text-warning-fg underline underline-offset-4"
            >
              이 러닝 기록 삭제
            </button>
          ) : (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-warning-bg px-3 py-2 text-xs text-warning-fg">
              <span>삭제할까요?</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="min-h-[36px] rounded-lg border border-border bg-surface px-2.5 text-foreground"
                >
                  유지
                </button>
                <button
                  type="button"
                  onClick={() => {
                    deleteRunningLogEntry(existingLog.id);
                    onDeleted?.();
                  }}
                  className="min-h-[36px] rounded-lg bg-foreground px-2.5 font-semibold text-background"
                >
                  삭제 확인
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <button
          type="submit"
          className="min-h-[48px] w-full rounded-xl bg-accent text-sm font-semibold text-accent-foreground"
        >
          러닝 저장
        </button>
      )}
    </form>
  );
}
