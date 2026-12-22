import type {
  CalendarEvent,
  DailySheetData,
  DayPlanData,
  DurationTier,
  HabitScoreState,
  LongPlan,
  LongPlanRoutine,
  MemoItem,
  MicroBreakState,
  OversleepTier,
  PriorityLevel,
  QuadrantKey,
  ScoreAchievement,
  ScoreRecord,
  ScoreReward,
  ScoreRules,
  ScoreSnapshot,
  ScoreWeights,
  ShoppingItem,
  TaskItem,
  WorkbenchState,
} from '../types/workbench';

export const STORAGE_KEY = 'morandi-workbench-v1';
export const AUTO_BACKUP_KEY = 'morandi-workbench-autobackup-v1';

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const pad = (n: number) => String(n).padStart(2, '0');
export const iso = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const fromISO = (value: string) => {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (value: string | Date, amount: number) => {
  const d = typeof value === 'string' ? fromISO(value) : new Date(value);
  d.setDate(d.getDate() + amount);
  return iso(d);
};
export const today = () => iso(new Date());
export const formatDate = (value: string, withYear = false) => {
  const d = fromISO(value);
  return `${withYear ? `${d.getFullYear()} 年 ` : ''}${d.getMonth() + 1} 月 ${d.getDate()} 日`;
};
export const weekday = (value: string) =>
  ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][fromISO(value).getDay()];
export const shortWeekday = (value: string) =>
  ['日', '一', '二', '三', '四', '五', '六'][fromISO(value).getDay()];
export const weekStartOf = (date = today()) => addDays(date, -((fromISO(date).getDay() + 6) % 7));
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export const diffDays = (laterIso: string, earlierIso: string) => {
  const a = new Date(`${laterIso}T00:00:00`).getTime();
  const b = new Date(`${earlierIso}T00:00:00`).getTime();
  return Math.round((a - b) / 86400000);
};

export const minutesOf = (value: string) => {
  const parts = String(value || '').split(':');
  const hour = Number(parts[0]);
  const minute = Number(parts[1]);
  return Number.isFinite(hour) && Number.isFinite(minute) ? hour * 60 + minute : NaN;
};

export const sanitizeDocId = (raw: unknown, prefix = 'id', maxLen = 120): string => {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, maxLen);
  if (cleaned && /^[a-zA-Z0-9_-]+$/.test(cleaned)) return cleaned;
  return `${prefix}_${uid()}`.slice(0, maxLen);
};

export const downloadFile = (content: string, filename: string, type = 'application/json;charset=utf-8') => {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
  }, 500);
  // Mobile browsers & PWAs may take several seconds to finish handing off Blob downloads
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

// 5 Time Blocks: 上班前 / 上午 / 午休 / 下午 / 下班后
export interface TimeBlockDef {
  id: string;
  label: string;
  rangeText: string;
  start: string;
  end: string;
  defaultTime: string;
}

export const TIME_BLOCKS: TimeBlockDef[] = [
  { id: 'before_work', label: '上班前', rangeText: '09:00前', start: '00:00', end: '09:00', defaultTime: '07:30' },
  { id: 'morning', label: '上午', rangeText: '09:00–12:00', start: '09:00', end: '12:00', defaultTime: '09:30' },
  { id: 'lunch', label: '午休', rangeText: '12:00–14:00', start: '12:00', end: '14:00', defaultTime: '12:30' },
  { id: 'afternoon', label: '下午', rangeText: '14:00–18:00', start: '14:00', end: '18:00', defaultTime: '14:30' },
  { id: 'after_work', label: '下班后', rangeText: '18:00后', start: '18:00', end: '24:00', defaultTime: '19:00' },
];

export const PRIORITY_NAMES: Record<PriorityLevel, string> = {
  high: '高优先级',
  medium: '中优先级',
  low: '低优先级',
};

export const QUADRANT_INFO: Record<QuadrantKey, { title: string; desc: string; label: string }> = {
  q1: { title: '重要且紧急', desc: '立即处理，优先完成', label: '第一象限' },
  q2: { title: '重要不紧急', desc: '主动规划，投入时间', label: '第二象限' },
  q3: { title: '紧急不重要', desc: '尽量委派，减少干扰', label: '第三象限' },
  q4: { title: '不重要不紧急', desc: '稍后考虑，学会舍弃', label: '第四象限' },
};

export const SHOPPING_CATS = ['厨房用品与调料', '食材', '玩具', '日用护理与健康事项', '其他'];

export interface FreqHygieneRule {
  field: 'bath' | 'hairWash' | 'laundryClothes' | 'laundrySocks';
  legacy: 'shower' | 'laundry';
  label: string;
  bonusMaxDays: number;
  penaltyAfterDays: number;
  weightKey: keyof ScoreWeights;
  penaltyKey: keyof ScoreWeights;
  desc: string;
}

export const FREQ_HYGIENE_RULES: FreqHygieneRule[] = [
  { field: 'bath', legacy: 'shower', label: '洗澡', bonusMaxDays: 3, penaltyAfterDays: 5, weightKey: 'bath', penaltyKey: 'bathOverdue', desc: '≤3天再洗 +1 · 超5天未洗 -1' },
  { field: 'hairWash', legacy: 'shower', label: '洗头', bonusMaxDays: 2, penaltyAfterDays: 3, weightKey: 'hairWash', penaltyKey: 'hairWashOverdue', desc: '≤2天再洗 +1 · 超3天未洗 -1' },
  { field: 'laundryClothes', legacy: 'laundry', label: '洗衣服', bonusMaxDays: 5, penaltyAfterDays: 5, weightKey: 'laundryClothes', penaltyKey: 'laundryClothesOverdue', desc: '5天内洗一次 +1 · 超5天未洗 -1' },
  { field: 'laundrySocks', legacy: 'laundry', label: '洗袜子', bonusMaxDays: 3, penaltyAfterDays: 3, weightKey: 'laundrySocks', penaltyKey: 'laundrySocksOverdue', desc: '3天内洗一次 +1 · 超3天未洗 -1' },
];

export const DEFAULT_SCORE_WEIGHTS: ScoreWeights = {
  wakeNoPhone: 1, amWash: 1, dailyPlan: 1, water: 1, nap: 1,
  microBreak3: 1, microBreak5: 2, walkNoPhone: 1, eatNoPhone: 1, toiletNoPhone: 1,
  noLyingPhone: 1, changePajamas: 1, posture: 1,
  cleanDiet: 1, prepTomorrow: 1,
  shower: 1, laundry: 1,
  bath: 1, bathOverdue: 1, hairWash: 1, hairWashOverdue: 1,
  laundryClothes: 1, laundryClothesOverdue: 1, laundrySocks: 1, laundrySocksOverdue: 1,
  pmWash: 1, tidy: 1, stretch: 1,
  sleepNoPhone: 1, sleepOnTime: 2, dailySummary: 1,
  readPagesNormal: 10, readPagesHardcore: 5,
  engShort: 1, engLong: 3, financeStudy: 1, financeReview: 4,
  writeShort: 2, writeLong: 4, gymFull: 5, gymLight: 2,
  instLong: 4, instShort: 1, vocal: 3,
  meditate: 2, meditate10: 2, meditate20: 3,
  emotionCheck: 2, emotion2: 2, emotion3: 3, declutter: 2,
  cleanDay: 2, cleanComeback: 4, clean7: 20, clean30: 80, weeklyDiligence: 10,
  todoMany3: 2, todoMany5: 4, todoMany8: 7, todoAllDone: 5, todoOverdue3: 2, todoOverdue7: 4,
  porn: 3, stayUpLate1: 3, stayUpLate2: 5,
  shortVideo: 2, shortVideo30: 2, shortVideo60: 4, shortVideo120: 6,
  junkFood: 2, sedentary: 2, impulseBuy: 2,
  oversleep: 2, oversleep15: 1, oversleep30: 2, oversleep60: 4,
  doomScroll: 2, doomScroll30: 2, doomScroll60: 4, doomScroll120: 6,
  bingeEat: 3,
};

export const DEFAULT_ACHIEVEMENTS: ScoreAchievement[] = [
  {
    id: 'ach_clean_7',
    title: '戒色 7 天初成',
    desc: '连续 7 天红线破戒清零，稳住基础节奏',
    metric: 'clean_streak',
    target: 7,
    unit: '天',
    rewardPoints: 20,
    icon: '🛡️',
    claimedAt: null,
  },
  {
    id: 'ach_clean_30',
    title: '戒色 30 天突破',
    desc: '连续 30 天保持红线清零，重塑多巴胺回路',
    metric: 'clean_streak',
    target: 30,
    unit: '天',
    rewardPoints: 80,
    icon: '🏆',
    claimedAt: null,
  },
  {
    id: 'ach_early_sleep_30',
    title: '早睡早起一个月',
    desc: '累计 30 天按时入睡且不赖床',
    metric: 'early_sleep_days',
    target: 30,
    unit: '天',
    rewardPoints: 45,
    icon: '🌅',
    claimedAt: null,
  },
  {
    id: 'ach_qualified_7',
    title: '一周稳步达标',
    desc: '连续 7 天当日净得分 ≥ 10 分',
    metric: 'qualified_streak',
    target: 7,
    unit: '天',
    rewardPoints: 15,
    icon: '🔥',
    claimedAt: null,
  },
  {
    id: 'ach_read_500',
    title: '深度阅读 500 页',
    desc: '累计完成深度阅读 500 页，持续输入养分',
    metric: 'read_pages',
    target: 500,
    unit: '页',
    rewardPoints: 30,
    icon: '📚',
    claimedAt: null,
  },
  {
    id: 'ach_gym_20',
    title: '体能训练 20 次',
    desc: '累计完成轻训或完整健身 20 次',
    metric: 'gym_sessions',
    target: 20,
    unit: '次',
    rewardPoints: 35,
    icon: '💪',
    claimedAt: null,
  },
  {
    id: 'ach_meditate_30',
    title: '静心冥想 30 次',
    desc: '累计完成冥想 30 次，养成觉察习惯',
    metric: 'meditate_count',
    target: 30,
    unit: '次',
    rewardPoints: 25,
    icon: '🧘',
    claimedAt: null,
  },
];

