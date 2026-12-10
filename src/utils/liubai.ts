import type {
  CoolingItem,
  CoolingStatus,
  CoolingTargetPart,
  EmotionReviewStatus,
  EmotionalExpense,
  EtfCategory,
  EtfHolding,
  ExperienceStatus,
  LifeExperienceItem,
  LiubaiState,
  LongTermItem,
  OtherInvestment,
  PaydayRecord,
  SelfGrowthItem,
  SelfGrowthStatus,
  WeeklyAssetSnapshot,
} from '../types/liubai';
import { today, uid } from './defaults';

export const LIUBAI_LONGTERM_CATEGORIES = ['电子数码', '家居办公', '服饰鞋包', '运动户外', '生活器具'];
export const LIUBAI_EMOTION_TRIGGERS = ['犒劳自己', '压力解压', '颜值种草', '无聊刷手机', '社交聚会', '其他'];
export const LIUBAI_GROWTH_CATEGORIES = ['书籍', '课程', '订阅工具', '体检/健身', '技能考试'];
export const LIUBAI_EXPERIENCE_CATEGORIES = ['旅行探索', '演出艺术', '户外自然', '美食风物', '亲友相聚', '独处放空'];

export function formatCurrency(amount: number, decimals = 0): string {
  const num = Number.isFinite(amount) ? amount : 0;
  const formatted = Math.abs(num).toLocaleString('zh-CN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${num < 0 ? '-' : ''}¥${formatted}`;
}

export function formatWan(amount: number, decimals = 2): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return `${(num / 10000).toFixed(decimals)}万`;
}

export function formatPercent(ratio: number, decimals = 1, signed = false): string {
  const pct = (Number.isFinite(ratio) ? ratio : 0) * 100;
  return `${signed && pct > 0 ? '+' : ''}${pct.toFixed(decimals)}%`;
}

export function formatShortDate(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  return `${Number(dateStr.slice(5, 7))}月${Number(dateStr.slice(8, 10))}日`;
}

