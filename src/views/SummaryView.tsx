import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarPlus,
  Check,
  Edit3,
  Flame,
  Plus,
  Repeat,
  ShieldAlert,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useWorkbench } from '../context/WorkbenchContext';
import type { LongPlan, ScoreRecord } from '../types/workbench';
import {
  addDays,
  calcDayScore,
  calcScoreGlobalStats,
  evalLongPlanRoutine,
  planProgress,
  planStatus,
  shortWeekday,
  today,
  weekStartOf,
} from '../utils/defaults';
import { LongPlanModal } from '../components/Modals';
import { ScoreTrendChart } from '../components/ScoreTrendChart';

const PLAN_COLOR_MAP: Record<string, string> = {
  sage: 'var(--accent-secondary)',
  rose: 'var(--accent)',
  sand: 'var(--accent-sand)',
  lavender: 'var(--accent-lavender)',
};

const PENALTY_COUNTER_DEFS: Array<{
  key: string;
  label: string;
  countOf: (rec: ScoreRecord) => number;
}> = [
  { key: 'porn', label: '戒色破戒', countOf: (r) => Number(r.penalty.porn) || 0 },
  { key: 'stayUp', label: '熬夜未按时睡', countOf: (r) => (r.penalty.stayUp && r.penalty.stayUp !== 'none' ? 1 : 0) },
  {
    key: 'shortVideoTier',
    label: '短视频超标',
    countOf: (r) => (r.penalty.shortVideoTier && r.penalty.shortVideoTier !== 'none' ? 1 : 0),
  },
  {
    key: 'doomScrollTier',
    label: '报复性刷手机',
    countOf: (r) => (r.penalty.doomScrollTier && r.penalty.doomScrollTier !== 'none' ? 1 : 0),
  },
  {
    key: 'oversleepTier',
    label: '赖床不起',
    countOf: (r) => (r.penalty.oversleepTier && r.penalty.oversleepTier !== 'none' ? 1 : 0),
  },
  { key: 'bingeEat', label: '暴饮暴食', countOf: (r) => (r.penalty.bingeEat ? 1 : 0) },
  { key: 'junkFood', label: '高糖高油垃圾食品', countOf: (r) => Number(r.penalty.junkFood) || 0 },
  { key: 'sedentary', label: '久坐不动', countOf: (r) => Number(r.penalty.sedentary) || 0 },
  { key: 'impulseBuy', label: '冲动消费', countOf: (r) => Number(r.penalty.impulseBuy) || 0 },
];