export const DEFAULT_SCORE_REWARDS: ScoreReward[] = [
  { id: 'r1', name: '喝一杯奶茶', price: 20, tier: 1, icon: '🧋' },
  { id: 'r2', name: '吃一顿麻辣烫', price: 35, tier: 1, icon: '🍲' },
  { id: 'r3', name: '买一个好看的本子', price: 40, tier: 1, icon: '📓' },
  { id: 'r4', name: '买一袋牛肉干', price: 45, tier: 1, icon: '🥩' },
  { id: 'r5', name: '买一本书', price: 50, tier: 1, icon: '📖' },
  { id: 'r6', name: '买一盆绿植', price: 50, tier: 1, icon: '🪴' },
  { id: 'r7', name: '买一对护腕', price: 60, tier: 1, icon: '🏋️' },
  { id: 'r8', name: '去一次猫咖', price: 70, tier: 1, icon: '🐱' },
  { id: 'r9', name: '鼻毛修剪器', price: 80, tier: 1, icon: '✂️' },
  { id: 'r10', name: '蜘蛛侠头套', price: 80, tier: 1, icon: '🕷️' },
  { id: 'r11', name: '做一次发型', price: 100, tier: 1, icon: '💇' },
  { id: 'r57', name: '洗鞋服务', price: 60, tier: 1, icon: '👟' },
  { id: 'r12', name: '吃一顿潮汕火锅', price: 150, tier: 2, icon: '🥘' },
  { id: 'r13', name: '全身按摩一次', price: 180, tier: 2, icon: '💆' },
  { id: 'r56', name: '采耳体验', price: 120, tier: 2, icon: '👂' },
  { id: 'r54', name: '清水混凝土', price: 160, tier: 2, icon: '🧱' },
  { id: 'r55', name: '一套精致餐具', price: 280, tier: 2, icon: '🍽️' },
  { id: 'r14', name: '斯特林发动机模型', price: 200, tier: 2, icon: '⚙️' },
  { id: 'r15', name: '买一副有线耳机', price: 200, tier: 2, icon: '🎧' },
  { id: 'r16', name: '买一个随身小音箱', price: 200, tier: 2, icon: '🔊' },
  { id: 'r17', name: '买一枚银戒指', price: 200, tier: 2, icon: '💍' },
  { id: 'r18', name: '假面骑士腰带', price: 250, tier: 2, icon: '🦸' },
  { id: 'r19', name: '买一双硬拉鞋', price: 300, tier: 2, icon: '👟' },
  { id: 'r20', name: '买新衣服', price: 350, tier: 3, icon: '👕' },
  { id: 'r21', name: '半框眼镜', price: 400, tier: 3, icon: '👓' },
  { id: 'r22', name: '松下剃须刀', price: 450, tier: 3, icon: '🪒' },
  { id: 'r23', name: '买一件冲锋衣', price: 600, tier: 3, icon: '🧥' },
  { id: 'r24', name: '看一场演唱会', price: 800, tier: 4, icon: '🎤' },
  { id: 'r25', name: '内衣洗衣机', price: 900, tier: 4, icon: '🧺' },
  { id: 'r26', name: '天文望远镜', price: 1000, tier: 4, icon: '🔭' },
  { id: 'r27', name: 'Kindle', price: 1100, tier: 4, icon: '📱' },
  { id: 'r28', name: '雅马哈吉他', price: 1200, tier: 4, icon: '🎸' },
  { id: 'r29', name: '入手公路车', price: 2500, tier: 5, milestone: true, icon: '🚴' },
  { id: 'r30', name: '去川渝旅游', price: 3000, tier: 5, milestone: true, icon: '✈️' },
  { id: 'r31', name: '甜品', price: 30, tier: 1, icon: '🍰' },
  { id: 'r32', name: '新袜子', price: 35, tier: 1, icon: '🧦' },
  { id: 'r33', name: '眼罩', price: 40, tier: 1, icon: '😴' },
  { id: 'r34', name: '无骨凤爪', price: 45, tier: 1, icon: '🍗' },
  { id: 'r35', name: '碧根果', price: 50, tier: 1, icon: '🌰' },
  { id: 'r36', name: 'uno牌', price: 50, tier: 1, icon: '🃏' },
  { id: 'r37', name: '捞汁小海鲜', price: 60, tier: 1, icon: '🦐' },
  { id: 'r38', name: '杯子', price: 65, tier: 1, icon: '☕' },
  { id: 'r39', name: '视频会员', price: 70, tier: 1, icon: '📺' },
  { id: 'r40', name: '悠悠球', price: 80, tier: 1, icon: '🪀' },
  { id: 'r41', name: '游戏皮肤', price: 88, tier: 1, icon: '🎮' },
  { id: 'r42', name: '口琴', price: 100, tier: 1, icon: '🎵' },
  { id: 'r43', name: '玩具枪', price: 120, tier: 2, icon: '🔫' },
  { id: 'r44', name: '北野动物园', price: 150, tier: 2, icon: '🦁' },
  { id: 'r45', name: '木雕套装', price: 180, tier: 2, icon: '🪵' },
  { id: 'r46', name: '乒乓球拍', price: 220, tier: 2, icon: '🏓' },
  { id: 'r47', name: '磨盘', price: 260, tier: 2, icon: '🪨' },
  { id: 'r48', name: '积木', price: 280, tier: 2, icon: '🧱' },
  { id: 'r49', name: '香水', price: 450, tier: 3, icon: '🧴' },
  { id: 'r50', name: '长板', price: 550, tier: 3, icon: '🛹' },
  { id: 'r51', name: '苗刀', price: 680, tier: 3, icon: '🗡️' },
  { id: 'r52', name: '显示器', price: 1200, tier: 4, icon: '🖥️' },
  { id: 'r53', name: '超皮秒', price: 1500, tier: 4, icon: '✨' },
  { id: 'r58', name: '旺仔小馒头', price: 15, tier: 1, icon: '🍪' },
  { id: 'r59', name: '板栗仁', price: 22, tier: 1, icon: '🌰' },
  { id: 'r60', name: '水果玉米', price: 25, tier: 1, icon: '🌽' },
  { id: 'r61', name: '陀螺', price: 45, tier: 1, icon: '🌀' },
  { id: 'r62', name: '方大同自嘲熊', price: 120, tier: 2, icon: '🐻' },
  { id: 'r63', name: '赶海', price: 150, tier: 2, icon: '🦀' },
  { id: 'r64', name: '园艺装备', price: 160, tier: 2, icon: '🌱' },
  { id: 'r65', name: '画具', price: 180, tier: 2, icon: '🎨' },
  { id: 'r66', name: '卡丁车', price: 200, tier: 2, icon: '🏎️' },
  { id: 'r67', name: '攀岩', price: 220, tier: 2, icon: '🧗' },
  { id: 'r68', name: '漂流', price: 260, tier: 2, icon: '🛶' },
  { id: 'r69', name: '滑雪', price: 450, tier: 3, icon: '⛷️' },
];

export const DEFAULT_SHOPPING_TUPLES: Array<[string, string, string, boolean]> = [
  ['厨师手套', '厨房用品与调料', '厨具耗材', false],
  ['厨房纸', '厨房用品与调料', '厨具耗材', false],
  ['喷油壶', '厨房用品与调料', '厨具耗材', false],
  ['油炸筛网', '厨房用品与调料', '厨具耗材', false],
  ['酸奶机', '厨房用品与调料', '厨具耗材', false],
  ['厨房剪', '厨房用品与调料', '厨具耗材', false],
  ['香油', '厨房用品与调料', '调料油酒', false],
  ['生粉', '厨房用品与调料', '调料油酒', false],
  ['淀粉', '厨房用品与调料', '调料油酒', false],
  ['胡椒', '厨房用品与调料', '调料油酒', false],
  ['花椒', '厨房用品与调料', '调料油酒', false],
  ['大料', '厨房用品与调料', '调料油酒', false],
  ['草果', '厨房用品与调料', '调料油酒', false],
  ['桂皮', '厨房用品与调料', '调料油酒', false],
  ['香叶', '厨房用品与调料', '调料油酒', false],
  ['豆瓣酱', '厨房用品与调料', '调料油酒', false],
  ['低芥酸菜籽油', '厨房用品与调料', '调料油酒', false],
  ['花雕酒', '厨房用品与调料', '调料油酒', true],
  ['山药', '食材', '主食杂粮与坚果', false],
  ['芋头', '食材', '主食杂粮与坚果', false],
  ['紫薯', '食材', '主食杂粮与坚果', false],
  ['土豆', '食材', '主食杂粮与坚果', false],
  ['贝贝南瓜', '食材', '主食杂粮与坚果', false],
  ['面粉', '食材', '主食杂粮与坚果', false],
  ['生燕麦', '食材', '主食杂粮与坚果', false],
  ['糙米', '食材', '主食杂粮与坚果', false],
  ['杏仁', '食材', '主食杂粮与坚果', false],
  ['南瓜籽', '食材', '主食杂粮与坚果', false],
  ['小扁豆', '食材', '主食杂粮与坚果', false],
  ['鹰嘴豆', '食材', '主食杂粮与坚果', false],
  ['绿豆', '食材', '主食杂粮与坚果', false],
  ['干豌豆', '食材', '主食杂粮与坚果', false],
  ['芸豆', '食材', '主食杂粮与坚果', true],
  ['鲭鱼罐头', '食材', '干货罐头与乳品', false],
  ['沙丁鱼罐头', '食材', '干货罐头与乳品', false],
  ['银耳', '食材', '干货罐头与乳品', false],
  ['干香菇', '食材', '干货罐头与乳品', false],
  ['木耳', '食材', '干货罐头与乳品', false],
  ['干贝', '食材', '干货罐头与乳品', false],
  ['紫菜', '食材', '干货罐头与乳品', false],
  ['海带', '食材', '干货罐头与乳品', false],
  ['高蛋白牛奶', '食材', '干货罐头与乳品', true],
  ['裙带菜', '食材', '干货罐头与乳品', false],
  ['魔芋', '食材', '干货罐头与乳品', false],
  ['豆腐', '食材', '干货罐头与乳品', false],
  ['无糖豆浆', '食材', '干货罐头与乳品', false],
  ['深色与十字花科蔬菜', '食材', '蔬菜菌菇', false],
  ['香菇金针菇杏鲍菇口蘑白玉菇', '食材', '蔬菜菌菇', false],
  ['浅烘冻干纯黑咖啡', '食材', '饮品冲调', false],
  ['冻鸡胸', '食材', '冷冻肉类与海鲜', false],
  ['冻虾仁', '食材', '冷冻肉类与海鲜', false],
  ['虾滑', '食材', '冷冻肉类与海鲜', false],
  ['冻鸡腿', '食材', '冷冻肉类与海鲜', false],
  ['冻牛肋排', '食材', '冷冻肉类与海鲜', false],
  ['蜘蛛侠半盔头套', '玩具', '', false],
  ['假面骑士腰带', '玩具', '', false],
  ['磁石笔', '玩具', '', false],
  ['打火石', '玩具', '', false],
  ['惯性车', '玩具', '', true],
  ['眼镜', '日用护理与健康事项', '', false],
  ['眼镜布', '日用护理与健康事项', '', false],
  ['眼镜清洗液', '日用护理与健康事项', '', false],
  ['指美甲', '日用护理与健康事项', '', false],
  ['剃须泡沫', '日用护理与健康事项', '', false],
  ['体态', '日用护理与健康事项', '', true],
  ['体检（Vitamin、微量元素）', '日用护理与健康事项', '', false],
  ['软毛刷', '日用护理与健康事项', '洗护清洁', false],
  ['换内裤', '日用护理与健康事项', '贴身衣物更新', false],
  ['洗鞋刷', '日用护理与健康事项', '鞋履护理', false],
  ['洗鞋清洁剂', '日用护理与健康事项', '鞋履护理', false],
  ['支撑跑鞋', '其他', '运动装备', true],
  ['高标防晒伞', '其他', '户外防晒', false],
  ['麂皮抹布', '厨房用品与调料', '清洁布', false],
  ['探针温度计', '厨房用品与调料', '烹饪测温', false],
  ['砂锅', '厨房用品与调料', '炖煮厨具', false],
  ['可可粉', '食材', '饮品冲调', false],
  ['代糖', '食材', '健康甜味', false],
  ['黑芝麻糊', '食材', '饮品冲调', false],
  ['远程关灯器', '其他', '居家便利', false],
  ['高标遮阳伞', '其他', '户外防晒', false],
  ['便携风扇', '其他', '随身降温', false],
  ['哑铃', '其他', '力量健身器材', true],
  ['德训鞋', '其他', '日常百搭鞋履', false],
  ['鞋子收纳袋', '日用护理与健康事项', '鞋履收纳防尘', false],
  ['除臭喷雾', '日用护理与健康事项', '鞋履除味护理', false],
  ['发膜', '日用护理与健康事项', '头发护理', false],
  ['龙口粉丝', '食材', '主食杂粮与粉丝', false],
  ['银耳木耳', '食材', '干货菌菇', false],
  ['蓬松干发喷雾', '日用护理与健康事项', '头发护理', false],
  ['榉木碗自制', '厨房用品与调料', '自制餐具', false],
  ['冷冻巴沙鱼柳', '食材', '冷冻肉类与海鲜', false],
  ['黑鱼片', '食材', '冷冻肉类与海鲜', false],
];

export function defaultShoppingList(): ShoppingItem[] {
  return DEFAULT_SHOPPING_TUPLES.map(([name, category, note, starred], idx) => ({
    id: `shop_${idx + 1}`,
    name,
    category,
    note,
    starred,
    done: false,
  }));
}

export function blankDailySheet(): DailySheetData {
  return {
    keyword: '',
    weather: '',
    notes: '',
    top3: [
      { text: '', done: false },
      { text: '', done: false },
      { text: '', done: false },
    ],
    review: { done: '', missed: '', reason: '', improve: '' },
    tomorrow: ['', '', '', ''],
    energy: 0,
    focus: 0,
    mood: '',
    gratitude: '',
  };
}

export function emptyDayPlan(): DayPlanData {
  return { morning: [], afternoon: [], evening: [] };
}

export function defaultHabitScoreState(): HabitScoreState {
  return {
    rate: 1.0,
    rules: {
      version: 2,
      updatedAt: new Date().toISOString(),
      routineCap: 15,
      penaltyCap: 10,
      weights: { ...DEFAULT_SCORE_WEIGHTS },
    },
    records: {},
    rewards: DEFAULT_SCORE_REWARDS.map((r) => ({ ...r })),
    redemptions: [],
    achievements: DEFAULT_ACHIEVEMENTS.map((a) => ({ ...a })),
  };
}

