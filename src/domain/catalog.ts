import type {
  AnyVariationKey,
  ExerciseKey,
  ExerciseStageState,
  ExerciseStagesMap,
  LegRaiseVariation,
  PullupVariation,
  PushupVariation,
  SidePlankVariation,
  SplitSquatVariation,
} from "./types";

export type UnilateralMode = "bilateral" | "per_leg" | "per_side";
export type FinalSetRule = "fixed" | "max_2_rir";
export type MeasurementKind = "reps" | "hold_sec";

export interface VariationSpec<V extends string = AnyVariationKey> {
  key: V;
  stageNumber: number;
  label: string;
  shortLabel: string;
  sets: number;
  /** Optional sub-progression ceiling on sets before advancing variation (e.g., side plank 2 -> 3 sets). */
  setProgressionSteps?: readonly number[];
  targetReps: number | null;
  /** Optional sub-progression steps on reps before advancing variation (e.g., Bulgarian 8 -> 10 -> 12). */
  repProgressionSteps?: readonly number[];
  targetHoldSec: number | null;
  unilateral: UnilateralMode;
  finalSetRule: FinalSetRule;
  prescriptionSummary: string;
  promotionCriterion: string;
  cue?: string;
  isPrimaryGoalStage?: boolean;
  isMaintenanceStage?: boolean;
  /** Marks assisted / eccentric / incline stages so strict bodyweight max PRs ignore them. */
  isAssistedBeginnerStage?: boolean;
}

export interface ExerciseDefinition<V extends string = AnyVariationKey> {
  key: ExerciseKey;
  category: "upper" | "lower" | "core";
  label: string;
  measurement: MeasurementKind;
  initialVariation: V;
  defaultRestSec: number;
  restSecRange: readonly [number, number];
  maxGoalReps?: number;
  baselineMaxReps?: number;
  safetyNote?: string;
  formCheckLabel?: string;
  variations: readonly VariationSpec<V>[];
}

export const UPPER_BODY_MAX_GOALS = {
  pullup: 18,
  pushup: 35,
} as const;

export const UPPER_BODY_BASELINES = {
  pullup: 14,
  pushup: 20,
} as const;

export const DEFAULT_REST_SEC_RANGE = [90, 120] as const;

