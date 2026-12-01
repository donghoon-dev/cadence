"use client";

import { useState } from "react";
import {
  type RunType,
  calculatePaceSecPerKm,
  formatPace,
  parseDurationInput,
} from "@/domain";
import {
  type RecordRunResult,
  recordRunningLogEntry,
} from "@/lib/workout-store";

interface RunLogSheetProps {
  date: string;
  sessionType: "point_run" | "long_run" | "easy_run";
  defaultRunType: RunType;
  defaultDistanceKm: number;
  onRecorded?: (result: RecordRunResult) => void;
}

export function RunLogSheet({
  date,
  sessionType,
  defaultRunType,
  defaultDistanceKm,
  onRecorded,
}: RunLogSheetProps) {
  const [distanceInput, setDistanceInput] = useState<string>(
    String(defaultDistanceKm),
  );
  const [durationInput, setDurationInput] = useState<string>("");
  const [cadenceInput, setCadenceInput] = useState<string>("");
  const [avgHrInput, setAvgHrInput] = useState<string>("");
  const [hrDropInput, setHrDropInput] = useState<string>("");
  const [split5kInput, setSplit5kInput] = useState<string>("");
  const [rpeInput, setRpeInput] = useState<number>(7);
  const [notesInput, setNotesInput] = useState<string>("");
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
      setErrorMessage("시간을 분:초(예: 52:30 또는 1:12:10) 형식으로 입력해 주세요.");
      return;
    }

    const split5kSec = split5kInput.trim()
      ? parseDurationInput(split5kInput)
      : null;
    if (split5kInput.trim() && split5kSec === null) {
      setErrorMessage("5km 구간 기록 형식을 확인해 주세요 (예: 23:20).");
      return;
    }

    const result = recordRunningLogEntry({
      date,
      sessionType,
      runType: defaultRunType,
      distanceKm: Math.round(parsedDistance * 100) / 100,
      durationSec: parsedDurationSec,
      cadenceSpm: cadenceInput.trim() ? Number(cadenceInput) : null,
      avgHr: avgHrInput.trim() ? Number(avgHrInput) : null,
      hrDrop1Min: hrDropInput.trim() ? Number(hrDropInput) : null,
      split5kSec,
      rpe: rpeInput,
      notes: notesInput,
    });

    setLastResult(result);
    onRecorded?.(result);
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-4 space-y-3.5 rounded-2xl border border-border bg-surface p-4"
    >
      <div className="flex items-baseline justify-between">
        <h3 className="text-sm font-semibold">러닝 기록 남기기</h3>
        <span className="font-mono text-xs text-muted">
          평균 페이스 {livePaceSec > 0 ? formatPace(livePaceSec) : "-'--\"/km"}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3">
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
          <span className="text-xs text-muted">시간 (분:초 / 시:분:초)</span>
          <input
            type="text"
            placeholder="52:30"
            value={durationInput}
            onChange={(e) => setDurationInput(e.target.value)}
            className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
          />
        </label>
      </div>

      <div className="grid grid-cols-3 gap-2.5">
        <label className="block">
          <span className="text-xs text-muted">케이던스 (spm)</span>
          <input
            type="number"
            inputMode="numeric"
            placeholder="186"
            value={cadenceInput}
            onChange={(e) => setCadenceInput(e.target.value)}
            className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
          />
        </label>

        <label className="block">
          <span className="text-xs text-muted">평균 심박</span>
          <input
            type="number"
            inputMode="numeric"
            placeholder="154"
            value={avgHrInput}
            onChange={(e) => setAvgHrInput(e.target.value)}
            className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
          />
        </label>

        <label className="block">
          <span className="text-xs text-muted">1분 회복폭</span>
          <input
            type="number"
            inputMode="numeric"
            placeholder="35"
            value={hrDropInput}
            onChange={(e) => setHrDropInput(e.target.value)}
            className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
          />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="text-xs text-muted">5km 구간 기록 (선택)</span>
          <input
            type="text"
            placeholder="23:20"
            value={split5kInput}
            onChange={(e) => setSplit5kInput(e.target.value)}
            className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm"
          />
        </label>

        <div>
          <span className="text-xs text-muted">체감 강도</span>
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
                onClick={() => setRpeInput(opt.val)}
                className={`min-h-[44px] rounded-xl border text-xs font-medium ${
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
        <span className="text-xs text-muted">짧은 메모 (선택)</span>
        <input
          type="text"
          placeholder="호흡 편안함, 후반부 페이스 유지"
          value={notesInput}
          onChange={(e) => setNotesInput(e.target.value)}
          className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-sm"
        />
      </label>

      {errorMessage && (
        <p className="rounded-xl bg-warning-bg px-3 py-2 text-xs text-warning-fg">
          {errorMessage}
        </p>
      )}

      {lastResult && (
        <div className="space-y-1.5 rounded-xl border border-border bg-surface-muted p-3 text-xs">
          <p className="font-medium text-foreground">
            기록 저장 완료 · {lastResult.log.distanceKm}km (
            {formatPace(lastResult.log.paceSecKm)})
          </p>
          {lastResult.newPrs.map((pr) => (
            <p key={pr.metric} className="font-semibold text-accent">
              개인 최고 기록 경신: {pr.contextNote} {pr.formattedNewValue}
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

      <button
        type="submit"
        className="min-h-[48px] w-full rounded-xl bg-accent text-sm font-semibold text-accent-foreground"
      >
        러닝 완료 저장
      </button>
    </form>
  );
}
