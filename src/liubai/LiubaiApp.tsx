import React, { useMemo, useState } from 'react';
import {
  Archive,
  BookOpen,
  Calendar,
  Check,
  Cloud,
  CloudOff,
  Compass,
  Flame,
  Hourglass,
  Layers,
  Menu,
  Moon,
  Package,
  PiggyBank,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Sunrise,
  Trash2,
  X,
} from 'lucide-react';
import { ErrorBoundary } from '../components/ErrorBoundary';
import {
  AddCoolingModal,
  AddEmotionModal,
  AddExperienceModal,
  AddGrowthModal,
  AddLongTermModal,
  AddOtherInvestmentModal,
  EditEtfPlanModal,
  PaydayCalibrationModal,
  RetireLongTermModal,
  WeeklyUpdateModal,
} from '../components/LiubaiModals';
import type {
  CoolingItem,
  EmotionReviewStatus,
  ExperienceStatus,
  LongTermItem,
  SelfGrowthStatus,
} from '../types/liubai';
import {
  calcCoolingInfo,
  calcCycleSpending,
  calcLongTermMetrics,
  calcPortfolioSummary,
  formatCurrency,
  formatPercent,
  formatShortDate,
  formatWan,
  isDustyGrowthItem,
  needsSevenDayReview,
  needsWeeklyUpdate,
} from '../utils/liubai';
import { today, uid } from '../utils/defaults';
import { LiubaiProvider, useLiubai } from './LiubaiContext';
import { LiubaiSyncModal } from './LiubaiSyncModal';

type LiubaiTab = 'overview' | 'pool' | 'longterm' | 'emotion' | 'growth' | 'experience' | 'cooling';

const NAV_ITEMS: Array<{ id: LiubaiTab; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: '资产总览', shortLabel: '总览', icon: Compass },
  { id: 'pool', label: '资金池 · ETF', shortLabel: '资金池', icon: PiggyBank },
  { id: 'longterm', label: '长期主义', shortLabel: '长期', icon: Package },
  { id: 'emotion', label: '情绪消费', shortLabel: '情绪', icon: Flame },
  { id: 'growth', label: '自我提升', shortLabel: '提升', icon: BookOpen },
  { id: 'experience', label: '人生体验', shortLabel: '体验', icon: Sunrise },
  { id: 'cooling', label: '冷静箱', shortLabel: '冷静箱', icon: Hourglass },
];

const GROWTH_STATUS_META: Record<SelfGrowthStatus, { label: string; tone: string }> = {
  not_started: { label: '尚未开始', tone: 'text-[var(--muted)] border-[var(--line)]' },
  in_progress: { label: '消化中', tone: 'text-[var(--accent-deep)] border-[var(--accent)]/40 bg-[var(--accent)]/10' },
  completed: { label: '已完成', tone: 'text-[var(--accent-secondary)] border-[var(--accent-secondary)]/40 bg-[var(--accent-secondary)]/10' },
  abandoned: { label: '已放弃', tone: 'text-[var(--danger)] border-[var(--danger)]/35 bg-[var(--danger)]/8' },
};

const EMOTION_REVIEW_META: Record<EmotionReviewStatus, { label: string; tone: string }> = {
  pending: { label: '待回访', tone: 'text-[var(--muted)] border-[var(--line)]' },
  worth: { label: '值了', tone: 'text-[var(--accent-secondary)] border-[var(--accent-secondary)]/40 bg-[var(--accent-secondary)]/10' },
  neutral: { label: '一般', tone: 'text-[var(--accent-sand)] border-[var(--accent-sand)]/40 bg-[var(--accent-sand)]/10' },
  regret: { label: '后悔', tone: 'text-[var(--danger)] border-[var(--danger)]/35 bg-[var(--danger)]/8' },
};

/* ---------- Clean SVG Visualizations ---------- */

