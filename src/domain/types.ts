import { z } from "zod";

export const STRENGTH_KEYS = ["pushup", "squat", "pullup"] as const;
export type StrengthKey = (typeof STRENGTH_KEYS)[number];
export const strengthKeySchema = z.enum(STRENGTH_KEYS);

export const ACTIVITY_KEYS = ["pushup", "squat", "pullup", "run"] as const;
export type ActivityKey = (typeof ACTIVITY_KEYS)[number];
export const activityKeySchema = z.enum(ACTIVITY_KEYS);

export interface StrengthActivityMeta {
  key: StrengthKey;
  label: string;
  kind: "strength";
  unit: "개";
  quickIncrements: readonly [number, number, number, number];
  defaultRestSec: number;
}

export interface RunActivityMeta {
  key: "run";
  label: string;
  kind: "run";
  unit: "km";
  quickDistancesKm: readonly [number, number, number, number];
  defaultRestSec: 0;
}

export type ActivityMeta = StrengthActivityMeta | RunActivityMeta;

export const ACTIVITY_META: {
  pushup: StrengthActivityMeta;
  squat: StrengthActivityMeta;
  pullup: StrengthActivityMeta;
  run: RunActivityMeta;
} = {
  pushup: {
    key: "pushup",
    label: "팔굽혀펴기",
    kind: "strength",
    unit: "개",
    quickIncrements: [5, 10, 20, 50],
    defaultRestSec: 60,
  },
  squat: {
    key: "squat",
    label: "스쿼트",
    kind: "strength",
    unit: "개",
    quickIncrements: [5, 10, 20, 50],
    defaultRestSec: 60,
  },
  pullup: {
    key: "pullup",
    label: "풀업",
    kind: "strength",
    unit: "개",
    quickIncrements: [1, 3, 5, 10],
    defaultRestSec: 90,
  },
  run: {
    key: "run",
    label: "달리기",
    kind: "run",
    unit: "km",
    quickDistancesKm: [3, 5, 7, 10],
    defaultRestSec: 0,
  },
};

export function isStrengthKey(value: string): value is StrengthKey {
  return value === "pushup" || value === "squat" || value === "pullup";
}

export function normalizeStrengthKey(raw: string): StrengthKey | null {
  if (raw === "pushup") return "pushup";
  if (raw === "squat" || raw === "split_squat") return "squat";
  if (raw === "pullup") return "pullup";
  return null;
}

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD");

export const SESSION_TYPES = [
  "strength",
  "easy_run",
  "point_run",
  "long_run",
  "max_test",
  "rest_override",
] as const;
export type SessionType = (typeof SESSION_TYPES)[number];
export const sessionTypeSchema = z.enum(SESSION_TYPES);

export const SESSION_STATUSES = [
  "planned",
  "in_progress",
  "completed",
  "rest_override",
  "skipped",
] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];
export const sessionStatusSchema = z.enum(SESSION_STATUSES);

export const workoutSessionSchema = z.object({
  id: z.string(),
  date: isoDateSchema,
  sessionType: sessionTypeSchema,
  status: sessionStatusSchema,
  notes: z.string().nullable().default(null),
  completedAt: z.string().nullable().default(null),
});

export type WorkoutSession = z.infer<typeof workoutSessionSchema>;

export const WORKOUT_ENTRY_KINDS = ["set", "total"] as const;
export type WorkoutEntryKind = (typeof WORKOUT_ENTRY_KINDS)[number];
export const workoutEntryKindSchema = z.enum(WORKOUT_ENTRY_KINDS);

export const workoutSetSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  date: isoDateSchema,
  exercise: strengthKeySchema,
  setNo: z.number().int().min(1).max(500),
  reps: z.number().int().min(1).max(5000),
  entryKind: workoutEntryKindSchema.default("set"),
  elapsedSec: z.number().int().min(1).max(32767).nullable().optional(),
  createdAt: z.string().nullable().optional(),
});

export type WorkoutSet = z.infer<typeof workoutSetSchema>;

export const exerciseDurationSchema = z.object({
  date: isoDateSchema,
  exercise: strengthKeySchema,
  durationSec: z.number().int().min(0).max(86400),
});

export type ExerciseDuration = z.infer<typeof exerciseDurationSchema>;

export const runningLogSchema = z.object({
  id: z.string(),
  sessionId: z.string().nullable().default(null),
  date: isoDateSchema,
  distanceKm: z.number().positive().max(100),
  durationSec: z.number().int().min(0).max(36000),
  paceSecKm: z.number().int().min(1).max(3600).nullable().default(null),
  notes: z.string().nullable().default(null),
  createdAt: z.string().nullable().optional(),
});

export type RunningLog = z.infer<typeof runningLogSchema>;