function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function formatLocalDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function diffCalendarDays(fromDate: string, toDate: string): number {
  const a = parseLocalDate(fromDate);
  const b = parseLocalDate(toDate);
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

export function addCalendarDays(dateStr: string, delta: number): string {
  const d = parseLocalDate(dateStr);
  d.setDate(d.getDate() + delta);
  return formatLocalDate(d);
}

export function isDateInRange(dateStr: string, start: string, end: string): boolean {
  return dateStr >= start && dateStr <= end;
}

/**
 * Payday rule: Nth of each month (default 15th); if Saturday -> Friday (14th), if Sunday -> Friday (13th).
 */
export function getPaydayForMonth(year: number, monthIndex0: number, dayOfMonth = 15): string {
  const lastDay = new Date(year, monthIndex0 + 1, 0).getDate();
  const clamped = Math.min(Math.max(1, Math.round(dayOfMonth)), lastDay);
  const d = new Date(year, monthIndex0, clamped);
  const dow = d.getDay();
  if (dow === 6) d.setDate(d.getDate() - 1);
  else if (dow === 0) d.setDate(d.getDate() - 2);
  return formatLocalDate(d);
}

export interface PaydayCycleInfo {
  startDate: string;
  endDate: string;
  nextPayday: string;
  daysUntilNextPayday: number;
  label: string;
}

export function getCurrentPaydayCycle(refDate = today(), dayOfMonth = 15, customOverride?: string): PaydayCycleInfo {
  const now = parseLocalDate(refDate);
  const y = now.getFullYear();
  const m = now.getMonth();

  const prevMonthPayday = getPaydayForMonth(y, m - 1, dayOfMonth);
  const thisMonthPayday = getPaydayForMonth(y, m, dayOfMonth);
  const nextMonthPayday = getPaydayForMonth(y, m + 1, dayOfMonth);

  let startDate: string;
  let nextPayday: string;

  if (refDate >= thisMonthPayday) {
    startDate = thisMonthPayday;
    nextPayday = customOverride && customOverride > startDate ? customOverride : nextMonthPayday;
  } else {
    startDate = prevMonthPayday;
    nextPayday = customOverride && customOverride > startDate ? customOverride : thisMonthPayday;
  }

  const endDate = addCalendarDays(nextPayday, -1);
  const daysUntilNextPayday = Math.max(0, diffCalendarDays(refDate, nextPayday));
  return {
    startDate,
    endDate,
    nextPayday,
    daysUntilNextPayday,
    label: `${formatShortDate(startDate)} – ${formatShortDate(endDate)}`,
  };
}

export function calcLongTermMetrics(item: LongTermItem, refDate = today()) {
  const endRef = item.status === 'retired' && item.retiredDate ? item.retiredDate : refDate;
  const daysUsed = Math.max(1, diffCalendarDays(item.purchaseDate, endRef) + 1);
  const resale = Math.max(0, Number(item.resaleAmount) || 0);
  const netCost = Math.max(0, item.price - resale);
  const dailyCost = netCost / daysUsed;
  return { daysUsed, resale, netCost, dailyCost };
}

export function needsSevenDayReview(exp: EmotionalExpense, refDate = today()): boolean {
  if (exp.review !== 'pending') return false;
  return diffCalendarDays(exp.date, refDate) >= 7;
}

export function isDustyGrowthItem(item: SelfGrowthItem, refDate = today()): boolean {
  if (item.status !== 'not_started') return false;
  return diffCalendarDays(item.purchaseDate, refDate) >= 30;
}

export function calcCoolingInfo(item: CoolingItem, refDate = today()) {
  const unlockDate = addCalendarDays(item.createdDate, Math.max(1, item.coolingDays || 7));
  const daysLeft = Math.max(0, diffCalendarDays(refDate, unlockDate));
  const isMatured = item.status === 'cooling' && daysLeft === 0;
  return { unlockDate, daysLeft, isMatured };
}

export function needsWeeklyUpdate(state: LiubaiState, refDate = today()): boolean {
  if (state.weeklySnapshots.length === 0) return true;
  const last = state.weeklySnapshots[state.weeklySnapshots.length - 1];
  return diffCalendarDays(last.date, refDate) >= 7;
}

export function calcPortfolioSummary(state: LiubaiState) {
  const etfCostTotal = state.etfHoldings.reduce((s, h) => s + (Number(h.costBasis) || 0), 0);
  const etfMarketTotal = state.etfHoldings.reduce((s, h) => s + (Number(h.marketValue) || 0), 0);
  const etfPnl = etfMarketTotal - etfCostTotal;
  const etfPnlRate = etfCostTotal > 0 ? etfPnl / etfCostTotal : 0;

  const otherCostTotal = state.otherInvestments.reduce((s, o) => s + (Number(o.costBasis) || 0), 0);
  const otherMarketTotal = state.otherInvestments.reduce((s, o) => s + (Number(o.marketValue) || 0), 0);
  const otherPnl = otherMarketTotal - otherCostTotal;

  const totalInvestCost = etfCostTotal + otherCostTotal;
  const totalInvestMarket = etfMarketTotal + otherMarketTotal;
  const totalInvestPnl = totalInvestMarket - totalInvestCost;
  const totalInvestPnlRate = totalInvestCost > 0 ? totalInvestPnl / totalInvestCost : 0;

  const liquidCash = Number(state.liquidCash) || 0;
  const totalCapitalPool = liquidCash + totalInvestMarket;
  const etfTargetTotal = Math.max(1, Number(state.settings.etfTotalTarget) || 200000);
  const etfGoalProgress = etfMarketTotal / etfTargetTotal;

  const categories = state.etfCategories.map((category) => {
    const items = state.etfHoldings.filter((h) => h.categoryId === category.id);
    const costBasis = items.reduce((s, h) => s + h.costBasis, 0);
    const marketValue = items.reduce((s, h) => s + h.marketValue, 0);
    const pnl = marketValue - costBasis;
    const pnlRate = costBasis > 0 ? pnl / costBasis : 0;
    const actualRatio = etfMarketTotal > 0 ? marketValue / etfMarketTotal : 0;
    const targetRatio = category.targetRatio;
    const drift = actualRatio - targetRatio;
    const targetAmount = etfTargetTotal * targetRatio;
    const targetProgress = targetAmount > 0 ? marketValue / targetAmount : 0;
    return {
      category,
      costBasis,
      marketValue,
      pnl,
      pnlRate,
      actualRatio,
      targetRatio,
      drift,
      targetAmount,
      targetProgress,
    };
  });

  const holdingDetails = state.etfHoldings.map((h) => {
    const pnl = h.marketValue - h.costBasis;
    const pnlRate = h.costBasis > 0 ? pnl / h.costBasis : 0;
    const actualRatio = etfMarketTotal > 0 ? h.marketValue / etfMarketTotal : 0;
    const targetRatio = etfTargetTotal > 0 ? h.targetAmount / etfTargetTotal : 0;
    const drift = actualRatio - targetRatio;
    const targetProgress = h.targetAmount > 0 ? h.marketValue / h.targetAmount : 0;
    return {
      ...h,
      pnl,
      pnlRate,
      actualRatio,
      targetRatio,
      drift,
      targetProgress,
    };
  });

  return {
    liquidCash,
    etfCostTotal,
    etfMarketTotal,
    etfPnl,
    etfPnlRate,
    otherCostTotal,
    otherMarketTotal,
    otherPnl,
    totalInvestCost,
    totalInvestMarket,
    totalInvestPnl,
    totalInvestPnlRate,
    totalCapitalPool,
    etfTargetTotal,
    etfGoalProgress,
    categories,
    holdingDetails,
  };
}

export function calcCycleSpending(state: LiubaiState, refDate = today()) {
  const cycle = getCurrentPaydayCycle(
    refDate,
    state.settings.paydayDayOfMonth || 15,
    state.settings.customPaydayOverride,
  );
  const longTermNew = state.longTermItems
    .filter((it) => !it.isLegacy && isDateInRange(it.purchaseDate, cycle.startDate, cycle.endDate))
    .reduce((s, it) => s + it.price, 0);
  const emotionTotal = state.emotionalExpenses
    .filter((it) => isDateInRange(it.date, cycle.startDate, cycle.endDate))
    .reduce((s, it) => s + it.amount, 0);
  const growthTotal = state.selfGrowthItems
    .filter((it) => isDateInRange(it.purchaseDate, cycle.startDate, cycle.endDate))
    .reduce((s, it) => s + it.amount, 0);
  const experienceTotal = state.lifeExperiences
    .filter((it) => it.status === 'completed' && isDateInRange(it.date, cycle.startDate, cycle.endDate))
    .reduce((s, it) => s + it.amount, 0);
  const resaleIncome = state.longTermItems
    .filter(
      (it) =>
        it.status === 'retired' &&
        it.retiredDate &&
        isDateInRange(it.retiredDate, cycle.startDate, cycle.endDate),
    )
    .reduce((s, it) => s + (it.resaleAmount || 0), 0);

  return {
    cycle,
    longTermNew,
    emotionTotal,
    growthTotal,
    experienceTotal,
    totalLogged: longTermNew + emotionTotal + growthTotal + experienceTotal,
    resaleIncome,
  };
}

export const DEFAULT_ETF_CATEGORIES: EtfCategory[] = [
  { id: 'cat_a_core', name: 'A股核心宽基', targetRatio: 0.3, color: '#6b7c65' },
  { id: 'cat_hk_growth', name: '中港高弹性成长', targetRatio: 0.3, color: '#b78f8b' },
  { id: 'cat_a_value', name: 'A股价值与现金流', targetRatio: 0.2, color: '#b89f79' },
  { id: 'cat_us_core', name: '海外美股核心', targetRatio: 0.2, color: '#7a758f' },
];

export const DEFAULT_ETF_HOLDINGS: EtfHolding[] = [
  { id: 'etf_a500', categoryId: 'cat_a_core', name: '中证 A500', subtitle: 'A股核心宽基', targetAmount: 40000, costBasis: 0, marketValue: 0 },
  { id: 'etf_csi500', categoryId: 'cat_a_core', name: '中证 500', subtitle: '中盘成长宽基', targetAmount: 20000, costBasis: 0, marketValue: 0 },
  { id: 'etf_hstech', categoryId: 'cat_hk_growth', name: '恒生科技', subtitle: '港股科技龙头', targetAmount: 36000, costBasis: 0, marketValue: 0 },
  { id: 'etf_cyb', categoryId: 'cat_hk_growth', name: '创业板指', subtitle: 'A股高弹性成长', targetAmount: 24000, costBasis: 0, marketValue: 0 },
  { id: 'etf_dividend', categoryId: 'cat_a_value', name: '红利低波 / 高股息', subtitle: '防御现金流', targetAmount: 20000, costBasis: 0, marketValue: 0 },
  { id: 'etf_fcf', categoryId: 'cat_a_value', name: '国证自由现金流', subtitle: '高质量自由现金流', targetAmount: 20000, costBasis: 0, marketValue: 0 },
  { id: 'etf_sp500', categoryId: 'cat_us_core', name: '标普 500', subtitle: '美股核心资产', targetAmount: 40000, costBasis: 0, marketValue: 0 },
];

export function createInitialLiubaiState(): LiubaiState {
  return {
    settings: {
      paydayDayOfMonth: 15,
      emotionBudgetPerCycle: 600,
      experienceBudgetPerCycle: 1000,
      etfTotalTarget: 200000,
      lastSalary: 15000,
    },
    liquidCash: 0,
    etfCategories: DEFAULT_ETF_CATEGORIES.map((c) => ({ ...c })),
    etfHoldings: DEFAULT_ETF_HOLDINGS.map((h) => ({ ...h })),
    otherInvestments: [],
    weeklySnapshots: [],
    paydayRecords: [],
    longTermItems: [],
    emotionalExpenses: [],
    selfGrowthItems: [],
    lifeExperiences: [],
    coolingItems: [],
  };
}

export function isLiubaiBackupObject(raw: unknown): raw is Partial<LiubaiState> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  return (
    Array.isArray(obj.etfHoldings) ||
    Array.isArray(obj.longTermItems) ||
    Array.isArray(obj.emotionalExpenses) ||
    Array.isArray(obj.lifeExperiences) ||
    Array.isArray(obj.coolingItems) ||
    Array.isArray(obj.paydayRecords)
  );
}