const PULLUP_LADDER: readonly VariationSpec<PullupVariation>[] = [
  {
    key: "negative",
    stageNumber: 1,
    label: "네거티브 턱걸이 (5초 내려오기)",
    shortLabel: "네거티브 턱걸이",
    sets: 3,
    targetReps: 5,
    targetHoldSec: null,
    unilateral: "bilateral",
    finalSetRule: "fixed",
    prescriptionSummary: "3 × 5 (5초 버티며 하강)",
    promotionCriterion: "상단에서 5초에 걸쳐 흔들림 없이 내려오며 3 × 5 완수",
    cue: "낮은 받침이나 점프로 올라간 뒤 광배근 힘으로 천천히 버티며 내려오세요.",
    isAssistedBeginnerStage: true,
  },
  {
    key: "band_assisted",
    stageNumber: 2,
    label: "밴드 보조 턱걸이 (또는 인버티드 로우)",
    shortLabel: "밴드 보조 턱걸이",
    sets: 3,
    targetReps: 8,
    targetHoldSec: null,
    unilateral: "bilateral",
    finalSetRule: "fixed",
    prescriptionSummary: "3 × 8",
    promotionCriterion: "반동 없이 쇄골 가까이 당겨 3 × 8 안정 완수",
    cue: "어깨를 먼저 끌어내린 뒤 팔꿈치를 옆구리 쪽으로 당기세요.",
    isAssistedBeginnerStage: true,
  },
  {
    key: "standard_low",
    stageNumber: 3,
    label: "정자세 턱걸이 (기초 볼륨)",
    shortLabel: "기초 턱걸이",
    sets: 3,
    targetReps: 4,
    repProgressionSteps: [4, 5, 6],
    targetHoldSec: null,
    unilateral: "bilateral",
    finalSetRule: "max_2_rir",
    prescriptionSummary: "3 × 4 → 5 → 6 (마지막 세트 여유 2회)",
    promotionCriterion: "3 × 4 → 5 → 6 순서로 완수 + 마지막 세트 8회 이상",
    cue: "개수 욕심보다 반동 없는 정자세 가동 범위를 우선하세요.",
  },
  {
    key: "standard",
    stageNumber: 4,
    label: "정자세 턱걸이",
    shortLabel: "기본 턱걸이",
    sets: 3,
    targetReps: 8,
    targetHoldSec: null,
    unilateral: "bilateral",
    finalSetRule: "max_2_rir",
    prescriptionSummary: "3 × 8 (마지막 세트 2개 여유 최대)",
    promotionCriterion: "1·2세트 8회 완수 + 3세트 2개 여유 남기고 10회 이상",
    cue: "반동 없이 쇄골 가까이 당기고 팔을 끝까지 펴세요.",
  },
  {
    key: "weighted_3_5kg",
    stageNumber: 5,
    label: "중량 턱걸이 (3~5kg)",
    shortLabel: "중량 3~5kg",
    sets: 3,
    targetReps: 6,
    targetHoldSec: null,
    unilateral: "bilateral",
    finalSetRule: "max_2_rir",
    prescriptionSummary: "3 × 6 (3세트 2개 여유 최대)",
    promotionCriterion: "3~5kg 추가 상태에서 3 × 6 안정 완수 + 3세트 8회 이상",
    cue: "배낭이나 벨트로 가벼운 중량만 추가하고 어깨 으쓱임을 피하세요.",
  },
  {
    key: "l_sit",
    stageNumber: 6,
    label: "엘싯 턱걸이",
    shortLabel: "엘싯 턱걸이",
    sets: 3,
    targetReps: 6,
    targetHoldSec: null,
    unilateral: "bilateral",
    finalSetRule: "max_2_rir",
    prescriptionSummary: "3 × 6 (3세트 2개 여유 최대)",
    promotionCriterion: "다리 수평 유지하며 3 × 6 안정 완수 또는 목표 횟수 달성",
    cue: "복부를 단단히 잠그고 다리가 흔들리지 않게 통제하세요.",
  },
  {
    key: "maintenance",
    stageNumber: 7,
    label: "턱걸이 유지 모드",
    shortLabel: "유지 모드",
    sets: 3,
    targetReps: 8,
    targetHoldSec: null,
    unilateral: "bilateral",
    finalSetRule: "max_2_rir",
    prescriptionSummary: "3 × 8 (여유 있게 유지)",
    promotionCriterion: "상체 목표 달성 후 유지 루틴",
    isMaintenanceStage: true,
  },
];

