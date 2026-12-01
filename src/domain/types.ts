import { z } from "zod";

export const EXERCISE_KEYS = [
  "pullup",
  "pushup",
  "split_squat",
  "leg_raise",
  "side_plank",
] as const;

export type ExerciseKey = (typeof EXERCISE_KEYS)[number];
export const exerciseKeySchema = z.enum(EXERCISE_KEYS);

export const PULLUP_VARIATIONS = [
  "negative",
  "band_assisted",
  "standard_low",
  "standard",
  "weighted_3_5kg",
  "l_sit",
  "maintenance",
] as const;
export type PullupVariation = (typeof PULLUP_VARIATIONS)[number];

export const PUSHUP_VARIATIONS = [
  "incline",
  "knee",
  "standard_low",
  "standard",
  "decline",
  "diamond",
  "archer",
  "maintenance",
] as const;
export type PushupVariation = (typeof PUSHUP_VARIATIONS)[number];

export const SPLIT_SQUAT_VARIATIONS = [
  "assisted_split_squat",
  "split_squat",
  "bulgarian",
  "bulgarian_weighted",
] as const;
export type SplitSquatVariation = (typeof SPLIT_SQUAT_VARIATIONS)[number];

export const LEG_RAISE_VARIATIONS = [
  "reverse_crunch",
  "bent_knee_3s",
  "one_leg_straight",
  "straight_leg_3s",
  "hanging_knee_raise",
  "hanging_leg_raise",
] as const;
export type LegRaiseVariation = (typeof LEG_RAISE_VARIATIONS)[number];

export const SIDE_PLANK_VARIATIONS = [
  "knee_side_plank_20s",
  "standard_30s",
  "standard_45s",
  "top_leg_raise_30s",
  "copenhagen_20s",
] as const;
export type SidePlankVariation = (typeof SIDE_PLANK_VARIATIONS)[number];

export type VariationByExercise = {
  pullup: PullupVariation;
  pushup: PushupVariation;
  split_squat: SplitSquatVariation;
  leg_raise: LegRaiseVariation;
  side_plank: SidePlankVariation;
};

export type AnyVariationKey = VariationByExercise[ExerciseKey];

export const UPPER_BODY_MODES = ["progressing", "maintenance"] as const;
export type UpperBodyMode = (typeof UPPER_BODY_MODES)[number];
export const upperBodyModeSchema = z.enum(UPPER_BODY_MODES);

export const POINT_RUN_TYPES = ["interval", "tempo"] as const;
export type PointRunType = (typeof POINT_RUN_TYPES)[number];
export const pointRunTypeSchema = z.enum(POINT_RUN_TYPES);

export const RUN_TYPES = [
  "easy",
  "long",
  "interval",
  "tempo",
  "race_effort",
] as const;
export type RunType = (typeof RUN_TYPES)[number];
export const runTypeSchema = z.enum(RUN_TYPES);

export const ROUTINE_SLOT_KINDS = [
  "strength",
  "point_run",
  "long_run",
  "easy_run",
  "rest",
] as const;
export type RoutineSlotKind = (typeof ROUTINE_SLOT_KINDS)[number];
export const routineSlotKindSchema = z.enum(ROUTINE_SLOT_KINDS);

