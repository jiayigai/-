import React, { useMemo, useRef, useState } from 'react';
import {
  Award,
  BarChart3,
  BellRing,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Flame,
  Gift,
  History,
  ListChecks,
  Minus,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Trophy,
  Undo2,
  Upload,
} from 'lucide-react';
import { useWorkbench } from '../context/WorkbenchContext';
import type {
  AchievementMetric,
  DurationTier,
  OversleepTier,
  ScoreMode,
  ScoreReward,
  ScoreWeights,
} from '../types/workbench';
import {
  addDays,
  calcAchievementProgress,
  calcDayScore,
  calcScoreGlobalStats,
  calcTodoBonusFromRecord,
  DEFAULT_SCORE_WEIGHTS,
  downloadFile,
  emptyScoreRecord,
  evalFreqHygiene,
  evalSobrietyScore,
  evalTodoBonusForDate,
  formatDate,
  FREQ_HYGIENE_RULES,
  getDailyScoreCommentary,
  parseBackupJsonText,
  scoreReqPts,
  today,
  uid,
  weekday,
} from '../utils/defaults';
import { ModalShell } from '../components/Modals';
import { ScoreTrendChart } from '../components/ScoreTrendChart';

type ScoreTab = 'daily' | 'achievements' | 'store' | 'stats' | 'ledger';
type DailySectionKey = 'routine' | 'growth' | 'mind' | 'penalty' | 'all';

const MODE_OPTIONS: Array<{ key: ScoreMode; label: string; hint: string }> = [
  { key: 'normal', label: '工作日', hint: '周一至周五常规作息与全项考核' },
  { key: 'sunday', label: '周末双休', hint: '周六/周日双休 · 自动豁免赖床扣分' },
];

const TIER_NAMES: Record<number, string> = {
  1: 'T1 · 日常小确幸（≤ ¥100）',
  2: 'T2 · 进阶体验（¥101 – ¥300）',
  3: 'T3 · 品质升级（¥301 – ¥700）',
  4: 'T4 · 梦想装备（¥701 – ¥2000）',
  5: 'T5 · 里程碑终极奖（累计达标解锁，不扣可用积分）',
};

const DURATION_TIER_LABELS: Array<{ key: DurationTier; label: string }> = [
  { key: 'none', label: '未超标' },
  { key: 'm30', label: '30分钟' },
  { key: 'h1', label: '1小时' },
  { key: 'h2', label: '2小时+' },
];

const OVERSLEEP_TIER_LABELS: Array<{ key: OversleepTier; label: string }> = [
  { key: 'none', label: '按时起' },
  { key: 'm15', label: '15分钟' },
  { key: 'm30', label: '30分钟' },
  { key: 'h1', label: '1小时+' },
];

const METRIC_OPTIONS: Array<{ value: AchievementMetric; label: string; defaultUnit: string }> = [
  { value: 'custom', label: '自定义手动推进', defaultUnit: '次' },
  { value: 'clean_streak', label: '戒色连续清零天数（自动）', defaultUnit: '天' },
  { value: 'early_sleep_days', label: '早睡早起累计天数（自动）', defaultUnit: '天' },
  { value: 'qualified_streak', label: '连续日净分≥10天数（自动）', defaultUnit: '天' },
  { value: 'read_pages', label: '累计深度阅读页数（自动）', defaultUnit: '页' },
  { value: 'gym_sessions', label: '累计体能训练次数（自动）', defaultUnit: '次' },
  { value: 'meditate_count', label: '累计静心冥想次数（自动）', defaultUnit: '次' },
];

const BLIND_BOX_TIERS = [
  {
    id: 'small' as const,
    label: '小确幸盲盒',
    costPrice: 35,
    primaryTier: 1,
    upgradeTier: 2,
    upgradeChance: 0.15,
    poolDesc: '主抽 T1 轻享奖品（15% 概率升档 T2）',
    accentVar: 'var(--accent-secondary)',
  },
  {
    id: 'medium' as const,
    label: '进阶体验盲盒',
    costPrice: 140,
    primaryTier: 2,
    upgradeTier: 3,
    upgradeChance: 0.15,
    poolDesc: '主抽 T2 进阶体验（15% 概率升档 T3）',
    accentVar: 'var(--accent)',
  },
  {
    id: 'large' as const,
    label: '品质精选盲盒',
    costPrice: 360,
    primaryTier: 3,
    upgradeTier: 4,
    upgradeChance: 0.12,
    poolDesc: '主抽 T3 品质升级（12% 概率升档 T4）',
    accentVar: 'var(--accent-sand)',
  },
];

type BlindBoxTierDef = (typeof BLIND_BOX_TIERS)[number];

const ROUTINE_CHECKBOXES: Array<{
  group: string;
  items: Array<{ field: keyof ReturnType<typeof emptyScoreRecord>['routine']; label: string; wKey: keyof ScoreWeights }>;
}> = [
  {
    group: '晨间启动',
    items: [
      { field: 'wakeNoPhone', label: '醒来 30 分钟不刷手机', wKey: 'wakeNoPhone' },
      { field: 'amWash', label: '早间洗漱护肤', wKey: 'amWash' },
      { field: 'dailyPlan', label: '制定每日计划', wKey: 'dailyPlan' },
    ],
  },
  {
    group: '日间秩序与脱机自律',
    items: [
      { field: 'water', label: '足量饮水', wKey: 'water' },
      { field: 'nap', label: '午间有效小憩', wKey: 'nap' },
      { field: 'walkNoPhone', label: '走路不看手机', wKey: 'walkNoPhone' },
      { field: 'eatNoPhone', label: '吃饭不看手机', wKey: 'eatNoPhone' },
      { field: 'toiletNoPhone', label: '如厕不带手机', wKey: 'toiletNoPhone' },
      { field: 'noLyingPhone', label: '不要躺着玩手机', wKey: 'noLyingPhone' },
      { field: 'posture', label: '体态与肩颈自检', wKey: 'posture' },
      { field: 'cleanDiet', label: '三餐干净饮食', wKey: 'cleanDiet' },
    ],
  },
  {
    group: '晚间收尾与入睡',
    items: [
      { field: 'changePajamas', label: '晚上换睡衣', wKey: 'changePajamas' },
      { field: 'pmWash', label: '晚间洗漱护肤', wKey: 'pmWash' },
      { field: 'tidy', label: '桌面与物品归位', wKey: 'tidy' },
      { field: 'stretch', label: '睡前拉伸放松', wKey: 'stretch' },
      { field: 'prepTomorrow', label: '准备明日衣物与事项', wKey: 'prepTomorrow' },
      { field: 'sleepNoPhone', label: '睡前 30 分钟不刷手机', wKey: 'sleepNoPhone' },
      { field: 'sleepOnTime', label: '按时上床入睡', wKey: 'sleepOnTime' },
      { field: 'dailySummary', label: '完成今日复盘记录', wKey: 'dailySummary' },
    ],
  },
];

const StepperRow: React.FC<{
  label: string;
  sub?: string;
  value: number;
  unit?: string;
  ptsHint?: string;
  disabled?: boolean;
  danger?: boolean;
  onChange: (next: number) => void;
}> = ({ label, sub, value, unit = '次', ptsHint, disabled, danger, onChange }) => (
  <div
    className={`flex items-center justify-between gap-2.5 rounded-lg border px-3 py-2 ${
      disabled
        ? 'border-[var(--line)] bg-[var(--surface)] opacity-55'
        : 'border-[var(--line)] bg-[var(--surface)]'
    }`}
  >
    <div className="min-w-0">
      <div className="flex items-center gap-2">
        <span className="text-xs font-medium text-[var(--ink)]">{label}</span>
        {ptsHint && (
          <span
            className={`font-mono-num text-[11px] ${
              danger ? 'text-[var(--danger)]' : 'text-[var(--accent-secondary)]'
            }`}
          >
            {ptsHint}
          </span>
        )}
      </div>
      {sub && <p className="text-[11px] text-[var(--muted)] mt-0.5">{sub}</p>}
    </div>

    <div className="flex items-center gap-1.5 shrink-0">
      <button
        type="button"
        disabled={disabled || value <= 0}
        onClick={() => onChange(Math.max(0, value - 1))}
        aria-label={`减少${label}`}
        className="w-8 h-8 rounded-md border border-[var(--line)] bg-[var(--surface-strong)] flex items-center justify-center text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] disabled:opacity-40"
      >
        <Minus className="w-3.5 h-3.5" />
      </button>
      <span className="font-mono-num text-xs font-semibold text-[var(--ink)] min-w-[36px] text-center">
        {value}
        {unit}
      </span>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange(value + 1)}
        aria-label={`增加${label}`}
        className="w-8 h-8 rounded-md border border-[var(--line)] bg-[var(--surface-strong)] flex items-center justify-center text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] disabled:opacity-40"
      >
        <Plus className="w-3.5 h-3.5" />
      </button>
    </div>
  </div>
);

