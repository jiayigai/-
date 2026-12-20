import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BellRing,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Grid2x2,
  Maximize2,
  Plus,
  Printer,
  Trash2,
} from 'lucide-react';
import { useWorkbench } from '../context/WorkbenchContext';
import { EventModal, TaskModal } from '../components/Modals';
import { GeminiCommandBar } from '../components/GeminiCommandAssistant';
import type { CalendarEvent, ScoreRoutine, TaskItem, TaskProgressStep } from '../types/workbench';
import {
  addDays,
  blankDailySheet,
  calcDayScore,
  calcScoreGlobalStats,
  compareTasksDefault,
  emptyScoreRecord,
  evalFreqHygiene,
  formatDate,
  FREQ_HYGIENE_RULES,
  minutesOf,
  normalizeDailySheet,
  pad,
  taskProgress,
  TIME_BLOCKS,
  today,
  uid,
  weekday,
  weekStartOf,
} from '../utils/defaults';

interface CoreHabitDef {
  id: string;
  label: string;
  sub: string;
  isOn: (r: ScoreRoutine) => boolean;
  toggle: (r: ScoreRoutine, next: boolean) => void;
}

const CORE_HABITS: CoreHabitDef[] = [
  {
    id: 'earlySleep',
    label: '早睡早起',
    sub: '按时入睡',
    isOn: (r) => Boolean(r.sleepOnTime),
    toggle: (r, next) => {
      r.sleepOnTime = next;
    },
  },
  {
    id: 'phoneControl',
    label: '手机节制',
    sub: '醒来与躺卧不刷',
    isOn: (r) => Boolean(r.wakeNoPhone && r.noLyingPhone),
    toggle: (r, next) => {
      r.wakeNoPhone = next;
      r.noLyingPhone = next;
    },
  },
  {
    id: 'keepTidy',
    label: '保持整洁',
    sub: '桌面物品归位',
    isOn: (r) => Boolean(r.tidy),
    toggle: (r, next) => {
      r.tidy = next;
    },
  },
  {
    id: 'cleanDiet',
    label: '饮食健康',
    sub: '三餐干净饮食',
    isOn: (r) => Boolean(r.cleanDiet),
    toggle: (r, next) => {
      r.cleanDiet = next;
    },
  },
];

interface HomeViewProps {
  onOpenAiAssistant?: () => void;
}