const safeNum = (v: unknown, fallback = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

const safeDate = (v: unknown, fallback = today()): string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : fallback;

export function normalizeLiubaiState(raw: unknown): LiubaiState {
  const base = createInitialLiubaiState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const src = raw as Record<string, any>;

  const rawSettings = src.settings && typeof src.settings === 'object' ? src.settings : {};
  const settings = {
    paydayDayOfMonth: Math.min(28, Math.max(1, Math.round(safeNum(rawSettings.paydayDayOfMonth, 15)))),
    ...(typeof rawSettings.customPaydayOverride === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawSettings.customPaydayOverride)
      ? { customPaydayOverride: rawSettings.customPaydayOverride }
      : {}),
    emotionBudgetPerCycle: Math.max(0, safeNum(rawSettings.emotionBudgetPerCycle, 600)),
    experienceBudgetPerCycle: Math.max(0, safeNum(rawSettings.experienceBudgetPerCycle, 1000)),
    etfTotalTarget: Math.max(1000, safeNum(rawSettings.etfTotalTarget, 200000)),
    lastSalary: Math.max(0, safeNum(rawSettings.lastSalary, 15000)),
  };

  const etfCategories: EtfCategory[] =
    Array.isArray(src.etfCategories) && src.etfCategories.length > 0
      ? src.etfCategories
          .filter((c: unknown) => Boolean(c && typeof c === 'object'))
          .map((c: any, idx: number) => ({
            id: String(c.id || `cat_${idx}`),
            name: String(c.name || '未命名分类').slice(0, 40),
            targetRatio: Math.max(0, Math.min(1, safeNum(c.targetRatio, 0.25))),
            color: typeof c.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(c.color) ? c.color : '#6b7c65',
          }))
      : base.etfCategories;

  const etfHoldings: EtfHolding[] =
    Array.isArray(src.etfHoldings) && src.etfHoldings.length > 0
      ? src.etfHoldings
          .filter((h: unknown) => Boolean(h && typeof h === 'object'))
          .map((h: any, idx: number) => ({
            id: String(h.id || `etf_${idx}`),
            categoryId: String(h.categoryId || etfCategories[0]?.id || 'cat_a_core'),
            name: String(h.name || '未命名 ETF').slice(0, 50),
            ...(h.subtitle ? { subtitle: String(h.subtitle).slice(0, 60) } : {}),
            targetAmount: Math.max(0, safeNum(h.targetAmount, 0)),
            costBasis: Math.max(0, safeNum(h.costBasis, 0)),
            marketValue: Math.max(0, safeNum(h.marketValue, 0)),
          }))
      : base.etfHoldings;

  const otherInvestments: OtherInvestment[] = Array.isArray(src.otherInvestments)
    ? src.otherInvestments
        .filter((o: unknown) => Boolean(o && typeof o === 'object'))
        .map((o: any) => ({
          id: String(o.id || `oth_${uid()}`),
          name: String(o.name || '未命名理财').slice(0, 60),
          costBasis: Math.max(0, safeNum(o.costBasis, 0)),
          marketValue: Math.max(0, safeNum(o.marketValue, 0)),
          ...(o.note ? { note: String(o.note).slice(0, 120) } : {}),
        }))
    : [];

  const weeklySnapshots: WeeklyAssetSnapshot[] = Array.isArray(src.weeklySnapshots)
    ? src.weeklySnapshots
        .filter((s: unknown) => Boolean(s && typeof s === 'object'))
        .map((s: any) => ({
          id: String(s.id || `wk_${uid()}`),
          date: safeDate(s.date),
          liquidCash: Math.max(0, safeNum(s.liquidCash, 0)),
          etfCostBasis: Math.max(0, safeNum(s.etfCostBasis, 0)),
          etfMarketValue: Math.max(0, safeNum(s.etfMarketValue, 0)),
          otherCostBasis: Math.max(0, safeNum(s.otherCostBasis, 0)),
          otherMarketValue: Math.max(0, safeNum(s.otherMarketValue, 0)),
        }))
        .sort((a: WeeklyAssetSnapshot, b: WeeklyAssetSnapshot) => a.date.localeCompare(b.date))
    : [];

  const paydayRecords: PaydayRecord[] = Array.isArray(src.paydayRecords)
    ? src.paydayRecords
        .filter((r: unknown) => Boolean(r && typeof r === 'object'))
        .map((r: any) => ({
          id: String(r.id || `pay_${uid()}`),
          paydayDate: safeDate(r.paydayDate),
          cycleStart: safeDate(r.cycleStart),
          cycleEnd: safeDate(r.cycleEnd),
          salary: Math.max(0, safeNum(r.salary, 0)),
          extraIncome: Math.max(0, safeNum(r.extraIncome, 0)),
          liquidCashAfter: Math.max(0, safeNum(r.liquidCashAfter, 0)),
          totalInvestCost: Math.max(0, safeNum(r.totalInvestCost, 0)),
          totalInvestMarketValue: Math.max(0, safeNum(r.totalInvestMarketValue, 0)),
          loggedSpending: Math.max(0, safeNum(r.loggedSpending, 0)),
          resaleIncome: Math.max(0, safeNum(r.resaleIncome, 0)),
          inferredEssential: safeNum(r.inferredEssential, 0),
          ...(r.note ? { note: String(r.note).slice(0, 160) } : {}),
        }))
        .sort((a: PaydayRecord, b: PaydayRecord) => a.paydayDate.localeCompare(b.paydayDate))
    : [];

  const longTermItems: LongTermItem[] = Array.isArray(src.longTermItems)
    ? src.longTermItems
        .filter((it: unknown) => Boolean(it && typeof it === 'object'))
        .map((it: any) => ({
          id: String(it.id || `lt_${uid()}`),
          name: String(it.name || '未命名物品').slice(0, 80),
          category: String(it.category || '生活器具').slice(0, 30),
          price: Math.max(0, safeNum(it.price, 0)),
          purchaseDate: safeDate(it.purchaseDate),
          status: it.status === 'retired' ? 'retired' : 'active',
          ...(it.retiredDate ? { retiredDate: safeDate(it.retiredDate) } : {}),
          ...(it.resaleAmount !== undefined ? { resaleAmount: Math.max(0, safeNum(it.resaleAmount, 0)) } : {}),
          isLegacy: Boolean(it.isLegacy),
          ...(it.note ? { note: String(it.note).slice(0, 200) } : {}),
        }))
    : [];

  const validReviews: EmotionReviewStatus[] = ['pending', 'worth', 'neutral', 'regret'];
  const emotionalExpenses: EmotionalExpense[] = Array.isArray(src.emotionalExpenses)
    ? src.emotionalExpenses
        .filter((it: unknown) => Boolean(it && typeof it === 'object'))
        .map((it: any) => ({
          id: String(it.id || `emo_${uid()}`),
          name: String(it.name || '情绪消费').slice(0, 80),
          amount: Math.max(0, safeNum(it.amount, 0)),
          date: safeDate(it.date),
          trigger: String(it.trigger || '其他').slice(0, 30),
          review: validReviews.includes(it.review) ? it.review : 'pending',
          ...(it.reviewNote ? { reviewNote: String(it.reviewNote).slice(0, 160) } : {}),
        }))
    : [];

  const validGrowthStatus: SelfGrowthStatus[] = ['not_started', 'in_progress', 'completed', 'abandoned'];
  const selfGrowthItems: SelfGrowthItem[] = Array.isArray(src.selfGrowthItems)
    ? src.selfGrowthItems
        .filter((it: unknown) => Boolean(it && typeof it === 'object'))
        .map((it: any) => ({
          id: String(it.id || `sg_${uid()}`),
          name: String(it.name || '自我提升').slice(0, 80),
          category: String(it.category || '书籍').slice(0, 30),
          amount: Math.max(0, safeNum(it.amount, 0)),
          purchaseDate: safeDate(it.purchaseDate),
          status: validGrowthStatus.includes(it.status) ? it.status : 'not_started',
          ...(it.takeaway ? { takeaway: String(it.takeaway).slice(0, 240) } : {}),
        }))
    : [];

  const validExpStatus: ExperienceStatus[] = ['wishlist', 'completed'];
  const lifeExperiences: LifeExperienceItem[] = Array.isArray(src.lifeExperiences)
    ? src.lifeExperiences
        .filter((it: unknown) => Boolean(it && typeof it === 'object'))
        .map((it: any) => ({
          id: String(it.id || `exp_${uid()}`),
          title: String(it.title || '人生体验').slice(0, 80),
          category: String(it.category || '旅行探索').slice(0, 30),
          amount: Math.max(0, safeNum(it.amount, 0)),
          date: safeDate(it.date),
          status: validExpStatus.includes(it.status) ? it.status : 'completed',
          ...(it.companions ? { companions: String(it.companions).slice(0, 60) } : {}),
          ...(it.memoryDividend ? { memoryDividend: String(it.memoryDividend).slice(0, 300) } : {}),
          ...(it.rating !== undefined
            ? { rating: Math.min(5, Math.max(1, Math.round(safeNum(it.rating, 5)))) }
            : {}),
        }))
    : [];

  const validTargets: CoolingTargetPart[] = ['longterm', 'emotion', 'growth', 'experience'];
  const validCoolStatus: CoolingStatus[] = ['cooling', 'saved', 'bought'];
  const coolingItems: CoolingItem[] = Array.isArray(src.coolingItems)
    ? src.coolingItems
        .filter((it: unknown) => Boolean(it && typeof it === 'object'))
        .map((it: any) => ({
          id: String(it.id || `cool_${uid()}`),
          name: String(it.name || '待冷静物品').slice(0, 80),
          price: Math.max(0, safeNum(it.price, 0)),
          targetPart: validTargets.includes(it.targetPart) ? it.targetPart : 'emotion',
          coolingDays: Math.max(1, Math.min(90, Math.round(safeNum(it.coolingDays, 7)))),
          createdDate: safeDate(it.createdDate),
          ...(it.reason ? { reason: String(it.reason).slice(0, 160) } : {}),
          status: validCoolStatus.includes(it.status) ? it.status : 'cooling',
          ...(it.resolvedDate ? { resolvedDate: safeDate(it.resolvedDate) } : {}),
        }))
    : [];

  return {
    settings,
    liquidCash: Math.max(0, safeNum(src.liquidCash, 0)),
    etfCategories,
    etfHoldings,
    otherInvestments,
    weeklySnapshots,
    paydayRecords,
    longTermItems,
    emotionalExpenses,
    selfGrowthItems,
    lifeExperiences,
    coolingItems,
  };
}