export function defaultMicroBreakState(): MicroBreakState {
  return {
    minutes: 6,
    muted: false,
    ieltsMode: 'speak',
    doneDate: today(),
    doneCount: 0,
    notes: {
      finance: '',
      wiki: '',
      travel: '',
      ielts: '',
      lifeTip: '',
      science: '',
      diet: '',
      painting: '',
      joke: '',
      poem: '',
      species: '',
    },
    planTasks: [],
  };
}

export function didHygieneOn(rec: Partial<ScoreRecord> | undefined, rule: FreqHygieneRule): boolean {
  if (!rec || !rec.routine) return false;
  if (typeof rec.routine[rule.field] === 'boolean') return Boolean(rec.routine[rule.field]);
  return Boolean(rule.legacy && rec.routine[rule.legacy]);
}

export function evalFreqHygiene(
  dateStr: string,
  rec: Partial<ScoreRecord> | undefined,
  allRecords: Record<string, ScoreRecord> | undefined,
  weights?: Partial<ScoreWeights>,
) {
  const w: ScoreWeights = { ...DEFAULT_SCORE_WEIGHTS, ...(weights || {}) };
  const dates = Object.keys(allRecords || {})
    .filter((d) => d < dateStr)
    .sort()
    .reverse();
  let bonusPts = 0;
  let penaltyPts = 0;
  const details: Record<
    string,
    {
      doneToday: boolean;
      lastDate: string | null;
      gap: number | null;
      daysUntilPenalty: number | null;
      needsReminder: boolean;
      status: 'idle' | 'bonus' | 'reset' | 'overdue';
      pts: number;
      hint: string;
      rule: FreqHygieneRule;
    }
  > = {};

  FREQ_HYGIENE_RULES.forEach((rule) => {
    const doneToday = didHygieneOn(rec, rule);
    const lastDate = dates.find((d) => didHygieneOn(allRecords?.[d], rule)) || null;
    const gap = lastDate ? diffDays(dateStr, lastDate) : null;
    const daysUntilPenalty = gap !== null ? rule.penaltyAfterDays - gap : null;
    const needsReminder = !doneToday && gap !== null && gap >= rule.penaltyAfterDays;

    let status: 'idle' | 'bonus' | 'reset' | 'overdue' = 'idle';
    let pts = 0;
    let hint = rule.desc;

    if (doneToday) {
      if (gap === null || gap <= rule.bonusMaxDays) {
        status = 'bonus';
        pts = Number(w[rule.weightKey] ?? 1);
        bonusPts += pts;
        hint = gap === null ? `首次记录 · 本次 +${pts}` : `距上次 ${lastDate!.slice(5)} (${gap}天) · 达标 +${pts}`;
      } else {
        status = 'reset';
        pts = 0;
        hint = `距上次 ${lastDate!.slice(5)} (${gap}天) · 已补洗止损，重新计时`;
      }
    } else if (gap !== null && gap > rule.penaltyAfterDays) {
      status = 'overdue';
      const pen = Number(w[rule.penaltyKey] ?? 1);
      pts = -pen;
      penaltyPts += pen;
      hint = `上次 ${lastDate!.slice(5)} · 已超 ${gap} 天未做，扣 ${pts} 分（今日做可止损）`;
    } else if (gap !== null) {
      const left = rule.bonusMaxDays - gap;
      hint =
        left >= 0
          ? `上次 ${lastDate!.slice(5)} (${gap}天前) · 今日做 +${w[rule.weightKey] ?? 1}`
          : gap === rule.penaltyAfterDays
            ? `上次 ${lastDate!.slice(5)} (${gap}天前) · 明日即扣分，已提醒待办`
            : `上次 ${lastDate!.slice(5)} (${gap}天前) · 距扣分剩 ${rule.penaltyAfterDays - gap} 天`;
    }
    details[rule.field] = {
      doneToday,
      lastDate,
      gap,
      daysUntilPenalty,
      needsReminder,
      status,
      pts,
      hint,
      rule,
    };
  });

  return { bonusPts, penaltyPts, details };
}

function durationTierPenalty(tier: DurationTier | undefined, w30: number, w60: number, w120: number): number {
  if (tier === 'm30') return w30;
  if (tier === 'h1') return w60;
  if (tier === 'h2') return w120;
  return 0;
}

function oversleepTierPenalty(tier: OversleepTier | undefined, w15: number, w30: number, w60: number): number {
  if (tier === 'm15') return w15;
  if (tier === 'm30') return w30;
  if (tier === 'h1') return w60;
  return 0;
}

export interface SobrietyEval {
  isCleanChecked: boolean;
  relapseCount: number;
  prevCleanStreak: number;
  todayStreak: number;
  prevRelapseStreak: number;
  hadContinuousRelapse: boolean;
  basePts: number;
  streakBonus: number;
  comebackBonus: number;
  bonusPts: number;
  penaltyPts: number;
  hint: string;
}

export function evalSobrietyScore(
  dateStr: string,
  rec: Partial<ScoreRecord> | undefined,
  allRecords: Record<string, ScoreRecord> = {},
  weightsOverride?: Partial<ScoreWeights>,
): SobrietyEval {
  const w: ScoreWeights = { ...DEFAULT_SCORE_WEIGHTS, ...(weightsOverride || rec?.appliedWeights || {}) };
  const relapseCount = Number(rec?.penalty?.porn) || 0;
  const isCleanChecked = relapseCount === 0 && Boolean(rec?.bonus?.cleanDay);

  let prevCleanStreak = 0;
  let cur = addDays(dateStr, -1);
  for (let i = 0; i < 120; i++) {
    const prevRec = allRecords[cur];
    if (!prevRec) break;
    if ((prevRec.penalty?.porn || 0) > 0) break;
    prevCleanStreak++;
    cur = addDays(cur, -1);
  }

  let prevRelapseStreak = 0;
  cur = addDays(dateStr, -1);
  for (let i = 0; i < 30; i++) {
    const prevRec = allRecords[cur];
    if (!prevRec || (prevRec.penalty?.porn || 0) <= 0) break;
    prevRelapseStreak++;
    cur = addDays(cur, -1);
  }
  const yesterdayRelapses = Number(allRecords[addDays(dateStr, -1)]?.penalty?.porn) || 0;
  const hadContinuousRelapse = prevRelapseStreak >= 2 || yesterdayRelapses >= 2;

  const baseWeight = Math.max(1, Number(w.cleanDay) || 2);
  const comebackWeight = Math.max(1, Number(w.cleanComeback) || 4);
  const pornWeight = Math.max(1, Number(w.porn) || 3);

  const todayStreak = isCleanChecked ? prevCleanStreak + 1 : 0;
  let basePts = 0;
  let streakBonus = 0;
  let comebackBonus = 0;

  if (isCleanChecked) {
    basePts = baseWeight;
    if (todayStreak >= 30) streakBonus = 4;
    else if (todayStreak >= 14) streakBonus = 3;
    else if (todayStreak >= 7) streakBonus = 2;
    else if (todayStreak >= 3) streakBonus = 1;
    if (hadContinuousRelapse) comebackBonus = comebackWeight;
  }

  const bonusPts = basePts + streakBonus + comebackBonus;
  const penaltyPts = relapseCount * pornWeight;

  let hint = '';
  if (relapseCount > 0) {
    hint = `本次仅扣 ${penaltyPts} 分，别破罐破摔——明天重新坚持即可触发 +${comebackWeight} 分止损重启奖`;
  } else if (isCleanChecked) {
    const parts = [`坚持基础 +${basePts}`];
    if (streakBonus > 0) parts.push(`连胜 ${todayStreak} 天额外 +${streakBonus}`);
    if (comebackBonus > 0) parts.push(`止损重启额外 +${comebackBonus}`);
    hint = `${parts.join(' · ')}（共 +${bonusPts} 分）`;
  } else if (hadContinuousRelapse) {
    hint = `检测到近期连续破戒，今天稳住打卡可享 基础+${baseWeight} + 止损重启+${comebackWeight} = +${baseWeight + comebackWeight} 分！`;
  } else {
    const nextStreak = prevCleanStreak + 1;
    const nextExtra = nextStreak >= 30 ? 4 : nextStreak >= 14 ? 3 : nextStreak >= 7 ? 2 : nextStreak >= 3 ? 1 : 0;
    hint = nextExtra > 0
      ? `今日打卡即可达成连胜第 ${nextStreak} 天，获得 +${baseWeight + nextExtra} 分正反馈`
      : `今日坚守打卡即得 +${baseWeight} 分，连续 3/7/14/30 天还有阶梯连胜加分`;
  }

  return {
    isCleanChecked,
    relapseCount,
    prevCleanStreak,
    todayStreak,
    prevRelapseStreak,
    hadContinuousRelapse,
    basePts,
    streakBonus,
    comebackBonus,
    bonusPts,
    penaltyPts,
    hint,
  };
}

export interface TodoBonusEval {
  doneCount: number;
  dueTotal: number;
  dueDone: number;
  completionRate: number;
  isAllDone: boolean;
  volumePts: number;
  volumeTierLabel: string;
  allDonePts: number;
  overdue3Count: number;
  overdue7Count: number;
  overduePts: number;
  overdueTasks: Array<{ id: string; title: string; dragDays: number; pts: number; tier: '3d' | '7d' }>;
  totalPts: number;
}

function isoDateFromTimestamp(ts: string | null | undefined): string {
  if (!ts) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(ts)) return ts;
  const d = new Date(ts);
  if (!isNaN(d.getTime())) return iso(d);
  const m = ts.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

export function getTaskCompletedDate(task: TaskItem): string {
  if (!task.done) return '';
  return isoDateFromTimestamp(task.completedAt) || task.due || '';
}

export function getTaskDragDays(task: TaskItem, refDateStr: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(refDateStr)) return 0;
  let maxDays = 0;

  if (task.rolledOverFrom && /^\d{4}-\d{2}-\d{2}$/.test(task.rolledOverFrom) && task.rolledOverFrom < refDateStr) {
    maxDays = Math.max(maxDays, diffDays(refDateStr, task.rolledOverFrom));
  }

  if (task.due && /^\d{4}-\d{2}-\d{2}$/.test(task.due) && task.due < refDateStr) {
    maxDays = Math.max(maxDays, diffDays(refDateStr, task.due));
  }

  const createdDate = isoDateFromTimestamp(task.createdAt);
  if (
    !task.recurrenceSourceId &&
    createdDate &&
    createdDate < refDateStr &&
    (!task.due || task.due <= refDateStr)
  ) {
    maxDays = Math.max(maxDays, diffDays(refDateStr, createdDate));
  }

  return Math.max(0, maxDays);
}

export function calcTodoBonusFromRecord(
  bonus: Partial<ScoreRecord['bonus']> | undefined,
  weightsOverride?: Partial<ScoreWeights>,
): { volumePts: number; allDonePts: number; overduePts: number; totalPts: number } {
  const w: ScoreWeights = { ...DEFAULT_SCORE_WEIGHTS, ...(weightsOverride || {}) };
  const doneCount = Math.max(0, Number(bonus?.todoDoneCount) || 0);
  const volumePts =
    doneCount >= 8 ? w.todoMany8 : doneCount >= 5 ? w.todoMany5 : doneCount >= 3 ? w.todoMany3 : 0;
  const allDonePts = bonus?.todoAllDone ? w.todoAllDone : 0;
  const overdue3Count = Math.max(0, Number(bonus?.todoOverdue3Count) || 0);
  const overdue7Count = Math.max(0, Number(bonus?.todoOverdue7Count) || 0);
  const overduePts = overdue3Count * w.todoOverdue3 + overdue7Count * w.todoOverdue7;
  return { volumePts, allDonePts, overduePts, totalPts: volumePts + allDonePts + overduePts };
}