export const ScoreView: React.FC = () => {
  const {
    state,
    user,
    syncStatus,
    pendingSyncCount,
    syncNow,
    mutateScoreRecord,
    syncTodoBonusForDate,
    updateScoreConfig,
    importHabitScoreJson,
    claimAchievement,
    addCustomAchievement,
    stepCustomAchievement,
    deleteAchievement,
    mergeDefaultRewards,
    triggerPet,
    toast,
  } = useWorkbench();
  const hs = state.habitScore;

  const [tab, setTab] = useState<ScoreTab>('daily');
  const [dailySection, setDailySection] = useState<DailySectionKey>('routine');
  const [dateStr, setDateStr] = useState(today());

  // Modals
  const [showRulesModal, setShowRulesModal] = useState(false);
  const [showAddRewardModal, setShowAddRewardModal] = useState(false);
  const [showAddAchModal, setShowAddAchModal] = useState(false);
  const [redeemTarget, setRedeemTarget] = useState<ScoreReward | null>(null);
  const [redeemNote, setRedeemNote] = useState('');
  const [blindBoxState, setBlindBoxState] = useState<{
    tier: BlindBoxTierDef;
    phase: 'shaking' | 'burst' | 'revealed';
    wonReward: ScoreReward;
    upgraded: boolean;
    costPts: number;
  } | null>(null);
  const blindBoxTimersRef = useRef<number[]>([]);

  // Rate inline draft
  const [rateDraft, setRateDraft] = useState(String(hs.rate));

  // New reward form
  const [rwName, setRwName] = useState('');
  const [rwPrice, setRwPrice] = useState('50');
  const [rwIcon, setRwIcon] = useState('🎁');
  const [rwMilestone, setRwMilestone] = useState(false);

  // New achievement form
  const [achIcon, setAchIcon] = useState('🎯');
  const [achTitle, setAchTitle] = useState('');
  const [achDesc, setAchDesc] = useState('');
  const [achMetric, setAchMetric] = useState<AchievementMetric>('custom');
  const [achTarget, setAchTarget] = useState('30');
  const [achUnit, setAchUnit] = useState('次');
  const [achRewardPts, setAchRewardPts] = useState('30');

  // Rules editor draft
  const [rulesDraft, setRulesDraft] = useState({
    routineCap: hs.rules.routineCap,
    penaltyCap: hs.rules.penaltyCap,
    weights: { ...hs.rules.weights },
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const curRec = useMemo(
    () => hs.records[dateStr] || emptyScoreRecord(dateStr, hs.rules),
    [hs.records, dateStr, hs.rules],
  );

  const activeWeights = useMemo(
    () => ({ ...DEFAULT_SCORE_WEIGHTS, ...(curRec.appliedWeights || hs.rules.weights) }),
    [curRec.appliedWeights, hs.rules.weights],
  );

  const snap = useMemo(
    () => calcDayScore(curRec, activeWeights, hs.rules, dateStr, hs.records),
    [curRec, activeWeights, hs.rules, dateStr, hs.records],
  );

  const commentary = useMemo(() => getDailyScoreCommentary(snap, curRec), [snap, curRec]);

  const freqEval = useMemo(
    () => evalFreqHygiene(dateStr, curRec, hs.records, activeWeights),
    [dateStr, curRec, hs.records, activeWeights],
  );

  const liveTodoEval = useMemo(
    () => evalTodoBonusForDate(dateStr, state.tasks, activeWeights),
    [dateStr, state.tasks, activeWeights],
  );

  const recordedTodoBonus = useMemo(
    () => calcTodoBonusFromRecord(curRec.bonus, activeWeights),
    [curRec.bonus, activeWeights],
  );

  const todoBonusOutOfSync = useMemo(() => {
    const bn = curRec.bonus;
    return (
      (Number(bn?.todoDoneCount) || 0) !== liveTodoEval.doneCount ||
      Boolean(bn?.todoAllDone) !== liveTodoEval.isAllDone ||
      (Number(bn?.todoOverdue3Count) || 0) !== liveTodoEval.overdue3Count ||
      (Number(bn?.todoOverdue7Count) || 0) !== liveTodoEval.overdue7Count
    );
  }, [curRec.bonus, liveTodoEval]);

  const globalStats = useMemo(() => calcScoreGlobalStats(hs, dateStr), [hs, dateStr]);

  const achievementsWithProgress = useMemo(() => {
    return (hs.achievements || [])
      .map((ach) => ({ ach, prog: calcAchievementProgress(ach, hs) }))
      .sort((a, b) => {
        const rank = (x: typeof a) => (x.prog.unlocked && !x.prog.claimed ? 0 : !x.prog.claimed ? 1 : 2);
        return rank(a) - rank(b) || b.prog.pct - a.prog.pct;
      });
  }, [hs]);

  const claimableCount = useMemo(
    () => achievementsWithProgress.filter((x) => x.prog.unlocked && !x.prog.claimed).length,
    [achievementsWithProgress],
  );

  const isWeekend = curRec.mode === 'sunday';
  const sobriety = useMemo(
    () => evalSobrietyScore(dateStr, curRec, hs.records, activeWeights),
    [dateStr, curRec, hs.records, activeWeights],
  );

  const pagesPerPt = Math.max(
    1,
    curRec.growth.readHardcore ? activeWeights.readPagesHardcore : activeWeights.readPagesNormal,
  );
  const readPts = Math.floor((curRec.growth.readPages || 0) / pagesPerPt);

  const showSection = (key: Exclude<DailySectionKey, 'all'>) => dailySection === 'all' || dailySection === key;

  const openRulesEditor = () => {
    setRulesDraft({
      routineCap: hs.rules.routineCap,
      penaltyCap: hs.rules.penaltyCap,
      weights: { ...DEFAULT_SCORE_WEIGHTS, ...hs.rules.weights },
    });
    setShowRulesModal(true);
  };

  const handleSaveRules = (e: React.FormEvent) => {
    e.preventDefault();
    updateScoreConfig((prev) => ({
      ...prev,
      rules: {
        version: (prev.rules.version || 2) + 1,
        updatedAt: new Date().toISOString(),
        routineCap: Math.max(5, Math.min(50, Number(rulesDraft.routineCap) || 15)),
        penaltyCap: Math.max(4, Math.min(50, Number(rulesDraft.penaltyCap) || 10)),
        weights: { ...DEFAULT_SCORE_WEIGHTS, ...rulesDraft.weights },
      },
    }));
    setShowRulesModal(false);
    toast('新定价规则已生效（历史已打分快照保持冻结不变）');
  };

  const handleSaveRate = () => {
    const val = Math.max(0.1, Math.min(100, Number(rateDraft) || 1));
    setRateDraft(String(val));
    updateScoreConfig((prev) => ({ ...prev, rate: val }));
    toast(`积分汇率已更新：1 积分 = ¥${val}`);
  };

  const handleAddReward = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = rwName.trim();
    const price = Math.max(1, Number(rwPrice) || 10);
    if (!trimmed) return;
    const tier = rwMilestone ? 5 : price > 2000 ? 5 : price > 700 ? 4 : price > 300 ? 3 : price > 100 ? 2 : 1;
    const reward: ScoreReward = {
      id: `rw_${uid()}`,
      name: trimmed,
      price,
      tier,
      milestone: rwMilestone,
      icon: rwIcon.trim() || '🎁',
    };
    updateScoreConfig((prev) => ({ ...prev, rewards: [reward, ...prev.rewards] }));
    setRwName('');
    setRwPrice('50');
    setRwIcon('🎁');
    setRwMilestone(false);
    setShowAddRewardModal(false);
    toast(`已添加奖励「${trimmed}」`);
  };

  const handleAddAchievement = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = achTitle.trim();
    if (!trimmed) return;
    addCustomAchievement({
      title: trimmed,
      desc: achDesc.trim() || `目标达成 ${achTarget} ${achUnit}`,
      metric: achMetric,
      target: Math.max(1, Number(achTarget) || 7),
      unit: achUnit.trim() || '次',
      rewardPoints: Math.max(1, Number(achRewardPts) || 15),
      icon: achIcon.trim() || '🎯',
    });
    setAchTitle('');
    setAchDesc('');
    setAchMetric('custom');
    setAchTarget('30');
    setAchUnit('次');
    setAchRewardPts('30');
    setShowAddAchModal(false);
  };

  const handleDeleteReward = (id: string) => {
    updateScoreConfig((prev) => ({ ...prev, rewards: prev.rewards.filter((r) => r.id !== id) }));
    toast('奖励项已移除');
  };

  const handleConfirmRedeem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!redeemTarget) return;
    const pts = scoreReqPts(redeemTarget.price, hs.rate);
    const isMs = Boolean(redeemTarget.milestone);
    const pool = isMs ? globalStats.historicalNet : globalStats.availablePts;
    if (pool < pts) {
      toast(isMs ? '历史累计积分尚未达到解锁门槛' : '可用积分不足，继续积累后再兑换吧');
      return;
    }
    const entry = {
      id: `rd_${uid()}`,
      date: today(),
      rewardId: redeemTarget.id,
      name: redeemTarget.name,
      price: redeemTarget.price,
      points: pts,
      isMilestone: isMs,
      rateSnapshot: hs.rate,
      note: redeemNote.trim(),
    };
    updateScoreConfig((prev) => ({
      ...prev,
      redemptions: [entry, ...(prev.redemptions || [])],
    }));
    setRedeemTarget(null);
    setRedeemNote('');
    triggerPet('celebrate', `成功兑换「${entry.name}」！好好犒劳一下自己吧！`);
    toast(isMs ? `里程碑奖励「${entry.name}」已解锁记录！` : `已兑换「${entry.name}」，扣除 ${pts} 积分`);
  };

  const clearBlindBoxTimers = () => {
    blindBoxTimersRef.current.forEach((id) => window.clearTimeout(id));
    blindBoxTimersRef.current = [];
  };

  const handleOpenBlindBox = (tierDef: BlindBoxTierDef) => {
    const costPts = scoreReqPts(tierDef.costPrice, hs.rate);
    if (globalStats.availablePts < costPts) {
      toast(`可用积分不足，开启「${tierDef.label}」需 ${costPts} 积分`);
      return;
    }
    const nonMs = hs.rewards.filter((r) => !r.milestone);
    const primaryPool = nonMs.filter((r) => r.tier === tierDef.primaryTier);
    const upgradePool = nonMs.filter((r) => r.tier === tierDef.upgradeTier);
    const rollUpgrade = upgradePool.length > 0 && Math.random() < tierDef.upgradeChance;
    const activePool = rollUpgrade
      ? upgradePool
      : primaryPool.length > 0
        ? primaryPool
        : nonMs;

    if (activePool.length === 0) {
      toast('当前奖池为空，请先补全或添加奖励');
      return;
    }

    const wonReward = activePool[Math.floor(Math.random() * activePool.length)];
    const entry = {
      id: `rd_${uid()}`,
      date: today(),
      rewardId: wonReward.id,
      name: `[盲盒·${tierDef.label}] ${wonReward.name}`,
      price: wonReward.price,
      points: costPts,
      isMilestone: false,
      rateSnapshot: hs.rate,
      note: rollUpgrade ? '分档盲盒惊喜升档开出' : '分档盲盒随机开出',
    };
    updateScoreConfig((prev) => ({
      ...prev,
      redemptions: [entry, ...(prev.redemptions || [])],
    }));

    clearBlindBoxTimers();
    const reduceMotion =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reduceMotion) {
      setBlindBoxState({ tier: tierDef, phase: 'revealed', wonReward, upgraded: rollUpgrade, costPts });
      triggerPet(
        'celebrate',
        rollUpgrade
          ? `欧皇降临！盲盒升档开出「${wonReward.name}」！`
          : `盲盒开出「${wonReward.name}」！好好享受这份惊喜吧！`,
      );
      return;
    }

    setBlindBoxState({ tier: tierDef, phase: 'shaking', wonReward, upgraded: rollUpgrade, costPts });
    const t1 = window.setTimeout(() => {
      setBlindBoxState((prev) => (prev ? { ...prev, phase: 'burst' } : null));
    }, 1050);
    const t2 = window.setTimeout(() => {
      setBlindBoxState((prev) => (prev ? { ...prev, phase: 'revealed' } : null));
      triggerPet(
        'celebrate',
        rollUpgrade
          ? `欧皇降临！盲盒升档开出「${wonReward.name}」！`
          : `盲盒开出「${wonReward.name}」！好好享受这份惊喜吧！`,
      );
    }, 1550);
    blindBoxTimersRef.current = [t1, t2];
  };

  const handleUndoRedemption = (id: string) => {
    updateScoreConfig((prev) => ({
      ...prev,
      redemptions: prev.redemptions.filter((x) => x.id !== id),
    }));
    toast('已撤销该笔兑换，积分已退回');
  };

  const handleExportScore = () => {
    downloadFile(JSON.stringify(hs, null, 2), `shiguang-habit-score-${today()}.json`);
    toast('习惯打分数据已导出');
  };

  const handleImportScore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = parseBackupJsonText(await file.text()) as any;
      importHabitScoreJson(parsed?.habitScore || parsed);
    } catch {
      toast('导入失败：请选择有效的习惯打分 JSON 文件');
    }
  };

  const groupedRewards = useMemo(() => {
    const tiers = [1, 2, 3, 4, 5];
    return tiers.map((tier) => ({
      tier,
      label: TIER_NAMES[tier],
      items: hs.rewards
        .filter((r) => (r.milestone ? 5 : r.tier) === tier)
        .sort((a, b) => a.price - b.price),
    }));
  }, [hs.rewards]);

  const catTotals = globalStats.catTotals;
  const maxCat = Math.max(1, catTotals.routine, catTotals.growth, catTotals.mind, catTotals.bonus, catTotals.penalty);

  return (
    <div className="space-y-4">
      {/* Compact Header */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">Habit Score v2.2</p>
          <h1 className="font-serif-display text-2xl font-bold text-[var(--ink)] mt-0.5">
            习惯打分与成就系统
          </h1>
          <p className="text-xs text-[var(--muted)] mt-0.5 tabular-nums">
            规则 v{hs.rules.version} · 1 积分 = ¥{hs.rate} · 每次改动自动防抖同步
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {user && (
            <button
              type="button"
              onClick={() => void syncNow()}
              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent)]/10 text-xs font-medium text-[var(--accent-deep)] hover:bg-[var(--accent)]/20 inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
              <span>{pendingSyncCount > 0 ? `立即同步 (${pendingSyncCount})` : '立即同步'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={openRulesEditor}
            className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5"
          >
            <Sliders className="w-3.5 h-3.5" /> 定价
          </button>
          <button
            type="button"
            onClick={handleExportScore}
            className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> 导出
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" /> 导入
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json,text/plain,*/*"
            onChange={(e) => void handleImportScore(e)}
            className="hidden"
          />
        </div>
      </header>

      {/* 4 Compact KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-3.5">
          <p className="text-[11px] text-[var(--muted)]">{dateStr === today() ? '今日净得分' : `${dateStr.slice(5)} 净得分`}</p>
          <p
            className={`font-mono-num text-2xl font-semibold mt-1 ${
              snap.net < 0 ? 'text-[var(--danger)]' : 'text-[var(--ink)]'
            }`}
          >
            {snap.net > 0 ? `+${snap.net}` : snap.net}
          </p>
          <p className="text-[11px] text-[var(--soft-ink)] mt-1 tabular-nums">
            作息 {snap.routine} · 成长 {snap.growth} · 心理 {snap.mind} · 加分 {snap.bonus} · 扣 -{snap.penalty}
          </p>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-3.5">
          <p className="text-[11px] text-[var(--muted)]">当前可用积分</p>
          <p className="font-mono-num text-2xl font-semibold text-[var(--accent-deep)] mt-1">
            {globalStats.availablePts}
          </p>
          <p className="text-[11px] text-[var(--soft-ink)] mt-1 tabular-nums">
            折合 ¥{Math.round(globalStats.availablePts * hs.rate)} · 已兑 {globalStats.redeemedPts}
          </p>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-3.5">
          <p className="text-[11px] text-[var(--muted)]">历史累计积分（含成就）</p>
          <p className="font-mono-num text-2xl font-semibold text-[var(--accent-secondary)] mt-1">
            {globalStats.historicalNet}
          </p>
          <p className="text-[11px] text-[var(--soft-ink)] mt-1 tabular-nums">
            记录 {globalStats.recordCount} 天 · 成就 +{globalStats.achievementPts}
          </p>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-3.5">
          <p className="text-[11px] text-[var(--muted)]">红线清零连胜</p>
          <p className="font-mono-num text-2xl font-semibold text-[var(--ink)] mt-1">
            {globalStats.cleanStreak} 天
          </p>
          <p className="text-[11px] text-[var(--soft-ink)] mt-1 tabular-nums">
            本周健身 {globalStats.weekGym} 次 · 艺术 {globalStats.weekArt} 次
          </p>
        </div>
      </section>

      {/* 5 Top Subtabs */}
      <nav className="flex flex-wrap items-center gap-1.5 border-b border-[var(--line)] pb-2.5">
        {(
          [
            ['daily', '每日打分', Award],
            ['achievements', '成就任务', Trophy],
            ['store', '奖励商店', Gift],
            ['stats', '趋势与占比', BarChart3],
            ['ledger', '兑换流水', History],
          ] as Array<[ScoreTab, string, React.ElementType]>
        ).map(([key, label, Icon]) => {
          const active = tab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                active
                  ? 'bg-[var(--ink)] text-[var(--surface-strong)]'
                  : 'text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
              {key === 'achievements' && claimableCount > 0 && (
                <span className="font-mono-num text-[10px] px-1.5 py-0.5 rounded bg-[var(--accent)] text-white">
                  可领 {claimableCount}
                </span>
              )}
              {key === 'ledger' && hs.redemptions.length > 0 && (
                <span className="font-mono-num opacity-75">({hs.redemptions.length})</span>
              )}
            </button>
          );
        })}
      </nav>

      {/* TAB 1: DAILY SCORING */}
      {tab === 'daily' && (
        <div className="space-y-3.5">
          {/* Date switcher & Mode selector */}
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-3 space-y-2.5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setDateStr(addDays(dateStr, -1))}
                  aria-label="前一天"
                  className="min-h-[34px] min-w-[34px] rounded-lg border border-[var(--line)] bg-[var(--surface)] flex items-center justify-center text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <input
                  type="date"
                  value={dateStr}
                  onChange={(e) => e.target.value && setDateStr(e.target.value)}
                  className="min-h-[34px] rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-xs font-mono-num text-[var(--ink)]"
                />
                <button
                  type="button"
                  onClick={() => setDateStr(addDays(dateStr, 1))}
                  aria-label="后一天"
                  className="min-h-[34px] min-w-[34px] rounded-lg border border-[var(--line)] bg-[var(--surface)] flex items-center justify-center text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <span className="text-xs text-[var(--soft-ink)] ml-1">
                  {formatDate(dateStr)} · {weekday(dateStr)}
                </span>
                {dateStr !== today() && (
                  <button
                    type="button"
                    onClick={() => setDateStr(today())}
                    className="px-2 py-1 rounded-md text-xs text-[var(--accent-deep)] hover:bg-[var(--surface-subtle)]"
                  >
                    回今天
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {MODE_OPTIONS.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() =>
                      mutateScoreRecord(dateStr, (rec) => {
                        rec.mode = m.key;
                      })
                    }
                    className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                      curRec.mode === m.key
                        ? 'bg-[var(--accent)] text-white'
                        : 'border border-[var(--line)] bg-[var(--surface)] text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Live daily commentary + Todo auto-bonus strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--line)] text-xs text-[var(--soft-ink)]">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                <span className="truncate">{commentary}</span>
              </div>
              <button
                type="button"
                onClick={() => setDailySection('mind')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-[11px] text-[var(--soft-ink)] hover:border-[var(--accent-secondary)] hover:text-[var(--ink)] transition-colors shrink-0 tabular-nums"
              >
                <ListChecks className="w-3.5 h-3.5 text-[var(--accent-secondary)] shrink-0" />
                <span>
                  待办自动加分：完成 {liveTodoEval.doneCount} 件
                  {liveTodoEval.dueTotal > 0 ? ` · 完成率 ${liveTodoEval.completionRate}%` : ''}
                  {liveTodoEval.overdueTasks.length > 0 ? ` · 斩拖延 ${liveTodoEval.overdueTasks.length} 件` : ''}
                </span>
                <span className="font-mono-num font-semibold text-[var(--accent-secondary)]">
                  +{recordedTodoBonus.totalPts}
                </span>
              </button>
            </div>
          </div>

          {/* Sticky Mobile-Friendly Segmented Module Switcher */}
          <div className="sticky top-[52px] lg:top-2 z-20 rounded-xl border border-[var(--line)] bg-[var(--surface-strong)]/95 backdrop-blur-sm p-1.5 shadow-sm">
            <div className="grid grid-cols-4 lg:grid-cols-5 gap-1">
              {(
                [
                  ['routine', '作息', `+${snap.routine}`],
                  ['growth', '成长', `+${snap.growth}`],
                  ['mind', '心理与加分', `+${snap.mind + snap.bonus}`],
                  ['penalty', '扣分', `-${snap.penalty}`],
                ] as Array<[DailySectionKey, string, string]>
              ).map(([key, label, scoreTxt]) => {
                const active = dailySection === key;
                const isPen = key === 'penalty';
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setDailySection(key)}
                    className={`min-h-[40px] px-2 py-1.5 rounded-lg text-xs font-medium flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition-colors ${
                      active
                        ? isPen
                          ? 'bg-[var(--danger)] text-white'
                          : 'bg-[var(--ink)] text-[var(--surface-strong)]'
                        : 'text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    <span>{label}</span>
                    <span
                      className={`font-mono-num text-[11px] ${
                        active ? 'opacity-90' : isPen ? 'text-[var(--danger)]' : 'text-[var(--accent-secondary)]'
                      }`}
                    >
                      {scoreTxt}
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setDailySection('all')}
                className={`hidden lg:flex min-h-[40px] px-2 py-1.5 rounded-lg text-xs font-medium items-center justify-center transition-colors ${
                  dailySection === 'all'
                    ? 'bg-[var(--ink)] text-[var(--surface-strong)]'
                    : 'text-[var(--muted)] hover:bg-[var(--surface-subtle)]'
                }`}
              >
                全览展开
              </button>
            </div>
          </div>

          {/* Mode exemption, Penalty cap & Auto Habit Reminder banners */}
          {(curRec.mode !== 'normal' ||
            snap.capped ||
            FREQ_HYGIENE_RULES.some((r) => freqEval.details[r.field]?.needsReminder && !freqEval.details[r.field]?.doneToday)) && (
            <div className="space-y-1.5">
              {curRec.mode !== 'normal' && (
                <div className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2 text-xs text-[var(--soft-ink)]">
                  当前「{MODE_OPTIONS.find((x) => x.key === curRec.mode)?.label}」：
                  {MODE_OPTIONS.find((x) => x.key === curRec.mode)?.hint}
                </div>
              )}
              {snap.capped && (
                <div className="rounded-lg border border-[var(--danger)]/35 bg-[var(--danger)]/8 px-3.5 py-2 text-xs text-[var(--danger)]">
                  防崩盘封顶生效：今日原始扣分 -{snap.rawPenalty}，已封顶为 -{snap.penalty} 分。
                </div>
              )}
              {(() => {
                const dueItems = FREQ_HYGIENE_RULES.map((rule) => ({ rule, info: freqEval.details[rule.field] })).filter(
                  ({ info }) => info && info.needsReminder && !info.doneToday,
                );
                if (dueItems.length === 0) return null;
                return (
                  <div className="rounded-lg border border-[var(--accent)]/45 bg-[var(--accent)]/8 px-3.5 py-2.5 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-deep)]">
                      <BellRing className="w-3.5 h-3.5 shrink-0" />
                      <span>习惯自动提醒（{dueItems.length} 项临近或超过扣分周期）</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {dueItems.map(({ rule, info }) => (
                        <button
                          key={rule.field}
                          type="button"
                          onClick={() =>
                            mutateScoreRecord(dateStr, (rec) => {
                              rec.routine[rule.field] = true;
                            })
                          }
                          className="min-h-[30px] px-2.5 py-1 rounded-md border border-[var(--accent)]/50 bg-[var(--surface-strong)] text-[11px] font-medium text-[var(--ink)] hover:border-[var(--accent)] inline-flex items-center gap-1.5"
                        >
                          <Check className="w-3 h-3 text-[var(--accent-secondary)]" />
                          <span>
                            {rule.label}（{info.gap !== null && info.gap > rule.penaltyAfterDays ? `已超${info.gap}天` : '明日扣分'}）
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* Section 1: Routine & Dynamic Frequency Hygiene */}
          {showSection('routine') && (
            <section className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-4 space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-2.5">
                <div>
                  <h2 className="font-serif-display text-base font-bold text-[var(--ink)]">日常作息与秩序</h2>
                  <p className="text-[11px] text-[var(--muted)] mt-0.5">每日封顶 +{hs.rules.routineCap} 分，保底节律不内耗</p>
                </div>
                <span className="font-mono-num text-sm font-semibold text-[var(--accent-secondary)]">
                  +{snap.routine} / {hs.rules.routineCap}
                </span>
              </div>

              <div className="space-y-3.5">
                {ROUTINE_CHECKBOXES.map((grp) => (
                  <div key={grp.group}>
                    <h3 className="text-[11px] font-semibold text-[var(--muted)] mb-1.5">{grp.group}</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                      {grp.items.map((item) => {
                        const checked = Boolean(curRec.routine[item.field]);
                        const pts = activeWeights[item.wKey];
                        return (
                          <button
                            key={item.field}
                            type="button"
                            onClick={() =>
                              mutateScoreRecord(dateStr, (rec) => {
                                (rec.routine as unknown as Record<string, boolean>)[item.field] = !checked;
                              })
                            }
                            className={`min-h-[42px] px-3 py-1.5 rounded-lg border flex items-center justify-between gap-2 text-left transition-colors ${
                              checked
                                ? 'border-[var(--accent-secondary)] bg-[var(--accent-secondary)]/10 text-[var(--ink)]'
                                : 'border-[var(--line)] bg-[var(--surface)] text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <span
                                className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-transform ${
                                  checked
                                    ? 'bg-[var(--accent-secondary)] border-[var(--accent-secondary)] text-white animate-check-pop'
                                    : 'border-[var(--line-strong)] bg-[var(--surface-strong)]'
                                }`}
                              >
                                {checked && <Check className="w-2.5 h-2.5" />}
                              </span>
                              <span className="text-xs truncate">{item.label}</span>
                            </span>
                            <span className="font-mono-num text-[11px] text-[var(--accent-secondary)] shrink-0">
                              +{pts}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

                {/* Micro-break stepper */}
                <StepperRow
                  label="高质碎片微休次数"
                  sub={`3 次 +${activeWeights.microBreak3} · 5 次 +${activeWeights.microBreak5}`}
                  value={curRec.routine.microBreak || 0}
                  ptsHint={
                    (curRec.routine.microBreak || 0) >= 5
                      ? `+${activeWeights.microBreak5}`
                      : (curRec.routine.microBreak || 0) >= 3
                        ? `+${activeWeights.microBreak3}`
                        : undefined
                  }
                  onChange={(v) =>
                    mutateScoreRecord(dateStr, (rec) => {
                      rec.routine.microBreak = v;
                    })
                  }
                />

                {/* 4 Dynamic Frequency Hygiene Rules */}
                <div>
                  <h3 className="text-[11px] font-semibold text-[var(--muted)] mb-1.5">
                    周期卫生（临近扣分点将自动加入今日待办提醒）
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {FREQ_HYGIENE_RULES.map((rule) => {
                      const info = freqEval.details[rule.field];
                      const checked = info.doneToday;
                      return (
                        <button
                          key={rule.field}
                          type="button"
                          onClick={() =>
                            mutateScoreRecord(dateStr, (rec) => {
                              rec.routine[rule.field] = !checked;
                            })
                          }
                          className={`p-2.5 rounded-lg border text-left transition-colors ${
                            checked
                              ? 'border-[var(--accent-secondary)] bg-[var(--accent-secondary)]/10'
                              : info.status === 'overdue'
                                ? 'border-[var(--danger)]/45 bg-[var(--danger)]/6'
                                : info.needsReminder
                                  ? 'border-[var(--accent)]/50 bg-[var(--accent)]/8'
                                  : 'border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-2 min-w-0">
                              <span
                                className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                  checked
                                    ? 'bg-[var(--accent-secondary)] border-[var(--accent-secondary)] text-white animate-check-pop'
                                    : 'border-[var(--line-strong)] bg-[var(--surface-strong)]'
                                }`}
                              >
                                {checked && <Check className="w-2.5 h-2.5" />}
                              </span>
                              <span className="text-xs font-semibold text-[var(--ink)]">{rule.label}</span>
                              {info.needsReminder && !checked && (
                                <span className="inline-flex items-center gap-1 text-[10px] text-[var(--accent-deep)]">
                                  <BellRing className="w-3 h-3" /> 已入待办
                                </span>
                              )}
                            </span>
                            <span
                              className={`font-mono-num text-[11px] font-medium ${
                                info.pts > 0
                                  ? 'text-[var(--accent-secondary)]'
                                  : info.pts < 0
                                    ? 'text-[var(--danger)]'
                                    : 'text-[var(--muted)]'
                              }`}
                            >
                              {info.pts > 0 ? `+${info.pts}` : info.pts < 0 ? `${info.pts}` : '0'}
                            </span>
                          </div>
                          <p className="text-[11px] text-[var(--soft-ink)] mt-1 pl-6">{info.hint}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Section 2: Growth & Skills */}
          {showSection('growth') && (
            <section className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-2.5">
                <div>
                  <h2 className="font-serif-display text-base font-bold text-[var(--ink)]">成长与技能进阶</h2>
                  <p className="text-[11px] text-[var(--muted)] mt-0.5">上不封顶，持续投入复利技能</p>
                </div>
                <span className="font-mono-num text-sm font-semibold text-[var(--accent-secondary)]">+{snap.growth}</span>
              </div>

              {/* Reading row */}
              <div className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-2.5 flex flex-wrap items-center justify-between gap-2.5">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-[var(--ink)]">深度阅读页数</span>
                    <span className="font-mono-num text-[11px] text-[var(--accent-secondary)]">+{readPts}</span>
                  </div>
                  <p className="text-[11px] text-[var(--muted)] mt-0.5">每 {pagesPerPt} 页 +1 分</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      mutateScoreRecord(dateStr, (rec) => {
                        rec.growth.readHardcore = !rec.growth.readHardcore;
                      })
                    }
                    className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors ${
                      curRec.growth.readHardcore
                        ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-deep)]'
                        : 'border-[var(--line)] bg-[var(--surface-strong)] text-[var(--soft-ink)]'
                    }`}
                  >
                    {curRec.growth.readHardcore ? '硬核书' : '普通书'}
                  </button>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={curRec.growth.readPages || ''}
                    placeholder="0"
                    onChange={(e) => {
                      const n = Math.max(0, Math.min(1000, Number(e.target.value) || 0));
                      mutateScoreRecord(dateStr, (rec) => {
                        rec.growth.readPages = n;
                      });
                    }}
                    className="w-20 min-h-[34px] rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-2 py-1 text-xs font-mono-num text-center text-[var(--ink)]"
                  />
                  <span className="text-xs text-[var(--muted)]">页</span>
                </div>
              </div>

              {/* Gym segmented + Finance review toggle */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <div className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-medium text-[var(--ink)]">健身 / 体能训练</div>
                    <div className="text-[11px] text-[var(--muted)] mt-0.5">
                      轻训 +{activeWeights.gymLight} · 完整 +{activeWeights.gymFull}
                    </div>
                  </div>
                  <div className="inline-flex rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] p-0.5">
                    {(
                      [
                        ['none', '未练'],
                        ['light', '轻训'],
                        ['full', '完整'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() =>
                          mutateScoreRecord(dateStr, (rec) => {
                            rec.growth.gym = val;
                          })
                        }
                        className={`min-h-[32px] px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                          curRec.growth.gym === val
                            ? 'bg-[var(--accent-secondary)] text-white'
                            : 'text-[var(--muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    mutateScoreRecord(dateStr, (rec) => {
                      rec.growth.financeReview = !rec.growth.financeReview;
                    })
                  }
                  className={`min-h-[46px] p-2.5 rounded-lg border flex items-center justify-between gap-2 text-left transition-colors ${
                    curRec.growth.financeReview
                      ? 'border-[var(--accent-secondary)] bg-[var(--accent-secondary)]/10'
                      : 'border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                        curRec.growth.financeReview
                          ? 'bg-[var(--accent-secondary)] border-[var(--accent-secondary)] text-white animate-check-pop'
                          : 'border-[var(--line-strong)] bg-[var(--surface-strong)]'
                      }`}
                    >
                      {curRec.growth.financeReview && <Check className="w-2.5 h-2.5" />}
                    </span>
                    <span className="text-xs font-medium text-[var(--ink)]">公司财报深度复盘输出</span>
                  </span>
                  <span className="font-mono-num text-[11px] text-[var(--accent-secondary)]">
                    +{activeWeights.financeReview}
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <StepperRow
                  label="英语微练（口语/听力）"
                  ptsHint={`+${activeWeights.engShort}/次`}
                  value={curRec.growth.engShort}
                  onChange={(v) => mutateScoreRecord(dateStr, (r) => { r.growth.engShort = v; })}
                />
                <StepperRow
                  label="英语深度学习（30m+）"
                  ptsHint={`+${activeWeights.engLong}/次`}
                  value={curRec.growth.engLong}
                  onChange={(v) => mutateScoreRecord(dateStr, (r) => { r.growth.engLong = v; })}
                />
                <StepperRow
                  label="财报与投资学习"
                  ptsHint={`+${activeWeights.financeStudy}/次`}
                  value={curRec.growth.financeStudy}
                  onChange={(v) => mutateScoreRecord(dateStr, (r) => { r.growth.financeStudy = v; })}
                />
                <StepperRow
                  label="轻写作 / 观点随笔"
                  ptsHint={`+${activeWeights.writeShort}/篇`}
                  value={curRec.growth.writeShort}
                  unit="篇"
                  onChange={(v) => mutateScoreRecord(dateStr, (r) => { r.growth.writeShort = v; })}
                />
                <StepperRow
                  label="深度长文输出"
                  ptsHint={`+${activeWeights.writeLong}/篇`}
                  value={curRec.growth.writeLong}
                  unit="篇"
                  onChange={(v) => mutateScoreRecord(dateStr, (r) => { r.growth.writeLong = v; })}
                />
                <StepperRow
                  label="乐器精练（30m+）"
                  ptsHint={`+${activeWeights.instLong}/次`}
                  value={curRec.growth.instLong}
                  onChange={(v) => mutateScoreRecord(dateStr, (r) => { r.growth.instLong = v; })}
                />
                <StepperRow
                  label="乐器碎片练习"
                  ptsHint={`+${activeWeights.instShort}/次`}
                  value={curRec.growth.instShort}
                  onChange={(v) => mutateScoreRecord(dateStr, (r) => { r.growth.instShort = v; })}
                />
                <StepperRow
                  label="声乐练习"
                  ptsHint={`+${activeWeights.vocal}/次`}
                  value={curRec.growth.vocal}
                  onChange={(v) => mutateScoreRecord(dateStr, (r) => { r.growth.vocal = v; })}
                />
              </div>
            </section>
          )}

          {/* Section 3: Mind, Declutter & Positive Bonus */}
          {showSection('mind') && (
            <section className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
                <div>
                  <h2 className="font-serif-display text-base font-bold text-[var(--ink)]">心理觉察与额外加分</h2>
                  <p className="text-[11px] text-[var(--muted)] mt-0.5">待办执行自动加分 · 戒色正反馈 · 冥想与情绪觉察</p>
                </div>
                <span className="font-mono-num text-sm font-semibold text-[var(--accent-secondary)] tabular-nums">
                  +{snap.mind + snap.bonus}
                </span>
              </div>

              {/* Auto Todo Execution Bonus Card */}
              <div className="rounded-xl border border-[var(--accent-secondary)]/35 bg-[var(--accent-secondary)]/6 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <ListChecks className="w-4 h-4 text-[var(--accent-secondary)] shrink-0" />
                    <div>
                      <h3 className="text-xs font-semibold text-[var(--ink)]">待办执行自动加分（完成待办实时同步）</h3>
                      <p className="text-[11px] text-[var(--muted)]">
                        完成得多、今日全清 100%、攻克久拖待办，都会自动计入当日习惯分
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {todoBonusOutOfSync && (
                      <button
                        type="button"
                        onClick={() => {
                          const res = syncTodoBonusForDate(dateStr);
                          toast(res.changed ? `已同步 ${dateStr} 待办加分（+${res.nextTotal} 分）` : '当日待办加分已是最新');
                        }}
                        className="px-2.5 py-1 rounded-md border border-[var(--accent-secondary)]/50 bg-[var(--surface-strong)] text-[11px] font-medium text-[var(--accent-secondary)] hover:bg-[var(--surface-subtle)]"
                      >
                        同步该日待办
                      </button>
                    )}
                    <span className="font-mono-num text-sm font-bold text-[var(--accent-secondary)]">
                      +{recordedTodoBonus.totalPts}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                  {/* 1. High Volume Bonus */}
                  <div
                    className={`rounded-lg border p-2.5 space-y-1.5 ${
                      liveTodoEval.volumePts > 0
                        ? 'border-[var(--accent-secondary)]/50 bg-[var(--surface-strong)]'
                        : 'border-[var(--line)] bg-[var(--surface)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-medium text-[var(--ink)]">待办多做阶梯奖</span>
                      <span className="font-mono-num text-xs font-semibold text-[var(--accent-secondary)]">
                        +{liveTodoEval.volumePts}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--soft-ink)] tabular-nums">
                      当日已完成 <span className="font-mono-num font-semibold text-[var(--ink)]">{liveTodoEval.doneCount}</span> 件 · {liveTodoEval.volumeTierLabel}
                    </p>
                    <div className="flex items-center gap-1 pt-0.5 text-[10px] font-mono-num">
                      {(
                        [
                          [3, activeWeights.todoMany3],
                          [5, activeWeights.todoMany5],
                          [8, activeWeights.todoMany8],
                        ] as const
                      ).map(([need, pts]) => {
                        const hit = liveTodoEval.doneCount >= need;
                        return (
                          <span
                            key={need}
                            className={`px-1.5 py-0.5 rounded border ${
                              hit
                                ? 'border-[var(--accent-secondary)] bg-[var(--accent-secondary)]/12 text-[var(--accent-secondary)] font-semibold'
                                : 'border-[var(--line)] text-[var(--muted)]'
                            }`}
                          >
                            ≥{need}件 +{pts}
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  {/* 2. 100% Completion Bonus */}
                  <div
                    className={`rounded-lg border p-2.5 space-y-1.5 ${
                      liveTodoEval.isAllDone
                        ? 'border-[var(--accent-secondary)]/50 bg-[var(--surface-strong)]'
                        : 'border-[var(--line)] bg-[var(--surface)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-medium text-[var(--ink)]">今日待办 100% 全清</span>
                      <span className="font-mono-num text-xs font-semibold text-[var(--accent-secondary)]">
                        {liveTodoEval.isAllDone ? `+${liveTodoEval.allDonePts}` : `+${activeWeights.todoAllDone}`}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--soft-ink)] tabular-nums">
                      {liveTodoEval.dueTotal > 0
                        ? `完成率 ${liveTodoEval.completionRate}%（${liveTodoEval.dueDone} / ${liveTodoEval.dueTotal}）${
                            liveTodoEval.isAllDone ? ' · 已全清！' : ''
                          }`
                        : '当日暂无到期安排的待办'}
                    </p>
                    <div className="h-1.5 w-full rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${liveTodoEval.completionRate}%`,
                          backgroundColor: liveTodoEval.isAllDone ? 'var(--accent-secondary)' : 'var(--accent)',
                        }}
                      />
                    </div>
                  </div>

                  {/* 3. Long-Overdue / Procrastination-Breaker Bonus */}
                  <div
                    className={`rounded-lg border p-2.5 space-y-1.5 ${
                      liveTodoEval.overduePts > 0
                        ? 'border-[var(--accent)]/55 bg-[var(--surface-strong)]'
                        : 'border-[var(--line)] bg-[var(--surface)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ink)]">
                        <Flame className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                        <span>斩杀久拖待办</span>
                      </span>
                      <span className="font-mono-num text-xs font-semibold text-[var(--accent-secondary)]">
                        +{liveTodoEval.overduePts}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--soft-ink)] tabular-nums">
                      拖延 3–6 天 +{activeWeights.todoOverdue3}/件 · 7 天+ +{activeWeights.todoOverdue7}/件
                    </p>
                    <p className="text-[11px] text-[var(--muted)] tabular-nums">
                      {liveTodoEval.overdueTasks.length > 0
                        ? `当日攻克 ${liveTodoEval.overdueTasks.length} 件久拖任务`
                        : '干掉积压 ≥3 天的待办自动触发额外加分'}
                    </p>
                  </div>
                </div>

                {liveTodoEval.overdueTasks.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1 border-t border-[var(--line)]">
                    {liveTodoEval.overdueTasks.map((item) => (
                      <span
                        key={item.id}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--accent)]/35 bg-[var(--surface-strong)] text-[11px] text-[var(--ink)]"
                      >
                        <span className="truncate max-w-[180px]">{item.title}</span>
                        <span className="text-[var(--muted)] tabular-nums">拖延{item.dragDays}天</span>
                        <span className="font-mono-num font-semibold text-[var(--accent-secondary)]">+{item.pts}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {/* Sobriety Positive Reinforcement Card */}
                <button
                  type="button"
                  onClick={() =>
                    mutateScoreRecord(dateStr, (rec) => {
                      const nextClean = !Boolean(rec.bonus.cleanDay);
                      rec.bonus.cleanDay = nextClean;
                      if (nextClean) rec.penalty.porn = 0;
                    })
                  }
                  className={`md:col-span-2 min-h-[60px] px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-3 text-left transition-colors ${
                    sobriety.isCleanChecked
                      ? 'border-[var(--accent-secondary)] bg-[var(--accent-secondary)]/12'
                      : sobriety.hadContinuousRelapse
                        ? 'border-[var(--accent)]/60 bg-[var(--accent)]/8 hover:bg-[var(--accent)]/12'
                        : 'border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  <span className="flex items-start gap-2.5 min-w-0">
                    <span
                      className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                        sobriety.isCleanChecked
                          ? 'bg-[var(--accent-secondary)] border-[var(--accent-secondary)] text-white animate-check-pop'
                          : 'border-[var(--line-strong)] bg-[var(--surface-strong)]'
                      }`}
                    >
                      {sobriety.isCleanChecked && <Check className="w-2.5 h-2.5" />}
                    </span>
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[var(--ink)]">
                        <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-secondary)] shrink-0" />
                        <span>今日坚守戒色（正反馈打卡）</span>
                        {sobriety.hadContinuousRelapse && !sobriety.isCleanChecked && (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--accent)] text-white text-[10px] font-medium">
                            止损重启 +{activeWeights.cleanComeback}
                          </span>
                        )}
                        {sobriety.comebackBonus > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--accent-secondary)] text-white text-[10px] font-medium">
                            已获重启奖 +{sobriety.comebackBonus}
                          </span>
                        )}
                      </span>
                      <span className="block text-[11px] text-[var(--muted)] mt-0.5 leading-snug">
                        {sobriety.hint}
                      </span>
                    </span>
                  </span>
                  <span className="font-mono-num text-xs font-semibold text-[var(--accent-secondary)] shrink-0">
                    {sobriety.isCleanChecked
                      ? `+${sobriety.bonusPts}`
                      : `+${(activeWeights.cleanDay || 2) + (sobriety.hadContinuousRelapse ? activeWeights.cleanComeback || 4 : 0)}`}
                  </span>
                </button>

                <StepperRow
                  label="冥想练习"
                  sub="不区分时长，完成一次专注呼吸即计 1 次"
                  ptsHint={`+${activeWeights.meditate}/次`}
                  value={curRec.mind.meditate || 0}
                  onChange={(v) => mutateScoreRecord(dateStr, (r) => { r.mind.meditate = v; })}
                />

                <button
                  type="button"
                  onClick={() =>
                    mutateScoreRecord(dateStr, (rec) => {
                      rec.mind.emotionCheck = !rec.mind.emotionCheck;
                    })
                  }
                  className={`min-h-[54px] px-3 py-2 rounded-lg border flex items-center justify-between gap-2 text-left transition-colors ${
                    curRec.mind.emotionCheck
                      ? 'border-[var(--accent-secondary)] bg-[var(--accent-secondary)]/10'
                      : 'border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                        curRec.mind.emotionCheck
                          ? 'bg-[var(--accent-secondary)] border-[var(--accent-secondary)] text-white animate-check-pop'
                          : 'border-[var(--line-strong)] bg-[var(--surface-strong)]'
                      }`}
                    >
                      {curRec.mind.emotionCheck && <Check className="w-2.5 h-2.5" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs font-medium text-[var(--ink)]">情绪觉察与拆解</span>
                      <span className="block text-[11px] text-[var(--muted)]">觉察波动并做简要拆解归因</span>
                    </span>
                  </span>
                  <span className="font-mono-num text-[11px] font-medium text-[var(--accent-secondary)] shrink-0">
                    +{activeWeights.emotionCheck}
                  </span>
                </button>

                <StepperRow
                  label="断舍离实体物品"
                  ptsHint={`+${activeWeights.declutter}/组`}
                  value={curRec.mind.declutterItems}
                  unit="组"
                  onChange={(v) => mutateScoreRecord(dateStr, (r) => { r.mind.declutterItems = v; })}
                />
                <StepperRow
                  label="整理归档笔记"
                  ptsHint={`+${activeWeights.declutter}/组`}
                  value={curRec.mind.declutterNotes}
                  unit="组"
                  onChange={(v) => mutateScoreRecord(dateStr, (r) => { r.mind.declutterNotes = v; })}
                />
                <StepperRow
                  label="清理数字文件 / 相册"
                  ptsHint={`+${activeWeights.declutter}/组`}
                  value={curRec.mind.declutterFiles}
                  unit="组"
                  onChange={(v) => mutateScoreRecord(dateStr, (r) => { r.mind.declutterFiles = v; })}
                />
              </div>
            </section>
          )}

          {/* Section 4: Redline Penalties (Tiered duration buttons & boolean bingeEat) */}
          {showSection('penalty') && (
            <section className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-[var(--danger)]" />
                  <div>
                    <h2 className="font-serif-display text-base font-bold text-[var(--ink)]">
                      红线扣分（上限 -{hs.rules.penaltyCap}）
                    </h2>
                    <p className="text-[11px] text-[var(--muted)]">短视频、刷手机与赖床按时长分档扣分</p>
                  </div>
                </div>
                <span className="font-mono-num text-sm font-semibold text-[var(--danger)]">-{snap.penalty}</span>
              </div>

              {/* Tiered duration controls */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {/* Short Video Tier */}
                <div className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[var(--ink)]">短视频定量超标</span>
                    <span className="font-mono-num text-[11px] text-[var(--danger)]">
                      -{activeWeights.shortVideo30} / -{activeWeights.shortVideo60} / -{activeWeights.shortVideo120}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] p-0.5">
                    {DURATION_TIER_LABELS.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() =>
                          mutateScoreRecord(dateStr, (rec) => {
                            rec.penalty.shortVideoTier = opt.key;
                          })
                        }
                        className={`min-h-[34px] px-1.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                          curRec.penalty.shortVideoTier === opt.key
                            ? opt.key === 'none'
                              ? 'bg-[var(--surface-subtle)] text-[var(--ink)]'
                              : 'bg-[var(--danger)] text-white'
                            : 'text-[var(--muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Doom Scroll Tier */}
                <div className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[var(--ink)]">报复性刷手机</span>
                    <span className="font-mono-num text-[11px] text-[var(--danger)]">
                      -{activeWeights.doomScroll30} / -{activeWeights.doomScroll60} / -{activeWeights.doomScroll120}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] p-0.5">
                    {DURATION_TIER_LABELS.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() =>
                          mutateScoreRecord(dateStr, (rec) => {
                            rec.penalty.doomScrollTier = opt.key;
                          })
                        }
                        className={`min-h-[34px] px-1.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                          curRec.penalty.doomScrollTier === opt.key
                            ? opt.key === 'none'
                              ? 'bg-[var(--surface-subtle)] text-[var(--ink)]'
                              : 'bg-[var(--danger)] text-white'
                            : 'text-[var(--muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Oversleep Time Tier */}
                <div
                  className={`rounded-lg border border-[var(--line)] bg-[var(--surface)] p-2.5 space-y-2 ${
                    isWeekend ? 'opacity-55' : ''
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[var(--ink)]">
                      赖床不起（按时长）
                      {isWeekend && <span className="text-[11px] text-[var(--muted)] ml-1">· 周末双休已豁免</span>}
                    </span>
                    <span className="font-mono-num text-[11px] text-[var(--danger)]">
                      -{activeWeights.oversleep15} / -{activeWeights.oversleep30} / -{activeWeights.oversleep60}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] p-0.5">
                    {OVERSLEEP_TIER_LABELS.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        disabled={isWeekend}
                        onClick={() =>
                          mutateScoreRecord(dateStr, (rec) => {
                            rec.penalty.oversleepTier = opt.key;
                          })
                        }
                        className={`min-h-[34px] px-1.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                          curRec.penalty.oversleepTier === opt.key
                            ? opt.key === 'none'
                              ? 'bg-[var(--surface-subtle)] text-[var(--ink)]'
                              : 'bg-[var(--danger)] text-white'
                            : 'text-[var(--muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Stay up selector */}
                <div className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[var(--ink)]">熬夜未按时睡</span>
                    <span className="font-mono-num text-[11px] text-[var(--danger)]">
                      -{activeWeights.stayUpLate1} / -{activeWeights.stayUpLate2}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] p-0.5">
                    {(
                      [
                        ['none', '按时'],
                        ['late1', '轻度熬夜'],
                        ['late2', '严重熬夜'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() =>
                          mutateScoreRecord(dateStr, (rec) => {
                            rec.penalty.stayUp = val;
                          })
                        }
                        className={`min-h-[34px] px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
                          curRec.penalty.stayUp === val
                            ? val === 'none'
                              ? 'bg-[var(--surface-subtle)] text-[var(--ink)]'
                              : 'bg-[var(--danger)] text-white'
                            : 'text-[var(--muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Boolean Binge Eat + remaining steppers */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    mutateScoreRecord(dateStr, (rec) => {
                      rec.penalty.bingeEat = !rec.penalty.bingeEat;
                    })
                  }
                  className={`min-h-[46px] px-3 py-2 rounded-lg border flex items-center justify-between gap-2 text-left transition-colors ${
                    curRec.penalty.bingeEat
                      ? 'border-[var(--danger)] bg-[var(--danger)]/10 text-[var(--danger)]'
                      : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                        curRec.penalty.bingeEat
                          ? 'bg-[var(--danger)] border-[var(--danger)] text-white animate-check-pop'
                          : 'border-[var(--line-strong)] bg-[var(--surface-strong)]'
                      }`}
                    >
                      {curRec.penalty.bingeEat && <Check className="w-2.5 h-2.5" />}
                    </span>
                    <span className="text-xs font-medium">暴饮暴食（勾选触发）</span>
                  </span>
                  <span className="font-mono-num text-[11px] text-[var(--danger)]">
                    -{activeWeights.bingeEat}
                  </span>
                </button>

                <StepperRow
                  label="戒色破戒"
                  sub={
                    curRec.penalty.porn > 0
                      ? `轻扣止损，明天重新坚持可获 +${activeWeights.cleanComeback || 4} 止损重启奖`
                      : `坚持不破戒可在心理区打卡 +${activeWeights.cleanDay || 2} 起（含连胜加分）`
                  }
                  danger
                  ptsHint={`-${activeWeights.porn}/次`}
                  value={curRec.penalty.porn}
                  onChange={(v) =>
                    mutateScoreRecord(dateStr, (r) => {
                      r.penalty.porn = v;
                      if (v > 0) r.bonus.cleanDay = false;
                    })
                  }
                />
                <StepperRow
                  label="高糖高油垃圾食品"
                  danger
                  ptsHint={`-${activeWeights.junkFood}/次`}
                  value={curRec.penalty.junkFood}
                  onChange={(v) => mutateScoreRecord(dateStr, (r) => { r.penalty.junkFood = v; })}
                />
                <StepperRow
                  label="久坐不动"
                  danger
                  ptsHint={`-${activeWeights.sedentary}/次`}
                  value={curRec.penalty.sedentary}
                  onChange={(v) => mutateScoreRecord(dateStr, (r) => { r.penalty.sedentary = v; })}
                />
                <StepperRow
                  label="冲动消费"
                  danger
                  ptsHint={`-${activeWeights.impulseBuy}/次`}
                  value={curRec.penalty.impulseBuy}
                  onChange={(v) => mutateScoreRecord(dateStr, (r) => { r.penalty.impulseBuy = v; })}
                />
              </div>
            </section>
          )}
        </div>
      )}

      {/* TAB 2: ACHIEVEMENTS & TASKS */}
      {tab === 'achievements' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[var(--soft-ink)] tabular-nums">
              已领取{' '}
              <span className="font-mono-num font-semibold text-[var(--ink)]">
                {achievementsWithProgress.filter((x) => x.prog.claimed).length}
              </span>{' '}
              / {achievementsWithProgress.length} 项 · 累计获得成就积分{' '}
              <span className="font-mono-num font-semibold text-[var(--accent-secondary)]">
                +{globalStats.achievementPts}
              </span>
              {claimableCount > 0 && (
                <span className="ml-2 font-semibold text-[var(--accent-deep)]">
                  · 有 {claimableCount} 项待领取
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowAddAchModal(true)}
              className="min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" /> 新增自定义成就
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {achievementsWithProgress.map(({ ach, prog }) => (
              <article
                key={ach.id}
                className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                  prog.unlocked && !prog.claimed
                    ? 'border-[var(--accent)] bg-[var(--accent)]/6'
                    : prog.claimed
                      ? 'border-[var(--line)] bg-[var(--surface)] opacity-85'
                      : 'border-[var(--line)] bg-[var(--surface-strong)]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="text-xl shrink-0 mt-0.5">{ach.icon}</span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-semibold text-[var(--ink)]">{ach.title}</h3>
                        <span className="font-mono-num text-xs font-semibold text-[var(--accent-secondary)]">
                          +{ach.rewardPoints} 分
                        </span>
                      </div>
                      <p className="text-xs text-[var(--muted)] mt-0.5">{ach.desc}</p>
                    </div>
                  </div>

                  {ach.custom && (
                    <button
                      type="button"
                      onClick={() => deleteAchievement(ach.id)}
                      aria-label="删除成就"
                      className="p-1 rounded text-[var(--muted)] opacity-60 hover:opacity-100 hover:text-[var(--danger)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="h-1.5 w-full rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${prog.pct}%`,
                        backgroundColor: prog.claimed
                          ? 'var(--muted)'
                          : prog.unlocked
                            ? 'var(--accent-secondary)'
                            : 'var(--accent)',
                      }}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono-num text-[11px] text-[var(--soft-ink)]">
                      进度 {prog.current} / {prog.target} {ach.unit} ({prog.pct}%)
                    </span>

                    <div className="flex items-center gap-1.5">
                      {ach.metric === 'custom' && !prog.claimed && (
                        <>
                          <button
                            type="button"
                            onClick={() => stepCustomAchievement(ach.id, -1)}
                            disabled={prog.current <= 0}
                            className="w-7 h-7 rounded-md border border-[var(--line)] bg-[var(--surface-strong)] flex items-center justify-center text-[var(--soft-ink)] disabled:opacity-40"
                            aria-label="减少进度"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => stepCustomAchievement(ach.id, 1)}
                            className="px-2 h-7 rounded-md border border-[var(--line)] bg-[var(--surface-strong)] text-[11px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
                          >
                            +1 推进
                          </button>
                        </>
                      )}

                      {prog.claimed ? (
                        <span className="text-[11px] text-[var(--muted)] tabular-nums">
                          已领取 · {ach.claimedAt?.slice(0, 10)}
                        </span>
                      ) : prog.unlocked ? (
                        <button
                          type="button"
                          onClick={() => claimAchievement(ach.id)}
                          className="min-h-[32px] px-3 py-1 rounded-lg bg-[var(--accent-secondary)] text-white text-xs font-medium hover:opacity-90"
                        >
                          领取 +{ach.rewardPoints} 积分
                        </button>
                      ) : (
                        <span className="text-[11px] text-[var(--muted)]">进行中</span>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: REWARD STORE */}
      {tab === 'store' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-[var(--soft-ink)]">积分汇率：1 积分 = ¥</span>
              <input
                type="number"
                step="0.1"
                min="0.1"
                max="100"
                value={rateDraft}
                onChange={(e) => setRateDraft(e.target.value)}
                className="w-20 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 font-mono-num text-[var(--ink)]"
              />
              <button
                type="button"
                onClick={handleSaveRate}
                className="px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
              >
                应用
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={mergeDefaultRewards}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]"
              >
                补全内置新奖励
              </button>
              <button
                type="button"
                onClick={() => setShowAddRewardModal(true)}
                className="min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" /> 添加奖励
              </button>
            </div>
          </div>

          {/* 3-Tier Blind-Box Lottery Hub */}
          <section className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[var(--accent)]" />
                <h2 className="font-serif-display text-sm font-bold text-[var(--ink)]">分档积分盲盒</h2>
              </div>
              <span className="text-[11px] text-[var(--muted)] tabular-nums">
                可用积分 {globalStats.availablePts} · 按价位段随机抽取商店奖品（含惊喜升档）
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {BLIND_BOX_TIERS.map((box) => {
                const costPts = scoreReqPts(box.costPrice, hs.rate);
                const poolCount = hs.rewards.filter((r) => !r.milestone && r.tier === box.primaryTier).length;
                const canAfford = globalStats.availablePts >= costPts && hs.rewards.some((r) => !r.milestone);
                return (
                  <div
                    key={box.id}
                    className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3.5 flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: box.accentVar }}
                          />
                          <h3 className="text-sm font-semibold text-[var(--ink)]">{box.label}</h3>
                        </div>
                        <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">{box.poolDesc}</p>
                      </div>
                      <span className="font-mono-num text-sm font-bold text-[var(--accent-deep)] shrink-0">
                        {costPts} 分
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--line)]">
                      <span className="text-[11px] text-[var(--muted)] tabular-nums">
                        本档奖池 {poolCount} 项
                      </span>
                      <button
                        type="button"
                        disabled={!canAfford}
                        onClick={() => handleOpenBlindBox(box)}
                        className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-opacity ${
                          canAfford
                            ? 'text-white hover:opacity-90'
                            : 'bg-[var(--surface-subtle)] text-[var(--muted)] cursor-not-allowed'
                        }`}
                        style={canAfford ? { backgroundColor: box.accentVar } : undefined}
                      >
                        <Gift className="w-3.5 h-3.5" />
                        {canAfford ? '拆开盲盒' : `还差 ${Math.max(0, costPts - globalStats.availablePts)} 分`}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <div className="space-y-4">
            {groupedRewards.map(
              (group) =>
                group.items.length > 0 && (
                  <section key={group.tier} className="space-y-2.5">
                    <h2 className="font-serif-display text-sm font-bold text-[var(--ink)]">{group.label}</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {group.items.map((rw) => {
                        const req = scoreReqPts(rw.price, hs.rate);
                        const isMs = Boolean(rw.milestone);
                        const pool = isMs ? globalStats.historicalNet : globalStats.availablePts;
                        const pct = Math.min(100, Math.round((pool / Math.max(1, req)) * 100));
                        const canRedeem = pool >= req;

                        return (
                          <article
                            key={rw.id}
                            className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-3.5 flex flex-col justify-between gap-2.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-lg shrink-0">{rw.icon}</span>
                                <div className="min-w-0">
                                  <h3 className="text-sm font-semibold text-[var(--ink)] truncate">{rw.name}</h3>
                                  <p className="font-mono-num text-[11px] text-[var(--muted)] mt-0.5">
                                    ¥{rw.price} · 需 {req} 分{isMs ? ' (累计解锁)' : ''}
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleDeleteReward(rw.id)}
                                aria-label="移除奖励"
                                className="p-1 rounded text-[var(--muted)] opacity-50 hover:opacity-100 hover:text-[var(--danger)]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <div className="space-y-1.5">
                              <div className="h-1.5 w-full rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                                <div
                                  className="h-full rounded-full transition-all"
                                  style={{
                                    width: `${pct}%`,
                                    backgroundColor: canRedeem ? 'var(--accent-secondary)' : 'var(--accent)',
                                  }}
                                />
                              </div>
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-mono-num text-[var(--muted)]">
                                  {pool} / {req} ({pct}%)
                                </span>
                                <button
                                  type="button"
                                  disabled={!canRedeem}
                                  onClick={() => {
                                    setRedeemTarget(rw);
                                    setRedeemNote('');
                                  }}
                                  className={`px-3 py-1 rounded-lg text-xs font-medium transition-opacity ${
                                    canRedeem
                                      ? 'bg-[var(--accent-secondary)] text-white hover:opacity-90'
                                      : 'bg-[var(--surface-subtle)] text-[var(--muted)] cursor-not-allowed'
                                  }`}
                                >
                                  {isMs ? '解锁记录' : '兑换'}
                                </button>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </section>
                ),
            )}
          </div>
        </div>
      )}

      {/* TAB 4: STATS */}
      {tab === 'stats' && (
        <div className="space-y-4">
          <section className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-4">
            <h2 className="font-serif-display text-base font-bold text-[var(--ink)] mb-3">近 14 天净得分趋势</h2>
            <ScoreTrendChart habitScore={hs} days={14} height={200} />
          </section>

          <section className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-4 space-y-3">
            <h2 className="font-serif-display text-base font-bold text-[var(--ink)]">历史分项得分构成</h2>
            <div className="space-y-2.5">
              {[
                { label: '日常作息', val: catTotals.routine, color: 'var(--accent-secondary)' },
                { label: '成长进阶', val: catTotals.growth, color: 'var(--accent)' },
                { label: '心理整理', val: catTotals.mind, color: 'var(--accent-lavender)' },
                { label: '成就与连胜加分', val: catTotals.bonus, color: 'var(--accent-sand)' },
                { label: '红线扣分', val: catTotals.penalty, color: 'var(--danger)', negative: true },
              ].map((row) => (
                <div key={row.label} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-[var(--ink)] font-medium">{row.label}</span>
                    <span
                      className={`font-mono-num font-semibold ${
                        row.negative ? 'text-[var(--danger)]' : 'text-[var(--soft-ink)]'
                      }`}
                    >
                      {row.negative ? `-${row.val}` : `+${row.val}`}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.round((row.val / maxCat) * 100)}%`,
                        backgroundColor: row.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 5: REDEMPTION LEDGER */}
      {tab === 'ledger' && (
        <section className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-serif-display text-base font-bold text-[var(--ink)]">奖励兑换流水</h2>
            <span className="text-xs text-[var(--muted)] tabular-nums">共 {hs.redemptions.length} 条记录</span>
          </div>

          {hs.redemptions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--line)] bg-[var(--surface)] py-8 text-center">
              <p className="text-sm text-[var(--soft-ink)]">还没有兑换记录</p>
              <p className="text-xs text-[var(--muted)] mt-1">在「奖励商店」中积分达标后即可兑换心仪奖品</p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--line)]">
              {hs.redemptions.map((item) => (
                <div key={item.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[var(--ink)]">{item.name}</span>
                      <span className="font-mono-num text-xs text-[var(--muted)]">¥{item.price}</span>
                    </div>
                    <p className="text-xs text-[var(--muted)] mt-0.5 tabular-nums">
                      {item.date} · {item.isMilestone ? `里程碑解锁（门槛 ${item.points} 分，不扣可用积分）` : `扣除 ${item.points} 积分`}
                      {item.note ? ` · ${item.note}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleUndoRedemption(item.id)}
                    className="px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs text-[var(--soft-ink)] hover:text-[var(--danger)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1"
                  >
                    <Undo2 className="w-3.5 h-3.5" /> 撤销
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Modal: Rules Pricing Editor */}
      {showRulesModal && (
        <ModalShell title={`规则定价与封顶设置（当前 v${hs.rules.version}）`} onClose={() => setShowRulesModal(false)} wide>
          <form onSubmit={handleSaveRules} className="space-y-4">
            <p className="text-xs text-[var(--muted)]">
              保存后会生成 v{(hs.rules.version || 2) + 1}，仅对新创建的打分日期生效，已记录的历史快照保持冻结不被回溯篡改。
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--soft-ink)] mb-1">日常作息每日封顶</label>
                <input
                  type="number"
                  min={5}
                  max={50}
                  value={rulesDraft.routineCap}
                  onChange={(e) => setRulesDraft((d) => ({ ...d, routineCap: Number(e.target.value) || 15 }))}
                  className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--soft-ink)] mb-1">红线每日扣分封顶</label>
                <input
                  type="number"
                  min={4}
                  max={50}
                  value={rulesDraft.penaltyCap}
                  onChange={(e) => setRulesDraft((d) => ({ ...d, penaltyCap: Number(e.target.value) || 10 }))}
                  className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs font-mono-num"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[42vh] overflow-y-auto pr-1">
              {(
                [
                  ['sleepOnTime', '按时入睡'],
                  ['noLyingPhone', '不躺玩手机'],
                  ['changePajamas', '晚上换睡衣'],
                  ['readPagesNormal', '普通书每分页数'],
                  ['readPagesHardcore', '硬核书每分页数'],
                  ['engLong', '英语深学'],
                  ['financeReview', '财报深复盘'],
                  ['writeLong', '深度长文'],
                  ['gymFull', '完整健身'],
                  ['gymLight', '轻训健身'],
                  ['meditate', '冥想每次'],
                  ['emotionCheck', '情绪觉察拆解'],
                  ['cleanDay', '戒色每日坚持'],
                  ['cleanComeback', '连续破戒重启奖'],
                  ['todoMany3', '待办完成 ≥3 件'],
                  ['todoMany5', '待办完成 ≥5 件'],
                  ['todoMany8', '待办完成 ≥8 件'],
                  ['todoAllDone', '今日待办 100% 完成'],
                  ['todoOverdue3', '完成拖延 3–6 天待办'],
                  ['todoOverdue7', '完成拖延 7 天+ 待办'],
                  ['porn', '破戒扣分'],
                  ['stayUpLate1', '轻度熬夜'],
                  ['stayUpLate2', '严重熬夜'],
                  ['shortVideo30', '短视频 30分'],
                  ['shortVideo60', '短视频 1小时'],
                  ['shortVideo120', '短视频 2小时+'],
                  ['doomScroll30', '刷手机 30分'],
                  ['doomScroll60', '刷手机 1小时'],
                  ['doomScroll120', '刷手机 2小时+'],
                  ['oversleep15', '赖床 15分'],
                  ['oversleep30', '赖床 30分'],
                  ['oversleep60', '赖床 1小时+'],
                  ['bingeEat', '暴饮暴食扣分'],
                ] as Array<[keyof ScoreWeights, string]>
              ).map(([key, label]) => (
                <div key={key}>
                  <label className="block text-[11px] text-[var(--soft-ink)] mb-1">{label}</label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={rulesDraft.weights[key]}
                    onChange={(e) =>
                      setRulesDraft((d) => ({
                        ...d,
                        weights: { ...d.weights, [key]: Math.max(1, Number(e.target.value) || 1) },
                      }))
                    }
                    className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-mono-num"
                  />
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowRulesModal(false)}
                className="px-4 py-2 rounded-lg border border-[var(--line)] text-xs text-[var(--soft-ink)]"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)]"
              >
                保存新版本规则
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* Modal: Add Custom Achievement */}
      {showAddAchModal && (
        <ModalShell title="新增成就任务" onClose={() => setShowAddAchModal(false)}>
          <form onSubmit={handleAddAchievement} className="space-y-3.5">
            <div className="grid grid-cols-4 gap-2.5">
              <div>
                <label className="block text-xs text-[var(--soft-ink)] mb-1">图标</label>
                <input
                  value={achIcon}
                  maxLength={4}
                  onChange={(e) => setAchIcon(e.target.value)}
                  className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-center text-base"
                />
              </div>
              <div className="col-span-3">
                <label className="block text-xs text-[var(--soft-ink)] mb-1">成就名称</label>
                <input
                  autoFocus
                  required
                  maxLength={40}
                  value={achTitle}
                  onChange={(e) => setAchTitle(e.target.value)}
                  placeholder="例如：连续早起 60 天 / 完成一本书"
                  className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[var(--soft-ink)] mb-1">追踪方式</label>
              <select
                value={achMetric}
                onChange={(e) => {
                  const val = e.target.value as AchievementMetric;
                  setAchMetric(val);
                  const opt = METRIC_OPTIONS.find((m) => m.value === val);
                  if (opt) setAchUnit(opt.defaultUnit);
                }}
                className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--ink)]"
              >
                {METRIC_OPTIONS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs text-[var(--soft-ink)] mb-1">目标数值</label>
                <input
                  type="number"
                  required
                  min={1}
                  max={10000}
                  value={achTarget}
                  onChange={(e) => setAchTarget(e.target.value)}
                  className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs font-mono-num text-[var(--ink)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--soft-ink)] mb-1">单位</label>
                <input
                  value={achUnit}
                  maxLength={8}
                  onChange={(e) => setAchUnit(e.target.value)}
                  className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--ink)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--soft-ink)] mb-1">奖励积分</label>
                <input
                  type="number"
                  required
                  min={1}
                  max={500}
                  value={achRewardPts}
                  onChange={(e) => setAchRewardPts(e.target.value)}
                  className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs font-mono-num text-[var(--ink)]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[var(--soft-ink)] mb-1">说明（可选）</label>
              <input
                maxLength={80}
                value={achDesc}
                onChange={(e) => setAchDesc(e.target.value)}
                placeholder="写下达成条件或鼓励自己的话"
                className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--ink)]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddAchModal(false)}
                className="px-4 py-2 rounded-lg border border-[var(--line)] text-xs text-[var(--soft-ink)]"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)]"
              >
                创建成就
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* Modal: Add Custom Reward */}
      {showAddRewardModal && (
        <ModalShell title="添加自定义奖励" onClose={() => setShowAddRewardModal(false)}>
          <form onSubmit={handleAddReward} className="space-y-4">
            <div className="grid grid-cols-4 gap-3">
              <div>
                <label className="block text-xs text-[var(--soft-ink)] mb-1">图标</label>
                <input
                  value={rwIcon}
                  maxLength={4}
                  onChange={(e) => setRwIcon(e.target.value)}
                  className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-center text-base"
                />
              </div>
              <div className="col-span-3">
                <label className="block text-xs text-[var(--soft-ink)] mb-1">奖励名称</label>
                <input
                  autoFocus
                  required
                  maxLength={40}
                  value={rwName}
                  onChange={(e) => setRwName(e.target.value)}
                  placeholder="例如：周末海边短途游"
                  className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-[var(--soft-ink)] mb-1">参考金额（¥）</label>
              <input
                type="number"
                required
                min={1}
                max={100000}
                value={rwPrice}
                onChange={(e) => setRwPrice(e.target.value)}
                className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm font-mono-num text-[var(--ink)]"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-[var(--soft-ink)] cursor-pointer">
              <input
                type="checkbox"
                checked={rwMilestone}
                onChange={(e) => setRwMilestone(e.target.checked)}
                className="rounded border-[var(--line-strong)]"
              />
              <span>设为 T5 里程碑双轨奖励（按历史累计积分达标解锁，不扣除日常可用积分）</span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddRewardModal(false)}
                className="px-4 py-2 rounded-lg border border-[var(--line)] text-xs text-[var(--soft-ink)]"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)]"
              >
                添加奖励
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* Modal: Confirm Redeem */}
      {redeemTarget && (
        <ModalShell title={redeemTarget.milestone ? '解锁里程碑奖励' : '确认兑换奖励'} onClose={() => setRedeemTarget(null)}>
          <form onSubmit={handleConfirmRedeem} className="space-y-4">
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 flex items-center gap-3">
              <span className="text-2xl">{redeemTarget.icon}</span>
              <div>
                <div className="text-sm font-semibold text-[var(--ink)]">{redeemTarget.name}</div>
                <div className="text-xs text-[var(--muted)] mt-0.5 tabular-nums">
                  参考价 ¥{redeemTarget.price} ·{' '}
                  {redeemTarget.milestone
                    ? `里程碑门槛 ${scoreReqPts(redeemTarget.price, hs.rate)} 分（不扣可用积分）`
                    : `本次消耗 ${scoreReqPts(redeemTarget.price, hs.rate)} 积分`}
                </div>
              </div>
            </div>
            <div>
              <label className="block text-xs text-[var(--soft-ink)] mb-1">备注（可选）</label>
              <input
                value={redeemNote}
                maxLength={80}
                onChange={(e) => setRedeemNote(e.target.value)}
                placeholder="记录一下兑奖心情或具体型号…"
                className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRedeemTarget(null)}
                className="px-4 py-2 rounded-lg border border-[var(--line)] text-xs text-[var(--soft-ink)]"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent-secondary)]"
              >
                确认记录
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* Modal: Blind-Box 3-Stage Opening Animation */}
      {blindBoxState && (
        <ModalShell
          title={`${blindBoxState.tier.label} · 抽奖开箱`}
          onClose={() => {
            clearBlindBoxTimers();
            setBlindBoxState(null);
          }}
        >
          <div className="py-4 flex flex-col items-center justify-center text-center min-h-[260px]">
            {blindBoxState.phase === 'shaking' && (
              <div className="space-y-5 flex flex-col items-center">
                <div className="relative flex items-center justify-center w-32 h-32">
                  <div
                    className="absolute inset-2 rounded-full opacity-20 blur-md"
                    style={{ backgroundColor: blindBoxState.tier.accentVar }}
                  />
                  <svg viewBox="0 0 120 120" className="w-28 h-28 animate-box-shake" aria-hidden="true">
                    {/* Box base */}
                    <rect x="22" y="50" width="76" height="52" rx="10" fill={blindBoxState.tier.accentVar} />
                    {/* Box lid */}
                    <rect x="16" y="36" width="88" height="20" rx="6" fill="var(--ink)" opacity="0.88" />
                    {/* Vertical ribbon */}
                    <rect x="53" y="36" width="14" height="66" fill="#f7f2e8" opacity="0.92" />
                    {/* Ribbon bow */}
                    <path d="M60 36 C46 18, 28 24, 42 36 Z" fill="#f7f2e8" stroke={blindBoxState.tier.accentVar} strokeWidth="2" />
                    <path d="M60 36 C74 18, 92 24, 78 36 Z" fill="#f7f2e8" stroke={blindBoxState.tier.accentVar} strokeWidth="2" />
                    <circle cx="60" cy="35" r="5" fill="#e5c787" />
                  </svg>
                </div>
                <div>
                  <p className="font-serif-display text-base font-bold text-[var(--ink)]">盲盒蓄力开启中…</p>
                  <p className="text-xs text-[var(--muted)] mt-1">正在从奖池抽取今日份惊喜</p>
                </div>
              </div>
            )}

            {blindBoxState.phase === 'burst' && (
              <div className="relative flex flex-col items-center justify-center w-44 h-44">
                <div
                  className="absolute inset-0 rounded-full animate-box-burst"
                  style={{
                    background: `radial-gradient(circle, ${blindBoxState.tier.accentVar} 0%, transparent 72%)`,
                  }}
                />
                <Sparkles className="w-12 h-12 text-[var(--accent)] animate-check-pop" />
                <p className="font-serif-display text-sm font-bold text-[var(--ink)] mt-3">揭晓时刻！</p>
              </div>
            )}

            {blindBoxState.phase === 'revealed' && (
              <div className="w-full space-y-5 animate-card-reveal">
                <div className="mx-auto max-w-sm rounded-2xl border-2 border-[var(--accent)]/45 bg-[var(--surface)] p-5 space-y-3 shadow-md">
                  <div className="text-xs font-medium text-[var(--accent-deep)]">
                    {blindBoxState.upgraded ? '惊喜升档命中 · 欧气爆棚！' : `${blindBoxState.tier.label}开出`}
                  </div>
                  <div className="text-5xl py-1">{blindBoxState.wonReward.icon}</div>
                  <h3 className="font-serif-display text-xl font-bold text-[var(--ink)]">
                    {blindBoxState.wonReward.name}
                  </h3>
                  <div className="text-xs text-[var(--soft-ink)] tabular-nums space-y-1 pt-2 border-t border-[var(--line)]">
                    <div>
                      参考价值 <span className="font-mono-num font-semibold text-[var(--ink)]">¥{blindBoxState.wonReward.price}</span> · 本次消耗{' '}
                      <span className="font-mono-num font-semibold text-[var(--accent-deep)]">{blindBoxState.costPts} 积分</span>
                    </div>
                    {blindBoxState.wonReward.price > blindBoxState.tier.costPrice && (
                      <div className="text-[var(--accent-secondary)] font-medium">
                        比盲盒基准价多赚 ¥{blindBoxState.wonReward.price - blindBoxState.tier.costPrice}！
                      </div>
                    )}
                    <div className="text-[11px] text-[var(--muted)]">已自动记入兑换流水，支持随时撤销</div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  {globalStats.availablePts >= blindBoxState.costPts && (
                    <button
                      type="button"
                      onClick={() => handleOpenBlindBox(blindBoxState.tier)}
                      className="min-h-[40px] px-4 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5"
                    >
                      <Gift className="w-3.5 h-3.5" /> 再抽一次（{blindBoxState.costPts} 分）
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      clearBlindBoxTimers();
                      setBlindBoxState(null);
                    }}
                    className="min-h-[40px] px-5 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent-secondary)] hover:opacity-90"
                  >
                    开心收下
                  </button>
                </div>
              </div>
            )}
          </div>
        </ModalShell>
      )}
    </div>
  );
};