function mergeById<T extends { id: string }>(cur: T[], inc: T[]): T[] {
  const map = new Map<string, T>();
  cur.forEach((item) => map.set(item.id, item));
  inc.forEach((item) => {
    if (!map.has(item.id)) map.set(item.id, item);
  });
  return Array.from(map.values());
}

export function mergeLiubaiStates(current: LiubaiState, incoming: LiubaiState): LiubaiState {
  const curHasPool = current.liquidCash > 0 || current.etfHoldings.some((h) => h.marketValue > 0 || h.costBasis > 0);
  const incHasPool = incoming.liquidCash > 0 || incoming.etfHoldings.some((h) => h.marketValue > 0 || h.costBasis > 0);
  const preferIncomingPool = !curHasPool && incHasPool;

  const snapshotsByDate = new Map<string, WeeklyAssetSnapshot>();
  current.weeklySnapshots.forEach((s) => snapshotsByDate.set(s.date, s));
  incoming.weeklySnapshots.forEach((s) => {
    if (!snapshotsByDate.has(s.date)) snapshotsByDate.set(s.date, s);
  });

  const paydaysByDate = new Map<string, PaydayRecord>();
  current.paydayRecords.forEach((r) => paydaysByDate.set(r.paydayDate, r));
  incoming.paydayRecords.forEach((r) => {
    if (!paydaysByDate.has(r.paydayDate)) paydaysByDate.set(r.paydayDate, r);
  });

  return normalizeLiubaiState({
    settings: preferIncomingPool ? incoming.settings : current.settings,
    liquidCash: preferIncomingPool ? incoming.liquidCash : current.liquidCash,
    etfCategories: preferIncomingPool ? incoming.etfCategories : current.etfCategories,
    etfHoldings: preferIncomingPool ? incoming.etfHoldings : current.etfHoldings,
    otherInvestments: mergeById(current.otherInvestments, incoming.otherInvestments),
    weeklySnapshots: Array.from(snapshotsByDate.values()).sort((a, b) => a.date.localeCompare(b.date)),
    paydayRecords: Array.from(paydaysByDate.values()).sort((a, b) => a.paydayDate.localeCompare(b.paydayDate)),
    longTermItems: mergeById(current.longTermItems, incoming.longTermItems),
    emotionalExpenses: mergeById(current.emotionalExpenses, incoming.emotionalExpenses),
    selfGrowthItems: mergeById(current.selfGrowthItems, incoming.selfGrowthItems),
    lifeExperiences: mergeById(current.lifeExperiences, incoming.lifeExperiences),
    coolingItems: mergeById(current.coolingItems, incoming.coolingItems),
  });
}