const PortfolioDonut: React.FC<{
  slices: Array<{ id: string; name: string; color: string; value: number; ratio: number; targetRatio: number }>;
  total: number;
}> = ({ slices, total }) => {
  const size = 148;
  const stroke = 16;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulative = 0;
  const segments = slices.map((s) => {
    const share = total > 0 ? s.value / total : s.targetRatio;
    const dash = Math.max(0, share * circumference);
    const offset = -cumulative * circumference;
    cumulative += share;
    return { ...s, dash, offset };
  });

  return (
    <div className="flex items-center gap-5">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--surface-subtle)"
            strokeWidth={stroke}
          />
          {segments.map((seg) => (
            <circle
              key={seg.id}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth={stroke}
              strokeDasharray={`${seg.dash} ${circumference}`}
              strokeDashoffset={seg.offset}
              strokeLinecap="butt"
              opacity={total > 0 ? 1 : 0.35}
            />
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
          <span className="text-[11px] text-[var(--muted)]">{total > 0 ? 'ETF 市值' : '目标配比'}</span>
          <span className="text-sm font-semibold font-mono-num text-[var(--ink)]">
            {total > 0 ? formatWan(total, 2) : '20万'}
          </span>
        </div>
      </div>

      <div className="flex-1 min-w-0 space-y-2">
        {slices.map((s) => {
          const drift = total > 0 ? s.ratio - s.targetRatio : 0;
          return (
            <div key={s.id} className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: s.color }} />
                <span className="text-[var(--soft-ink)] truncate">{s.name}</span>
              </div>
              <div className="font-mono-num text-right shrink-0">
                <span className="text-[var(--ink)] font-medium">
                  {total > 0 ? formatPercent(s.ratio, 0) : formatPercent(s.targetRatio, 0)}
                </span>
                {total > 0 && Math.abs(drift) >= 0.03 && (
                  <span className={`ml-1.5 text-[11px] ${drift > 0 ? 'text-[var(--accent-sand)]' : 'text-[var(--accent)]'}`}>
                    {formatPercent(drift, 0, true)}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const WeeklyCurveChart: React.FC<{
  points: Array<{ date: string; total: number; etf: number }>;
}> = ({ points }) => {
  if (points.length === 0) {
    return (
      <div className="h-36 flex flex-col items-center justify-center text-center border border-dashed border-[var(--line)] rounded-xl p-4">
        <p className="text-xs text-[var(--soft-ink)]">尚未记录每周资金快照</p>
        <p className="text-[11px] text-[var(--muted)] mt-1">点击右上角「每周更新」录入现金与 ETF 市值后自动绘制净值曲线</p>
      </div>
    );
  }

  const width = 520;
  const height = 148;
  const padX = 16;
  const padY = 18;
  const values = points.flatMap((p) => [p.total, p.etf]);
  const maxVal = Math.max(...values, 1);
  const minVal = Math.min(...values, 0);
  const span = Math.max(maxVal - minVal, 1);

  const toX = (i: number) =>
    points.length === 1 ? width / 2 : padX + (i / (points.length - 1)) * (width - padX * 2);
  const toY = (v: number) => height - padY - ((v - minVal) / span) * (height - padY * 2);

  const totalPath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.total).toFixed(1)}`).join(' ');
  const etfPath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.etf).toFixed(1)}`).join(' ');

  return (
    <div className="space-y-2">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-36 overflow-visible">
        <line x1={padX} y1={padY} x2={width - padX} y2={padY} stroke="var(--line)" strokeDasharray="3 3" />
        <line x1={padX} y1={height / 2} x2={width - padX} y2={height / 2} stroke="var(--line)" strokeDasharray="3 3" />
        <line x1={padX} y1={height - padY} x2={width - padX} y2={height - padY} stroke="var(--line)" />

        {points.length > 1 && (
          <>
            <path d={totalPath} fill="none" stroke="var(--accent)" strokeWidth="2.2" strokeLinejoin="round" />
            <path d={etfPath} fill="none" stroke="var(--accent-sand)" strokeWidth="1.8" strokeDasharray="4 3" strokeLinejoin="round" />
          </>
        )}

        {points.map((p, i) => (
          <g key={p.date}>
            <circle cx={toX(i)} cy={toY(p.total)} r="3.5" fill="var(--accent)" />
            <circle cx={toX(i)} cy={toY(p.etf)} r="2.8" fill="var(--accent-sand)" />
          </g>
        ))}
      </svg>
      <div className="flex items-center justify-between text-[11px] text-[var(--muted)] font-mono-num">
        <span>{formatShortDate(points[0].date)}</span>
        <div className="flex items-center gap-4 font-sans">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-[var(--accent)]" />
            总资金池
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-[var(--accent-sand)]" />
            核心 ETF
          </span>
        </div>
        <span>{formatShortDate(points[points.length - 1].date)}</span>
      </div>
    </div>
  );
};

/* ---------- Main Standalone Workspace ---------- */

const LiubaiWorkspace: React.FC = () => {
  const {
    liubai,
    darkMode,
    toggleDarkMode,
    updateLiubai,
    syncStatus,
    connectedDevices,
    toasts,
    toast,
  } = useLiubai();

  const [tab, setTab] = useState<LiubaiTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [syncModalOpen, setSyncModalOpen] = useState(false);

  // Domain modals
  const [weeklyOpen, setWeeklyOpen] = useState(false);
  const [paydayOpen, setPaydayOpen] = useState(false);
  const [addLongTermOpen, setAddLongTermOpen] = useState(false);
  const [retireTarget, setRetireTarget] = useState<LongTermItem | null>(null);
  const [addEmotionOpen, setAddEmotionOpen] = useState(false);
  const [addGrowthOpen, setAddGrowthOpen] = useState(false);
  const [addExperienceOpen, setAddExperienceOpen] = useState(false);
  const [experienceModalMode, setExperienceModalMode] = useState<ExperienceStatus>('completed');
  const [addCoolingOpen, setAddCoolingOpen] = useState(false);
  const [addOtherInvOpen, setAddOtherInvOpen] = useState(false);
  const [editEtfPlanOpen, setEditEtfPlanOpen] = useState(false);

  // Module sub-states
  const [longTermFilter, setLongTermFilter] = useState<'active' | 'retired'>('active');
  const [experienceFilter, setExperienceFilter] = useState<ExperienceStatus>('completed');
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState(String(liubai.settings.emotionBudgetPerCycle));
  const [editingExpBudget, setEditingExpBudget] = useState(false);
  const [expBudgetDraft, setExpBudgetDraft] = useState(String(liubai.settings.experienceBudgetPerCycle));
  const [editingPaydayDay, setEditingPaydayDay] = useState(false);
  const [paydayDayDraft, setPaydayDayDraft] = useState(String(liubai.settings.paydayDayOfMonth));

  const todayStr = today();
  const portfolio = useMemo(() => calcPortfolioSummary(liubai), [liubai]);
  const cycleSpend = useMemo(() => calcCycleSpending(liubai, todayStr), [liubai, todayStr]);

  const weeklyDue = useMemo(() => needsWeeklyUpdate(liubai, todayStr), [liubai, todayStr]);
  const pendingEmotionReviews = useMemo(
    () => liubai.emotionalExpenses.filter((e) => needsSevenDayReview(e, todayStr)),
    [liubai.emotionalExpenses, todayStr],
  );
  const dustyGrowthItems = useMemo(
    () => liubai.selfGrowthItems.filter((g) => isDustyGrowthItem(g, todayStr)),
    [liubai.selfGrowthItems, todayStr],
  );
  const coolingActive = useMemo(
    () => liubai.coolingItems.filter((c) => c.status === 'cooling'),
    [liubai.coolingItems],
  );
  const coolingMatured = useMemo(
    () => coolingActive.filter((c) => calcCoolingInfo(c, todayStr).isMatured),
    [coolingActive, todayStr],
  );
  const coolingSavedTotal = useMemo(
    () =>
      liubai.coolingItems
        .filter((c) => c.status === 'saved')
        .reduce((sum, c) => sum + c.price, 0),
    [liubai.coolingItems],
  );
  const coolingSavedCount = useMemo(
    () => liubai.coolingItems.filter((c) => c.status === 'saved').length,
    [liubai.coolingItems],
  );

  const weeklyPoints = useMemo(
    () =>
      liubai.weeklySnapshots.slice(-14).map((s) => ({
        date: s.date,
        total: s.liquidCash + s.etfMarketValue + s.otherMarketValue,
        etf: s.etfMarketValue,
      })),
    [liubai.weeklySnapshots],
  );

  const donutSlices = useMemo(
    () =>
      portfolio.categories.map((c) => ({
        id: c.category.id,
        name: c.category.name,
        color: c.category.color,
        value: c.marketValue,
        ratio: c.actualRatio,
        targetRatio: c.targetRatio,
      })),
    [portfolio.categories],
  );

  const activeLongTermItems = useMemo(
    () => liubai.longTermItems.filter((x) => x.status === 'active'),
    [liubai.longTermItems],
  );
  const retiredLongTermItems = useMemo(
    () => liubai.longTermItems.filter((x) => x.status === 'retired'),
    [liubai.longTermItems],
  );
  const activeDailySum = useMemo(
    () => activeLongTermItems.reduce((sum, item) => sum + calcLongTermMetrics(item, todayStr).dailyCost, 0),
    [activeLongTermItems, todayStr],
  );

  const emotionTriggerStats = useMemo(() => {
    const map = new Map<string, { trigger: string; count: number; total: number; regretCount: number }>();
    for (const exp of liubai.emotionalExpenses) {
      const cur = map.get(exp.trigger) || { trigger: exp.trigger, count: 0, total: 0, regretCount: 0 };
      cur.count += 1;
      cur.total += exp.amount;
      if (exp.review === 'regret') cur.regretCount += 1;
      map.set(exp.trigger, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [liubai.emotionalExpenses]);

  const handleResolveCooling = (item: CoolingItem, decision: 'saved' | 'bought') => {
    updateLiubai((prev) => {
      const nextCooling = prev.coolingItems.map((c) =>
        c.id === item.id ? { ...c, status: decision, resolvedDate: todayStr } : c,
      );
      if (decision === 'saved') {
        return { ...prev, coolingItems: nextCooling };
      }
      if (item.targetPart === 'longterm') {
        return {
          ...prev,
          coolingItems: nextCooling,
          longTermItems: [
            {
              id: `lt_${uid()}`,
              name: item.name,
              category: '生活器具',
              price: item.price,
              purchaseDate: todayStr,
              status: 'active',
              isLegacy: false,
              note: item.reason ? `冷静 ${item.coolingDays} 天后购入：${item.reason}` : `冷静 ${item.coolingDays} 天后购入`,
            },
            ...prev.longTermItems,
          ],
        };
      }
      if (item.targetPart === 'growth') {
        return {
          ...prev,
          coolingItems: nextCooling,
          selfGrowthItems: [
            {
              id: `sg_${uid()}`,
              name: item.name,
              category: '书籍',
              amount: item.price,
              purchaseDate: todayStr,
              status: 'not_started',
            },
            ...prev.selfGrowthItems,
          ],
        };
      }
      if (item.targetPart === 'experience') {
        return {
          ...prev,
          coolingItems: nextCooling,
          lifeExperiences: [
            {
              id: `exp_${uid()}`,
              title: item.name,
              category: '旅行探索',
              amount: item.price,
              date: todayStr,
              status: 'completed',
              rating: 5,
              ...(item.reason ? { memoryDividend: item.reason } : {}),
            },
            ...prev.lifeExperiences,
          ],
        };
      }
      return {
        ...prev,
        coolingItems: nextCooling,
        emotionalExpenses: [
          {
            id: `emo_${uid()}`,
            name: item.name,
            amount: item.price,
            date: todayStr,
            trigger: '其他',
            review: 'pending',
          },
          ...prev.emotionalExpenses,
        ],
      };
    });

    if (decision === 'saved') {
      toast(`克制成功！为未来留白 ${formatCurrency(item.price)}`);
    } else {
      const targetLabel =
        item.targetPart === 'longterm'
          ? '长期主义'
          : item.targetPart === 'growth'
            ? '自我提升'
            : item.targetPart === 'experience'
              ? '人生体验'
              : '情绪消费';
      toast(`已记入「${targetLabel}」账本`);
    }
  };

  const completedExperiences = useMemo(
    () => liubai.lifeExperiences.filter((e) => e.status === 'completed'),
    [liubai.lifeExperiences],
  );
  const wishlistExperiences = useMemo(
    () => liubai.lifeExperiences.filter((e) => e.status === 'wishlist'),
    [liubai.lifeExperiences],
  );
  const totalExperienceInvested = useMemo(
    () => completedExperiences.reduce((sum, e) => sum + e.amount, 0),
    [completedExperiences],
  );
  const experienceBudget = Math.max(1, liubai.settings.experienceBudgetPerCycle || 1000);
  const experienceRatio = cycleSpend.experienceTotal / experienceBudget;
  const experienceRemaining = Math.max(0, experienceBudget - cycleSpend.experienceTotal);

  const syncLabel =
    syncStatus === 'connected'
      ? `多端在线 (${Math.max(1, connectedDevices)})`
      : syncStatus === 'reconnecting'
        ? '同步重连中'
        : syncStatus === 'unconfigured'
          ? '初始化同步'
          : '服务器同步';

  const emotionBudget = Math.max(1, liubai.settings.emotionBudgetPerCycle || 600);
  const emotionRatio = cycleSpend.emotionTotal / emotionBudget;
  const emotionOver = cycleSpend.emotionTotal > emotionBudget;

  return (
    <div className="min-h-dvh bg-[var(--canvas)] text-[var(--ink)] flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 border-r border-[var(--line)] bg-[var(--surface)] sticky top-0 h-dvh">
        <div className="px-5 pt-6 pb-5 border-b border-[var(--line)]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent)] text-[#f6f5f0] flex items-center justify-center font-serif-display text-lg font-bold shrink-0">
              留
            </div>
            <div className="min-w-0">
              <h1 className="font-serif-display text-base font-bold tracking-wide text-[var(--ink)]">留白</h1>
              <p className="text-[11px] text-[var(--muted)] truncate">反消费主义 · 资产定力</p>
            </div>
          </div>
          <div className="mt-4 p-2.5 rounded-lg bg-[var(--surface-subtle)]/75 flex items-center justify-between text-[11px]">
            <span className="text-[var(--soft-ink)]">距离下次发薪</span>
            <span className="font-mono-num font-semibold text-[var(--accent-deep)]">
              {cycleSpend.cycle.daysUntilNextPayday} 天
            </span>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            const badgeCount =
              item.id === 'emotion'
                ? pendingEmotionReviews.length
                : item.id === 'growth'
                  ? dustyGrowthItems.length
                  : item.id === 'cooling'
                    ? coolingMatured.length
                    : 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm transition-colors ${
                  active
                    ? 'bg-[var(--accent)] text-white font-medium'
                    : 'text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {badgeCount > 0 && (
                  <span
                    className={`px-1.5 py-0.5 text-[10px] font-mono-num rounded ${
                      active ? 'bg-white/20 text-white' : 'bg-[var(--accent)]/12 text-[var(--accent-deep)]'
                    }`}
                  >
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[var(--line)] space-y-1.5">
          <button
            type="button"
            onClick={() => setAddCoolingOpen(true)}
            className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl border border-[var(--accent)]/35 bg-[var(--accent)]/8 text-xs font-medium text-[var(--accent-deep)] hover:bg-[var(--accent)]/14 transition-colors"
          >
            <Hourglass className="w-3.5 h-3.5" />
            想买先冷静一下
          </button>
          <div className="grid grid-cols-5 gap-1.5">
            <button
              type="button"
              onClick={() => setSyncModalOpen(true)}
              className="col-span-4 flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] text-xs text-[var(--soft-ink)] hover:text-[var(--ink)] transition-colors"
            >
              {syncStatus === 'connected' ? (
                <Cloud className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
              ) : (
                <CloudOff className="w-3.5 h-3.5 text-[var(--muted)] shrink-0" />
              )}
              <span className="truncate">{syncLabel}</span>
            </button>
            <button
              type="button"
              onClick={toggleDarkMode}
              title={darkMode ? '切换浅色纸感' : '切换深色护眼'}
              className="col-span-1 flex items-center justify-center py-2 rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] text-[var(--soft-ink)] hover:text-[var(--ink)]"
            >
              {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="lg:hidden sticky top-0 z-30 h-13 px-4 border-b border-[var(--line)] bg-[var(--surface)]/95 backdrop-blur flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-[var(--accent)] text-[#f6f5f0] flex items-center justify-center font-serif-display text-sm font-bold">
            留
          </div>
          <span className="font-serif-display text-sm font-bold text-[var(--ink)]">留白</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAddCoolingOpen(true)}
            className="px-2.5 py-1.5 rounded-lg bg-[var(--accent)] text-white text-xs font-medium"
          >
            + 冷静箱
          </button>
          <button
            type="button"
            onClick={() => setSyncModalOpen(true)}
            className="p-2 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-[var(--soft-ink)]"
            title="服务器同步与备份"
          >
            {syncStatus === 'connected' ? (
              <Cloud className="w-4 h-4 text-[var(--accent)]" />
            ) : (
              <CloudOff className="w-4 h-4 text-[var(--muted)]" />
            )}
          </button>
          <button
            type="button"
            onClick={toggleDarkMode}
            className="p-2 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-[var(--soft-ink)]"
            title="切换明暗"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Scrollable Content */}
      <main className="flex-1 min-w-0 px-4 py-5 pb-24 lg:px-9 lg:py-8 lg:pb-10">
        <div className="max-w-5xl mx-auto space-y-6">
          {/* ================= OVERVIEW TAB ================= */}
          {tab === 'overview' && (
            <>
              {/* Hero Header */}
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <p className="text-xs text-[var(--muted)] font-mono-num">
                    发薪周期 {cycleSpend.cycle.label} · 下次发薪 {formatShortDate(cycleSpend.cycle.nextPayday)}（剩 {cycleSpend.cycle.daysUntilNextPayday} 天）
                  </p>
                  <h2 className="font-serif-display text-2xl sm:text-3xl font-bold text-[var(--ink)] mt-1">
                    为真正热爱的事物留白
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setWeeklyOpen(true)}
                    className="px-3.5 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-medium hover:opacity-90 transition-opacity"
                  >
                    每周资金更新
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaydayOpen(true)}
                    className="px-3.5 py-2 rounded-xl border border-[var(--line-strong)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
                  >
                    发薪日校准
                  </button>
                </div>
              </div>

              {/* Actionable Reminders (only shown when relevant) */}
              {(weeklyDue || pendingEmotionReviews.length > 0 || dustyGrowthItems.length > 0 || coolingMatured.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {weeklyDue && (
                    <button
                      type="button"
                      onClick={() => setWeeklyOpen(true)}
                      className="text-left p-3.5 rounded-xl border border-[var(--accent)]/35 bg-[var(--accent)]/6 hover:bg-[var(--accent)]/10 transition-colors flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-xs font-semibold text-[var(--accent-deep)]">本周理财净值待更新</div>
                        <div className="text-[11px] text-[var(--soft-ink)] mt-0.5">
                          记录流动现金与 7 只核心 ETF 市值，保持仓位偏离度清晰
                        </div>
                      </div>
                      <span className="text-xs font-medium text-[var(--accent-deep)] shrink-0">去更新 →</span>
                    </button>
                  )}
                  {coolingMatured.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setTab('cooling')}
                      className="text-left p-3.5 rounded-xl border border-[var(--accent-secondary)]/35 bg-[var(--accent-secondary)]/8 hover:bg-[var(--accent-secondary)]/12 transition-colors flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-xs font-semibold text-[var(--accent-secondary)]">
                          冷静箱有 {coolingMatured.length} 件物品已到期
                        </div>
                        <div className="text-[11px] text-[var(--soft-ink)] mt-0.5">
                          问问自己：现在还想买吗？不想买就记入「省下战绩」
                        </div>
                      </div>
                      <span className="text-xs font-medium text-[var(--accent-secondary)] shrink-0">去决定 →</span>
                    </button>
                  )}
                  {pendingEmotionReviews.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setTab('emotion')}
                      className="text-left p-3.5 rounded-xl border border-[var(--accent-sand)]/40 bg-[var(--accent-sand)]/8 hover:bg-[var(--accent-sand)]/12 transition-colors flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-xs font-semibold text-[var(--accent-sand)]">
                          {pendingEmotionReviews.length} 笔情绪消费满 7 天待回访
                        </div>
                        <div className="text-[11px] text-[var(--soft-ink)] mt-0.5">
                          复盘哪类情绪诱因最容易后悔，建立免疫力
                        </div>
                      </div>
                      <span className="text-xs font-medium text-[var(--accent-sand)] shrink-0">去复盘 →</span>
                    </button>
                  )}
                  {dustyGrowthItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setTab('growth')}
                      className="text-left p-3.5 rounded-xl border border-[var(--danger)]/35 bg-[var(--danger)]/6 hover:bg-[var(--danger)]/10 transition-colors flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-xs font-semibold text-[var(--danger)]">
                          {dustyGrowthItems.length} 项自我提升购入超 30 天未开始
                        </div>
                        <div className="text-[11px] text-[var(--soft-ink)] mt-0.5">
                          买完不看不是投资，先消化存量再买新课
                        </div>
                      </div>
                      <span className="text-xs font-medium text-[var(--danger)] shrink-0">去查看 →</span>
                    </button>
                  )}
                </div>
              )}

              {/* 3-Layer Capital Pool Hero Card */}
              <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] p-5 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[var(--line)]">
                  <div>
                    <div className="text-xs text-[var(--muted)]">总资金池（流动现金 + 核心 ETF + 其他理财）</div>
                    <div className="text-3xl sm:text-4xl font-bold font-mono-num tracking-tight text-[var(--ink)] mt-1">
                      {formatCurrency(portfolio.totalCapitalPool)}
                    </div>
                  </div>
                  <div className="flex items-center gap-6 text-xs">
                    <div>
                      <div className="text-[var(--muted)]">理财累计盈亏</div>
                      <div
                        className={`font-mono-num font-semibold text-sm mt-0.5 ${
                          portfolio.totalInvestPnl >= 0 ? 'text-[var(--accent-secondary)]' : 'text-[var(--danger)]'
                        }`}
                      >
                        {portfolio.totalInvestPnl >= 0 ? '+' : ''}
                        {formatCurrency(portfolio.totalInvestPnl)} ({formatPercent(portfolio.totalInvestPnlRate, 1, true)})
                      </div>
                    </div>
                    <div>
                      <div className="text-[var(--muted)]">冷静箱累计省下</div>
                      <div className="font-mono-num font-semibold text-sm text-[var(--accent-deep)] mt-0.5">
                        {formatCurrency(coolingSavedTotal)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--line)]">
                    <div className="text-xs text-[var(--muted)]">第一层 · 流动现金池</div>
                    <div className="text-xl font-bold font-mono-num text-[var(--ink)] mt-1">
                      {formatCurrency(portfolio.liquidCash)}
                    </div>
                    <div className="text-[11px] text-[var(--muted)] mt-1">
                      占总资金池 {portfolio.totalCapitalPool > 0 ? formatPercent(portfolio.liquidCash / portfolio.totalCapitalPool, 1) : '0.0%'}
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--line)]">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--muted)]">第二层 · {formatWan(portfolio.etfTargetTotal, 0)} 核心 ETF</span>
                      <span className="font-mono-num font-semibold text-[var(--accent-deep)]">
                        {formatPercent(portfolio.etfGoalProgress, 1)}
                      </span>
                    </div>
                    <div className="text-xl font-bold font-mono-num text-[var(--ink)] mt-1">
                      {formatCurrency(portfolio.etfMarketTotal)}
                    </div>
                    <div className="mt-2 h-1.5 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                      <div
                        className="h-full bg-[var(--accent)] transition-all"
                        style={{ width: `${Math.min(100, Math.max(0, portfolio.etfGoalProgress * 100))}%` }}
                      />
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--line)]">
                    <div className="text-xs text-[var(--muted)]">第三层 · 其他理财</div>
                    <div className="text-xl font-bold font-mono-num text-[var(--ink)] mt-1">
                      {formatCurrency(portfolio.otherMarketTotal)}
                    </div>
                    <div className="text-[11px] text-[var(--muted)] mt-1 font-mono-num">
                      {liubai.otherInvestments.length} 只计划外标的 · 盈亏 {portfolio.otherPnl >= 0 ? '+' : ''}{formatCurrency(portfolio.otherPnl)}
                    </div>
                  </div>
                </div>
              </section>

              {/* Charts Row */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <section className="lg:col-span-5 rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-[var(--ink)]">核心 ETF 四维配置</h3>
                    <button
                      type="button"
                      onClick={() => setTab('pool')}
                      className="text-xs text-[var(--accent-deep)] hover:underline"
                    >
                      查看偏离表 →
                    </button>
                  </div>
                  <PortfolioDonut slices={donutSlices} total={portfolio.etfMarketTotal} />
                </section>

                <section className="lg:col-span-7 rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-[var(--ink)]">每周资产曲线</h3>
                    <span className="text-xs text-[var(--muted)] font-mono-num">
                      共 {liubai.weeklySnapshots.length} 期快照
                    </span>
                  </div>
                  <WeeklyCurveChart points={weeklyPoints} />
                </section>
              </div>

              {/* Current Cycle 4-Part Active Spending Summary */}
              <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--ink)]">本发薪周期主动支出（Part 1 ~ 4）</h3>
                    <p className="text-xs text-[var(--muted)] mt-0.5">
                      只记值得审视的四类支出；日常吃饭/交通等刚需在发薪日一键反推，告别繁琐记账
                    </p>
                  </div>
                  <div className="text-right font-mono-num">
                    <div className="text-xs text-[var(--muted)]">周期主动合计</div>
                    <div className="text-lg font-bold text-[var(--ink)]">{formatCurrency(cycleSpend.totalLogged)}</div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <button
                    type="button"
                    onClick={() => setTab('longterm')}
                    className="text-left p-4 rounded-xl border border-[var(--line)] bg-[var(--surface)] hover:border-[var(--accent)]/40 transition-colors"
                  >
                    <div className="flex items-center justify-between text-xs text-[var(--muted)]">
                      <span>Part 1 · 长期主义</span>
                      <span>{activeLongTermItems.length} 件服役</span>
                    </div>
                    <div className="text-lg font-bold font-mono-num text-[var(--ink)] mt-1.5">
                      {formatCurrency(cycleSpend.longTermNew)}
                    </div>
                    <div className="text-[11px] text-[var(--muted)] mt-1 font-mono-num">
                      日均持有 {formatCurrency(activeDailySum, 2)}/天
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTab('emotion')}
                    className="text-left p-4 rounded-xl border border-[var(--line)] bg-[var(--surface)] hover:border-[var(--accent)]/40 transition-colors"
                  >
                    <div className="flex items-center justify-between text-xs text-[var(--muted)]">
                      <span>Part 2 · 情绪消费</span>
                      <span className={emotionOver ? 'text-[var(--danger)] font-medium' : ''}>
                        限额 {formatCurrency(emotionBudget)}
                      </span>
                    </div>
                    <div className="text-lg font-bold font-mono-num text-[var(--ink)] mt-1.5">
                      {formatCurrency(cycleSpend.emotionTotal)}
                    </div>
                    <div className="mt-2 h-1.5 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                      <div
                        className={`h-full ${emotionOver ? 'bg-[var(--danger)]' : 'bg-[var(--accent-sand)]'}`}
                        style={{ width: `${Math.min(100, emotionRatio * 100)}%` }}
                      />
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTab('growth')}
                    className="text-left p-4 rounded-xl border border-[var(--line)] bg-[var(--surface)] hover:border-[var(--accent)]/40 transition-colors"
                  >
                    <div className="flex items-center justify-between text-xs text-[var(--muted)]">
                      <span>Part 3 · 自我提升</span>
                      <span>{liubai.selfGrowthItems.filter((g) => g.status === 'completed').length} 项完成</span>
                    </div>
                    <div className="text-lg font-bold font-mono-num text-[var(--ink)] mt-1.5">
                      {formatCurrency(cycleSpend.growthTotal)}
                    </div>
                    <div className="text-[11px] text-[var(--muted)] mt-1">
                      {dustyGrowthItems.length > 0 ? `${dustyGrowthItems.length} 项超 30 天吃灰` : '消化节奏良好'}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTab('experience')}
                    className="text-left p-4 rounded-xl border border-[var(--line)] bg-[var(--surface)] hover:border-[var(--accent)]/40 transition-colors"
                  >
                    <div className="flex items-center justify-between text-xs text-[var(--muted)]">
                      <span>Part 4 · 人生体验</span>
                      <span className="text-[var(--accent-deep)]">基金 {formatCurrency(experienceBudget)}</span>
                    </div>
                    <div className="text-lg font-bold font-mono-num text-[var(--ink)] mt-1.5">
                      {formatCurrency(cycleSpend.experienceTotal)}
                    </div>
                    <div className="mt-2 h-1.5 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                      <div
                        className="h-full bg-[var(--accent)]"
                        style={{ width: `${Math.min(100, experienceRatio * 100)}%` }}
                      />
                    </div>
                  </button>
                </div>
              </section>
            </>
          )}

          {/* ================= POOL & ETF TAB ================= */}
          {tab === 'pool' && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <h2 className="font-serif-display text-2xl font-bold text-[var(--ink)]">资金池与核心 ETF 仓位</h2>
                  <p className="text-xs text-[var(--muted)] mt-1">
                    盯紧目标配比偏离度，低估加仓、超配止盈，不被短期波动牵着走
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditEtfPlanOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--line-strong)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    调整目标配置
                  </button>
                  <button
                    type="button"
                    onClick={() => setWeeklyOpen(true)}
                    className="px-3.5 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-medium hover:opacity-90"
                  >
                    + 每周净值更新
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaydayOpen(true)}
                    className="px-3.5 py-2 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/8 text-xs font-medium text-[var(--accent-deep)] hover:bg-[var(--accent)]/14"
                  >
                    发薪日校准
                  </button>
                </div>
              </div>

              {/* ETF Holdings Allocation & Drift Table */}
              <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] overflow-hidden">
                <div className="px-5 py-4 border-b border-[var(--line)] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--ink)]">
                      {formatWan(portfolio.etfTargetTotal, 0)} 核心 ETF 标的明细
                    </h3>
                    <p className="text-xs text-[var(--muted)] mt-0.5 font-mono-num">
                      累计本金 {formatCurrency(portfolio.etfCostTotal)} · 当前市值 {formatCurrency(portfolio.etfMarketTotal)} · 盈亏{' '}
                      <span className={portfolio.etfPnl >= 0 ? 'text-[var(--accent-secondary)]' : 'text-[var(--danger)]'}>
                        {portfolio.etfPnl >= 0 ? '+' : ''}
                        {formatCurrency(portfolio.etfPnl)} ({formatPercent(portfolio.etfPnlRate, 1, true)})
                      </span>
                    </p>
                  </div>
                  <span className="text-xs font-mono-num text-[var(--accent-deep)] font-semibold">
                    建仓进度 {formatPercent(portfolio.etfGoalProgress, 1)}
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]">
                        <th className="text-left font-medium py-2.5 px-4">标的</th>
                        <th className="text-right font-medium py-2.5 px-3">目标预算</th>
                        <th className="text-right font-medium py-2.5 px-3">投入本金</th>
                        <th className="text-right font-medium py-2.5 px-3">当前市值</th>
                        <th className="text-right font-medium py-2.5 px-3">盈亏</th>
                        <th className="text-right font-medium py-2.5 px-3">实际 / 目标占比</th>
                        <th className="text-right font-medium py-2.5 px-4">偏离度</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--line)] font-mono-num">
                      {portfolio.holdingDetails.map((h) => {
                        const cat = liubai.etfCategories.find((c) => c.id === h.categoryId);
                        return (
                          <tr key={h.id} className="hover:bg-[var(--surface)]/70">
                            <td className="py-3 px-4 font-sans">
                              <div className="flex items-center gap-2">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ backgroundColor: cat?.color || 'var(--accent)' }}
                                />
                                <div>
                                  <div className="font-medium text-[var(--ink)]">{h.name}</div>
                                  {h.subtitle && <div className="text-[11px] text-[var(--muted)]">{h.subtitle}</div>}
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-3 text-right text-[var(--soft-ink)]">{formatCurrency(h.targetAmount)}</td>
                            <td className="py-3 px-3 text-right text-[var(--soft-ink)]">{formatCurrency(h.costBasis)}</td>
                            <td className="py-3 px-3 text-right font-semibold text-[var(--ink)]">{formatCurrency(h.marketValue)}</td>
                            <td
                              className={`py-3 px-3 text-right ${
                                h.pnl > 0
                                  ? 'text-[var(--accent-secondary)]'
                                  : h.pnl < 0
                                    ? 'text-[var(--danger)]'
                                    : 'text-[var(--muted)]'
                              }`}
                            >
                              {h.pnl >= 0 ? '+' : ''}
                              {formatCurrency(h.pnl)}
                            </td>
                            <td className="py-3 px-3 text-right text-[var(--soft-ink)]">
                              {formatPercent(h.actualRatio, 1)} / {formatPercent(h.targetRatio, 0)}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <span
                                className={`inline-block px-2 py-0.5 rounded text-[11px] ${
                                  Math.abs(h.drift) < 0.03
                                    ? 'text-[var(--muted)] bg-[var(--surface-subtle)]'
                                    : h.drift > 0
                                      ? 'text-[var(--accent-sand)] bg-[var(--accent-sand)]/12 font-semibold'
                                      : 'text-[var(--accent-deep)] bg-[var(--accent)]/12 font-semibold'
                                }`}
                              >
                                {formatPercent(h.drift, 1, true)}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Other Investments */}
              <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--ink)]">其他理财（计划外标的）</h3>
                    <p className="text-xs text-[var(--muted)] mt-0.5">独立统计，不干扰核心 ETF 偏离度计算</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAddOtherInvOpen(true)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    添加标的
                  </button>
                </div>

                {liubai.otherInvestments.length === 0 ? (
                  <p className="text-xs text-[var(--muted)] py-3">暂无计划外理财标的（如黄金、债基、可转债等可在此记录）。</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {liubai.otherInvestments.map((item) => {
                      const pnl = item.marketValue - item.costBasis;
                      return (
                        <div
                          key={item.id}
                          className="p-3.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-[var(--ink)] truncate">{item.name}</div>
                            <div className="text-[11px] text-[var(--muted)] font-mono-num mt-0.5">
                              本金 {formatCurrency(item.costBasis)} · 市值 {formatCurrency(item.marketValue)}
                            </div>
                            {item.note && <div className="text-[11px] text-[var(--muted)] mt-0.5 truncate">{item.note}</div>}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`text-xs font-mono-num font-semibold ${
                                pnl >= 0 ? 'text-[var(--accent-secondary)]' : 'text-[var(--danger)]'
                              }`}
                            >
                              {pnl >= 0 ? '+' : ''}
                              {formatCurrency(pnl)}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updateLiubai((prev) => ({
                                  ...prev,
                                  otherInvestments: prev.otherInvestments.filter((x) => x.id !== item.id),
                                }))
                              }
                              className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--danger)]"
                              title="删除"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Payday Calibration History & Rule */}
              <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--ink)]">发薪日校准历史（隐形刚需反推）</h3>
                    <p className="text-xs text-[var(--muted)] mt-0.5">
                      每月 {liubai.settings.paydayDayOfMonth} 日发薪（遇周末提前至周五）
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {editingPaydayDay ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={1}
                          max={28}
                          value={paydayDayDraft}
                          onChange={(e) => setPaydayDayDraft(e.target.value)}
                          className="w-16 px-2 py-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-mono-num text-center"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const d = Math.min(28, Math.max(1, Math.round(Number(paydayDayDraft) || 15)));
                            updateLiubai((prev) => ({
                              ...prev,
                              settings: { ...prev.settings, paydayDayOfMonth: d },
                            }));
                            setEditingPaydayDay(false);
                            toast(`发薪日已更新为每月 ${d} 日`);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-white text-xs"
                        >
                          保存
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setPaydayDayDraft(String(liubai.settings.paydayDayOfMonth));
                          setEditingPaydayDay(true);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--line)] text-xs text-[var(--soft-ink)] hover:text-[var(--ink)]"
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        修改发薪日
                      </button>
                    )}
                  </div>
                </div>

                {liubai.paydayRecords.length === 0 ? (
                  <p className="text-xs text-[var(--muted)] py-2">
                    尚未进行过发薪日校准。下次发薪后点击「发薪日校准」录入流动现金余额，即可自动反推周期隐形刚需与真实储蓄率。
                  </p>
                ) : (
                  <div className="space-y-2">
                    {[...liubai.paydayRecords].reverse().map((rec) => {
                      const totalIn = rec.salary + rec.extraIncome;
                      const saveRate =
                        totalIn > 0
                          ? (totalIn - rec.loggedSpending - Math.max(0, rec.inferredEssential)) / totalIn
                          : 0;
                      return (
                        <div
                          key={rec.id}
                          className="p-3.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] flex flex-wrap items-center justify-between gap-3 text-xs"
                        >
                          <div>
                            <div className="font-semibold text-[var(--ink)] font-mono-num">
                              {rec.paydayDate} 发薪校准
                            </div>
                            <div className="text-[11px] text-[var(--muted)] mt-0.5">
                              实发 {formatCurrency(totalIn)} · 主动消费 {formatCurrency(rec.loggedSpending)}
                              {rec.note ? ` · ${rec.note}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-5 font-mono-num">
                            <div className="text-right">
                              <div className="text-[11px] text-[var(--muted)] font-sans">反推隐形刚需</div>
                              <div className="font-semibold text-[var(--ink)]">{formatCurrency(rec.inferredEssential)}</div>
                            </div>
                            <div className="text-right">
                              <div className="text-[11px] text-[var(--muted)] font-sans">储蓄率</div>
                              <div className="font-semibold text-[var(--accent-secondary)]">
                                {formatPercent(saveRate, 1)}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}

          {/* ================= LONG-TERM TAB ================= */}
          {tab === 'longterm' && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <h2 className="font-serif-display text-2xl font-bold text-[var(--ink)]">长期主义物品</h2>
                  <p className="text-xs text-[var(--muted)] mt-1">
                    买得少而精，用时间摊薄每一件好物的日均成本；退役回血后自动结算真实净成本
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAddLongTermOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-medium hover:opacity-90 self-start sm:self-auto"
                >
                  <Plus className="w-3.5 h-3.5" />
                  记录长期物品
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="p-4 rounded-xl border border-[var(--line)] bg-[var(--surface-strong)]">
                  <div className="text-xs text-[var(--muted)]">服役中物品</div>
                  <div className="text-xl font-bold font-mono-num text-[var(--ink)] mt-1">
                    {activeLongTermItems.length} 件
                  </div>
                </div>
                <div className="p-4 rounded-xl border border-[var(--line)] bg-[var(--surface-strong)]">
                  <div className="text-xs text-[var(--muted)]">全量日均持有成本</div>
                  <div className="text-xl font-bold font-mono-num text-[var(--accent-deep)] mt-1">
                    {formatCurrency(activeDailySum, 2)}/天
                  </div>
                </div>
                <div className="col-span-2 sm:col-span-1 p-4 rounded-xl border border-[var(--line)] bg-[var(--surface-strong)]">
                  <div className="text-xs text-[var(--muted)]">已退役二手回血</div>
                  <div className="text-xl font-bold font-mono-num text-[var(--accent-secondary)] mt-1">
                    {formatCurrency(retiredLongTermItems.reduce((s, x) => s + (x.resaleAmount || 0), 0))}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 border-b border-[var(--line)] pb-2">
                {(
                  [
                    ['active', `服役中 (${activeLongTermItems.length})`],
                    ['retired', `已退役归档 (${retiredLongTermItems.length})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setLongTermFilter(key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                      longTermFilter === key
                        ? 'bg-[var(--accent)] text-white'
                        : 'text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {(longTermFilter === 'active' ? activeLongTermItems : retiredLongTermItems).length === 0 ? (
                <div className="p-10 text-center rounded-2xl border border-dashed border-[var(--line)] bg-[var(--surface-strong)]">
                  <p className="text-sm text-[var(--soft-ink)]">
                    {longTermFilter === 'active' ? '还没有记录长期主义物品' : '暂无已退役归档物品'}
                  </p>
                  <p className="text-xs text-[var(--muted)] mt-1">
                    {longTermFilter === 'active'
                      ? '电脑、耳机、工学椅、大衣等耐用品都可以录入，支持勾选“存量旧物补录”'
                      : '将不再使用的物品标记退役并填入二手回血金额，即可归档于此'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {(longTermFilter === 'active' ? activeLongTermItems : retiredLongTermItems).map((item) => {
                    const m = calcLongTermMetrics(item, todayStr);
                    return (
                      <div
                        key={item.id}
                        className="p-4 rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] flex flex-col justify-between gap-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm font-semibold text-[var(--ink)]">{item.name}</h3>
                              <span className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] text-[var(--soft-ink)]">
                                {item.category}
                              </span>
                              {item.isLegacy && (
                                <span className="text-[11px] px-1.5 py-0.5 rounded border border-[var(--line)] text-[var(--muted)]">
                                  存量旧物
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-[var(--muted)] font-mono-num mt-1">
                              购于 {item.purchaseDate} · 已陪伴 {m.daysUsed} 天
                              {item.status === 'retired' && item.retiredDate ? ` · 退役 ${item.retiredDate}` : ''}
                            </p>
                            {item.note && <p className="text-xs text-[var(--soft-ink)] mt-1.5">{item.note}</p>}
                          </div>
                          <div className="text-right shrink-0 font-mono-num">
                            <div className="text-base font-bold text-[var(--accent-deep)]">
                              {formatCurrency(m.dailyCost, 2)}
                              <span className="text-[11px] font-normal text-[var(--muted)]">/天</span>
                            </div>
                            <div className="text-[11px] text-[var(--muted)]">
                              原价 {formatCurrency(item.price)}
                              {m.resale > 0 ? ` · 回血 ${formatCurrency(m.resale)}` : ''}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--line)]">
                          {item.status === 'active' && (
                            <button
                              type="button"
                              onClick={() => setRetireTarget(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--line)] text-xs text-[var(--soft-ink)] hover:text-[var(--ink)]"
                            >
                              <Archive className="w-3.5 h-3.5" />
                              退役 / 二手回血
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              updateLiubai((prev) => ({
                                ...prev,
                                longTermItems: prev.longTermItems.filter((x) => x.id !== item.id),
                              }))
                            }
                            className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--danger)]"
                            title="删除"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* ================= EMOTION TAB ================= */}
          {tab === 'emotion' && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <h2 className="font-serif-display text-2xl font-bold text-[var(--ink)]">情绪消费与 7 日回访</h2>
                  <p className="text-xs text-[var(--muted)] mt-1">
                    允许自己偶尔为情绪买单，但设好周期安全额度，并在 7 天后诚实复盘它是否真的带来持久愉悦
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAddEmotionOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-medium hover:opacity-90 self-start sm:self-auto"
                >
                  <Plus className="w-3.5 h-3.5" />
                  记录情绪消费
                </button>
              </div>

              {/* Cycle Emotion Budget */}
              <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs text-[var(--muted)]">本周期情绪消费额度（{cycleSpend.cycle.label}）</div>
                    <div className="text-2xl font-bold font-mono-num text-[var(--ink)] mt-1">
                      {formatCurrency(cycleSpend.emotionTotal)}
                      <span className="text-sm font-normal text-[var(--muted)]"> / {formatCurrency(emotionBudget)}</span>
                    </div>
                  </div>
                  {editingBudget ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        value={budgetDraft}
                        onChange={(e) => setBudgetDraft(e.target.value)}
                        className="w-24 px-2.5 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-mono-num"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const val = Math.max(0, Number(budgetDraft) || 0);
                          updateLiubai((prev) => ({
                            ...prev,
                            settings: { ...prev.settings, emotionBudgetPerCycle: val },
                          }));
                          setEditingBudget(false);
                          toast('本周期情绪消费额度已更新');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white text-xs"
                      >
                        保存
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setBudgetDraft(String(emotionBudget));
                        setEditingBudget(true);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-[var(--line)] text-xs text-[var(--soft-ink)] hover:text-[var(--ink)]"
                    >
                      调整额度
                    </button>
                  )}
                </div>
                <div className="h-2 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                  <div
                    className={`h-full transition-all ${emotionOver ? 'bg-[var(--danger)]' : 'bg-[var(--accent)]'}`}
                    style={{ width: `${Math.min(100, emotionRatio * 100)}%` }}
                  />
                </div>
                <div className="flex justify-between text-[11px] text-[var(--muted)]">
                  <span>{emotionOver ? '已超出本周期情绪额度，接下来尽量先放进冷静箱' : `剩余安全空间 ${formatCurrency(emotionBudget - cycleSpend.emotionTotal)}`}</span>
                  <span className="font-mono-num">{formatPercent(emotionRatio, 0)}</span>
                </div>
              </section>

              {/* Trigger Regret Analysis */}
              {emotionTriggerStats.length > 0 && (
                <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-[var(--ink)]">情绪诱因透视</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {emotionTriggerStats.map((st) => (
                      <div key={st.trigger} className="p-3 rounded-xl border border-[var(--line)] bg-[var(--surface)]">
                        <div className="text-xs font-medium text-[var(--ink)]">{st.trigger}</div>
                        <div className="text-sm font-bold font-mono-num text-[var(--ink)] mt-1">{formatCurrency(st.total)}</div>
                        <div className="text-[11px] text-[var(--muted)] mt-0.5 font-mono-num">
                          {st.count} 笔 · 后悔 {st.regretCount} 笔
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Expense List with 7-day Review */}
              {liubai.emotionalExpenses.length === 0 ? (
                <div className="p-10 text-center rounded-2xl border border-dashed border-[var(--line)] bg-[var(--surface-strong)]">
                  <p className="text-sm text-[var(--soft-ink)]">暂无情绪消费记录</p>
                  <p className="text-xs text-[var(--muted)] mt-1">奶茶、盲盒、解压缩购物等记录在此，7 天后自动提示回访</p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {liubai.emotionalExpenses.map((exp) => {
                    const due = needsSevenDayReview(exp, todayStr);
                    const meta = EMOTION_REVIEW_META[exp.review];
                    return (
                      <div
                        key={exp.id}
                        className={`p-4 rounded-xl border bg-[var(--surface-strong)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          due ? 'border-[var(--accent-sand)]/60' : 'border-[var(--line)]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-[var(--ink)]">{exp.name}</span>
                            <span className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] text-[var(--soft-ink)]">
                              {exp.trigger}
                            </span>
                            {due && (
                              <span className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--accent-sand)]/15 text-[var(--accent-sand)] font-medium">
                                满 7 天 · 请回访
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[var(--muted)] font-mono-num mt-1">
                            {exp.date} · {formatCurrency(exp.amount)}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                          {(['worth', 'neutral', 'regret'] as const).map((status) => (
                            <button
                              key={status}
                              type="button"
                              onClick={() =>
                                updateLiubai((prev) => ({
                                  ...prev,
                                  emotionalExpenses: prev.emotionalExpenses.map((x) =>
                                    x.id === exp.id ? { ...x, review: status } : x,
                                  ),
                                }))
                              }
                              className={`px-2.5 py-1 rounded-lg border text-xs transition-colors ${
                                exp.review === status
                                  ? EMOTION_REVIEW_META[status].tone + ' font-medium'
                                  : 'border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]'
                              }`}
                            >
                              {EMOTION_REVIEW_META[status].label}
                            </button>
                          ))}
                          {exp.review === 'pending' && !due && (
                            <span className={`px-2 py-1 rounded-lg border text-[11px] ${meta.tone}`}>待满7天</span>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              updateLiubai((prev) => ({
                                ...prev,
                                emotionalExpenses: prev.emotionalExpenses.filter((x) => x.id !== exp.id),
                              }))
                            }
                            className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--danger)]"
                            title="删除"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* ================= SELF-GROWTH TAB ================= */}
          {tab === 'growth' && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <h2 className="font-serif-display text-2xl font-bold text-[var(--ink)]">自我提升与消化率</h2>
                  <p className="text-xs text-[var(--muted)] mt-1">
                    防止「买了等于学了」的伪成长陷阱，购入 30 天未开始自动亮起吃灰提醒
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAddGrowthOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-medium hover:opacity-90 self-start sm:self-auto"
                >
                  <Plus className="w-3.5 h-3.5" />
                  记录自我投资
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {(['not_started', 'in_progress', 'completed', 'abandoned'] as const).map((st) => {
                  const items = liubai.selfGrowthItems.filter((g) => g.status === st);
                  const sum = items.reduce((s, x) => s + x.amount, 0);
                  return (
                    <div key={st} className="p-3.5 rounded-xl border border-[var(--line)] bg-[var(--surface-strong)]">
                      <div className="text-xs text-[var(--muted)]">{GROWTH_STATUS_META[st].label}</div>
                      <div className="text-lg font-bold font-mono-num text-[var(--ink)] mt-1">{items.length} 项</div>
                      <div className="text-[11px] text-[var(--muted)] font-mono-num mt-0.5">{formatCurrency(sum)}</div>
                    </div>
                  );
                })}
              </div>

              {liubai.selfGrowthItems.length === 0 ? (
                <div className="p-10 text-center rounded-2xl border border-dashed border-[var(--line)] bg-[var(--surface-strong)]">
                  <p className="text-sm text-[var(--soft-ink)]">暂无自我提升项目</p>
                  <p className="text-xs text-[var(--muted)] mt-1">书籍、课程、健身卡、效率工具等可以记录于此并追踪消化进度</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {liubai.selfGrowthItems.map((item) => {
                    const dusty = isDustyGrowthItem(item, todayStr);
                    return (
                      <div
                        key={item.id}
                        className={`p-4 rounded-xl border bg-[var(--surface-strong)] space-y-3 ${
                          dusty ? 'border-[var(--danger)]/50' : 'border-[var(--line)]'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm font-semibold text-[var(--ink)]">{item.name}</h3>
                              <span className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] text-[var(--soft-ink)]">
                                {item.category}
                              </span>
                              {dusty && (
                                <span className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--danger)]/12 text-[var(--danger)] font-medium">
                                  已吃灰超 30 天
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-[var(--muted)] font-mono-num mt-1">
                              购于 {item.purchaseDate} · 投入 {formatCurrency(item.amount)}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 flex-wrap">
                            {(['not_started', 'in_progress', 'completed', 'abandoned'] as const).map((st) => (
                              <button
                                key={st}
                                type="button"
                                onClick={() =>
                                  updateLiubai((prev) => ({
                                    ...prev,
                                    selfGrowthItems: prev.selfGrowthItems.map((x) =>
                                      x.id === item.id ? { ...x, status: st } : x,
                                    ),
                                  }))
                                }
                                className={`px-2.5 py-1 rounded-lg border text-xs transition-colors ${
                                  item.status === st
                                    ? GROWTH_STATUS_META[st].tone + ' font-medium'
                                    : 'border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]'
                                }`}
                              >
                                {GROWTH_STATUS_META[st].label}
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() =>
                                updateLiubai((prev) => ({
                                  ...prev,
                                  selfGrowthItems: prev.selfGrowthItems.filter((x) => x.id !== item.id),
                                }))
                              }
                              className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--danger)]"
                              title="删除"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <input
                          type="text"
                          value={item.takeaway || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            updateLiubai((prev) => ({
                              ...prev,
                              selfGrowthItems: prev.selfGrowthItems.map((x) =>
                                x.id === item.id ? { ...x, takeaway: val } : x,
                              ),
                            }));
                          }}
                          placeholder="写下一句收获或行动心得，把付费内容真正变成自己的能力..."
                          className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* ================= LIFE EXPERIENCE TAB ================= */}
          {tab === 'experience' && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <p className="text-xs text-[var(--accent-deep)] font-medium tracking-wide">
                    Life is about experience
                  </p>
                  <h2 className="font-serif-display text-2xl font-bold text-[var(--ink)] mt-0.5">
                    人生体验 · 记忆复利
                  </h2>
                  <p className="text-xs text-[var(--muted)] mt-1 max-w-2xl leading-relaxed">
                    好的经历也会在时间里复利。除了资产配置之外，这是对生命本身的投资——每个月专款拿一部分留给自己，去见世界、见人群、见自己。
                  </p>
                </div>
                <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setExperienceModalMode('wishlist');
                      setAddExperienceOpen(true);
                    }}
                    className="px-3 py-2 rounded-xl border border-[var(--line-strong)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] whitespace-nowrap"
                  >
                    + 记入心愿单
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExperienceModalMode('completed');
                      setAddExperienceOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-medium hover:opacity-90 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    记录一段体验
                  </button>
                </div>
              </div>

              {/* Monthly Self-Investment Experience Fund */}
              <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div>
                    <div className="text-xs text-[var(--muted)]">
                      本周期留给自己的体验基金（{cycleSpend.cycle.label}）
                    </div>
                    <div className="text-2xl sm:text-3xl font-bold font-mono-num text-[var(--ink)] mt-1">
                      {formatCurrency(cycleSpend.experienceTotal)}
                      <span className="text-sm font-normal text-[var(--muted)]">
                        {' '}
                        / {formatCurrency(experienceBudget)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-6">
                    <div className="text-right font-mono-num">
                      <div className="text-[11px] text-[var(--muted)] font-sans">累计人生体验投资</div>
                      <div className="text-base font-bold text-[var(--accent-deep)] mt-0.5">
                        {formatCurrency(totalExperienceInvested)}
                      </div>
                    </div>
                    {editingExpBudget ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          value={expBudgetDraft}
                          onChange={(e) => setExpBudgetDraft(e.target.value)}
                          className="w-24 px-2.5 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-mono-num"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const val = Math.max(0, Number(expBudgetDraft) || 0);
                            updateLiubai((prev) => ({
                              ...prev,
                              settings: { ...prev.settings, experienceBudgetPerCycle: val },
                            }));
                            setEditingExpBudget(false);
                            toast('每月人生体验基金已更新');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white text-xs"
                        >
                          保存
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setExpBudgetDraft(String(experienceBudget));
                          setEditingExpBudget(true);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-[var(--line)] text-xs text-[var(--soft-ink)] hover:text-[var(--ink)] whitespace-nowrap"
                      >
                        调整月基金
                      </button>
                    )}
                  </div>
                </div>

                <div className="h-2 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                  <div
                    className="h-full bg-[var(--accent)] transition-all"
                    style={{ width: `${Math.min(100, experienceRatio * 100)}%` }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
                  <span>
                    {experienceRemaining > 0
                      ? `本周期还有 ${formatCurrency(experienceRemaining)} 体验基金待兑现——别只顾存钱，记得好好犒赏认真生活的自己`
                      : '本周期的自我体验基金已充分兑现，每一段好经历都会持续产生记忆复利'}
                  </span>
                  <span className="font-mono-num">
                    已沉淀 {completedExperiences.length} 段记忆 · 心愿单 {wishlistExperiences.length} 项
                  </span>
                </div>
              </section>

              {/* Segmented Filter */}
              <div className="flex items-center gap-2 border-b border-[var(--line)] pb-2">
                {(
                  [
                    ['completed', `记忆复利库 (${completedExperiences.length})`],
                    ['wishlist', `体验心愿单 (${wishlistExperiences.length})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setExperienceFilter(key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                      experienceFilter === key
                        ? 'bg-[var(--accent)] text-white'
                        : 'text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {(experienceFilter === 'completed' ? completedExperiences : wishlistExperiences).length === 0 ? (
                <div className="p-10 text-center rounded-2xl border border-dashed border-[var(--line)] bg-[var(--surface-strong)] space-y-2">
                  <p className="text-sm text-[var(--soft-ink)]">
                    {experienceFilter === 'completed'
                      ? '记忆复利库正在等待你的第一段珍贵经历'
                      : '体验心愿单还是空的'}
                  </p>
                  <p className="text-xs text-[var(--muted)]">
                    {experienceFilter === 'completed'
                      ? '一场音乐会、一次山海徒步、一次和挚友或父母的认真相聚，都值得被珍藏在这里'
                      : '把未来想去的地方、想看的演出、想尝试的新体验先写下来，用每月的体验基金逐一兑现'}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {(experienceFilter === 'completed' ? completedExperiences : wishlistExperiences).map((item) => (
                    <article
                      key={item.id}
                      className="p-4 sm:p-5 rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="text-base font-semibold text-[var(--ink)]">{item.title}</h3>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)] mt-1">
                            <span>{item.category}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-num">{item.date}</span>
                            {item.companions && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>同行：{item.companions}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <span className="text-base font-bold font-mono-num text-[var(--ink)]">
                            {formatCurrency(item.amount)}
                          </span>
                          {item.status === 'wishlist' ? (
                            <button
                              type="button"
                              onClick={() => {
                                updateLiubai((prev) => ({
                                  ...prev,
                                  lifeExperiences: prev.lifeExperiences.map((x) =>
                                    x.id === item.id
                                      ? { ...x, status: 'completed', date: todayStr, rating: x.rating || 5 }
                                      : x,
                                  ),
                                }));
                                toast('已兑现并存入记忆复利库');
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white text-xs font-medium hover:opacity-90 whitespace-nowrap"
                            >
                              <Check className="w-3.5 h-3.5" />
                              标记已体验
                            </button>
                          ) : (
                            <div className="flex items-center gap-0.5">
                              {[1, 2, 3, 4, 5].map((n) => (
                                <button
                                  key={n}
                                  type="button"
                                  onClick={() =>
                                    updateLiubai((prev) => ({
                                      ...prev,
                                      lifeExperiences: prev.lifeExperiences.map((x) =>
                                        x.id === item.id ? { ...x, rating: n } : x,
                                      ),
                                    }))
                                  }
                                  className={`px-1 py-0.5 text-xs transition-colors ${
                                    n <= (item.rating || 0)
                                      ? 'text-[var(--accent-sand)]'
                                      : 'text-[var(--line-strong)] hover:text-[var(--muted)]'
                                  }`}
                                  title={`回味指数 ${n} 星`}
                                >
                                  ★
                                </button>
                              ))}
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              updateLiubai((prev) => ({
                                ...prev,
                                lifeExperiences: prev.lifeExperiences.filter((x) => x.id !== item.id),
                              }))
                            }
                            className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--danger)]"
                            title="删除"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <input
                        type="text"
                        value={item.memoryDividend || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateLiubai((prev) => ({
                            ...prev,
                            lifeExperiences: prev.lifeExperiences.map((x) =>
                              x.id === item.id ? { ...x, memoryDividend: val } : x,
                            ),
                          }));
                        }}
                        placeholder={
                          item.status === 'completed'
                            ? '写下这段体验留给未来的记忆复利或难忘画面...'
                            : '写下期待理由或出发计划...'
                        }
                        className="w-full px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
                      />
                    </article>
                  ))}
                </div>
              )}
            </>
          )}

          {/* ================= COOLING BOX TAB ================= */}
          {tab === 'cooling' && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <h2 className="font-serif-display text-2xl font-bold text-[var(--ink)]">冷静箱 · 反消费防火墙</h2>
                  <p className="text-xs text-[var(--muted)] mt-1">
                    把当下冲动想买的东西先锁几天；真正需要的东西经得起等待，放弃购买就为自由多留一笔钱
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAddCoolingOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-medium hover:opacity-90 self-start sm:self-auto"
                >
                  <Plus className="w-3.5 h-3.5" />
                  放入冷静箱
                </button>
              </div>

              {/* Saved Victory Hero */}
              <section className="rounded-2xl border border-[var(--accent)]/30 bg-[var(--accent)]/6 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-xl bg-[var(--accent)] text-white flex items-center justify-center shrink-0">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs text-[var(--accent-deep)] font-medium">累计成功克制，为资产池省下</div>
                    <div className="text-2xl sm:text-3xl font-bold font-mono-num text-[var(--ink)] mt-0.5">
                      {formatCurrency(coolingSavedTotal)}
                    </div>
                  </div>
                </div>
                <div className="text-xs text-[var(--soft-ink)] font-mono-num">
                  成功拔草 {coolingSavedCount} 次 · 当前冷静中 {coolingActive.length} 件
                </div>
              </section>

              {/* Active Cooling Items */}
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[var(--ink)]">正在冷静中 ({coolingActive.length})</h3>
                {coolingActive.length === 0 ? (
                  <div className="p-8 text-center rounded-2xl border border-dashed border-[var(--line)] bg-[var(--surface-strong)]">
                    <p className="text-sm text-[var(--soft-ink)]">冷静箱空空如也</p>
                    <p className="text-xs text-[var(--muted)] mt-1">下次在购物软件心动时，先别下单，放进这里等 7 天</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {coolingActive.map((item) => {
                      const info = calcCoolingInfo(item, todayStr);
                      const targetLabel =
                        item.targetPart === 'longterm'
                          ? '长期主义'
                          : item.targetPart === 'growth'
                            ? '自我提升'
                            : item.targetPart === 'experience'
                              ? '人生体验'
                              : '情绪消费';
                      return (
                        <div
                          key={item.id}
                          className={`p-4 rounded-xl border bg-[var(--surface-strong)] flex flex-col justify-between gap-3 ${
                            info.isMatured ? 'border-[var(--accent)]/60' : 'border-[var(--line)]'
                          }`}
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-2">
                                  <h4 className="text-sm font-semibold text-[var(--ink)]">{item.name}</h4>
                                  <span className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] text-[var(--soft-ink)]">
                                    拟归入·{targetLabel}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[var(--muted)] font-mono-num mt-1">
                                  {info.isMatured
                                    ? `冷静期已满（解锁日 ${info.unlockDate}）`
                                    : `还需冷静 ${info.daysLeft} 天（${info.unlockDate} 解锁）`}
                                </p>
                              </div>
                              <div className="text-base font-bold font-mono-num text-[var(--ink)] shrink-0">
                                {formatCurrency(item.price)}
                              </div>
                            </div>
                            {item.reason && (
                              <p className="text-xs text-[var(--soft-ink)] mt-2">动机：{item.reason}</p>
                            )}
                          </div>

                          <div className="flex items-center gap-2 pt-2 border-t border-[var(--line)]">
                            <button
                              type="button"
                              onClick={() => handleResolveCooling(item, 'saved')}
                              className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-lg bg-[var(--accent)] text-white text-xs font-medium hover:opacity-90"
                            >
                              <Check className="w-3.5 h-3.5" />
                              不想买了（省下）
                            </button>
                            <button
                              type="button"
                              onClick={() => handleResolveCooling(item, 'bought')}
                              className="py-1.5 px-3 rounded-lg border border-[var(--line)] text-xs text-[var(--soft-ink)] hover:text-[var(--ink)]"
                            >
                              依然购入
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateLiubai((prev) => ({
                                  ...prev,
                                  coolingItems: prev.coolingItems.filter((c) => c.id !== item.id),
                                }))
                              }
                              className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--danger)]"
                              title="删除"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Resolved Cooling History */}
              {liubai.coolingItems.some((c) => c.status !== 'cooling') && (
                <div className="space-y-2.5 pt-2">
                  <h3 className="text-sm font-semibold text-[var(--ink)]">历史冷静战绩</h3>
                  <div className="space-y-2">
                    {liubai.coolingItems
                      .filter((c) => c.status !== 'cooling')
                      .map((item) => (
                        <div
                          key={item.id}
                          className="p-3 rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-medium text-[var(--ink)]">{item.name}</span>
                            <span className="ml-2 text-[11px] text-[var(--muted)] font-mono-num">
                              {item.resolvedDate || item.createdDate}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0 font-mono-num">
                            <span className="text-[var(--soft-ink)]">{formatCurrency(item.price)}</span>
                            <span
                              className={`px-2 py-0.5 rounded font-sans text-[11px] ${
                                item.status === 'saved'
                                  ? 'bg-[var(--accent)]/12 text-[var(--accent-deep)] font-medium'
                                  : 'bg-[var(--surface-subtle)] text-[var(--muted)]'
                              }`}
                            >
                              {item.status === 'saved' ? '成功省下' : '已理智购入'}
                            </span>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </main>

      {/* Mobile Fixed Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[var(--line)] bg-[var(--surface)]/95 backdrop-blur pb-safe">
        <div className="grid grid-cols-5 h-14">
          {NAV_ITEMS.slice(0, 4).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] ${
                  active ? 'text-[var(--accent)] font-semibold' : 'text-[var(--muted)]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] ${
              tab === 'growth' || tab === 'experience' || tab === 'cooling'
                ? 'text-[var(--accent)] font-semibold'
                : 'text-[var(--muted)]'
            }`}
          >
            <Menu className="w-4 h-4" />
            <span>更多</span>
          </button>
        </div>
      </nav>

      {/* Mobile More Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-40 bg-black/40 flex items-end" onClick={() => setMobileMenuOpen(false)}>
          <div
            className="w-full rounded-t-2xl border-t border-[var(--line)] bg-[var(--surface-strong)] p-5 pb-safe space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-[var(--line)]">
              <span className="text-sm font-semibold text-[var(--ink)]">更多模块与设置</span>
              <button type="button" onClick={() => setMobileMenuOpen(false)} className="p-1 text-[var(--muted)]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setTab('experience');
                  setMobileMenuOpen(false);
                }}
                className="flex items-center gap-2 p-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] text-xs font-medium text-[var(--ink)]"
              >
                <Sunrise className="w-4 h-4 text-[var(--accent)]" />
                人生体验
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('growth');
                  setMobileMenuOpen(false);
                }}
                className="flex items-center gap-2 p-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] text-xs font-medium text-[var(--ink)]"
              >
                <BookOpen className="w-4 h-4 text-[var(--accent)]" />
                自我提升
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('cooling');
                  setMobileMenuOpen(false);
                }}
                className="flex items-center gap-2 p-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] text-xs font-medium text-[var(--ink)]"
              >
                <Hourglass className="w-4 h-4 text-[var(--accent)]" />
                冷静箱
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setSyncModalOpen(true);
                }}
                className="flex items-center gap-2 p-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] text-xs font-medium text-[var(--ink)]"
              >
                <Layers className="w-4 h-4 text-[var(--accent)]" />
                多端同步与 Obsidian
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <WeeklyUpdateModal open={weeklyOpen} onClose={() => setWeeklyOpen(false)} liubai={liubai} onSave={updateLiubai} />
      <PaydayCalibrationModal open={paydayOpen} onClose={() => setPaydayOpen(false)} liubai={liubai} onSave={updateLiubai} />
      <AddLongTermModal open={addLongTermOpen} onClose={() => setAddLongTermOpen(false)} onSave={updateLiubai} />
      <RetireLongTermModal item={retireTarget} onClose={() => setRetireTarget(null)} onSave={updateLiubai} />
      <AddEmotionModal open={addEmotionOpen} onClose={() => setAddEmotionOpen(false)} onSave={updateLiubai} />
      <AddGrowthModal open={addGrowthOpen} onClose={() => setAddGrowthOpen(false)} onSave={updateLiubai} />
      <AddExperienceModal
        open={addExperienceOpen}
        onClose={() => setAddExperienceOpen(false)}
        defaultStatus={experienceModalMode}
        onSave={updateLiubai}
      />
      <AddCoolingModal open={addCoolingOpen} onClose={() => setAddCoolingOpen(false)} onSave={updateLiubai} />
      <AddOtherInvestmentModal open={addOtherInvOpen} onClose={() => setAddOtherInvOpen(false)} onSave={updateLiubai} />
      <EditEtfPlanModal open={editEtfPlanOpen} onClose={() => setEditEtfPlanOpen(false)} liubai={liubai} onSave={updateLiubai} />
      <LiubaiSyncModal open={syncModalOpen} onClose={() => setSyncModalOpen(false)} />

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div className="fixed bottom-16 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 flex flex-col gap-2 pointer-events-none">
          {toasts.map((t) => (
            <div
              key={t.id}
              className="px-4 py-2 rounded-xl bg-[var(--ink)] text-[var(--canvas)] text-xs font-medium shadow-lg whitespace-nowrap"
            >
              {t.message}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const LiubaiApp: React.FC = () => (
  <ErrorBoundary>
    <LiubaiProvider>
      <LiubaiWorkspace />
    </LiubaiProvider>
  </ErrorBoundary>
);

export default LiubaiApp;
