export type NavPageId =
  | 'home'
  | 'memos'
  | 'market'
  | 'tasks'
  | 'quadrants'
  | 'calendar'
  | 'summary'
  | 'score'
  | 'micro'
  | 'shopping'
  | 'settings';

export type AccentKey = 'rose' | 'sage' | 'lavender' | 'sand';
export type PriorityLevel = 'high' | 'medium' | 'low';
export type TaskProgressStep = 0 | 25 | 50 | 75 | 100;
export type RepeatRule = 'none' | 'daily' | 'weekly' | 'monthly';
export type QuadrantKey = 'q1' | 'q2' | 'q3' | 'q4';
export type DayPeriod = 'morning' | 'afternoon' | 'evening';
export type ScoreMode = 'normal' | 'duty' | 'monday' | 'sunday';

export type DurationTier = 'none' | 'm30' | 'h1' | 'h2';
export type OversleepTier = 'none' | 'm15' | 'm30' | 'h1';

export type AchievementMetric =
  | 'clean_streak'
  | 'early_sleep_days'
  | 'qualified_streak'
  | 'read_pages'
  | 'gym_sessions'
  | 'meditate_count'
  | 'custom';

export type RoutineCadence = 'daily' | 'weekly_n' | 'every_n_days';

export type PetMood = 'idle' | 'praise' | 'angry' | 'celebrate' | 'poke' | 'remind';

export interface PetEvent {
  id: string;
  mood: PetMood;
  delta?: number;
  message: string;
  timestamp: number;
}

export interface Subtask {
  id: string;
  title: string;
  done: boolean;
}

export interface TaskItem {
  id: string;
  title: string;
  note: string;
  due: string;
  time: string;
  priority: PriorityLevel;
  tags: string[];
  repeat: RepeatRule;
  quadrant: QuadrantKey;
  done: boolean;
  progress?: TaskProgressStep;
  completedAt: string | null;
  createdAt: string;
  deleted: boolean;
  deletedAt: string | null;
  subtasks: Subtask[];
  focusMinutes: number;
  recurrenceSourceId?: string;
  recurrenceDate?: string;
  rolledOverFrom?: string;
}

export interface PlanItem {
  id: string;
  title: string;
  done: boolean;
  taskId: string | null;
}

export interface DayPlanData {
  morning: PlanItem[];
  afternoon: PlanItem[];
  evening: PlanItem[];
}

export interface CalendarEvent {
  id: string;
  title: string;
  date: string;
  start: string;
  end: string;
  note: string;
  color: AccentKey;
}

export interface Milestone {
  id: string;
  title: string;
  done: boolean;
}

export interface LongPlanRoutine {
  id: string;
  title: string;
  cadence: RoutineCadence;
  targetCount?: number;
  intervalDays?: number;
  logs: string[];
  syncToTodo: boolean;
}

export interface LongPlan {
  id: string;
  title: string;
  start: string;
  end: string;
  note: string;
  color: AccentKey;
  milestones: Milestone[];
  routines?: LongPlanRoutine[];
}

export interface Top3Item {
  text: string;
  done: boolean;
}

export interface DailyReview {
  done: string;
  missed: string;
  reason: string;
  improve: string;
}

export interface DailySheetData {
  keyword: string;
  weather: string;
  notes: string;
  top3: Top3Item[];
  review: DailyReview;
  tomorrow: string[];
  energy: number;
  focus: number;
  mood: string;
  gratitude: string;
}