const PUSHUP_LADDER: readonly VariationSpec<PushupVariation>[] = [
  {
    key: "incline",
    stageNumber: 1,
    label: "인클라인 팔굽혀펴기 (높은 지지대)",
    shortLabel: "인클라인 푸시업",
    sets: 3,
    targetReps: 10,
    targetHoldSec: null,
    unilateral: "bilateral",
    finalSetRule: "fixed",
    prescriptionSummary: "3 × 10",
    promotionCriterion: "고정된 벤치·테이블에 손을 짚고 몸통 일직선으로 3 × 10 완수",
    cue: "허리가 처지지 않게 복부에 힘을 주고 가슴까지 깊게 내려가세요.",
    isAssistedBeginnerStage: true,
  },
  {
    key: "knee",
    stageNumber: 2,
    label: "무릎 팔굽혀펴기",
    shortLabel: "무릎 푸시업",
    sets: 3,
    targetReps: 10,
    targetHoldSec: null,
    unilateral: "bilateral",
    finalSetRule: "fixed",
    prescriptionSummary: "3 × 10",
    promotionCriterion: "어깨부터 무릎까지 일직선을 지키며 3 × 10 안정 완수",
    cue: "엉덩이가 뒤로 빠지지 않게 골반을 앞으로 살짝 밀어 고정하세요.",
    isAssistedBeginnerStage: true,
  },
  {
    key: "standard_low",
    stageNumber: 3,
    label: "정자세 팔굽혀펴기 (기초 볼륨)",
    shortLabel: "기초 팔굽혀펴기",
    sets: 3,
    targetReps: 8,
    repProgressionSteps: [8, 10],
    targetHoldSec: null,
    unilateral: "bilateral",
    finalSetRule: "max_2_rir",
    prescriptionSummary: "3 × 8 → 10 (마지막 세트 여유 2회)",
    promotionCriterion: "3 × 8 → 3 × 10 순서로 완수 + 마지막 세트 12회 이상",
    cue: "속도를 일정하게 유지하며 바닥 가까이 내려갔다 밀어 올리세요.",
  },
  {
    key: "standard",
    stageNumber: 4,
    label: "정자세 팔굽혀펴기",
    shortLabel: "기본 팔굽혀펴기",
    sets: 3,
    targetReps: 12,
    targetHoldSec: null,
    unilateral: "bilateral",
    finalSetRule: "max_2_rir",
    prescriptionSummary: "3 × 12 (3세트 2개 여유 최대)",
    promotionCriterion: "1·2세트 12회 완수 + 3세트 2개 여유 남기고 14회 이상",
    cue: "몸통 일직선을 유지하고 가슴이 바닥 가까이 내려갔다가 밀어 올리세요.",
  },
  {
    key: "decline",
    stageNumber: 5,
    label: "디클라인 팔굽혀펴기",
    shortLabel: "디클라인",
    sets: 3,
    targetReps: 10,
    targetHoldSec: null,
    unilateral: "bilateral",
    finalSetRule: "max_2_rir",
    prescriptionSummary: "3 × 10 (3세트 2개 여유 최대)",
    promotionCriterion: "발을 낮게 올린 상태에서 1·2세트 10회 + 3세트 12회 이상",
    cue: "허리가 꺾이지 않도록 복부와 둔근에 힘을 유지하세요.",
  },
  {
    key: "diamond",
    stageNumber: 6,
    label: "다이아몬드 팔굽혀펴기",
    shortLabel: "다이아몬드",
    sets: 3,
    targetReps: 10,
    targetHoldSec: null,
    unilateral: "bilateral",
    finalSetRule: "max_2_rir",
    prescriptionSummary: "3 × 10 (3세트 2개 여유 최대)",
    promotionCriterion: "손 간격을 좁혀 1·2세트 10회 + 3세트 12회 이상",
    cue: "팔꿈치가 바깥으로 벌어지지 않게 몸통 옆으로 접어 내리세요.",
  },
  {
    key: "archer",
    stageNumber: 7,
    label: "아처 팔굽혀펴기",
    shortLabel: "아처",
    sets: 3,
    targetReps: 8,
    targetHoldSec: null,
    unilateral: "per_side",
    finalSetRule: "max_2_rir",
    prescriptionSummary: "3 × 8 / 쪽 (3세트 2개 여유 최대)",
    promotionCriterion: "좌우 균형 있게 3 × 8 완수 또는 목표 횟수 달성",
    cue: "반대쪽 팔을 곧게 펴 보조하며 한쪽 가슴과 팔에 체중을 실으세요.",
  },
  {
    key: "maintenance",
    stageNumber: 8,
    label: "팔굽혀펴기 유지 모드",
    shortLabel: "유지 모드",
    sets: 3,
    targetReps: 12,
    targetHoldSec: null,
    unilateral: "bilateral",
    finalSetRule: "max_2_rir",
    prescriptionSummary: "3 × 12 (여유 있게 유지)",
    promotionCriterion: "상체 목표 달성 후 유지 루틴",
    isMaintenanceStage: true,
  },
];