export const HomeView: React.FC<HomeViewProps> = ({ onOpenAiAssistant }) => {
  const {
    state,
    setPage,
    updateDailySheet,
    updateWeeklyGoal,
    addMemo,
    updateMemo,
    deleteMemo,
    saveTask,
    toggleTask,
    setTaskProgress,
    saveEvent,
    mutateScoreRecord,
    toast,
  } = useWorkbench();

  const todayStr = today();
  const tomorrowStr = addDays(todayStr, 1);
  const [selectedDate, setSelectedDate] = useState<string>(() => today());

  const t = selectedDate;
  const isToday = t === todayStr;
  const isTomorrow = t === tomorrowStr;
  const weekStart = weekStartOf(t);
  const daily = state.daily[t] ? normalizeDailySheet(state.daily[t]) : blankDailySheet();
  const weekGoal = state.weeklyGoals[weekStart] || '';

  const [editingTask, setEditingTask] = useState<Partial<TaskItem> | null>(null);
  const [editingEvent, setEditingEvent] = useState<Partial<CalendarEvent> | null>(null);
  const [newTodoDrafts, setNewTodoDrafts] = useState<Record<number, string>>({});
  const [newMemoDraft, setNewMemoDraft] = useState('');

  const MAX_HOME_MEMO_ROWS = 4;
  const persistentMemos = state.memos || [];
  const visibleMemos = persistentMemos.slice(0, MAX_HOME_MEMO_ROWS);
  const totalMemoLines = persistentMemos.reduce(
    (sum, m) => sum + Math.max(1, m.content.split(/\r?\n/).length),
    0,
  );
  const memoOverflows = persistentMemos.length > MAX_HOME_MEMO_ROWS || totalMemoLines > MAX_HOME_MEMO_ROWS;

  const handleQuickAddMemo = () => {
    const trimmed = newMemoDraft.trim();
    if (!trimmed) return;
    addMemo(trimmed);
    setNewMemoDraft('');
    toast('已加入备忘录（永久保留）');
  };

  const jumpDate = (nextDate: string) => {
    if (!nextDate) return;
    setSelectedDate(nextDate);
    setNewTodoDrafts({});
  };

  const todayTasks = useMemo(
    () => state.tasks.filter((task) => !task.deleted && task.due === t),
    [state.tasks, t],
  );
  const openTasks = useMemo(() => {
    return todayTasks
      .filter((task) => !task.done)
      .sort(compareTasksDefault);
  }, [todayTasks]);

  const todayEvents = useMemo(
    () => state.events.filter((e) => e.date === t),
    [state.events, t],
  );

  const hs = state.habitScore;
  const homeScoreRec = hs.records[t] || emptyScoreRecord(t, hs.rules);
  const homeDayScore = hs.records[t]?.scoreSnapshot || calcDayScore(homeScoreRec, hs.rules.weights, hs.rules, t, hs.records);
  const homeGlobal = useMemo(() => calcScoreGlobalStats(hs, todayStr), [hs, todayStr]);
  const dueHygieneReminders = useMemo(() => {
    if (!isToday) return [];
    const ev = evalFreqHygiene(t, hs.records[t], hs.records, hs.rules.weights);
    return FREQ_HYGIENE_RULES.map((rule) => ({ rule, info: ev.details[rule.field] })).filter(
      ({ info }) => info && info.needsReminder && !info.doneToday,
    );
  }, [hs.records, hs.rules.weights, isToday, t]);

  const todoSlots = useMemo(() => {
    const list = openTasks.slice(0, 7);
    const blanks = Math.max(0, 7 - list.length);
    return [...list, ...Array<TaskItem | null>(blanks).fill(null)].slice(0, 7);
  }, [openTasks]);

  const createInlineTodo = (slotIdx: number, raw: string) => {
    const text = raw.trim();
    if (!text) return;
    const created: TaskItem = {
      id: uid(),
      title: text,
      note: '',
      due: t,
      time: '',
      priority: 'medium',
      tags: [],
      repeat: 'none',
      quadrant: 'q2',
      done: false,
      completedAt: null,
      createdAt: new Date().toISOString(),
      deleted: false,
      deletedAt: null,
      subtasks: [],
      focusMinutes: 0,
    };
    saveTask(created);
    setNewTodoDrafts((prev) => ({ ...prev, [slotIdx]: '' }));
    toast(isToday ? '已加入今日待办' : `已加入 ${formatDate(t)} 待办`);
  };

  const doneCount = todayTasks.filter((task) => task.done).length;

  return (
    <div className="max-w-[960px] mx-auto">
      {/* Toolbar with Date Switcher */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] overflow-hidden">
            <button
              type="button"
              aria-label="前一天"
              onClick={() => jumpDate(addDays(t, -1))}
              className="px-2.5 py-1.5 text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <input
              type="date"
              aria-label="选择日期"
              value={t}
              onChange={(e) => jumpDate(e.target.value)}
              className="bg-transparent px-2 py-1.5 text-xs font-mono-num text-[var(--ink)] focus:outline-none"
            />
            <button
              type="button"
              aria-label="后一天"
              onClick={() => jumpDate(addDays(t, 1))}
              className="px-2.5 py-1.5 text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] transition-colors"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-[var(--surface-subtle)] border border-[var(--line)]">
            <button
              type="button"
              onClick={() => jumpDate(todayStr)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                isToday
                  ? 'bg-[var(--surface-strong)] text-[var(--ink)] shadow-2xs'
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              今天
            </button>
            <button
              type="button"
              onClick={() => jumpDate(tomorrowStr)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                isTomorrow
                  ? 'bg-[var(--surface-strong)] text-[var(--ink)] shadow-2xs'
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              明天
            </button>
          </div>

          <div className="hidden sm:flex items-center gap-2 text-xs text-[var(--muted)] tabular-nums ml-1">
            <span>{weekday(t)}</span>
            <span aria-hidden="true">·</span>
            <span>
              {doneCount} / {todayTasks.length} 已完成
            </span>
            <span aria-hidden="true">·</span>
            <span>{openTasks.length} 件待办</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="px-3.5 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>打印 / 存为 PDF</span>
        </button>
      </div>

      {/* Multimodal Gemini AI Quick Command Bar (text / voice / image) */}
      <GeminiCommandBar onOpenModal={onOpenAiAssistant} />

      {/* Printable A4 Paper Sheet */}
      <section
        aria-label="每日计划纸面"
        className="daily-paper-sheet rounded-xl border border-[var(--paper-line)] bg-[var(--paper)] text-[var(--paper-ink)] p-4 sm:p-6 shadow-sm"
      >
        {/* Sheet Head */}
        <header className="grid grid-cols-1 md:grid-cols-[1fr_220px] gap-4 md:gap-6 items-start">
          <div>
            <div className="flex items-baseline gap-3 mb-3">
              <h1 className="font-serif-display text-2xl sm:text-3xl font-bold tracking-wider">每日计划</h1>
              <span className="text-[11px] tracking-[0.22em] text-[var(--paper-muted)] uppercase">Daily Plan</span>
            </div>

            <div className="flex flex-wrap items-baseline gap-2 pb-1.5 border-b border-dashed border-[var(--paper-line)] text-xs">
              <span className="tabular-nums font-medium">{formatDate(t, true)}</span>
              <span className="text-[var(--paper-muted)]">·</span>
              <span>{weekday(t)}</span>
              <span className="text-[var(--paper-muted)]">·</span>
              <span className="text-[var(--paper-muted)]">天气</span>
              <input
                value={daily.weather}
                maxLength={16}
                placeholder="晴"
                onChange={(e) =>
                  updateDailySheet(t, (s) => ({ ...s, weather: e.target.value }))
                }
                className="w-24 bg-transparent border-0 border-b border-dashed border-[var(--paper-line)] px-1 py-0.5 text-xs focus:outline-none focus:border-[var(--paper-accent)]"
              />
            </div>

            <div className="flex items-baseline gap-2.5 mt-3">
              <span className="text-[11px] text-[var(--paper-muted)] shrink-0">本周目标</span>
              <input
                value={weekGoal}
                maxLength={80}
                placeholder="这一周想推进的一件大事"
                onChange={(e) => updateWeeklyGoal(weekStart, e.target.value)}
                className="flex-1 bg-transparent border-0 border-b border-dashed border-[var(--paper-line)] px-1 py-0.5 text-xs focus:outline-none focus:border-[var(--paper-accent)]"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-[var(--paper-muted)] mb-1.5">今日关键词</label>
            <textarea
              rows={3}
              maxLength={60}
              value={daily.keyword}
              placeholder="一句话写下今天的重心"
              onChange={(e) =>
                updateDailySheet(t, (s) => ({ ...s, keyword: e.target.value }))
              }
              className="w-full rounded-md bg-[var(--paper-accent-soft)] border border-transparent focus:border-[var(--paper-accent)] focus:bg-transparent px-2.5 py-2 text-xs leading-relaxed resize-none focus:outline-none"
            />
          </div>
        </header>

        {/* Double rule divider */}
        <div className="h-1 my-4 border-t-2 border-[var(--paper-ink)] border-b border-[var(--paper-line)]" />

        {/* Main 2-column body */}
        <div className="grid grid-cols-1 md:grid-cols-[1.06fr_1fr] gap-7 items-stretch">
          {/* Left: 5 Workday Time Blocks */}
          <section className="flex flex-col">
            <div className="flex items-center gap-2 mb-2.5">
              <span className="w-2 h-2 bg-[var(--paper-accent)] shrink-0" />
              <h2 className="text-xs font-bold tracking-wider">时间块</h2>
              <span className="ml-auto text-[10px] tracking-[0.2em] text-[var(--paper-muted)] uppercase">
                Time Blocks
              </span>
            </div>

            <div className="flex-1 flex flex-col">
              {todayEvents.some((ev) => !ev.start && !ev.end) && (
                <div className="py-2 px-1.5 border-b border-dashed border-[var(--paper-line)] space-y-1">
                  <div className="text-[10px] font-medium text-[var(--paper-muted)]">全天日程</div>
                  {todayEvents
                    .filter((ev) => !ev.start && !ev.end)
                    .map((ev) => (
                      <div
                        key={ev.id}
                        onClick={() => setEditingEvent(ev)}
                        className="flex items-center gap-1.5 text-xs rounded px-1 py-0.5 hover:bg-[var(--paper-accent-soft)] cursor-pointer"
                      >
                        <span className="w-1.5 h-1.5 rotate-45 bg-[var(--paper-accent)] shrink-0" />
                        <span className="flex-1 truncate font-medium">{ev.title}</span>
                        <span className="font-mono-num text-[10px] text-[var(--paper-muted)] shrink-0">全天</span>
                      </div>
                    ))}
                </div>
              )}
              {TIME_BLOCKS.map((block) => {
                const from = minutesOf(block.start);
                const to = minutesOf(block.end);
                const items = [
                  ...todayTasks
                    .filter((task) => task.time && minutesOf(task.time) >= from && minutesOf(task.time) < to)
                    .map((task) => ({ kind: 'task' as const, task, at: task.time })),
                  ...todayEvents
                    .filter((ev) => {
                      const anchor = ev.start || ev.end;
                      return Boolean(anchor) && minutesOf(anchor) >= from && minutesOf(anchor) < to;
                    })
                    .map((ev) => ({ kind: 'event' as const, ev, at: ev.start || ev.end })),
                ].sort((a, b) => a.at.localeCompare(b.at));

                return (
                  <div
                    key={block.id}
                    onClick={() => setEditingTask({ due: t, time: block.defaultTime })}
                    title={`点击添加「${block.label}」的安排`}
                    className="group flex-1 grid grid-cols-[78px_1fr] gap-2.5 items-start min-h-[68px] py-2 px-1.5 border-b border-dashed border-[var(--paper-line)] hover:bg-[var(--paper-accent-soft)] cursor-pointer transition-colors"
                  >
                    <div className="pt-0.5 leading-snug">
                      <div className="text-xs font-semibold text-[var(--paper-ink)]">{block.label}</div>
                      <div className="text-[10px] font-mono-num text-[var(--paper-muted)] mt-0.5">
                        {block.rangeText}
                      </div>
                    </div>
                    <div className="space-y-1 min-w-0">
                      {items.length > 0 ? (
                        items.map((item) =>
                          item.kind === 'task' ? (
                            <div
                              key={item.task.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingTask(item.task);
                              }}
                              className="flex items-center gap-1.5 text-xs rounded px-1 py-0.5 hover:bg-[var(--paper-accent-soft)]"
                            >
                              <button
                                type="button"
                                aria-label="切换任务完成状态"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleTask(item.task.id);
                                }}
                                className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${
                                  item.task.done
                                    ? 'bg-[var(--paper-accent)] border-[var(--paper-accent)] text-white'
                                    : 'border-[var(--paper-rule)]'
                                }`}
                              >
                                {item.task.done && <Check className="w-2.5 h-2.5" />}
                              </button>
                              {!item.task.done && item.task.rolledOverFrom && (
                                <span
                                  title={`未完成自动顺延（原定 ${item.task.rolledOverFrom}）`}
                                  className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full bg-[var(--danger)] text-white text-[9px] font-bold shrink-0"
                                >
                                  !
                                </span>
                              )}
                              <span
                                className={`flex-1 truncate ${
                                  item.task.done ? 'line-through text-[var(--paper-muted)]' : ''
                                }`}
                              >
                                {item.task.title}
                              </span>
                              <span className="font-mono-num text-[10px] text-[var(--paper-muted)] shrink-0">
                                {item.task.time}
                              </span>
                            </div>
                          ) : (
                            <div
                              key={item.ev.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingEvent(item.ev);
                              }}
                              className="flex items-center gap-1.5 text-xs rounded px-1 py-0.5 hover:bg-[var(--paper-accent-soft)]"
                            >
                              <span className="w-1.5 h-1.5 rotate-45 bg-[var(--paper-accent)] shrink-0" />
                              <span className="flex-1 truncate font-medium">{item.ev.title}</span>
                              <span className="font-mono-num text-[10px] text-[var(--paper-muted)] shrink-0">
                                {item.ev.start && item.ev.end
                                  ? `${item.ev.start}–${item.ev.end}`
                                  : item.ev.start
                                    ? item.ev.start
                                    : `截止 ${item.ev.end}`}
                              </span>
                            </div>
                          ),
                        )
                      ) : (
                        <span className="text-[10px] text-[var(--paper-accent)] opacity-0 group-hover:opacity-100 transition-opacity">
                          + 添加安排
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Right column */}
          <div className="flex flex-col space-y-4">
            {/* Top 3 (strictly independent from To-do list) */}
            <section>
              <div className="flex items-center gap-2 mb-2">
                <span className="w-2 h-2 bg-[var(--paper-accent)] shrink-0" />
                <h2 className="text-xs font-bold tracking-wider">三件要事</h2>
                <span className="ml-auto text-[10px] tracking-[0.2em] text-[var(--paper-muted)] uppercase">
                  Top 3
                </span>
              </div>
              {[0, 1, 2].map((i) => {
                const item = daily.top3[i] || { text: '', done: false };
                return (
                  <div
                    key={i}
                    className="grid grid-cols-[20px_1fr_20px] gap-2 items-center py-1.5 border-b border-dashed border-[var(--paper-line)]"
                  >
                    <span
                      className={`w-4 h-4 rounded-full text-[10px] font-mono-num flex items-center justify-center ${
                        item.done
                          ? 'border border-[var(--paper-accent)] text-[var(--paper-accent)]'
                          : 'bg-[var(--paper-accent)] text-white dark:text-[#1f211d]'
                      }`}
                    >
                      {i + 1}
                    </span>
                    <input
                      value={item.text}
                      maxLength={60}
                      placeholder={i === 0 ? '独立填写今日最重要的那一件' : ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateDailySheet(t, (s) => {
                          const nextTop3 = [...s.top3];
                          nextTop3[i] = { ...nextTop3[i], text: val };
                          return { ...s, top3: nextTop3 };
                        });
                      }}
                      className={`w-full bg-transparent text-xs focus:outline-none ${
                        item.done ? 'line-through text-[var(--paper-muted)]' : ''
                      }`}
                    />
                    <button
                      type="button"
                      aria-label={`标记第 ${i + 1} 件要事完成`}
                      onClick={() =>
                        updateDailySheet(
                          t,
                          (s) => {
                            const nextTop3 = [...s.top3];
                            nextTop3[i] = { ...nextTop3[i], done: !nextTop3[i].done };
                            return { ...s, top3: nextTop3 };
                          },
                          true,
                        )
                      }
                      className={`w-4 h-4 rounded border flex items-center justify-center ${
                        item.done
                          ? 'bg-[var(--paper-accent)] border-[var(--paper-accent)] text-white'
                          : 'border-[var(--paper-rule)]'
                      }`}
                    >
                      {item.done && <Check className="w-2.5 h-2.5" />}
                    </button>
                  </div>
                );
              })}
            </section>

            {/* Independent To-do List */}
            <section className="pt-3 border-t border-[var(--paper-rule)]">
              <div className="flex items-center gap-2 mb-2">
                <span className="w-2 h-2 bg-[var(--paper-accent)] shrink-0" />
                <h2 className="text-xs font-bold tracking-wider">待办清单</h2>
                <span className="ml-auto text-[10px] tracking-[0.2em] text-[var(--paper-muted)] uppercase">
                  To-do
                </span>
              </div>
              {todoSlots.map((task, idx) =>
                task ? (
                  <div
                    key={`${t}-${task.id}`}
                    className="group grid grid-cols-[18px_1fr_auto_20px] gap-1.5 items-center py-1.5 border-b border-dashed border-[var(--paper-line)]"
                  >
                    <button
                      type="button"
                      aria-label="完成待办"
                      onClick={() => toggleTask(task.id)}
                      className="w-3.5 h-3.5 rounded border border-[var(--paper-rule)] hover:border-[var(--paper-accent)] flex items-center justify-center"
                    />
                    <div className="flex items-center gap-1.5 min-w-0">
                      {!task.done && task.rolledOverFrom && (
                        <span
                          title={`未完成自动顺延（原定 ${task.rolledOverFrom}）`}
                          className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[var(--danger)] text-white text-[10px] font-bold shrink-0"
                        >
                          !
                        </span>
                      )}
                      <input
                        defaultValue={task.title}
                        onBlur={(e) => {
                          const val = e.target.value.trim();
                          if (!val) {
                            e.target.value = task.title;
                          } else if (val !== task.title) {
                            saveTask({ ...task, title: val });
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                        }}
                        className="w-full min-w-0 bg-transparent text-xs focus:outline-none"
                      />
                    </div>
                    {(() => {
                      const prog = taskProgress(task);
                      const steps: Array<[TaskProgressStep, string]> = [
                        [25, '¼'],
                        [50, '½'],
                        [75, '¾'],
                      ];
                      return (
                        <div
                          className={`no-print inline-flex items-center gap-0.5 transition-opacity ${
                            prog > 0 ? 'opacity-100' : 'opacity-45 group-hover:opacity-100'
                          }`}
                        >
                          {steps.map(([step, label]) => (
                            <button
                              key={step}
                              type="button"
                              title={`推进至 ${step}%`}
                              onClick={() => setTaskProgress(task.id, step)}
                              className={`px-1 py-0.2 rounded text-[10px] font-mono-num leading-tight transition-colors ${
                                prog === step
                                  ? 'bg-[var(--paper-accent)] text-white font-semibold'
                                  : prog > step
                                    ? 'bg-[var(--paper-accent)]/20 text-[var(--paper-accent)]'
                                    : 'text-[var(--paper-muted)] hover:bg-[var(--paper-accent-soft)] hover:text-[var(--paper-ink)]'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      );
                    })()}
                    <button
                      type="button"
                      title="编辑日期与优先级"
                      onClick={() => setEditingTask(task)}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 text-[var(--paper-muted)] hover:text-[var(--paper-accent)] p-0.5 transition-opacity"
                    >
                      <Edit3 className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <div
                    key={`blank-${idx}`}
                    className="grid grid-cols-[18px_1fr_22px] gap-2 items-center py-1.5 border-b border-dashed border-[var(--paper-line)]"
                  >
                    <span className="w-3.5 h-3.5 rounded border border-[var(--paper-line)]" />
                    <input
                      value={newTodoDrafts[idx] || ''}
                      onChange={(e) =>
                        setNewTodoDrafts((prev) => ({ ...prev, [idx]: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          createInlineTodo(idx, newTodoDrafts[idx] || '');
                        }
                      }}
                      onBlur={() => {
                        if ((newTodoDrafts[idx] || '').trim()) {
                          createInlineTodo(idx, newTodoDrafts[idx] || '');
                        }
                      }}
                      placeholder={idx === openTasks.length ? '写一条待办，回车新增' : ''}
                      className="w-full bg-transparent text-xs focus:outline-none"
                    />
                    <span />
                  </div>
                ),
              )}
              <p className="no-print text-[10px] text-[var(--paper-muted)] mt-2">
                与三件要事互相独立 · 直接在横线上输入并回车即可新增今日待办
              </p>
            </section>

            {/* Core 4 Habits synced with Habit Score v2.1 */}
            <section className="pt-2.5 border-t border-[var(--paper-rule)]">
              <div className="flex items-center gap-2 mb-2">
                <span className="w-2 h-2 bg-[var(--paper-accent)] shrink-0" />
                <h2 className="text-xs font-bold tracking-wider">核心习惯</h2>
                <span className="ml-auto text-[10px] tracking-[0.2em] text-[var(--paper-muted)] uppercase">
                  Core Habits
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {CORE_HABITS.map((habit) => {
                  const on = habit.isOn(homeScoreRec.routine);
                  return (
                    <button
                      key={habit.id}
                      type="button"
                      onClick={() =>
                        mutateScoreRecord(t, (rec) => {
                          habit.toggle(rec.routine, !on);
                        })
                      }
                      className={`rounded-md border px-2.5 py-2 text-left flex items-center gap-2 transition-colors ${
                        on
                          ? 'border-[var(--paper-accent)] bg-[var(--paper-accent-soft)] text-[var(--paper-ink)]'
                          : 'border-dashed border-[var(--paper-line)] hover:border-[var(--paper-rule)] text-[var(--paper-ink)]'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                          on
                            ? 'bg-[var(--paper-accent)] border-[var(--paper-accent)] text-white animate-check-pop'
                            : 'border-[var(--paper-rule)]'
                        }`}
                      >
                        {on && <Check className="w-2.5 h-2.5" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold leading-tight truncate">{habit.label}</span>
                        <span className="block text-[10px] text-[var(--paper-muted)] leading-tight truncate mt-0.5">
                          {habit.sub}
                        </span>
                      </span>
                    </button>
                  );
                })}
                {dueHygieneReminders.length > 0 && (
                  <div className="no-print col-span-2 rounded-md border border-[var(--paper-accent)]/45 bg-[var(--paper-accent-soft)] px-2.5 py-2 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--paper-accent)]">
                      <BellRing className="w-3.5 h-3.5 shrink-0" />
                      <span>周期习惯自动提醒（已同步今日待办）</span>
                    </div>
                    <div className="space-y-1">
                      {dueHygieneReminders.map(({ rule, info }) => (
                        <div key={rule.field} className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="truncate text-[var(--paper-ink)]">
                            {rule.label} · {info.gap !== null && info.gap > rule.penaltyAfterDays ? `已超 ${info.gap} 天` : '明日即扣分'}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              mutateScoreRecord(t, (rec) => {
                                rec.routine[rule.field] = true;
                              })
                            }
                            className="px-2 py-0.5 rounded border border-[var(--paper-accent)] text-[10px] font-medium text-[var(--paper-accent)] hover:bg-[var(--paper-accent)] hover:text-white shrink-0 transition-colors"
                          >
                            完成
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setPage('score')}
                  className="col-span-2 flex items-center justify-between pt-1.5 mt-0.5 border-t border-dashed border-[var(--paper-line)] text-xs text-[var(--paper-accent)] hover:underline"
                >
                  <span className="font-mono-num">
                    今日 {homeDayScore.net >= 0 ? '+' : ''}
                    {homeDayScore.net} 分 · 可用积分 {homeGlobal.availablePts}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </section>

            {/* Persistent Numbered Memo (never disappears unless explicitly deleted) */}
            <section className="pt-3 border-t border-[var(--paper-rule)] flex-1 flex flex-col">
              <div className="flex items-center gap-2 mb-2">
                <span className="w-2 h-2 bg-[var(--paper-accent)] shrink-0" />
                <h2 className="text-xs font-bold tracking-wider">备忘录</h2>
                {persistentMemos.length > 0 && (
                  <span className="text-[10px] font-mono-num text-[var(--paper-muted)]">
                    {persistentMemos.length} 条
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setPage('memos')}
                  title="打开全屏备忘录"
                  className="no-print ml-auto inline-flex items-center gap-1 text-[10px] font-medium text-[var(--paper-accent)] hover:underline"
                >
                  <Maximize2 className="w-3 h-3" /> 全屏备忘录
                </button>
              </div>

              <div className="space-y-0.5 flex-1">
                {visibleMemos.map((memo, idx) => {
                  const firstLine = memo.content.split(/\r?\n/)[0] || memo.content;
                  const isMultiLine = memo.content.includes('\n');
                  return (
                    <div
                      key={memo.id}
                      className="group grid grid-cols-[20px_1fr_auto] gap-1.5 items-center py-1 border-b border-dashed border-[var(--paper-line)]"
                    >
                      <span className="font-mono-num text-[11px] font-semibold text-[var(--paper-accent)]">
                        {idx + 1}.
                      </span>
                      {isMultiLine ? (
                        <button
                          type="button"
                          onClick={() => setPage('memos')}
                          title="多行备忘，点击进入全屏备忘录查看编辑"
                          className="text-left text-xs truncate text-[var(--paper-ink)] hover:text-[var(--paper-accent)]"
                        >
                          {firstLine}…
                        </button>
                      ) : (
                        <input
                          key={`${memo.id}-${memo.updatedAt}`}
                          defaultValue={memo.content}
                          onBlur={(e) => {
                            const nextVal = e.target.value.trim();
                            if (!nextVal) {
                              e.target.value = memo.content;
                            } else if (nextVal !== memo.content) {
                              updateMemo(memo.id, nextVal);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                          }}
                          className="w-full min-w-0 bg-transparent text-xs focus:outline-none"
                        />
                      )}
                      <div className="no-print flex items-center gap-0.5 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity shrink-0">
                        <button
                          type="button"
                          title="加入日程"
                          aria-label={`将第 ${idx + 1} 条备忘加入日程`}
                          onClick={() =>
                            setEditingEvent({
                              title: firstLine.slice(0, 80),
                              date: t,
                              start: '',
                              end: '',
                              note: memo.content,
                              color: 'rose',
                            })
                          }
                          className="p-1 rounded text-[var(--paper-muted)] hover:text-[var(--paper-accent)] hover:bg-[var(--paper-accent-soft)]"
                        >
                          <CalendarPlus className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          title="加入四象限"
                          aria-label={`将第 ${idx + 1} 条备忘加入四象限`}
                          onClick={() =>
                            setEditingTask({
                              title: firstLine.slice(0, 120),
                              due: t,
                              time: '',
                              note: memo.content,
                              quadrant: 'q1',
                              priority: 'high',
                              tags: ['备忘录'],
                            })
                          }
                          className="p-1 rounded text-[var(--paper-muted)] hover:text-[var(--paper-accent)] hover:bg-[var(--paper-accent-soft)]"
                        >
                          <Grid2x2 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          title="删除备忘"
                          aria-label={`删除第 ${idx + 1} 条备忘`}
                          onClick={() => deleteMemo(memo.id)}
                          className="p-1 rounded text-[var(--paper-muted)] hover:text-[var(--danger)] hover:bg-[var(--paper-accent-soft)]"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}

                {/* Quick Add Row */}
                <div className="no-print grid grid-cols-[20px_1fr_auto] gap-1.5 items-center py-1 border-b border-dashed border-[var(--paper-line)]">
                  <span className="font-mono-num text-[10px] text-[var(--paper-muted)]">
                    {persistentMemos.length + 1}.
                  </span>
                  <input
                    value={newMemoDraft}
                    onChange={(e) => setNewMemoDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleQuickAddMemo();
                      }
                    }}
                    placeholder="记一条备忘，回车添加（不删不消失）…"
                    className="w-full min-w-0 bg-transparent text-xs focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={!newMemoDraft.trim()}
                    onClick={handleQuickAddMemo}
                    aria-label="添加备忘"
                    className="p-1 rounded text-[var(--paper-accent)] hover:bg-[var(--paper-accent-soft)] disabled:opacity-35"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {memoOverflows ? (
                <button
                  type="button"
                  onClick={() => setPage('memos')}
                  className="no-print mt-2 w-full rounded-md border border-[var(--paper-accent)]/40 bg-[var(--paper-accent-soft)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--paper-accent)] hover:opacity-90 flex items-center justify-between transition-opacity"
                >
                  <span>
                    已超出 {MAX_HOME_MEMO_ROWS} 行（共 {persistentMemos.length} 条）· 查看全屏备忘录
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                </button>
              ) : (
                <p className="no-print text-[10px] text-[var(--paper-muted)] mt-1.5">
                  永久保留除非主动删除 · 悬停条目可一键加入日程或四象限
                </p>
              )}
            </section>
          </div>
        </div>

        {/* Footer: Review / Tomorrow / Mood */}
        <footer className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-5 pt-4 border-t-2 border-[var(--paper-ink)]">
          <section>
            <div className="flex items-center gap-2 mb-2">
              <h2 className="text-xs font-bold tracking-wider">今日复盘</h2>
              <span className="text-[10px] tracking-[0.18em] text-[var(--paper-muted)] uppercase">Review</span>
            </div>
            {(
              [
                ['done', '做到'],
                ['missed', '没做到'],
                ['reason', '原因'],
                ['improve', '改进'],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="grid grid-cols-[44px_1fr] gap-2 items-center py-1">
                <span className="text-[11px] font-semibold">{label}</span>
                <input
                  maxLength={80}
                  value={daily.review[key] || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateDailySheet(t, (s) => ({
                      ...s,
                      review: { ...s.review, [key]: val },
                    }));
                  }}
                  className="w-full bg-transparent border-0 border-b border-dashed border-[var(--paper-line)] py-0.5 text-xs focus:outline-none focus:border-[var(--paper-accent)]"
                />
              </div>
            ))}
          </section>

          <section>
            <div className="flex items-center gap-2 mb-2">
              <h2 className="text-xs font-bold tracking-wider">明日重点</h2>
              <span className="text-[10px] tracking-[0.18em] text-[var(--paper-muted)] uppercase">Tomorrow</span>
            </div>
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="grid grid-cols-[20px_1fr] gap-2 items-center py-1.5 border-b border-dashed border-[var(--paper-line)]"
              >
                <span className="font-mono-num text-[10px] text-[var(--paper-muted)]">{pad(idx + 1)}</span>
                <input
                  maxLength={60}
                  value={daily.tomorrow[idx] || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateDailySheet(t, (s) => {
                      const next = [...s.tomorrow];
                      next[idx] = val;
                      return { ...s, tomorrow: next };
                    });
                  }}
                  className="w-full bg-transparent text-xs focus:outline-none"
                />
              </div>
            ))}
          </section>

          <section>
            <div className="flex items-center gap-2 mb-2">
              <h2 className="text-xs font-bold tracking-wider">状态</h2>
              <span className="text-[10px] tracking-[0.18em] text-[var(--paper-muted)] uppercase">Mood</span>
            </div>
            {(
              [
                ['energy', '精力', '弱 → 强'],
                ['focus', '专注', '散 → 聚'],
              ] as const
            ).map(([field, label, hint]) => (
              <div key={field} className="grid grid-cols-[34px_auto_1fr] gap-2.5 items-center py-1.5">
                <span className="text-[11px] font-semibold">{label}</span>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      aria-label={`${label} ${n} 分`}
                      onClick={() =>
                        updateDailySheet(
                          t,
                          (s) => ({ ...s, [field]: s[field] === n ? 0 : n }),
                          true,
                        )
                      }
                      className={`w-3.5 h-3.5 rounded-full border transition-colors ${
                        daily[field] >= n
                          ? 'bg-[var(--paper-accent)] border-[var(--paper-accent)]'
                          : 'border-[var(--paper-rule)]'
                      }`}
                    />
                  ))}
                </div>
                <span className="text-[10px] text-[var(--paper-muted)] text-right">{hint}</span>
              </div>
            ))}
            <div className="grid grid-cols-[34px_1fr] gap-2.5 items-center py-1">
              <span className="text-[11px] font-semibold">心情</span>
              <input
                maxLength={20}
                placeholder="平静 / 充实"
                value={daily.mood}
                onChange={(e) => updateDailySheet(t, (s) => ({ ...s, mood: e.target.value }))}
                className="w-full bg-transparent border-0 border-b border-dashed border-[var(--paper-line)] py-0.5 text-xs focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-[34px_1fr] gap-2.5 items-center py-1">
              <span className="text-[11px] font-semibold">感恩</span>
              <input
                maxLength={60}
                placeholder="今天想谢谢的一件事"
                value={daily.gratitude}
                onChange={(e) => updateDailySheet(t, (s) => ({ ...s, gratitude: e.target.value }))}
                className="w-full bg-transparent border-0 border-b border-dashed border-[var(--paper-line)] py-0.5 text-xs focus:outline-none"
              />
            </div>
          </section>
        </footer>
      </section>

      {editingTask && (
        <TaskModal
          initial={editingTask}
          onSave={saveTask}
          onClose={() => setEditingTask(null)}
        />
      )}
      {editingEvent && (
        <EventModal
          initial={editingEvent}
          defaultDate={t}
          onSave={saveEvent}
          onClose={() => setEditingEvent(null)}
        />
      )}
    </div>
  );
};