export interface MemoItem {
  id: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface ScoreWeights {
  wakeNoPhone: number;
  amWash: number;
  dailyPlan: number;
  water: number;
  nap: number;
  microBreak3: number;
  microBreak5: number;
  walkNoPhone: number;
  eatNoPhone: number;
  toiletNoPhone: number;
  noLyingPhone: number;
  changePajamas: number;
  posture: number;
  cleanDiet: number;
  prepTomorrow: number;
  shower: number;
  laundry: number;
  bath: number;
  bathOverdue: number;
  hairWash: number;
  hairWashOverdue: number;
  laundryClothes: number;
  laundryClothesOverdue: number;
  laundrySocks: number;
  laundrySocksOverdue: number;
  pmWash: number;
  tidy: number;
  stretch: number;
  sleepNoPhone: number;
  sleepOnTime: number;
  dailySummary: number;
  readPagesNormal: number;
  readPagesHardcore: number;
  engShort: number;
  engLong: number;
  financeStudy: number;
  financeReview: number;
  writeShort: number;
  writeLong: number;
  gymFull: number;
  gymLight: number;
  instLong: number;
  instShort: number;
  vocal: number;
  meditate: number;
  meditate10: number;
  meditate20: number;
  emotionCheck: number;
  emotion2: number;
  emotion3: number;
  declutter: number;
  cleanDay: number;
  cleanComeback: number;
  clean7: number;
  clean30: number;
  weeklyDiligence: number;
  todoMany3: number;
  todoMany5: number;
  todoMany8: number;
  todoAllDone: number;
  todoOverdue3: number;
  todoOverdue7: number;
  porn: number;
  stayUpLate1: number;
  stayUpLate2: number;
  shortVideo: number;
  shortVideo30: number;
  shortVideo60: number;
  shortVideo120: number;
  junkFood: number;
  sedentary: number;
  impulseBuy: number;
  oversleep: number;
  oversleep15: number;
  oversleep30: number;
  oversleep60: number;
  doomScroll: number;
  doomScroll30: number;
  doomScroll60: number;
  doomScroll120: number;
  bingeEat: number;
}

export interface ScoreRules {
  version: number;
  updatedAt: string;
  routineCap: number;
  penaltyCap: number;
  weights: ScoreWeights;
}

export interface ScoreRoutine {
  wakeNoPhone: boolean;
  amWash: boolean;
  dailyPlan: boolean;
  water: boolean;
  nap: boolean;
  microBreak: number;
  walkNoPhone: boolean;
  eatNoPhone: boolean;
  toiletNoPhone: boolean;
  noLyingPhone: boolean;
  changePajamas: boolean;
  posture: boolean;
  cleanDiet: boolean;
  prepTomorrow: boolean;
  bath: boolean;
  hairWash: boolean;
  laundryClothes: boolean;
  laundrySocks: boolean;
  pmWash: boolean;
  tidy: boolean;
  stretch: boolean;
  sleepNoPhone: boolean;
  sleepOnTime: boolean;
  dailySummary: boolean;
  shower?: boolean;
  laundry?: boolean;
}

export interface ScoreGrowth {
  readPages: number;
  readHardcore: boolean;
  engShort: number;
  engLong: number;
  financeStudy: number;
  writeShort: number;
  writeLong: number;
  gym: 'none' | 'light' | 'full';
  instLong: number;
  instShort: number;
  vocal: number;
  financeReview: boolean;
}

export interface ScoreMind {
  meditate: number;
  emotionCheck: boolean;
  declutterItems: number;
  declutterNotes: number;
  declutterFiles: number;
  // Legacy fields retained optionally for smooth migration
  meditate10?: number;
  meditate20?: number;
  emotion2?: number;
  emotion3?: number;
}

export interface ScoreBonus {
  cleanDay?: boolean;
  clean7: boolean;
  clean30: boolean;
  weeklyDiligence: boolean;
  todoDoneCount?: number;
  todoAllDone?: boolean;
  todoOverdue3Count?: number;
  todoOverdue7Count?: number;
}

export interface ScorePenalty {
  porn: number;
  stayUp: 'none' | 'late1' | 'late2';
  shortVideoTier: DurationTier;
  doomScrollTier: DurationTier;
  oversleepTier: OversleepTier;
  junkFood: number;
  sedentary: number;
  impulseBuy: number;
  bingeEat: boolean;
  // Legacy numeric counts retained optionally for migration
  shortVideo?: number;
  doomScroll?: number;
  oversleep?: number;
}

export interface ScoreSnapshot {
  routine: number;
  growth: number;
  mind: number;
  bonus: number;
  rawPenalty: number;
  penalty: number;
  net: number;
  capped: boolean;
  freqPenalty: number;
}

export interface ScoreRecord {
  mode: ScoreMode;
  routine: ScoreRoutine;
  growth: ScoreGrowth;
  mind: ScoreMind;
  bonus: ScoreBonus;
  penalty: ScorePenalty;
  ruleVersion: number;
  appliedWeights: ScoreWeights;
  scoreSnapshot: ScoreSnapshot;
}

export interface ScoreReward {
  id: string;
  name: string;
  price: number;
  tier: number;
  milestone?: boolean;
  icon: string;
}

export interface ScoreRedemption {
  id: string;
  date: string;
  rewardId: string;
  name: string;
  price: number;
  points: number;
  isMilestone: boolean;
  rateSnapshot?: number;
  note: string;
}

export interface ScoreAchievement {
  id: string;
  title: string;
  desc: string;
  metric: AchievementMetric;
  target: number;
  unit: string;
  rewardPoints: number;
  icon: string;
  claimedAt: string | null;
  custom?: boolean;
  manualProgress?: number;
}

export interface HabitScoreState {
  rate: number;
  rules: ScoreRules;
  records: Record<string, ScoreRecord>;
  rewards: ScoreReward[];
  redemptions: ScoreRedemption[];
  achievements: ScoreAchievement[];
}

export interface MicroBreakPlanTask {
  id: string;
  text: string;
  done: boolean;
}

export interface MicroBreakState {
  minutes: number;
  muted: boolean;
  ieltsMode: 'speak' | 'silent';
  doneDate: string;
  doneCount: number;
  notes: Record<string, string>;
  planTasks: MicroBreakPlanTask[];
}

export interface ShoppingItem {
  id: string;
  name: string;
  category: string;
  note: string;
  starred: boolean;
  done: boolean;
}

export interface WorkbenchSettings {
  dark: boolean;
  accent: AccentKey;
  userName: string;
  focusMinutes: number;
}

export interface WorkbenchState {
  version: number;
  tasks: TaskItem[];
  plans: Record<string, DayPlanData>;
  events: CalendarEvent[];
  longPlans: LongPlan[];
  weeklyGoals: Record<string, string>;
  daily: Record<string, DailySheetData>;
  memos: MemoItem[];
  habitScore: HabitScoreState;
  microBreak: MicroBreakState;
  shoppingList: ShoppingItem[];
  settings: WorkbenchSettings;
  meta: {
    updatedAt: string;
  };
}