const SPLIT_SQUAT_LADDER: readonly VariationSpec<SplitSquatVariation>[] = [
  {
    key: "assisted_split_squat",
    stageNumber: 1,
    label: "보조 스플릿 스쿼트 (벽·지지대 가볍게 손 짚기)",
    shortLabel: "보조 스플릿 스쿼트",
    sets: 3,
    targetReps: 8,
    targetHoldSec: null,
    unilateral: "per_leg",
    finalSetRule: "fixed",
    prescriptionSummary: "3 × 8 / 다리",
    promotionCriterion: "균형 보조만으로 무릎 흔들림 없이 좌우 3 × 8 완수",
    cue: "벽이나 고정 기둥에 손끝만 가볍게 대고 하체 힘으로 일어서세요.",
    isAssistedBeginnerStage: true,
  },
  {
    key: "split_squat",
    stageNumber: 2,
    label: "스플릿 스쿼트 (뒷발 바닥)",
    shortLabel: "스플릿 스쿼트",
    sets: 3,
    targetReps: 8,
    targetHoldSec: null,
    unilateral: "per_leg",
    finalSetRule: "fixed",
    prescriptionSummary: "3 × 8 / 다리",
    promotionCriterion: "좌우 3 × 8 세트를 2개 여유 남기고 흔들림 없이 완수",
    cue: "앞발 전체로 바닥을 밀며 수직에 가깝게 내려갔다 올라오세요.",
  },
  {
    key: "bulgarian",
    stageNumber: 3,
    label: "불가리안 스플릿 스쿼트 (고정 지지대)",
    shortLabel: "불가리안 스플릿",
    sets: 3,
    targetReps: 8,
    repProgressionSteps: [8, 10, 12],
    targetHoldSec: null,
    unilateral: "per_leg",
    finalSetRule: "fixed",
    prescriptionSummary: "3 × 8 → 10 → 12 / 다리",
    promotionCriterion: "3 × 8 → 3 × 10 → 3 × 12 순서로 깔끔하게 달성",
    cue: "고정된 소파·침대 끝·계단에 발등을 얹고 골반 수평을 유지하세요.",
  },
  {
    key: "bulgarian_weighted",
    stageNumber: 4,
    label: "중량 불가리안 스플릿 스쿼트 (배낭)",
    shortLabel: "중량 불가리안",
    sets: 3,
    targetReps: 8,
    targetHoldSec: null,
    unilateral: "per_leg",
    finalSetRule: "fixed",
    prescriptionSummary: "3 × 8 / 다리",
    promotionCriterion: "가벼운 배낭 중량에서 무릎 정렬을 지키며 점진 유지",
    cue: "무릎이 안쪽으로 말리지 않게 발끝 방향을 따라 움직이세요.",
  },
];

const LEG_RAISE_LADDER: readonly VariationSpec<LegRaiseVariation>[] = [
  {
    key: "reverse_crunch",
    stageNumber: 1,
    label: "리버스 크런치",
    shortLabel: "리버스 크런치",
    sets: 3,
    targetReps: 10,
    targetHoldSec: null,
    unilateral: "bilateral",
    finalSetRule: "fixed",
    prescriptionSummary: "3 × 10 (천천히)",
    promotionCriterion: "허리 들림 없이 골반 말아 올리기를 통제하며 3 × 10 완수",
    cue: "허리를 바닥에 누른 채 천천히 내려오며 호흡을 내쉬세요.",
  },
  {
    key: "bent_knee_3s",
    stageNumber: 2,
    label: "무릎 굽힌 레그레이즈 (3초 내리기)",
    shortLabel: "무릎 굽힌 레그레이즈",
    sets: 3,
    targetReps: 10,
    targetHoldSec: null,
    unilateral: "bilateral",
    finalSetRule: "fixed",
    prescriptionSummary: "3 × 10 (3초 천천히 내리기)",
    promotionCriterion: "초반 떨림이나 허리 아치 없이 3 × 10 안정 완수",
    cue: "내리는 3초 동안 허리가 바닥에서 뜨지 않는 범위까지만 내리세요.",
  },
  {
    key: "one_leg_straight",
    stageNumber: 3,
    label: "한 다리씩 편 레그레이즈",
    shortLabel: "한 다리 편 레그레이즈",
    sets: 3,
    targetReps: 10,
    targetHoldSec: null,
    unilateral: "per_leg",
    finalSetRule: "fixed",
    prescriptionSummary: "3 × 10 / 다리",
    promotionCriterion: "요추 밀착 상태를 끝까지 지키며 좌우 3 × 10 완수",
    cue: "반대 다리로 복압 기준점을 유지하며 편 다리를 천천히 내리세요.",
  },
  {
    key: "straight_leg_3s",
    stageNumber: 4,
    label: "두 다리 편 레그레이즈 (3초 내리기)",
    shortLabel: "두 다리 편 레그레이즈",
    sets: 3,
    targetReps: 10,
    targetHoldSec: null,
    unilateral: "bilateral",
    finalSetRule: "fixed",
    prescriptionSummary: "3 × 10 (3초 천천히 내리기)",
    promotionCriterion: "1차 코어 목표 — 두 다리를 펴고 허리 밀착 상태로 3 × 10 완수",
    cue: "숨을 참지 말고 내쉬면서 복부 힘으로만 다리 무게를 받치세요.",
    isPrimaryGoalStage: true,
  },
  {
    key: "hanging_knee_raise",
    stageNumber: 5,
    label: "행잉 니 레이즈 (철봉)",
    shortLabel: "행잉 니 레이즈",
    sets: 3,
    targetReps: 10,
    targetHoldSec: null,
    unilateral: "bilateral",
    finalSetRule: "fixed",
    prescriptionSummary: "3 × 10",
    promotionCriterion: "몸 흔들림 없이 골반을 말아 올려 3 × 10 완수",
    cue: "어깨에 매달려 축 처지지 말고 견갑을 살짝 눌러 고정하세요.",
  },
  {
    key: "hanging_leg_raise",
    stageNumber: 6,
    label: "행잉 레그 레이즈 (철봉)",
    shortLabel: "행잉 레그 레이즈",
    sets: 3,
    targetReps: 8,
    targetHoldSec: null,
    unilateral: "bilateral",
    finalSetRule: "fixed",
    prescriptionSummary: "3 × 8",
    promotionCriterion: "반동 없이 무릎을 편 채 3 × 8 통제 완수",
    cue: "내려올 때 몸이 앞뒤로 흔들리지 않도록 천천히 제동하세요.",
  },
];