export function evalTodoBonusForDate(
  dateStr: string,
  tasks: TaskItem[],
  weightsOverride?: Partial<ScoreWeights>,
): TodoBonusEval {
  const w: ScoreWeights = { ...DEFAULT_SCORE_WEIGHTS, ...(weightsOverride || {}) };

  const completedToday = tasks.filter((t) => t.done && getTaskCompletedDate(t) === dateStr);
  const doneCount = completedToday.length;

  const dayScheduled = tasks.filter((t) => t.due === dateStr && (!t.deleted || t.done));
  const dueTotal = dayScheduled.length;
  const dueDone = dayScheduled.filter((t) => t.done).length;
  const completionRate = dueTotal > 0 ? Math.round((dueDone / dueTotal) * 100) : 0;
  const isAllDone = dueTotal > 0 && dueDone === dueTotal;

  let volumePts = 0;
  let volumeTierLabel = '未达标（≥3件触发）';
  if (doneCount >= 8) {
    volumePts = w.todoMany8;
    volumeTierLabel = '高效爆发（≥8件）';
  } else if (doneCount >= 5) {
    volumePts = w.todoMany5;
    volumeTierLabel = '推进给力（≥5件）';
  } else if (doneCount >= 3) {
    volumePts = w.todoMany3;
    volumeTierLabel = '稳步清障（≥3件）';
  }

  const allDonePts = isAllDone ? w.todoAllDone : 0;

  let overdue3Count = 0;
  let overdue7Count = 0;
  const overdueTasks: TodoBonusEval['overdueTasks'] = [];

  completedToday.forEach((task) => {
    const dragDays = getTaskDragDays(task, dateStr);
    if (dragDays >= 7) {
      overdue7Count++;
      overdueTasks.push({ id: task.id, title: task.title, dragDays, pts: w.todoOverdue7, tier: '7d' });
    } else if (dragDays >= 3) {
      overdue3Count++;
      overdueTasks.push({ id: task.id, title: task.title, dragDays, pts: w.todoOverdue3, tier: '3d' });
    }
  });

  overdueTasks.sort((a, b) => b.dragDays - a.dragDays);
  const overduePts = overdue3Count * w.todoOverdue3 + overdue7Count * w.todoOverdue7;

  return {
    doneCount,
    dueTotal,
    dueDone,
    completionRate,
    isAllDone,
    volumePts,
    volumeTierLabel,
    allDonePts,
    overdue3Count,
    overdue7Count,
    overduePts,
    overdueTasks,
    totalPts: volumePts + allDonePts + overduePts,
  };
}

export function calcDayScore(
  rec: Partial<ScoreRecord> | undefined,
  weightsOverride?: Partial<ScoreWeights>,
  rulesMeta?: Partial<ScoreRules>,
  dateStr?: string,
  allRecords?: Record<string, ScoreRecord>,
): ScoreSnapshot {
  if (!rec) {
    return { routine: 0, growth: 0, mind: 0, bonus: 0, rawPenalty: 0, penalty: 0, net: 0, capped: false, freqPenalty: 0 };
  }
  const w: ScoreWeights = { ...DEFAULT_SCORE_WEIGHTS, ...(weightsOverride || rec.appliedWeights || {}) };
  const routineCap = Number(rulesMeta?.routineCap) || 15;
  const penaltyCap = Number(rulesMeta?.penaltyCap) || 10;
  const rt = rec.routine || ({} as ScoreRecord['routine']);
  let r = 0;
  if (rt.wakeNoPhone) r += w.wakeNoPhone;
  if (rt.amWash) r += w.amWash;
  if (rt.dailyPlan) r += w.dailyPlan;
  if (rt.water) r += w.water;
  if (rt.nap) r += w.nap;
  if ((rt.microBreak || 0) >= 5) r += w.microBreak5;
  else if ((rt.microBreak || 0) >= 3) r += w.microBreak3;
  if (rt.walkNoPhone) r += w.walkNoPhone;
  if (rt.eatNoPhone) r += w.eatNoPhone;
  if (rt.toiletNoPhone) r += w.toiletNoPhone;
  if (rt.noLyingPhone) r += w.noLyingPhone;
  if (rt.changePajamas) r += w.changePajamas;
  if (rt.posture) r += w.posture;
  if (rt.cleanDiet) r += w.cleanDiet;
  const freq = evalFreqHygiene(dateStr || today(), rec, allRecords || {}, w);
  r += freq.bonusPts;
  if (rt.pmWash) r += w.pmWash;
  if (rt.tidy) r += w.tidy;
  if (rt.stretch) r += w.stretch;
  if (rt.prepTomorrow) r += w.prepTomorrow;
  if (rt.sleepNoPhone) r += w.sleepNoPhone;
  if (rt.sleepOnTime) r += w.sleepOnTime;
  if (rt.dailySummary) r += w.dailySummary;
  r = Math.min(routineCap, r);

  const gr = rec.growth || ({} as ScoreRecord['growth']);
  let g = 0;
  const pagesPerPt = Math.max(1, gr.readHardcore ? w.readPagesHardcore : w.readPagesNormal);
  g += Math.floor((gr.readPages || 0) / pagesPerPt);
  g += (gr.engShort || 0) * w.engShort + (gr.engLong || 0) * w.engLong;
  g += (gr.financeStudy || 0) * w.financeStudy;
  g += (gr.writeShort || 0) * w.writeShort + (gr.writeLong || 0) * w.writeLong;
  if (gr.gym === 'full') g += w.gymFull;
  else if (gr.gym === 'light') g += w.gymLight;
  g += (gr.instLong || 0) * w.instLong + (gr.instShort || 0) * w.instShort;
  g += (gr.vocal || 0) * w.vocal;
  if (gr.financeReview) g += w.financeReview;

  const md = rec.mind || ({} as ScoreRecord['mind']);
  let m = 0;
  const medCount = typeof md.meditate === 'number' ? md.meditate : (md.meditate10 || 0) + (md.meditate20 || 0);
  m += medCount * w.meditate;
  const emoDone = typeof md.emotionCheck === 'boolean' ? md.emotionCheck : Boolean((md.emotion2 || 0) + (md.emotion3 || 0) > 0);
  if (emoDone) m += w.emotionCheck;
  m += ((md.declutterItems || 0) + (md.declutterNotes || 0) + (md.declutterFiles || 0)) * w.declutter;

  const bn = rec.bonus || ({} as ScoreRecord['bonus']);
  const sobriety = evalSobrietyScore(dateStr || today(), rec, allRecords || {}, w);
  const todoBonus = calcTodoBonusFromRecord(bn, w);
  let b = sobriety.bonusPts + todoBonus.totalPts;
  if (bn.clean7) b += w.clean7;
  if (bn.clean30) b += w.clean30;
  if (bn.weeklyDiligence) b += w.weeklyDiligence;

  const p = rec.penalty || ({} as ScoreRecord['penalty']);
  const isWeekend = rec.mode === 'sunday';
  let rawP = 0;
  rawP += sobriety.penaltyPts;
  if (p.stayUp === 'late1') rawP += w.stayUpLate1;
  else if (p.stayUp === 'late2') rawP += w.stayUpLate2;
  rawP += durationTierPenalty(p.shortVideoTier, w.shortVideo30, w.shortVideo60, w.shortVideo120);
  rawP += durationTierPenalty(p.doomScrollTier, w.doomScroll30, w.doomScroll60, w.doomScroll120);
  rawP += (p.junkFood || 0) * w.junkFood;
  rawP += (p.sedentary || 0) * w.sedentary;
  rawP += (p.impulseBuy || 0) * w.impulseBuy;
  if (!isWeekend) {
    rawP += oversleepTierPenalty(p.oversleepTier, w.oversleep15, w.oversleep30, w.oversleep60);
  }
  if (Boolean(p.bingeEat)) rawP += w.bingeEat;
  rawP += freq.penaltyPts;

  const capped = rawP > penaltyCap;
  const finalP = Math.min(penaltyCap, rawP);
  const net = r + g + m + b - finalP;
  return { routine: r, growth: g, mind: m, bonus: b, rawPenalty: rawP, penalty: finalP, net, capped, freqPenalty: freq.penaltyPts };
}

export function getDailyScoreCommentary(snap: ScoreSnapshot, rec: ScoreRecord): string {
  if (snap.net >= 25) return '火力全开的一天！作息与深度成长双丰收，记得给自己留一点松弛感。';
  if (snap.net >= 15) return '状态非常扎实，核心习惯和成长投入都稳稳在线。';
  if (snap.net >= 8) return '节奏平稳，保底作息守住了，点滴积累就是复利。';
  if (snap.capped) return '今日扣分已触发防崩盘封顶——别自责，早点休息明天重启就好。';
  if (snap.penalty > 0 && snap.net < 4) return '今天有些波动，试着先做一件 5 分钟小事找回掌控感。';
  if (rec.mode === 'sunday') return '周末双休安心充电，赖床扣分已自动豁免。';
  return '新的一天从一件小习惯开始，勾完第一项就已经赢过昨天的拖延。';
}

export function emptyScoreRecord(dateStr: string, rules?: ScoreRules): ScoreRecord {
  const d = dateStr ? new Date(`${dateStr}T00:00:00`) : new Date();
  const wd = isNaN(d.getTime()) ? -1 : d.getDay();
  const defaultMode = wd === 0 || wd === 6 ? 'sunday' : 'normal';
  const weights = { ...DEFAULT_SCORE_WEIGHTS, ...(rules?.weights || {}) };
  return {
    mode: defaultMode,
    routine: {
      wakeNoPhone: false, amWash: false, dailyPlan: false, water: false, nap: false, microBreak: 0,
      walkNoPhone: false, eatNoPhone: false, toiletNoPhone: false, noLyingPhone: false, changePajamas: false,
      posture: false, cleanDiet: false, prepTomorrow: false,
      bath: false, hairWash: false, laundryClothes: false, laundrySocks: false, pmWash: false, tidy: false, stretch: false,
      sleepNoPhone: false, sleepOnTime: false, dailySummary: false,
    },
    growth: {
      readPages: 0, readHardcore: false, engShort: 0, engLong: 0, financeStudy: 0,
      writeShort: 0, writeLong: 0, gym: 'none', instLong: 0, instShort: 0, vocal: 0, financeReview: false,
    },
    mind: { meditate: 0, emotionCheck: false, declutterItems: 0, declutterNotes: 0, declutterFiles: 0 },
    bonus: {
      cleanDay: false,
      clean7: false,
      clean30: false,
      weeklyDiligence: false,
      todoDoneCount: 0,
      todoAllDone: false,
      todoOverdue3Count: 0,
      todoOverdue7Count: 0,
    },
    penalty: {
      porn: 0,
      stayUp: 'none',
      shortVideoTier: 'none',
      doomScrollTier: 'none',
      oversleepTier: 'none',
      junkFood: 0,
      sedentary: 0,
      impulseBuy: 0,
      bingeEat: false,
    },
    ruleVersion: rules?.version || 3,
    appliedWeights: weights,
    scoreSnapshot: { routine: 0, growth: 0, mind: 0, bonus: 0, rawPenalty: 0, penalty: 0, net: 0, capped: false, freqPenalty: 0 },
  };
}

function migrateDurationTier(rawTier: unknown, legacyCount: unknown): DurationTier {
  if (rawTier === 'none' || rawTier === 'm30' || rawTier === 'h1' || rawTier === 'h2') return rawTier;
  const n = Number(legacyCount) || 0;
  if (n >= 3) return 'h2';
  if (n === 2) return 'h1';
  if (n === 1) return 'm30';
  return 'none';
}

function migrateOversleepTier(rawTier: unknown, legacyCount: unknown): OversleepTier {
  if (rawTier === 'none' || rawTier === 'm15' || rawTier === 'm30' || rawTier === 'h1') return rawTier;
  const n = Number(legacyCount) || 0;
  if (n >= 2) return 'h1';
  if (n === 1) return 'm30';
  return 'none';
}