export const SESSION_TYPES = [
  "strength",
  "point_run",
  "long_run",
  "easy_run",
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

export const PERSONAL_RECORD_METRICS = [
  "run_5k_sec",
  "run_10k_sec",
  "pullup_max_reps",
  "pushup_max_reps",
] as const;
export type PersonalRecordMetric = (typeof PERSONAL_RECORD_METRICS)[number];
export const personalRecordMetricSchema = z.enum(PERSONAL_RECORD_METRICS);

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD");

export const exerciseStageStateSchema = z.object({
  variation: z.string().min(1),
  consecutiveFails: z.number().int().min(0).default(0),
  enabled: z.boolean().optional(),
  setsOverride: z.number().int().min(1).max(8).optional(),
  repsOverride: z.number().int().min(1).max(60).optional(),
  holdSecOverride: z.number().int().min(10).max(180).optional(),
  restSecOverride: z.number().int().min(30).max(300).optional(),
});

export type ExerciseStageState = z.infer<typeof exerciseStageStateSchema>;

export const exerciseStagesMapSchema = z.object({
  pullup: exerciseStageStateSchema,
  pushup: exerciseStageStateSchema,
  split_squat: exerciseStageStateSchema,
  leg_raise: exerciseStageStateSchema,
  side_plank: exerciseStageStateSchema,
});

export type ExerciseStagesMap = z.infer<typeof exerciseStagesMapSchema>;

export type WeekdayKey = "0" | "1" | "2" | "3" | "4" | "5" | "6";

export const weeklyScheduleSchema = z.object({
  "0": routineSlotKindSchema,
  "1": routineSlotKindSchema,
  "2": routineSlotKindSchema,
  "3": routineSlotKindSchema,
  "4": routineSlotKindSchema,
  "5": routineSlotKindSchema,
  "6": routineSlotKindSchema,
});

export type WeeklyScheduleMap = z.infer<typeof weeklyScheduleSchema>;

export const userGoalsSchema = z.object({
  pullupTargetReps: z.number().int().min(1).max(60),
  pushupTargetReps: z.number().int().min(5).max(150),
  run5kTargetSec: z.number().int().min(720).max(3600),
  run10kTargetSec: z.number().int().min(1500).max(7200),
  baseLongRunKm: z.number().min(3).max(30),
});

export type UserGoals = z.infer<typeof userGoalsSchema>;

export const programPreferencesSchema = z.object({
  weeklySchedule: weeklyScheduleSchema,
  dateOverrides: z.record(isoDateSchema, routineSlotKindSchema).default({}),
  goals: userGoalsSchema,
});

export type ProgramPreferences = z.infer<typeof programPreferencesSchema>;

export const programStateSchema = z.object({
  runCycleWeek: z.number().int().min(1).max(8),
  nextPointType: pointRunTypeSchema,
  longRunKm: z.number().min(3).max(35),
  exerciseStages: exerciseStagesMapSchema,
  upperBodyMode: upperBodyModeSchema,
  lastMaxTestDate: isoDateSchema.nullable(),
  preferences: programPreferencesSchema.optional(),
  onboardingCompleted: z.boolean().optional(),
});

export type ProgramState = z.infer<typeof programStateSchema>;

export const workoutSessionSchema = z.object({
  id: z.string(),
  date: isoDateSchema,
  sessionType: sessionTypeSchema,
  status: sessionStatusSchema,
  notes: z.string().nullable().default(null),
  completedAt: z.string().nullable().default(null),
});

export type WorkoutSession = z.infer<typeof workoutSessionSchema>;

export const workoutSetSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  date: isoDateSchema,
  exercise: exerciseKeySchema,
  variation: z.string().min(1),
  setNo: z.number().int().min(1).max(10),
  reps: z.number().int().min(0).max(200).nullable().default(null),
  holdSec: z.number().int().min(0).max(600).nullable().default(null),
  addedKg: z.number().min(0).max(100).nullable().default(null),
  rpe: z.number().min(1).max(10).nullable().default(null),
  formIssue: z.boolean().default(false),
  notes: z.string().nullable().default(null),
});

export type WorkoutSet = z.infer<typeof workoutSetSchema>;

export const runningLogSchema = z.object({
  id: z.string(),
  sessionId: z.string().nullable().default(null),
  date: isoDateSchema,
  runType: runTypeSchema,
  distanceKm: z.number().positive().max(100),
  durationSec: z.number().int().positive().max(36000),
  paceSecKm: z.number().int().positive().max(1800),
  avgHr: z.number().int().min(40).max(230).nullable().default(null),
  maxHr: z.number().int().min(40).max(240).nullable().default(null),
  cadenceSpm: z.number().int().min(100).max(250).nullable().default(null),
  hrDrop1Min: z.number().int().min(0).max(120).nullable().default(null),
  split5kSec: z.number().int().positive().max(7200).nullable().default(null),
  rpe: z.number().min(1).max(10).nullable().default(null),
  isPr: z.boolean().default(false),
  notes: z.string().nullable().default(null),
});

export type RunningLog = z.infer<typeof runningLogSchema>;

export const personalRecordSchema = z.object({
  id: z.string(),
  metric: personalRecordMetricSchema,
  valueNum: z.number().positive(),
  achievedOn: isoDateSchema,
  contextNote: z.string().nullable().default(null),
});

export type PersonalRecord = z.infer<typeof personalRecordSchema>;