const SIDE_PLANK_LADDER: readonly VariationSpec<SidePlankVariation>[] = [
  {
    key: "knee_side_plank_20s",
    stageNumber: 1,
    label: "무릎 사이드 플랭크 (20초)",
    shortLabel: "무릎 플랭크 20초",
    sets: 2,
    setProgressionSteps: [2, 3],
    targetReps: null,
    targetHoldSec: 20,
    unilateral: "per_side",
    finalSetRule: "fixed",
    prescriptionSummary: "2 × 20초 → 3 × 20초 / 쪽",
    promotionCriterion: "무릎을 접어 지지한 채 좌우 골반 처짐 없이 2세트 → 3세트 20초 유지",
    cue: "어깨 아래 팔꿈치를 두고 옆구리를 바닥에서 가볍게 들어 올리세요.",
    isAssistedBeginnerStage: true,
  },
  {
    key: "standard_30s",
    stageNumber: 2,
    label: "사이드 플랭크 (30초)",
    shortLabel: "사이드 플랭크 30초",
    sets: 2,
    setProgressionSteps: [2, 3],
    targetReps: null,
    targetHoldSec: 30,
    unilateral: "per_side",
    finalSetRule: "fixed",
    prescriptionSummary: "2 × 30초 → 3 × 30초 / 쪽",
    promotionCriterion: "좌우 골반 처짐 없이 2세트 → 3세트 30초 유지",
    cue: "머리부터 발목까지 일직선을 만들고 아래쪽 옆구리를 들어 올리세요.",
  },
  {
    key: "standard_45s",
    stageNumber: 3,
    label: "사이드 플랭크 (45초)",
    shortLabel: "사이드 플랭크 45초",
    sets: 3,
    targetReps: null,
    targetHoldSec: 45,
    unilateral: "per_side",
    finalSetRule: "fixed",
    prescriptionSummary: "3 × 45초 / 쪽",
    promotionCriterion: "좌우 흔들림 없이 3 × 45초 깔끔하게 유지",
    cue: "어깨 바로 아래 팔꿈치를 두고 호흡을 고르게 이어가세요.",
  },
  {
    key: "top_leg_raise_30s",
    stageNumber: 4,
    label: "사이드 플랭크 + 위쪽 다리 들기",
    shortLabel: "다리 들기 30초",
    sets: 3,
    targetReps: null,
    targetHoldSec: 30,
    unilateral: "per_side",
    finalSetRule: "fixed",
    prescriptionSummary: "3 × 30초 / 쪽",
    promotionCriterion: "위쪽 다리를 든 상태에서 골반 회전 없이 3 × 30초 유지",
    cue: "중둔근과 옆구리로 버티며 골반이 뒤로 열리지 않게 고정하세요.",
  },
  {
    key: "copenhagen_20s",
    stageNumber: 5,
    label: "코펜하겐 플랭크 (20초)",
    shortLabel: "코펜하겐 20초",
    sets: 3,
    targetReps: null,
    targetHoldSec: 20,
    unilateral: "per_side",
    finalSetRule: "fixed",
    prescriptionSummary: "3 × 20초 / 쪽",
    promotionCriterion: "내전근과 측면 코어 안정성을 유지하며 3 × 20초 버티기",
    cue: "무릎 안쪽 통증이 없도록 지지대 높이와 지렛대 길이를 조절하세요.",
  },
];