export function normalizeScoreRecord(
  raw: unknown,
  dateStr: string,
  weights: ScoreWeights,
  rulesMeta: ScoreRules,
  allRecords: Record<string, ScoreRecord>,
): ScoreRecord {
  const base = emptyScoreRecord(dateStr, rulesMeta);
  const src = raw && typeof raw === 'object' ? (raw as Record<string, any>) : {};
  const rt = { ...base.routine, ...(src.routine || {}) };
  if (src.routine && typeof src.routine.bath !== 'boolean' && src.routine.shower) rt.bath = true;
  if (src.routine && typeof src.routine.hairWash !== 'boolean' && src.routine.shower) rt.hairWash = true;
  if (src.routine && typeof src.routine.laundryClothes !== 'boolean' && src.routine.laundry) rt.laundryClothes = true;
  if (src.routine && typeof src.routine.laundrySocks !== 'boolean' && src.routine.laundry) rt.laundrySocks = true;

  const rawMind = src.mind || {};
  const mind: ScoreRecord['mind'] = {
    meditate:
      typeof rawMind.meditate === 'number'
        ? rawMind.meditate
        : (Number(rawMind.meditate10) || 0) + (Number(rawMind.meditate20) || 0),
    emotionCheck:
      typeof rawMind.emotionCheck === 'boolean'
        ? rawMind.emotionCheck
        : Boolean((Number(rawMind.emotion2) || 0) + (Number(rawMind.emotion3) || 0) > 0),
    declutterItems: Number(rawMind.declutterItems) || 0,
    declutterNotes: Number(rawMind.declutterNotes) || 0,
    declutterFiles: Number(rawMind.declutterFiles) || 0,
  };

  const rawPen = src.penalty || {};
  const penalty: ScoreRecord['penalty'] = {
    porn: Number(rawPen.porn) || 0,
    stayUp: ['none', 'late1', 'late2'].includes(rawPen.stayUp) ? rawPen.stayUp : 'none',
    shortVideoTier: migrateDurationTier(rawPen.shortVideoTier, rawPen.shortVideo),
    doomScrollTier: migrateDurationTier(rawPen.doomScrollTier, rawPen.doomScroll),
    oversleepTier: migrateOversleepTier(rawPen.oversleepTier, rawPen.oversleep),
    junkFood: Number(rawPen.junkFood) || 0,
    sedentary: Number(rawPen.sedentary) || 0,
    impulseBuy: Number(rawPen.impulseBuy) || 0,
    bingeEat: typeof rawPen.bingeEat === 'boolean' ? rawPen.bingeEat : Number(rawPen.bingeEat) > 0,
  };

  const rec: ScoreRecord = {
    mode: src.mode === 'sunday' ? 'sunday' : src.mode === 'normal' ? 'normal' : base.mode,
    routine: rt,
    growth: { ...base.growth, ...(src.growth || {}) },
    mind,
    bonus: { ...base.bonus, ...(src.bonus || {}) },
    penalty,
    ruleVersion: Number(src.ruleVersion) || rulesMeta.version || 3,
    appliedWeights:
      src.appliedWeights && typeof src.appliedWeights === 'object'
        ? { ...DEFAULT_SCORE_WEIGHTS, ...src.appliedWeights }
        : { ...DEFAULT_SCORE_WEIGHTS, ...weights },
    scoreSnapshot:
      src.scoreSnapshot && typeof src.scoreSnapshot === 'object' && typeof src.scoreSnapshot.net === 'number'
        ? { ...src.scoreSnapshot }
        : calcDayScore(base, weights, rulesMeta, dateStr, allRecords),
  };
  if (!src.scoreSnapshot || typeof src.scoreSnapshot.net !== 'number') {
    rec.scoreSnapshot = calcDayScore(rec, rec.appliedWeights, rulesMeta, dateStr, allRecords);
  }
  return rec;
}

export function normalizeHabitScore(raw: unknown): HabitScoreState {
  const def = defaultHabitScoreState();
  if (!raw || typeof raw !== 'object') return def;
  const src = raw as Record<string, any>;
  const rawVersion = Number(src.rules?.version) || 2;
  const mergedWeights: ScoreWeights = { ...DEFAULT_SCORE_WEIGHTS, ...(src.rules?.weights || {}) };
  if (rawVersion <= 2) {
    if (mergedWeights.porn === 6) mergedWeights.porn = DEFAULT_SCORE_WEIGHTS.porn;
    if (mergedWeights.clean7 === 12) mergedWeights.clean7 = DEFAULT_SCORE_WEIGHTS.clean7;
    if (mergedWeights.clean30 === 50) mergedWeights.clean30 = DEFAULT_SCORE_WEIGHTS.clean30;
    if (!src.rules?.weights?.cleanDay) mergedWeights.cleanDay = DEFAULT_SCORE_WEIGHTS.cleanDay;
    if (!src.rules?.weights?.cleanComeback) mergedWeights.cleanComeback = DEFAULT_SCORE_WEIGHTS.cleanComeback;
  }
  const rules: ScoreRules = {
    version: Math.max(3, rawVersion),
    updatedAt: src.rules?.updatedAt || def.rules.updatedAt,
    routineCap: Number(src.rules?.routineCap) || 15,
    penaltyCap: Number(src.rules?.penaltyCap) || 10,
    weights: mergedWeights,
  };
  const records: Record<string, ScoreRecord> = {};
  if (src.records && typeof src.records === 'object' && !Array.isArray(src.records)) {
    Object.keys(src.records)
      .sort()
      .forEach((d) => {
        if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
          records[d] = normalizeScoreRecord(src.records[d], d, rules.weights, rules, records);
        }
      });
  }
  const rewards: ScoreReward[] =
    Array.isArray(src.rewards) && src.rewards.length
      ? src.rewards.map((r: any) => {
          const price = Math.max(1, Number(r.price) || 10);
          return {
            id: String(r.id || uid()),
            name: String(r.name || ''),
            price,
            tier: Number(r.tier) || (price > 2000 ? 5 : price > 700 ? 4 : price > 300 ? 3 : price > 100 ? 2 : 1),
            milestone: Boolean(r.milestone),
            icon: String(r.icon || '🎁'),
          };
        })
      : def.rewards;
  const redemptions = Array.isArray(src.redemptions)
    ? src.redemptions.map((x: any) => ({
        id: String(x.id || uid()),
        date: String(x.date || today()),
        rewardId: String(x.rewardId || ''),
        name: String(x.name || ''),
        price: Number(x.price) || 0,
        points: Number(x.points) || 0,
        isMilestone: Boolean(x.isMilestone),
        ...(x.rateSnapshot ? { rateSnapshot: Number(x.rateSnapshot) } : {}),
        note: String(x.note || ''),
      }))
    : [];

  const achievements: ScoreAchievement[] =
    Array.isArray(src.achievements) && src.achievements.length
      ? src.achievements.map((a: any) => ({
          id: String(a.id || uid()),
          title: String(a.title || '自定义成就'),
          desc: String(a.desc || ''),
          metric: a.metric || 'custom',
          target: Math.max(1, Number(a.target) || 7),
          unit: String(a.unit || '天'),
          rewardPoints: Math.max(1, Number(a.rewardPoints) || 10),
          icon: String(a.icon || '🏅'),
          claimedAt: a.claimedAt ? String(a.claimedAt) : null,
          ...(a.custom ? { custom: true } : {}),
          ...(typeof a.manualProgress === 'number' ? { manualProgress: Math.max(0, a.manualProgress) } : {}),
        }))
      : def.achievements;

  const rate = Math.max(0.1, Number(src.rate) || 1.0);
  return { rate, rules, records, rewards, redemptions, achievements };
}

export function normalizeMicroBreak(raw: unknown): MicroBreakState {
  const def = defaultMicroBreakState();
  if (!raw || typeof raw !== 'object') return def;
  const src = raw as Record<string, any>;
  const t = today();
  return {
    minutes: [5, 6, 7, 8].includes(Number(src.minutes)) ? Number(src.minutes) : 6,
    muted: Boolean(src.muted),
    ieltsMode: src.ieltsMode === 'silent' ? 'silent' : 'speak',
    doneDate: String(src.doneDate || t),
    doneCount: src.doneDate === t ? Number(src.doneCount) || 0 : 0,
    notes: { ...def.notes, ...(src.notes && typeof src.notes === 'object' ? src.notes : {}) },
    planTasks: Array.isArray(src.planTasks) ? src.planTasks : def.planTasks,
  };
}

export function calcAchievementProgress(ach: ScoreAchievement, hs: HabitScoreState) {
  const datesAsc = Object.keys(hs.records).sort();
  const datesDesc = [...datesAsc].reverse();
  let current = 0;

  if (ach.metric === 'custom') {
    current = Math.max(0, Number(ach.manualProgress) || 0);
  } else if (ach.metric === 'clean_streak') {
    if (datesDesc.length > 0) {
      let cur = datesDesc[0];
      for (let i = 0; i < datesDesc.length; i++) {
        if (datesDesc[i] !== cur) break;
        if ((hs.records[cur]?.penalty?.porn || 0) > 0) break;
        current++;
        cur = addDays(cur, -1);
      }
    }
  } else if (ach.metric === 'qualified_streak') {
    if (datesDesc.length > 0) {
      let cur = datesDesc[0];
      for (let i = 0; i < datesDesc.length; i++) {
        if (datesDesc[i] !== cur) break;
        const r = hs.records[cur];
        const s = r.scoreSnapshot || calcDayScore(r, hs.rules.weights, hs.rules, cur, hs.records);
        if (s.net < 10) break;
        current++;
        cur = addDays(cur, -1);
      }
    }
  } else if (ach.metric === 'early_sleep_days') {
    datesAsc.forEach((d) => {
      const r = hs.records[d];
      if (r?.routine?.sleepOnTime && r?.penalty?.oversleepTier === 'none') current++;
    });
  } else if (ach.metric === 'read_pages') {
    datesAsc.forEach((d) => {
      current += Number(hs.records[d]?.growth?.readPages || 0);
    });
  } else if (ach.metric === 'gym_sessions') {
    datesAsc.forEach((d) => {
      const g = hs.records[d]?.growth?.gym;
      if (g === 'full' || g === 'light') current++;
    });
  } else if (ach.metric === 'meditate_count') {
    datesAsc.forEach((d) => {
      const md = hs.records[d]?.mind;
      current += typeof md?.meditate === 'number' ? md.meditate : (md?.meditate10 || 0) + (md?.meditate20 || 0);
    });
  }

  const pct = Math.min(100, Math.round((current / Math.max(1, ach.target)) * 100));
  const unlocked = current >= ach.target;
  const claimed = Boolean(ach.claimedAt);
  return { current, target: ach.target, pct, unlocked, claimed };
}

export function calcScoreGlobalStats(hs: HabitScoreState, refDateStr = today()) {
  let totalNet = 0;
  const catTotals = { routine: 0, growth: 0, mind: 0, bonus: 0, penalty: 0 };
  Object.keys(hs.records).forEach((d) => {
    const s = hs.records[d].scoreSnapshot || calcDayScore(hs.records[d], hs.rules.weights, hs.rules, d, hs.records);
    totalNet += s.net;
    catTotals.routine += s.routine;
    catTotals.growth += s.growth;
    catTotals.mind += s.mind;
    catTotals.bonus += s.bonus;
    catTotals.penalty += s.penalty;
  });
  const achievementPts = (hs.achievements || [])
    .filter((a) => Boolean(a.claimedAt))
    .reduce((acc, a) => acc + (Number(a.rewardPoints) || 0), 0);
  catTotals.bonus += achievementPts;

  const historicalNet = Math.max(0, totalNet + achievementPts);
  const redeemedPts = (hs.redemptions || [])
    .filter((item) => !item.isMilestone)
    .reduce((acc, item) => acc + (Number(item.points) || 0), 0);
  const availablePts = Math.max(0, historicalNet - redeemedPts);
  const recordedDates = Object.keys(hs.records).sort().reverse();
  let cleanStreak = 0;
  if (recordedDates.length > 0) {
    let cur = recordedDates[0];
    for (let i = 0; i < recordedDates.length; i++) {
      if (recordedDates[i] !== cur) break;
      if ((hs.records[cur]?.penalty?.porn || 0) > 0) break;
      cleanStreak++;
      cur = addDays(cur, -1);
    }
  }
  const ws = weekStartOf(refDateStr);
  let weekGym = 0;
  let weekArt = 0;
  for (let i = 0; i < 7; i++) {
    const r = hs.records[addDays(ws, i)];
    if (!r) continue;
    if (r.growth?.gym === 'full' || r.growth?.gym === 'light') weekGym++;
    weekArt += (r.growth?.instLong || 0) + (r.growth?.instShort || 0) + (r.growth?.vocal || 0);
  }
  return {
    totalNet,
    achievementPts,
    historicalNet,
    redeemedPts,
    availablePts,
    cleanStreak,
    catTotals,
    weekGym,
    weekArt,
    recordCount: recordedDates.length,
  };
}

export const scoreReqPts = (price: number, rate: number) =>
  Math.max(1, Math.round((Number(price) || 0) / Math.max(0.1, Number(rate) || 1)));

export const normalizeTaskProgress = (val: unknown): 0 | 25 | 50 | 75 | 100 | undefined => {
  const n = Number(val);
  if (n === 0 || n === 25 || n === 50 || n === 75 || n === 100) return n;
  return undefined;
};