/**
 * Generates a clean standalone Obsidian Markdown note for Liubai asset & anti-consumerism tracking.
 */
export function buildLiubaiObsidianMarkdown(liubai: LiubaiState, dateStr = today()): string {
  const portfolio = calcPortfolioSummary(liubai);
  const cycle = calcCycleSpending(liubai, dateStr);
  const coolingSaved = liubai.coolingItems
    .filter((c) => c.status === 'saved')
    .reduce((sum, c) => sum + c.price, 0);
  const coolingActive = liubai.coolingItems.filter((c) => c.status === 'cooling');
  const activeLongTerm = liubai.longTermItems.filter((x) => x.status === 'active');
  const pendingReviews = liubai.emotionalExpenses.filter((e) => needsSevenDayReview(e, dateStr));
  const dustyGrowth = liubai.selfGrowthItems.filter((g) => isDustyGrowthItem(g, dateStr));
  const completedExp = liubai.lifeExperiences.filter((e) => e.status === 'completed');
  const totalExpInvested = completedExp.reduce((s, e) => s + e.amount, 0);

  return [
    '---',
    'title: 留白与资产定力',
    `updated: ${new Date().toISOString()}`,
    'tags: [留白, 反消费主义, ETF资产池, 人生体验]',
    '---',
    '',
    '# 留白 · 反消费主义与资产定力',
    '',
    `> 更新日期：${dateStr} · 当前发薪周期：${cycle.cycle.label}（下次发薪 ${cycle.cycle.nextPayday}）`,
    '',
    '## 一、总资金池三层结构',
    `- **总资金池**：${formatCurrency(portfolio.totalCapitalPool)}`,
    `- **流动现金**：${formatCurrency(portfolio.liquidCash)}`,
    `- **${formatWan(portfolio.etfTargetTotal, 0)} 核心 ETF**：${formatCurrency(portfolio.etfMarketTotal)}（本金 ${formatCurrency(portfolio.etfCostTotal)}，盈亏 ${portfolio.etfPnl >= 0 ? '+' : ''}${formatCurrency(portfolio.etfPnl)}，进度 ${formatPercent(portfolio.etfGoalProgress, 1)}）`,
    `- **其他理财**：${formatCurrency(portfolio.otherMarketTotal)}（本金 ${formatCurrency(portfolio.otherCostTotal)}）`,
    '',
    '## 二、核心 ETF 仓位偏离表',
    '| 标的 | 投入本金 | 当前市值 | 实际占比 | 目标占比 | 偏离度 |',
    '| --- | ---: | ---: | ---: | ---: | ---: |',
    ...portfolio.holdingDetails.map(
      (h) =>
        `| ${h.name} | ${formatCurrency(h.costBasis)} | ${formatCurrency(h.marketValue)} | ${formatPercent(h.actualRatio, 1)} | ${formatPercent(h.targetRatio, 0)} | ${formatPercent(h.drift, 1, true)} |`,
    ),
    '',
    '## 三、反消费纪律与消化进度',
    `- **冷静箱累计省下**：${formatCurrency(coolingSaved)}（冷静中 ${coolingActive.length} 件）`,
    `- **本周期情绪消费**：${formatCurrency(cycle.emotionTotal)} / 额度 ${formatCurrency(liubai.settings.emotionBudgetPerCycle)}`,
    `- **服役中长期物品**：${activeLongTerm.length} 件`,
    `- **满 7 天待回访情绪消费**：${pendingReviews.length} 笔`,
    `- **超过 30 天未开始自我提升**：${dustyGrowth.length} 项`,
    '',
    '## 四、人生体验 · 记忆复利（Life is about experience）',
    `- **本周期体验基金**：已兑现 ${formatCurrency(cycle.experienceTotal)} / 预算 ${formatCurrency(liubai.settings.experienceBudgetPerCycle)}`,
    `- **累计人生体验投资**：${formatCurrency(totalExpInvested)}（共沉淀 ${completedExp.length} 段记忆复利）`,
    ...(completedExp.length > 0
      ? [
          '',
          ...completedExp.slice(0, 6).map(
            (e) =>
              `- **${e.date} · ${e.title}**（${e.category} · ${formatCurrency(e.amount)}）${e.memoryDividend ? `：${e.memoryDividend}` : ''}`,
          ),
        ]
      : []),
    '',
  ].join('\n');
}