export const SummaryView: React.FC = () => {
  const {
    state,
    setPage,
    saveLongPlan,
    deleteLongPlan,
    toggleMilestone,
    pushMilestoneToToday,
    toggleLongPlanRoutine,
  } = useWorkbench();

  const [editingPlan, setEditingPlan] = useState<LongPlan | null>(null);
  const [showPlanModal, setShowPlanModal] = useState(false);

  const t = today();
  const ws = weekStartOf(t);

  const metrics = useMemo(() => {
    // Include completed tasks even after they auto-move into the recycle bin; only exclude manually deleted unfinished tasks
    const activeTasks = state.tasks.filter((x) => !x.deleted || x.done);
    const totalDone = activeTasks.filter((x) => x.done).length;

    const weekEnd = addDays(ws, 6);
    const weekTasks = activeTasks.filter((x) => x.due && x.due >= ws && x.due <= weekEnd);
    const weekDone = weekTasks.filter((x) => x.done).length;
    const weekRate = weekTasks.length ? Math.round((weekDone / weekTasks.length) * 100) : 0;

    let days30Recorded = 0;
    let days30Qualified = 0;
    for (let i = 0; i < 30; i++) {
      const d = addDays(t, -i);
      const rec = state.habitScore.records[d];
      if (rec) {
        days30Recorded++;
        const snap =
          rec.scoreSnapshot ||
          calcDayScore(rec, state.habitScore.rules.weights, state.habitScore.rules, d, state.habitScore.records);
        if (snap.net >= 10) days30Qualified++;
      }
    }
    const compliance30 = days30Recorded ? Math.round((days30Qualified / days30Recorded) * 100) : 0;

    let sum14 = 0;
    let count14 = 0;
    for (let i = 0; i < 14; i++) {
      const d = addDays(t, -i);
      const rec = state.habitScore.records[d];
      if (rec) {
        const snap =
          rec.scoreSnapshot ||
          calcDayScore(rec, state.habitScore.rules.weights, state.habitScore.rules, d, state.habitScore.records);
        sum14 += snap.net;
        count14++;
      }
    }
    const avg14 = count14 ? (sum14 / count14).toFixed(1) : '0.0';

    const globalStats = calcScoreGlobalStats(state.habitScore, t);
    const claimedAchCount = (state.habitScore.achievements || []).filter((a) => Boolean(a.claimedAt)).length;

    // 7-day task completion bars
    const last7 = Array.from({ length: 7 }, (_, idx) => {
      const date = addDays(t, -(6 - idx));
      const completed = activeTasks.filter((x) => x.done && x.completedAt?.slice(0, 10) === date).length;
      const dueCount = activeTasks.filter((x) => x.due === date).length;
      return {
        date,
        label: `周${shortWeekday(date)}`,
        shortDate: date.slice(5),
        completed,
        dueCount,
      };
    });
    const max7 = Math.max(1, ...last7.map((d) => Math.max(d.completed, d.dueCount)));

    // 30-day redline penalty counts (v2.1 tiered + boolean compatible)
    const penaltyStats = PENALTY_COUNTER_DEFS.map((item) => {
      let count = 0;
      for (let i = 0; i < 30; i++) {
        const d = addDays(t, -i);
        const rec = state.habitScore.records[d];
        if (!rec) continue;
        count += item.countOf(rec);
      }
      return { key: item.key, label: item.label, count };
    }).sort((a, b) => b.count - a.count);

    // GitHub-style 91-day (13 weeks) habit check-in heatmap aligned Mon -> Sun
    const endOfCurrentWeek = addDays(ws, 6);
    const startHeatmap = addDays(endOfCurrentWeek, -(13 * 7 - 1));
    const heatmapWeeks: Array<Array<{ date: string; net: number | null; level: number; future: boolean }>> = [];
    let active90Days = 0;
    for (let w = 0; w < 13; w++) {
      const col: Array<{ date: string; net: number | null; level: number; future: boolean }> = [];
      for (let d = 0; d < 7; d++) {
        const date = addDays(startHeatmap, w * 7 + d);
        const future = date > t;
        const rec = state.habitScore.records[date];
        if (!rec || future) {
          col.push({ date, net: null, level: 0, future });
        } else {
          const snap =
            rec.scoreSnapshot ||
            calcDayScore(rec, state.habitScore.rules.weights, state.habitScore.rules, date, state.habitScore.records);
          active90Days++;
          const level = snap.net >= 18 ? 4 : snap.net >= 10 ? 3 : snap.net > 0 ? 2 : 1;
          col.push({ date, net: snap.net, level, future: false });
        }
      }
      heatmapWeeks.push(col);
    }

    return {
      totalDone,
      weekTasks: weekTasks.length,
      weekDone,
      weekRate,
      days30Recorded,
      compliance30,
      avg14,
      globalStats,
      claimedAchCount,
      last7,
      max7,
      penaltyStats,
      heatmapWeeks,
      active90Days,
    };
  }, [state.tasks, state.habitScore, t, ws]);

  const sortedPlans = useMemo(
    () => [...state.longPlans].sort((a, b) => a.start.localeCompare(b.start)),
    [state.longPlans],
  );

  const heatColor = (level: number, future: boolean) => {
    if (future) return 'bg-transparent border border-dashed border-[var(--line)]/50';
    if (level === 0) return 'bg-[var(--surface-subtle)]';
    if (level === 1) return 'bg-[var(--danger)]/35';
    if (level === 2) return 'bg-[var(--accent-secondary)]/35';
    if (level === 3) return 'bg-[var(--accent-secondary)]/70';
    return 'bg-[var(--accent-secondary)]';
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">Review &amp; Insights</p>
          <h1 className="font-serif-display text-2xl font-bold text-[var(--ink)] mt-0.5">
            阶段总结与复盘
          </h1>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            长期计划里程碑 · 90 天打卡热力图 · 14 天走势与红线复盘
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingPlan(null);
              setShowPlanModal(true);
            }}
            className="min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" /> 新增长期计划
          </button>
          <button
            type="button"
            onClick={() => setPage('score')}
            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            去打分 <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* 4 Compact KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-3.5">
          <p className="text-[11px] text-[var(--muted)]">本周任务完成率</p>
          <p className="font-mono-num text-2xl font-semibold text-[var(--ink)] mt-1">
            {metrics.weekRate}%
          </p>
          <p className="text-[11px] text-[var(--soft-ink)] mt-1 tabular-nums">
            本周 {metrics.weekDone} / {metrics.weekTasks} · 累计 {metrics.totalDone}
          </p>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-3.5">
          <p className="text-[11px] text-[var(--muted)]">30 天习惯达标率</p>
          <p className="font-mono-num text-2xl font-semibold text-[var(--accent-secondary)] mt-1">
            {metrics.compliance30}%
          </p>
          <p className="text-[11px] text-[var(--soft-ink)] mt-1 tabular-nums">
            近 14 天日均 {metrics.avg14} 分 · 记 {metrics.days30Recorded} 天
          </p>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-3.5">
          <p className="text-[11px] text-[var(--muted)]">当前可用积分</p>
          <p className="font-mono-num text-2xl font-semibold text-[var(--accent-deep)] mt-1">
            {metrics.globalStats.availablePts}
          </p>
          <p className="text-[11px] text-[var(--soft-ink)] mt-1 tabular-nums">
            累计 {metrics.globalStats.historicalNet} · 已兑 {metrics.globalStats.redeemedPts}
          </p>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-3.5">
          <p className="text-[11px] text-[var(--muted)]">红线清零连胜</p>
          <p className="font-mono-num text-2xl font-semibold text-[var(--ink)] mt-1">
            {metrics.globalStats.cleanStreak} 天
          </p>
          <p className="text-[11px] text-[var(--soft-ink)] mt-1 tabular-nums">
            已领成就 {metrics.claimedAchCount} 项 (+{metrics.globalStats.achievementPts} 分)
          </p>
        </div>
      </section>

      {/* GitHub-style 90-day Habit Heatmap + 14-day Trend */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <section className="xl:col-span-5 rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Flame className="w-4 h-4 text-[var(--accent-secondary)]" />
              <h2 className="font-serif-display text-sm font-bold text-[var(--ink)]">近 90 天打卡热力图</h2>
            </div>
            <span className="font-mono-num text-[11px] text-[var(--muted)]">
              活跃 {metrics.active90Days} 天
            </span>
          </div>

          <div className="overflow-x-auto pb-1">
            <div className="inline-flex items-start gap-1.5">
              <div className="grid grid-rows-7 gap-1 text-[9px] text-[var(--muted)] pr-1 pt-0.5 leading-none">
                <span className="h-3.5 flex items-center">一</span>
                <span className="h-3.5" />
                <span className="h-3.5 flex items-center">三</span>
                <span className="h-3.5" />
                <span className="h-3.5 flex items-center">五</span>
                <span className="h-3.5" />
                <span className="h-3.5 flex items-center">日</span>
              </div>
              <div className="flex gap-1">
                {metrics.heatmapWeeks.map((week, wIdx) => (
                  <div key={wIdx} className="grid grid-rows-7 gap-1">
                    {week.map((cell) => (
                      <div
                        key={cell.date}
                        title={
                          cell.future
                            ? cell.date
                            : cell.net === null
                              ? `${cell.date}：未记录`
                              : `${cell.date}：净得分 ${cell.net >= 0 ? `+${cell.net}` : cell.net}`
                        }
                        className={`w-3.5 h-3.5 rounded-[3px] transition-colors ${heatColor(cell.level, cell.future)} ${
                          cell.date === t ? 'ring-1 ring-[var(--ink)]' : ''
                        }`}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-[10px] text-[var(--muted)] pt-1 border-t border-[var(--line)]">
            <span>悬停方块查看当日净分</span>
            <div className="flex items-center gap-1">
              <span>少</span>
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[var(--surface-subtle)]" />
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[var(--accent-secondary)]/35" />
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[var(--accent-secondary)]/70" />
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[var(--accent-secondary)]" />
              <span>高分</span>
            </div>
          </div>
        </section>

        <section className="xl:col-span-7 rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[var(--accent-secondary)]" />
              <h2 className="font-serif-display text-sm font-bold text-[var(--ink)]">近 14 天习惯净得分趋势</h2>
            </div>
            <span className="text-[11px] text-[var(--muted)] tabular-nums">
              本周健身 {metrics.globalStats.weekGym} 次 · 艺术 {metrics.globalStats.weekArt} 次
            </span>
          </div>
          <ScoreTrendChart habitScore={state.habitScore} days={14} height={155} />
        </section>
      </div>

      {/* Long-Term Plans Dual Progress */}
      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-[var(--accent)]" />
            <h2 className="font-serif-display text-sm font-bold text-[var(--ink)]">长期计划进度追踪</h2>
          </div>
          <span className="text-xs text-[var(--muted)]">时间推进 · 多频率周期项 · 里程碑双轨追踪</span>
        </div>

        {sortedPlans.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--line)] bg-[var(--surface)] py-8 text-center">
            <p className="text-sm text-[var(--soft-ink)]">还没有建立长期计划</p>
            <button
              type="button"
              onClick={() => {
                setEditingPlan(null);
                setShowPlanModal(true);
              }}
              className="mt-2.5 px-3.5 py-1.5 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" /> 创建第一个长期计划
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {sortedPlans.map((plan) => {
              const timePct = planProgress(plan);
              const totalMs = plan.milestones.length;
              const doneMs = plan.milestones.filter((m) => m.done).length;
              const msPct = totalMs ? Math.round((doneMs / totalMs) * 100) : 0;
              const status = planStatus(plan);
              const accentColor = PLAN_COLOR_MAP[plan.color] || 'var(--accent-secondary)';

              return (
                <article
                  key={plan.id}
                  className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3.5 flex flex-col gap-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: accentColor }}
                        />
                        <h3 className="text-sm font-semibold text-[var(--ink)] truncate">{plan.title}</h3>
                      </div>
                      <p className="text-[11px] text-[var(--muted)] mt-0.5 tabular-nums">
                        {plan.start} 至 {plan.end} · {status}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPlan(plan);
                          setShowPlanModal(true);
                        }}
                        aria-label="编辑计划"
                        className="p-1.5 rounded-lg text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteLongPlan(plan.id)}
                        aria-label="删除计划"
                        className="p-1.5 rounded-lg text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--danger)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {plan.note && <p className="text-xs text-[var(--soft-ink)] leading-relaxed">{plan.note}</p>}

                  <div className="space-y-1.5">
                    <div>
                      <div className="flex justify-between text-[11px] text-[var(--muted)] mb-0.5">
                        <span>时间推进</span>
                        <span className="font-mono-num">{timePct}%</span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${timePct}%`, backgroundColor: 'var(--muted)' }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] text-[var(--soft-ink)] mb-0.5">
                        <span>里程碑 ({doneMs}/{totalMs})</span>
                        <span className="font-mono-num font-medium">{msPct}%</span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${msPct}%`, backgroundColor: accentColor }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Multi-Frequency Routines (Daily / Weekly-N / Every-N-Days) */}
                  {(plan.routines?.length || 0) > 0 && (
                    <div className="border-t border-[var(--line)] pt-2.5 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-[var(--muted)]">
                        <span className="inline-flex items-center gap-1 font-medium text-[var(--soft-ink)]">
                          <Repeat className="w-3 h-3 text-[var(--accent-secondary)]" /> 周期执行项
                        </span>
                        <span>打卡与今日待办双向同步</span>
                      </div>
                      <div className="space-y-1.5">
                        {(plan.routines || []).map((rt) => {
                          const ev = evalLongPlanRoutine(rt, t);
                          return (
                            <button
                              key={rt.id}
                              type="button"
                              onClick={() => toggleLongPlanRoutine(plan.id, rt.id, t)}
                              className={`w-full min-h-[44px] px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 text-left transition-colors ${
                                ev.doneToday
                                  ? 'border-[var(--accent-secondary)]/60 bg-[var(--accent-secondary)]/10'
                                  : ev.dueToday
                                    ? 'border-[var(--accent)]/45 bg-[var(--surface-strong)] hover:bg-[var(--surface-subtle)]'
                                    : 'border-[var(--line)] bg-[var(--surface-strong)]/70 hover:bg-[var(--surface-subtle)]'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                    ev.doneToday
                                      ? 'bg-[var(--accent-secondary)] border-[var(--accent-secondary)] text-white animate-check-pop'
                                      : 'border-[var(--line-strong)] bg-[var(--surface)]'
                                  }`}
                                >
                                  {ev.doneToday && <Check className="w-2.5 h-2.5" />}
                                </span>
                                <div className="min-w-0">
                                  <div
                                    className={`text-xs font-medium truncate ${
                                      ev.doneToday ? 'line-through text-[var(--muted)]' : 'text-[var(--ink)]'
                                    }`}
                                  >
                                    {rt.title}
                                  </div>
                                  <div className="text-[10px] text-[var(--muted)] tabular-nums">
                                    {ev.cadenceLabel} · 累计 {rt.logs.length} 次
                                    {rt.syncToTodo ? ' · 自动待办' : ''}
                                  </div>
                                </div>
                              </div>
                              <span
                                className={`font-mono-num text-[11px] shrink-0 ${
                                  ev.doneToday
                                    ? 'text-[var(--accent-secondary)]'
                                    : ev.dueToday
                                      ? 'text-[var(--accent-deep)] font-medium'
                                      : 'text-[var(--muted)]'
                                }`}
                              >
                                {ev.progressText}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {plan.milestones.length > 0 && (
                    <div className="border-t border-[var(--line)] pt-2 space-y-1">
                      <div className="text-[11px] font-medium text-[var(--soft-ink)] mb-1">阶段里程碑</div>
                      {plan.milestones.map((ms) => (
                        <div key={ms.id} className="flex items-center justify-between gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => toggleMilestone(plan.id, ms.id)}
                            className="flex items-center gap-2 text-left min-w-0 flex-1 py-0.5"
                          >
                            <span
                              className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                ms.done
                                  ? 'bg-[var(--accent-secondary)] border-[var(--accent-secondary)] text-white animate-check-pop'
                                  : 'border-[var(--line-strong)] bg-[var(--surface-strong)]'
                              }`}
                            >
                              {ms.done && <Check className="w-2.5 h-2.5" />}
                            </span>
                            <span
                              className={`truncate ${
                                ms.done ? 'line-through text-[var(--muted)]' : 'text-[var(--ink)]'
                              }`}
                            >
                              {ms.title}
                            </span>
                          </button>
                          {!ms.done && (
                            <button
                              type="button"
                              onClick={() => pushMilestoneToToday(plan.id, ms.id)}
                              className="shrink-0 px-2 py-0.5 rounded text-[11px] text-[var(--accent-deep)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1"
                              title="推入今日待办"
                            >
                              <CalendarPlus className="w-3 h-3" /> 今日待办
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Bottom 2-column grid: 7-day tasks + 30-day redline review */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-serif-display text-sm font-bold text-[var(--ink)]">近 7 天任务完成柱状图</h2>
            <span className="text-[11px] text-[var(--muted)]">按完成日期统计</span>
          </div>
          <div className="grid grid-cols-7 gap-2 items-end h-36 pt-3">
            {metrics.last7.map((day) => {
              const barPct = Math.round((day.completed / metrics.max7) * 100);
              const isToday = day.date === t;
              return (
                <div key={day.date} className="flex flex-col items-center justify-end h-full gap-1">
                  <span className="font-mono-num text-[11px] text-[var(--soft-ink)]">
                    {day.completed > 0 ? day.completed : ''}
                  </span>
                  <div className="w-full max-w-[32px] flex-1 flex items-end justify-center bg-[var(--surface)] rounded-md overflow-hidden border border-[var(--line)]">
                    <div
                      className="w-full rounded-t transition-all"
                      style={{
                        height: `${Math.max(day.completed > 0 ? 12 : 0, barPct)}%`,
                        backgroundColor: isToday ? 'var(--accent)' : 'var(--accent-secondary)',
                      }}
                    />
                  </div>
                  <div className="text-center leading-tight">
                    <div className={`text-[11px] ${isToday ? 'font-semibold text-[var(--ink)]' : 'text-[var(--muted)]'}`}>
                      {day.label}
                    </div>
                    <div className="font-mono-num text-[10px] text-[var(--muted)]">{day.shortDate}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[var(--danger)]" />
              <h2 className="font-serif-display text-sm font-bold text-[var(--ink)]">近 30 天红线扣分复盘</h2>
            </div>
            <span className="text-[11px] text-[var(--muted)]">按触发次数降序</span>
          </div>

          {metrics.penaltyStats.every((p) => p.count === 0) ? (
            <div className="rounded-xl border border-dashed border-[var(--line)] bg-[var(--surface)] py-8 text-center">
              <p className="text-sm font-medium text-[var(--accent-secondary)]">近 30 天红线零触发</p>
              <p className="text-xs text-[var(--muted)] mt-1">节奏保持得很稳，继续按既定作息推进即可</p>
            </div>
          ) : (
            <div className="space-y-2">
              {metrics.penaltyStats.map((item) => {
                const maxCnt = Math.max(1, metrics.penaltyStats[0].count);
                const pct = Math.round((item.count / maxCnt) * 100);
                return (
                  <div key={item.key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className={item.count > 0 ? 'text-[var(--ink)] font-medium' : 'text-[var(--muted)]'}>
                        {item.label}
                      </span>
                      <span
                        className={`font-mono-num ${
                          item.count > 0 ? 'text-[var(--danger)] font-medium' : 'text-[var(--muted)]'
                        }`}
                      >
                        {item.count} 次
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: item.count > 0 ? 'var(--danger)' : 'transparent',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {showPlanModal && (
        <LongPlanModal
          initial={editingPlan}
          onSave={saveLongPlan}
          onClose={() => {
            setShowPlanModal(false);
            setEditingPlan(null);
          }}
        />
      )}
    </div>
  );
};