export const taskProgress = (task: TaskItem): number => {
  if (task.done) return 100;
  const step = normalizeTaskProgress(task.progress);
  if (step !== undefined) return step;
  if (task.subtasks.length) {
    return Math.round((task.subtasks.filter((s) => s.done).length / task.subtasks.length) * 100);
  }
  return 0;
};

const PRIORITY_SORT_RANK: Record<PriorityLevel, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

/**
 * Default task ordering:
 * 1. Priority (high -> medium -> low)
 * 2. Earliest due date & time first
 * 3. Higher completion progress first (75% -> 50% -> 25% -> 0%)
 */
export const compareTasksDefault = (a: TaskItem, b: TaskItem): number => {
  const pDiff = (PRIORITY_SORT_RANK[a.priority] ?? 1) - (PRIORITY_SORT_RANK[b.priority] ?? 1);
  if (pDiff !== 0) return pDiff;
  const dueDiff = (a.due || '9999-99-99').localeCompare(b.due || '9999-99-99');
  if (dueDiff !== 0) return dueDiff;
  const timeDiff = (a.time || '99:99').localeCompare(b.time || '99:99');
  if (timeDiff !== 0) return timeDiff;
  const progDiff = taskProgress(b) - taskProgress(a);
  if (progDiff !== 0) return progDiff;
  return (a.createdAt || '').localeCompare(b.createdAt || '');
};