export const EXERCISE_CATALOG: Record<ExerciseKey, ExerciseDefinition> = {
  pullup: {
    key: "pullup",
    category: "upper",
    label: "턱걸이",
    measurement: "reps",
    initialVariation: "standard",
    defaultRestSec: 120,
    restSecRange: DEFAULT_REST_SEC_RANGE,
    maxGoalReps: UPPER_BODY_MAX_GOALS.pullup,
    baselineMaxReps: UPPER_BODY_BASELINES.pullup,
    variations: PULLUP_LADDER,
  },
  pushup: {
    key: "pushup",
    category: "upper",
    label: "팔굽혀펴기",
    measurement: "reps",
    initialVariation: "standard",
    defaultRestSec: 90,
    restSecRange: DEFAULT_REST_SEC_RANGE,
    maxGoalReps: UPPER_BODY_MAX_GOALS.pushup,
    baselineMaxReps: UPPER_BODY_BASELINES.pushup,
    variations: PUSHUP_LADDER,
  },
  split_squat: {
    key: "split_squat",
    category: "lower",
    label: "스플릿 스쿼트",
    measurement: "reps",
    initialVariation: "split_squat",
    defaultRestSec: 90,
    restSecRange: DEFAULT_REST_SEC_RANGE,
    safetyNote:
      "회전 의자나 바퀴 달린 가구에는 절대 발을 올리지 말고 고정된 소파·침대 끝·계단만 사용하세요.",
    variations: SPLIT_SQUAT_LADDER,
  },
  leg_raise: {
    key: "leg_raise",
    category: "core",
    label: "레그레이즈",
    measurement: "reps",
    initialVariation: "bent_knee_3s",
    defaultRestSec: 90,
    restSecRange: DEFAULT_REST_SEC_RANGE,
    safetyNote: "전 단계 공통: 허리를 바닥에 밀착하고 숨을 참지 않으며 내쉬세요.",
    formCheckLabel: "허리 뜸 / 첫 동작 떨림",
    variations: LEG_RAISE_LADDER,
  },
  side_plank: {
    key: "side_plank",
    category: "core",
    label: "사이드 플랭크",
    measurement: "hold_sec",
    initialVariation: "standard_30s",
    defaultRestSec: 90,
    restSecRange: DEFAULT_REST_SEC_RANGE,
    variations: SIDE_PLANK_LADDER,
  },
};

export const STRENGTH_EXERCISE_ORDER: readonly ExerciseKey[] = [
  "pullup",
  "pushup",
  "split_squat",
  "leg_raise",
  "side_plank",
] as const;

export function getExerciseDefinition(exercise: ExerciseKey): ExerciseDefinition {
  return EXERCISE_CATALOG[exercise];
}

export function getVariationSpec(
  exercise: ExerciseKey,
  variationKey: string,
): VariationSpec {
  const def = EXERCISE_CATALOG[exercise];
  const found = def.variations.find((v) => v.key === variationKey);
  if (found) {
    return found;
  }
  return (
    def.variations.find((v) => v.key === def.initialVariation) ??
    def.variations[0]
  );
}

export function isExerciseEnabled(stageState: ExerciseStageState): boolean {
  return stageState.enabled !== false;
}

export interface EffectivePrescription {
  variation: VariationSpec;
  enabled: boolean;
  sets: number;
  targetReps: number | null;
  targetHoldSec: number | null;
  restSec: number;
  displayLabel: string;
}