/**
 * Generates the Obsidian Four-Pillar Master Note (00-人生总纲领.md):
 * 身体健康 / 良好习惯 / 自我提升 / 人生体验
 */
export function buildObsidianMasterNoteMarkdown(liubai: LiubaiState, dateStr = today()): string {
  const portfolio = calcPortfolioSummary(liubai);
  const cycle = calcCycleSpending(liubai, dateStr);
  const completedGrowth = liubai.selfGrowthItems.filter((g) => g.status === 'completed');
  const inProgressGrowth = liubai.selfGrowthItems.filter((g) => g.status === 'in_progress');
  const completedExp = liubai.lifeExperiences.filter((e) => e.status === 'completed');
  const wishlistExp = liubai.lifeExperiences.filter((e) => e.status === 'wishlist');
  const coolingSaved = liubai.coolingItems
    .filter((c) => c.status === 'saved')
    .reduce((sum, c) => sum + c.price, 0);

  return [
    '---',
    'title: 人生总纲领',
    `updated: ${new Date().toISOString()}`,
    'tags: [总纲领, 身体健康, 良好习惯, 自我提升, 人生体验]',
    '---',
    '',
    '# 人生总纲领',
    '',
    '> 身体健康 · 良好习惯 · 自我提升 · 人生体验',
    '> *Life is about experience — 好的经历与好资产一样，都会在时间里复利。*',
    '',
    '## 一、身体健康（底盘）',
    '- 核心关注：规律作息、每周运动频次、饮食克制、年度体检',
    '- 关联笔记：[[01-身体健康/运动与体能记录]] · [[01-身体健康/体检与睡眠观察]]',
    '',
    '## 二、良好习惯（日常复利）',
    '- 执行入口：拾光工作台（每日微习惯打卡、四象限推进、晚间复盘）',
    '- 关联笔记：[[02-良好习惯/习惯系统与复盘]]',
    '',
    '## 三、自我提升（认知与能力复利）',
    '- 核心原则：拒绝“囤课焦虑”，重视消化率与输出沉淀',
    '- 关联笔记：[[03-自我提升/阅读与输入输出]] · [[留白/00-留白与资产定力]]',
    '',
    '## 四、人生体验（记忆复利）',
    '- 核心原则：每月专款留一部分给自己，把钱花在真正带来长期回味的人生经历上',
    '- 关联笔记：[[04-人生体验/记忆复利清单]] · [[留白/00-留白与资产定力]]',
    '',
    '<!-- AUTO_SYNC_START -->',
    `## 实时联动快照（${dateStr} · 周期 ${cycle.cycle.label}）`,
    `- **资产底气**：总资金池 ${formatCurrency(portfolio.totalCapitalPool)} ｜ 核心 ETF 进度 ${formatPercent(portfolio.etfGoalProgress, 1)} ｜ 冷静箱累计省下 ${formatCurrency(coolingSaved)}`,
    `- **自我提升**：已完成 ${completedGrowth.length} 项 ｜ 进行中 ${inProgressGrowth.length} 项`,
    `- **人生体验**：本周期已兑现 ${formatCurrency(cycle.experienceTotal)} / 每月体验基金 ${formatCurrency(liubai.settings.experienceBudgetPerCycle)} ｜ 累计 ${completedExp.length} 段记忆复利 ｜ 心愿单 ${wishlistExp.length} 项`,
    ...(completedExp.length > 0
      ? [
          '',
          '### 最近沉淀的人生体验',
          ...completedExp.slice(0, 5).map(
            (e) =>
              `- ${e.date} **${e.title}**（${e.category} · ${formatCurrency(e.amount)}）${e.memoryDividend ? ` — ${e.memoryDividend}` : ''}`,
          ),
        ]
      : []),
    '<!-- AUTO_SYNC_END -->',
    '',
    '## 个人随笔与季度回顾',
    '- （此区域不会被自动同步覆盖，可自由在 Obsidian 中书写复盘）',
    '',
  ].join('\n');
}