export const isOverdue = (task: TaskItem) => {
  if (task.done || !task.due) return false;
  const t = today();
  if (task.due < t) return true;
  if (task.due === t && task.time) {
    const now = new Date();
    return task.time < `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  }
  return false;
};

export const dueLabel = (task: TaskItem) => {
  if (!task.due) return '无截止日期';
  const t = today();
  const date =
    task.due === t
      ? '今天'
      : task.due === addDays(t, 1)
        ? '明天'
        : task.due === addDays(t, -1)
          ? '昨天'
          : formatDate(task.due);
  return date + (task.time ? ` ${task.time}` : '');
};

export const planCovers = (plan: LongPlan, date: string) =>
  Boolean(plan && plan.start && plan.end && date >= plan.start && date <= plan.end);

export const planProgress = (plan: LongPlan) => {
  if (!plan?.start || !plan?.end) return 0;
  const total = Math.max(1, Math.round((fromISO(plan.end).getTime() - fromISO(plan.start).getTime()) / 86400000) + 1);
  const passed = Math.round((fromISO(today()).getTime() - fromISO(plan.start).getTime()) / 86400000) + 1;
  return Math.round((clamp(passed, 0, total) / total) * 100);
};

export const planStatus = (plan: LongPlan) => {
  const t = today();
  if (!plan?.start || !plan?.end) return '未设置';
  if (t < plan.start) return '未开始';
  if (t > plan.end) return '已完成';
  return '进行中';
};

export function normalizeLongPlanRoutines(raw: unknown): LongPlanRoutine[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 50)
    .map((r: any) => {
      const cadence = ['daily', 'weekly_n', 'every_n_days'].includes(r?.cadence) ? r.cadence : 'daily';
      const logs = Array.isArray(r?.logs)
        ? Array.from(new Set(r.logs.map(String).filter((d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d)))).sort()
        : [];
      return {
        id: String(r?.id || `rt_${uid()}`),
        title: String(r?.title || '').trim(),
        cadence,
        targetCount: cadence === 'weekly_n' ? clamp(Number(r?.targetCount) || 3, 1, 7) : undefined,
        intervalDays: cadence === 'every_n_days' ? clamp(Number(r?.intervalDays) || 3, 2, 30) : undefined,
        logs,
        syncToTodo: r?.syncToTodo !== false,
      } as LongPlanRoutine;
    })
    .filter((r) => r.title.length > 0);
}

export function evalLongPlanRoutine(routine: LongPlanRoutine, dateStr = today()) {
  const logs = Array.isArray(routine.logs) ? routine.logs : [];
  const doneToday = logs.includes(dateStr);
  const ws = weekStartOf(dateStr);
  const we = addDays(ws, 6);
  const weekCount = logs.filter((d) => d >= ws && d <= we).length;
  const pastLogs = logs.filter((d) => d <= dateStr).sort();
  const lastLog = pastLogs.length ? pastLogs[pastLogs.length - 1] : null;
  const prevLogBeforeToday = logs.filter((d) => d < dateStr).sort().pop() || null;

  if (routine.cadence === 'daily') {
    return {
      doneToday,
      dueToday: !doneToday,
      cadenceLabel: '每日',
      progressText: doneToday ? '今日已完成' : '今日待执行',
      weekCount,
      daysUntilNext: doneToday ? 1 : 0,
    };
  }

  if (routine.cadence === 'weekly_n') {
    const target = clamp(Number(routine.targetCount) || 3, 1, 7);
    const weekMet = weekCount >= target;
    return {
      doneToday,
      dueToday: !doneToday && !weekMet,
      cadenceLabel: `每周 ${target} 次`,
      progressText: weekMet ? `本周已达标 (${weekCount}/${target})` : `本周 ${weekCount}/${target} 次`,
      weekCount,
      daysUntilNext: weekMet ? 0 : doneToday ? 1 : 0,
    };
  }

  // every_n_days
  const interval = clamp(Number(routine.intervalDays) || 3, 2, 30);
  if (doneToday) {
    return {
      doneToday: true,
      dueToday: false,
      cadenceLabel: `每 ${interval} 天`,
      progressText: `今日已完成 · 下次在 ${interval} 天后`,
      weekCount,
      daysUntilNext: interval,
    };
  }
  const refLast = prevLogBeforeToday || lastLog;
  if (!refLast) {
    return {
      doneToday: false,
      dueToday: true,
      cadenceLabel: `每 ${interval} 天`,
      progressText: '首次待执行',
      weekCount,
      daysUntilNext: 0,
    };
  }
  const gap = diffDays(dateStr, refLast);
  const left = interval - gap;
  return {
    doneToday: false,
    dueToday: gap >= interval,
    cadenceLabel: `每 ${interval} 天`,
    progressText:
      gap >= interval
        ? `已间隔 ${gap} 天 · 今日到期`
        : `距下次还剩 ${left} 天（上次 ${refLast.slice(5)}）`,
    weekCount,
    daysUntilNext: Math.max(0, left),
  };
}

export function createFootCarePreset(startDate = today()): Omit<LongPlan, 'id'> {
  return {
    title: '足部护理',
    start: startDate,
    end: addDays(startDate, 364),
    color: 'sage',
    note: '每日洗脚涂止汗剂与除臭喷雾，两天换鞋、每周换洗鞋垫与泡脚两次、两周洗一次鞋，保持足部清爽无异味。',
    milestones: [
      { id: 'ms_foot_w2', title: '第 2 周评估：日常异味明显减轻', done: false },
      { id: 'ms_foot_w4', title: '第 4 周评估：运动出汗后保持清爽', done: false },
      { id: 'ms_foot_w8', title: '第 8 周巩固：稳定养成换鞋与足部护理习惯', done: false },
    ],
    routines: [
      { id: 'rt_foot_wash_antiperspirant', title: '每日洗脚，涂止汗剂', cadence: 'daily', logs: [], syncToTodo: true },
      { id: 'rt_foot_swap_shoes', title: '两天换一次鞋', cadence: 'every_n_days', intervalDays: 2, logs: [], syncToTodo: true },
      { id: 'rt_foot_deodorant', title: '每天除臭喷雾', cadence: 'daily', logs: [], syncToTodo: true },
      { id: 'rt_foot_wash_insoles', title: '一周换洗一次鞋垫', cadence: 'weekly_n', targetCount: 1, logs: [], syncToTodo: true },
      { id: 'rt_foot_soak', title: '一周泡两次脚', cadence: 'weekly_n', targetCount: 2, logs: [], syncToTodo: true },
      { id: 'rt_foot_wash_shoes', title: '两周洗一次鞋', cadence: 'every_n_days', intervalDays: 14, logs: [], syncToTodo: true },
    ],
  };
}

export function createFootCareLongPlan(startDate = today()): LongPlan {
  return {
    id: 'lp_foot_care',
    ...createFootCarePreset(startDate),
  };
}

// Clean default seed: no cluttered demo tasks per user request ("默认待办清理")
export function seedState(): WorkbenchState {
  const t = today();
  return {
    version: 2,
    tasks: [],
    plans: {},
    events: [],
    longPlans: [createFootCareLongPlan(t)],
    weeklyGoals: { [weekStartOf(t)]: '' },
    daily: {},
    memos: [],
    habitScore: defaultHabitScoreState(),
    microBreak: defaultMicroBreakState(),
    shoppingList: defaultShoppingList(),
    settings: { dark: false, accent: 'rose', userName: '拾光者', focusMinutes: 25 },
    meta: { updatedAt: new Date().toISOString() },
  };
}

export function blankState(): WorkbenchState {
  const fresh = seedState();
  return {
    ...fresh,
    tasks: [],
    plans: {},
    events: [],
    longPlans: [],
    weeklyGoals: {},
    daily: {},
    memos: [],
    habitScore: defaultHabitScoreState(),
    microBreak: defaultMicroBreakState(),
    shoppingList: [],
  };
}

export function isWorkbenchState(value: unknown): value is Partial<WorkbenchState> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  return (
    Array.isArray(v.tasks) ||
    Array.isArray(v.shoppingList) ||
    Array.isArray(v.events) ||
    Array.isArray(v.longPlans) ||
    Array.isArray(v.memos) ||
    (typeof v.plans === 'object' && v.plans !== null && !Array.isArray(v.plans)) ||
    (typeof v.daily === 'object' && v.daily !== null && !Array.isArray(v.daily)) ||
    (typeof v.habitScore === 'object' && v.habitScore !== null && !Array.isArray(v.habitScore))
  );
}

export function extractWorkbenchBackup(raw: unknown): Partial<WorkbenchState> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (isWorkbenchState(obj)) return obj as Partial<WorkbenchState>;
  if (obj.state && isWorkbenchState(obj.state)) return obj.state as Partial<WorkbenchState>;
  if (obj.data && isWorkbenchState(obj.data)) return obj.data as Partial<WorkbenchState>;
  // Also support standalone habitScore JSON files imported via Settings by merging into a minimal wrapper
  if (obj.records && typeof obj.records === 'object' && !Array.isArray(obj.records)) {
    return { habitScore: obj as unknown as HabitScoreState };
  }
  return null;
}

export function parseBackupJsonText(text: string): unknown {
  const cleaned = String(text || '')
    .replace(/^\uFEFF/, '')
    .trim();
  if (!cleaned) {
    throw new Error('备份文件内容为空');
  }
  return JSON.parse(cleaned);
}

export function normalizeDailySheet(raw: unknown): DailySheetData {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, any>) : {};
  const top3Raw = Array.isArray(src.top3) ? src.top3 : [];
  const tomorrowRaw = Array.isArray(src.tomorrow) ? src.tomorrow : [];
  return {
    keyword: String(src.keyword || ''),
    weather: String(src.weather || ''),
    notes: String(src.notes || ''),
    top3: [0, 1, 2].map((i) => ({ text: String(top3Raw[i]?.text || ''), done: Boolean(top3Raw[i]?.done) })),
    review: {
      done: String(src.review?.done || ''),
      missed: String(src.review?.missed || ''),
      reason: String(src.review?.reason || ''),
      improve: String(src.review?.improve || ''),
    },
    tomorrow: [0, 1, 2, 3].map((i) => String(tomorrowRaw[i] || '')),
    energy: Number(src.energy) || 0,
    focus: Number(src.focus) || 0,
    mood: String(src.mood || ''),
    gratitude: String(src.gratitude || ''),
  };
}

export function normalizeState(parsed: Partial<WorkbenchState>): WorkbenchState {
  const defaults = seedState();
  const isMap = (val: unknown): val is Record<string, any> => Boolean(val && typeof val === 'object' && !Array.isArray(val));

  const dedupeId = (seen: Set<string>, rawId: unknown, prefix: string): string => {
    let base = sanitizeDocId(rawId, prefix, 110);
    if (!seen.has(base)) {
      seen.add(base);
      return base;
    }
    let idx = 2;
    while (seen.has(`${base}_${idx}`)) idx += 1;
    const unique = `${base}_${idx}`.slice(0, 120);
    seen.add(unique);
    return unique;
  };

  const toOptIsoStr = (val: unknown): string | null => {
    if (val === null || val === undefined || val === '') return null;
    if (typeof val === 'number' && Number.isFinite(val)) return new Date(val).toISOString();
    if (typeof val === 'object' && val !== null && 'seconds' in val) {
      const secs = Number((val as { seconds?: unknown }).seconds);
      if (Number.isFinite(secs)) return new Date(secs * 1000).toISOString();
    }
    return String(val).slice(0, 40);
  };

  const daily: Record<string, DailySheetData> = {};
  if (isMap(parsed.daily)) {
    Object.keys(parsed.daily).forEach((d) => {
      if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
        daily[d] = normalizeDailySheet(parsed.daily![d]);
      }
    });
  }

  const plans: Record<string, DayPlanData> = {};
  if (isMap(parsed.plans)) {
    Object.keys(parsed.plans).forEach((d) => {
      if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
        const p = parsed.plans![d];
        plans[d] = {
          morning: Array.isArray(p?.morning) ? p.morning : [],
          afternoon: Array.isArray(p?.afternoon) ? p.afternoon : [],
          evening: Array.isArray(p?.evening) ? p.evening : [],
        };
      }
    });
  }

  const taskIds = new Set<string>();
  const tasks: TaskItem[] = Array.isArray(parsed.tasks)
    ? parsed.tasks
        .filter((t): t is TaskItem => Boolean(t && typeof t === 'object'))
        .map((t: any) => {
          const title = String(t.title ?? t.text ?? t.name ?? '').trim() || '未命名任务';
          const subtasks = Array.isArray(t.subtasks)
            ? t.subtasks
                .filter((s: unknown) => Boolean(s))
                .map((s: any) =>
                  typeof s === 'string'
                    ? { id: `sub_${uid()}`, title: s.slice(0, 200), done: false }
                    : {
                        id: sanitizeDocId(s.id, 'sub', 120),
                        title: String(s.title ?? s.text ?? '').slice(0, 200),
                        done: Boolean(s.done),
                      },
                )
            : [];
          return {
            id: dedupeId(taskIds, t.id, 'task'),
            title: title.slice(0, 200),
            note: String(t.note || '').slice(0, 4000),
            due: String(t.due || '').slice(0, 10),
            time: String(t.time || '').slice(0, 10),
            priority: ['high', 'medium', 'low'].includes(t.priority) ? t.priority : 'medium',
            tags: Array.isArray(t.tags) ? t.tags.map((x: unknown) => String(x || '').slice(0, 40)).filter(Boolean).slice(0, 20) : [],
            repeat: ['none', 'daily', 'weekly', 'monthly'].includes(t.repeat) ? t.repeat : 'none',
            quadrant: ['q1', 'q2', 'q3', 'q4'].includes(t.quadrant) ? t.quadrant : 'q2',
            done: Boolean(t.done),
            ...(normalizeTaskProgress(t.progress) !== undefined
              ? { progress: normalizeTaskProgress(t.progress) }
              : {}),
            completedAt: toOptIsoStr(t.completedAt),
            createdAt: toOptIsoStr(t.createdAt) || new Date().toISOString(),
            deleted: Boolean(t.deleted),
            deletedAt: toOptIsoStr(t.deletedAt),
            subtasks,
            focusMinutes: Math.max(0, Math.min(100000, Number(t.focusMinutes) || 0)),
            ...(t.recurrenceSourceId ? { recurrenceSourceId: String(t.recurrenceSourceId).slice(0, 128) } : {}),
            ...(t.recurrenceDate ? { recurrenceDate: String(t.recurrenceDate).slice(0, 10) } : {}),
            ...(t.rolledOverFrom && /^\d{4}-\d{2}-\d{2}$/.test(String(t.rolledOverFrom))
              ? { rolledOverFrom: String(t.rolledOverFrom).slice(0, 10) }
              : {}),
          };
        })
    : defaults.tasks;

  const eventIds = new Set<string>();
  const events: CalendarEvent[] = Array.isArray(parsed.events)
    ? parsed.events
        .filter((e): e is CalendarEvent => Boolean(e && typeof e === 'object'))
        .map((e: any) => ({
          id: dedupeId(eventIds, e.id, 'ev'),
          title: (String(e.title || '').trim() || '未命名日程').slice(0, 160),
          date: /^\d{4}-\d{2}-\d{2}$/.test(String(e.date || '')) ? String(e.date) : today(),
          start: String(e.start || '').slice(0, 10),
          end: String(e.end || '').slice(0, 10),
          note: String(e.note || '').slice(0, 2000),
          color: ['rose', 'sage', 'sand', 'lavender'].includes(e.color) ? e.color : 'rose',
        }))
    : defaults.events;

  const planIds = new Set<string>();
  const longPlans: LongPlan[] = Array.isArray(parsed.longPlans)
    ? parsed.longPlans
        .filter((p): p is LongPlan => Boolean(p && typeof p === 'object'))
        .map((p: any) => ({
          id: dedupeId(planIds, p.id, 'lp'),
          title: (String(p.title || '').trim() || '未命名计划').slice(0, 120),
          start: /^\d{4}-\d{2}-\d{2}$/.test(String(p.start || '')) ? String(p.start) : today(),
          end: /^\d{4}-\d{2}-\d{2}$/.test(String(p.end || '')) ? String(p.end) : today(),
          note: String(p.note || '').slice(0, 2000),
          color: ['rose', 'sage', 'sand', 'lavender'].includes(p.color) ? p.color : 'sage',
          milestones: Array.isArray(p.milestones) ? p.milestones : [],
          routines: normalizeLongPlanRoutines(p.routines),
        }))
    : [];

  const shopIds = new Set<string>();
  const rawShopping = Array.isArray(parsed.shoppingList)
    ? parsed.shoppingList
    : Array.isArray((parsed as any).shoppingItems)
      ? (parsed as any).shoppingItems
      : null;

  const shoppingList: ShoppingItem[] = rawShopping
    ? rawShopping
        .filter((s: unknown) => Boolean(s && typeof s === 'object'))
        .map((s: any) => ({
          id: dedupeId(shopIds, s.id, 'shop'),
          name: (String(s.name ?? s.title ?? s.text ?? '').trim() || '未命名物品').slice(0, 120),
          category: (String(s.category || '').trim() || '其他').slice(0, 60),
          note: String(s.note || '').slice(0, 200),
          starred: Boolean(s.starred),
          done: Boolean(s.done),
        }))
    : defaults.shoppingList;

  const memoIds = new Set<string>();
  let memos: MemoItem[] = [];
  if (Array.isArray(parsed.memos)) {
    memos = parsed.memos
      .filter((m: unknown) => Boolean(m && typeof m === 'object'))
      .map((m: any) => {
        const content = String(m.content ?? m.text ?? '').trim().slice(0, 4000);
        const createdAt = toOptIsoStr(m.createdAt) || new Date().toISOString();
        const updatedAt = toOptIsoStr(m.updatedAt) || createdAt;
        return {
          id: dedupeId(memoIds, m.id, 'memo'),
          content,
          createdAt,
          updatedAt,
        };
      })
      .filter((m) => m.content.length > 0);
  } else {
    // One-time seamless migration from legacy per-day daily.notes into persistent memos
    const seenContent = new Set<string>();
    const migrated: MemoItem[] = [];
    Object.keys(daily)
      .sort()
      .forEach((dateStr) => {
        const rawNotes = String(daily[dateStr]?.notes || '').trim();
        if (!rawNotes) return;
        rawNotes.split(/\r?\n/).forEach((rawLine, idx) => {
          const cleaned = rawLine.trim().replace(/^\d+[\.、\)]\s*/, '').trim();
          if (!cleaned) return;
          const key = cleaned.toLowerCase();
          if (seenContent.has(key)) return;
          seenContent.add(key);
          const ts = `${dateStr}T09:00:${pad(idx % 60)}.000Z`;
          migrated.push({
            id: dedupeId(memoIds, `memo_mig_${dateStr}_${idx}`, 'memo'),
            content: cleaned.slice(0, 4000),
            createdAt: ts,
            updatedAt: ts,
          });
        });
      });
    memos = migrated;
  }

  return {
    version: 2,
    tasks,
    plans,
    events,
    longPlans,
    weeklyGoals: isMap(parsed.weeklyGoals) ? parsed.weeklyGoals : {},
    daily,
    memos,
    habitScore: normalizeHabitScore(parsed.habitScore),
    microBreak: normalizeMicroBreak(parsed.microBreak),
    shoppingList,
    settings: {
      ...defaults.settings,
      ...(parsed.settings || {}),
    },
    meta: {
      updatedAt: parsed.meta?.updatedAt || new Date().toISOString(),
    },
  };
}

export function loadLocalState(): WorkbenchState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return seedState();
    const parsed = JSON.parse(raw);
    if (!isWorkbenchState(parsed)) return seedState();
    return normalizeState(parsed);
  } catch {
    return seedState();
  }
}

export function saveLocalState(state: WorkbenchState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.error('Local storage save failed:', err);
  }
}

export interface LocalBackupSnapshot {
  id: string;
  createdAt: string;
  reason: string;
  taskCount: number;
  shoppingCount: number;
  scoreDays: number;
  state: WorkbenchState;
}

const MAX_AUTO_BACKUPS = 5;

export function loadAutoBackups(): LocalBackupSnapshot[] {
  try {
    const raw = localStorage.getItem(AUTO_BACKUP_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x: unknown): x is LocalBackupSnapshot => Boolean(x && typeof x === 'object' && (x as any).state))
      .slice(0, MAX_AUTO_BACKUPS);
  } catch {
    return [];
  }
}

export function saveAutoBackup(state: WorkbenchState, reason: string): LocalBackupSnapshot[] {
  const existing = loadAutoBackups();
  const taskCount = state.tasks.filter((t) => !t.deleted).length;
  const shoppingCount = state.shoppingList.length;
  const scoreDays = Object.keys(state.habitScore.records).length;

  // Skip completely empty snapshots if we already have backups
  if (taskCount === 0 && shoppingCount === 0 && scoreDays === 0 && state.longPlans.length === 0) {
    return existing;
  }

  // Throttle identical-count snapshots taken within 15 seconds for the same reason
  const latest = existing[0];
  if (
    latest &&
    latest.reason === reason &&
    latest.taskCount === taskCount &&
    latest.shoppingCount === shoppingCount &&
    latest.scoreDays === scoreDays &&
    Date.now() - new Date(latest.createdAt).getTime() < 15_000
  ) {
    return existing;
  }

  const snapshot: LocalBackupSnapshot = {
    id: `bk_${uid()}`,
    createdAt: new Date().toISOString(),
    reason,
    taskCount,
    shoppingCount,
    scoreDays,
    state,
  };

  let next = [snapshot, ...existing].slice(0, MAX_AUTO_BACKUPS);
  while (next.length > 0) {
    try {
      localStorage.setItem(AUTO_BACKUP_KEY, JSON.stringify(next));
      return next;
    } catch {
      // Trim oldest snapshot if localStorage quota is tight
      next = next.slice(0, -1);
    }
  }
  return existing;
}

function scoreRecordRichness(rec: ScoreRecord | undefined): number {
  if (!rec) return 0;
  let score = 0;
  Object.values(rec.routine || {}).forEach((v) => {
    if (typeof v === 'boolean' && v) score += 1;
    else if (typeof v === 'number' && v > 0) score += 1;
  });
  Object.values(rec.growth || {}).forEach((v) => {
    if (typeof v === 'boolean' && v) score += 2;
    else if (typeof v === 'number' && v > 0) score += 2;
    else if (typeof v === 'string' && v !== 'none') score += 2;
  });
  Object.values(rec.mind || {}).forEach((v) => {
    if (typeof v === 'boolean' && v) score += 1;
    else if (typeof v === 'number' && v > 0) score += 1;
  });
  Object.values(rec.penalty || {}).forEach((v) => {
    if (typeof v === 'boolean' && v) score += 1;
    else if (typeof v === 'number' && v > 0) score += 1;
    else if (typeof v === 'string' && v !== 'none') score += 1;
  });
  return score;
}

export function mergeWorkbenchStates(current: WorkbenchState, incoming: WorkbenchState): WorkbenchState {
  // 1. Tasks: union by id + normalized (title, due, recurrenceDate) signature
  const taskById = new Map<string, TaskItem>();
  const taskSigToId = new Map<string, string>();
  const taskSig = (t: TaskItem) =>
    `${t.title.trim().toLowerCase()}|${t.due || ''}|${t.recurrenceDate || ''}`;

  current.tasks.forEach((t) => {
    taskById.set(t.id, t);
    if (!t.deleted) taskSigToId.set(taskSig(t), t.id);
  });

  incoming.tasks.forEach((t) => {
    const existingById = taskById.get(t.id);
    if (existingById) {
      // Prefer non-deleted or richer subtasks / completed state
      const merged: TaskItem = {
        ...existingById,
        ...t,
        id: existingById.id,
        deleted: existingById.deleted && t.deleted,
        deletedAt: existingById.deleted && t.deleted ? t.deletedAt || existingById.deletedAt : null,
        done: existingById.done || t.done,
        completedAt: existingById.completedAt || t.completedAt,
        note: t.note.length > existingById.note.length ? t.note : existingById.note,
        subtasks: t.subtasks.length >= existingById.subtasks.length ? t.subtasks : existingById.subtasks,
        focusMinutes: Math.max(existingById.focusMinutes || 0, t.focusMinutes || 0),
      };
      taskById.set(existingById.id, merged);
      return;
    }
    const sig = taskSig(t);
    const matchId = !t.deleted ? taskSigToId.get(sig) : undefined;
    if (matchId && taskById.has(matchId)) {
      const existing = taskById.get(matchId)!;
      taskById.set(matchId, {
        ...existing,
        done: existing.done || t.done,
        completedAt: existing.completedAt || t.completedAt,
        note: t.note.length > existing.note.length ? t.note : existing.note,
        subtasks: t.subtasks.length > existing.subtasks.length ? t.subtasks : existing.subtasks,
        focusMinutes: Math.max(existing.focusMinutes || 0, t.focusMinutes || 0),
      });
      return;
    }
    taskById.set(t.id, t);
    if (!t.deleted) taskSigToId.set(sig, t.id);
  });

  // 2. Shopping List: union by normalized name & id (guaranteeing unique doc IDs)
  const shopByName = new Map<string, ShoppingItem>();
  const usedShopIds = new Set<string>();
  const registerShop = (item: ShoppingItem) => {
    const nameKey = item.name.trim().toLowerCase();
    const existing = shopByName.get(nameKey);
    if (existing) {
      shopByName.set(nameKey, {
        ...existing,
        category: existing.category && existing.category !== '其他' ? existing.category : item.category || '其他',
        note: existing.note.length >= item.note.length ? existing.note : item.note,
        starred: existing.starred || item.starred,
        done: existing.done && item.done,
      });
      return;
    }
    let nextId = sanitizeDocId(item.id, 'shop', 110);
    if (usedShopIds.has(nextId)) {
      nextId = `shop_${uid()}`;
    }
    usedShopIds.add(nextId);
    shopByName.set(nameKey, { ...item, id: nextId });
  };
  current.shoppingList.forEach(registerShop);
  incoming.shoppingList.forEach(registerShop);

  // 3. Events: union by id + (date, title)
  const eventByKey = new Map<string, CalendarEvent>();
  const usedEventIds = new Set<string>();
  const registerEvent = (ev: CalendarEvent) => {
    const key = `${ev.date}|${ev.title.trim().toLowerCase()}`;
    if (eventByKey.has(key)) return;
    let nextId = sanitizeDocId(ev.id, 'ev', 110);
    if (usedEventIds.has(nextId)) nextId = `ev_${uid()}`;
    usedEventIds.add(nextId);
    eventByKey.set(key, { ...ev, id: nextId });
  };
  current.events.forEach(registerEvent);
  incoming.events.forEach(registerEvent);

  // 4. Long Plans: union by id / title and combine routine logs
  const longPlanByTitle = new Map<string, LongPlan>();
  const usedLpIds = new Set<string>();
  current.longPlans.forEach((p) => {
    usedLpIds.add(p.id);
    longPlanByTitle.set(p.title.trim().toLowerCase(), p);
  });
  incoming.longPlans.forEach((p) => {
    const tKey = p.title.trim().toLowerCase();
    const existing = longPlanByTitle.get(tKey);
    if (existing) {
      const rtMap = new Map((existing.routines || []).map((r) => [r.title.trim().toLowerCase(), r]));
      (p.routines || []).forEach((r) => {
        const rk = r.title.trim().toLowerCase();
        const er = rtMap.get(rk);
        if (er) {
          rtMap.set(rk, {
            ...er,
            logs: Array.from(new Set([...(er.logs || []), ...(r.logs || [])])).sort(),
          });
        } else {
          rtMap.set(rk, r);
        }
      });
      const msMap = new Map((existing.milestones || []).map((m) => [m.title.trim().toLowerCase(), m]));
      (p.milestones || []).forEach((m) => {
        const mk = m.title.trim().toLowerCase();
        const em = msMap.get(mk);
        if (em) msMap.set(mk, { ...em, done: em.done || m.done });
        else msMap.set(mk, m);
      });
      longPlanByTitle.set(tKey, {
        ...existing,
        note: p.note.length > existing.note.length ? p.note : existing.note,
        milestones: Array.from(msMap.values()),
        routines: Array.from(rtMap.values()),
      });
      return;
    }
    let nextId = sanitizeDocId(p.id, 'lp', 110);
    if (usedLpIds.has(nextId)) nextId = `lp_${uid()}`;
    usedLpIds.add(nextId);
    longPlanByTitle.set(tKey, { ...p, id: nextId });
  });

  // 5. Daily Sheets: union by date, merge non-empty fields
  const mergedDaily: Record<string, DailySheetData> = { ...current.daily };
  Object.entries(incoming.daily).forEach(([date, incSheet]) => {
    const curSheet = mergedDaily[date];
    if (!curSheet) {
      mergedDaily[date] = incSheet;
      return;
    }
    mergedDaily[date] = {
      keyword: curSheet.keyword || incSheet.keyword,
      weather: curSheet.weather || incSheet.weather,
      notes: curSheet.notes.length >= incSheet.notes.length ? curSheet.notes : incSheet.notes,
      top3: [0, 1, 2].map((i) => ({
        text: curSheet.top3[i]?.text || incSheet.top3[i]?.text || '',
        done: Boolean(curSheet.top3[i]?.done || incSheet.top3[i]?.done),
      })),
      review: {
        done: curSheet.review.done || incSheet.review.done,
        missed: curSheet.review.missed || incSheet.review.missed,
        reason: curSheet.review.reason || incSheet.review.reason,
        improve: curSheet.review.improve || incSheet.review.improve,
      },
      tomorrow: [0, 1, 2, 3].map((i) => curSheet.tomorrow[i] || incSheet.tomorrow[i] || ''),
      energy: curSheet.energy || incSheet.energy,
      focus: curSheet.focus || incSheet.focus,
      mood: curSheet.mood || incSheet.mood,
      gratitude: curSheet.gratitude || incSheet.gratitude,
    };
  });

  // 6. Day Plans: union by date & slot item title
  const mergedPlans: Record<string, DayPlanData> = { ...current.plans };
  const mergeSlot = (a: DayPlanData['morning'], b: DayPlanData['morning']) => {
    const map = new Map<string, DayPlanData['morning'][number]>();
    a.forEach((it) => map.set(it.title.trim().toLowerCase() || it.id, it));
    b.forEach((it) => {
      const k = it.title.trim().toLowerCase() || it.id;
      const ex = map.get(k);
      if (ex) map.set(k, { ...ex, done: ex.done || it.done });
      else map.set(k, it);
    });
    return Array.from(map.values());
  };
  Object.entries(incoming.plans).forEach(([date, incPlan]) => {
    const curPlan = mergedPlans[date];
    if (!curPlan) {
      mergedPlans[date] = incPlan;
    } else {
      mergedPlans[date] = {
        morning: mergeSlot(curPlan.morning, incPlan.morning),
        afternoon: mergeSlot(curPlan.afternoon, incPlan.afternoon),
        evening: mergeSlot(curPlan.evening, incPlan.evening),
      };
    }
  });

  // 7. Habit Score: union records (prefer richer record per date), rewards, redemptions, achievements
  const mergedRecords: Record<string, ScoreRecord> = { ...current.habitScore.records };
  Object.entries(incoming.habitScore.records).forEach(([date, incRec]) => {
    const curRec = mergedRecords[date];
    if (!curRec || scoreRecordRichness(incRec) > scoreRecordRichness(curRec)) {
      mergedRecords[date] = incRec;
    }
  });

  const rewardMap = new Map<string, ScoreReward>();
  current.habitScore.rewards.forEach((r) => rewardMap.set(r.name.trim().toLowerCase() || r.id, r));
  incoming.habitScore.rewards.forEach((r) => {
    const k = r.name.trim().toLowerCase() || r.id;
    if (!rewardMap.has(k)) rewardMap.set(k, r);
  });

  const redemptionMap = new Map(current.habitScore.redemptions.map((x) => [x.id, x]));
  incoming.habitScore.redemptions.forEach((x) => {
    if (!redemptionMap.has(x.id)) redemptionMap.set(x.id, x);
  });

  const achMap = new Map(current.habitScore.achievements.map((a) => [a.id, a]));
  incoming.habitScore.achievements.forEach((a) => {
    const ex = achMap.get(a.id);
    if (ex) {
      achMap.set(a.id, {
        ...ex,
        claimedAt: ex.claimedAt || a.claimedAt,
        ...(typeof ex.manualProgress === 'number' || typeof a.manualProgress === 'number'
          ? { manualProgress: Math.max(ex.manualProgress || 0, a.manualProgress || 0) }
          : {}),
      });
    } else {
      achMap.set(a.id, a);
    }
  });

  // 8. Weekly goals & MicroBreak
  const mergedWeeklyGoals: Record<string, string> = { ...current.weeklyGoals };
  Object.entries(incoming.weeklyGoals || {}).forEach(([k, v]) => {
    if (v && !mergedWeeklyGoals[k]) mergedWeeklyGoals[k] = v;
  });

  const mergedNotes = { ...current.microBreak.notes };
  Object.entries(incoming.microBreak.notes || {}).forEach(([k, v]) => {
    if (v && (!mergedNotes[k] || v.length > mergedNotes[k].length)) {
      mergedNotes[k] = v;
    }
  });
  const mbTaskMap = new Map(current.microBreak.planTasks.map((t) => [t.id, t]));
  incoming.microBreak.planTasks.forEach((t) => {
    if (!mbTaskMap.has(t.id)) mbTaskMap.set(t.id, t);
  });

  // 9. Persistent Memos: union by id + normalized content
  const memoByContent = new Map<string, MemoItem>();
  const usedMemoIds = new Set<string>();
  const registerMemo = (m: MemoItem) => {
    const cKey = m.content.trim().toLowerCase();
    if (!cKey) return;
    const existing = memoByContent.get(cKey);
    if (existing) {
      memoByContent.set(cKey, {
        ...existing,
        updatedAt: (m.updatedAt || '') > (existing.updatedAt || '') ? m.updatedAt : existing.updatedAt,
      });
      return;
    }
    let nextId = sanitizeDocId(m.id, 'memo', 110);
    if (usedMemoIds.has(nextId)) nextId = `memo_${uid()}`;
    usedMemoIds.add(nextId);
    memoByContent.set(cKey, { ...m, id: nextId });
  };
  (current.memos || []).forEach(registerMemo);
  (incoming.memos || []).forEach(registerMemo);

  return normalizeState({
    ...current,
    tasks: Array.from(taskById.values()),
    shoppingList: Array.from(shopByName.values()),
    events: Array.from(eventByKey.values()),
    longPlans: Array.from(longPlanByTitle.values()),
    daily: mergedDaily,
    memos: Array.from(memoByContent.values()),
    plans: mergedPlans,
    weeklyGoals: mergedWeeklyGoals,
    habitScore: {
      ...current.habitScore,
      records: mergedRecords,
      rewards: Array.from(rewardMap.values()),
      redemptions: Array.from(redemptionMap.values()),
      achievements: Array.from(achMap.values()),
    },
    microBreak: {
      ...current.microBreak,
      doneCount:
        current.microBreak.doneDate === incoming.microBreak.doneDate
          ? Math.max(current.microBreak.doneCount, incoming.microBreak.doneCount)
          : current.microBreak.doneCount,
      notes: mergedNotes,
      planTasks: Array.from(mbTaskMap.values()),
    },
    meta: { updatedAt: new Date().toISOString() },
  });
}