export function resolveEffectivePrescription(
  exercise: ExerciseKey,
  stageState: ExerciseStageState,
): EffectivePrescription {
  const def = EXERCISE_CATALOG[exercise];
  const variation = getVariationSpec(exercise, stageState.variation);
  const enabled = isExerciseEnabled(stageState);
  const sets = stageState.setsOverride ?? variation.sets;
  const targetReps =
    variation.targetReps !== null
      ? (stageState.repsOverride ?? variation.targetReps)
      : null;
  const targetHoldSec =
    variation.targetHoldSec !== null
      ? (stageState.holdSecOverride ?? variation.targetHoldSec)
      : null;
  const restSec = stageState.restSecOverride ?? def.defaultRestSec;

  const unitSuffix =
    variation.unilateral === "per_leg"
      ? " / 다리"
      : variation.unilateral === "per_side"
        ? " / 쪽"
        : "";

  let displayLabel: string;
  if (targetHoldSec !== null) {
    displayLabel = `${sets} × ${targetHoldSec}초${unitSuffix}`;
  } else {
    const finalNote =
      variation.finalSetRule === "max_2_rir" ? " · 마지막 여유 2회" : "";
    displayLabel = `${sets} × ${targetReps ?? 0}${unitSuffix}${finalNote}`;
  }

  return {
    variation,
    enabled,
    sets,
    targetReps,
    targetHoldSec,
    restSec,
    displayLabel,
  };
}

/**
 * Recommends starting variation stages from current max reps & enabled exercise map during onboarding.
 */
export function recommendInitialExerciseStages(input: {
  pullupMaxReps: number;
  pushupMaxReps: number;
  enabledExercises?: Partial<Record<ExerciseKey, boolean>>;
}): ExerciseStagesMap {
  const { pullupMaxReps, pushupMaxReps, enabledExercises } = input;

  let pullupStage: ExerciseStageState;
  if (pullupMaxReps <= 1) {
    pullupStage = { variation: "negative", consecutiveFails: 0 };
  } else if (pullupMaxReps <= 4) {
    pullupStage = { variation: "band_assisted", consecutiveFails: 0 };
  } else if (pullupMaxReps <= 7) {
    pullupStage = { variation: "standard_low", consecutiveFails: 0 };
  } else if (pullupMaxReps <= 10) {
    pullupStage = {
      variation: "standard_low",
      consecutiveFails: 0,
      repsOverride: 5,
    };
  } else {
    pullupStage = { variation: "standard", consecutiveFails: 0 };
  }

  let pushupStage: ExerciseStageState;
  if (pushupMaxReps <= 5) {
    pushupStage = { variation: "incline", consecutiveFails: 0 };
  } else if (pushupMaxReps <= 11) {
    pushupStage = { variation: "knee", consecutiveFails: 0 };
  } else if (pushupMaxReps <= 17) {
    pushupStage = { variation: "standard_low", consecutiveFails: 0 };
  } else {
    pushupStage = { variation: "standard", consecutiveFails: 0 };
  }

  const isBeginnerOverall = pullupMaxReps <= 2 && pushupMaxReps <= 10;

  const stages: ExerciseStagesMap = {
    pullup: pullupStage,
    pushup: pushupStage,
    split_squat: {
      variation: isBeginnerOverall ? "assisted_split_squat" : "split_squat",
      consecutiveFails: 0,
    },
    leg_raise: {
      variation: isBeginnerOverall ? "reverse_crunch" : "bent_knee_3s",
      consecutiveFails: 0,
    },
    side_plank: {
      variation: isBeginnerOverall ? "knee_side_plank_20s" : "standard_30s",
      consecutiveFails: 0,
    },
  };

  if (enabledExercises) {
    for (const key of STRENGTH_EXERCISE_ORDER) {
      if (enabledExercises[key] === false) {
        stages[key] = { ...stages[key], enabled: false };
      }
    }
  }

  return stages;
}

/**
 * Returns the next non-maintenance variation in the exercise ladder, or null if already at top.
 */
export function getNextProgressionVariation(
  exercise: ExerciseKey,
  currentVariationKey: string,
): VariationSpec | null {
  const variations = EXERCISE_CATALOG[exercise].variations.filter(
    (v) => !v.isMaintenanceStage,
  );
  const idx = variations.findIndex((v) => v.key === currentVariationKey);
  if (idx === -1 || idx >= variations.length - 1) {
    return null;
  }
  return variations[idx + 1];
}

/**
 * Returns the previous variation in the exercise ladder, or null if already at stage 1.
 */
export function getPreviousProgressionVariation(
  exercise: ExerciseKey,
  currentVariationKey: string,
): VariationSpec | null {
  const variations = EXERCISE_CATALOG[exercise].variations.filter(
    (v) => !v.isMaintenanceStage,
  );
  const idx = variations.findIndex((v) => v.key === currentVariationKey);
  if (idx <= 0) {
    return null;
  }
  return variations[idx - 1];
}
