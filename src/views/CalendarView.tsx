import React, { useMemo, useState } from 'react';
import {
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Plus,
  Repeat,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useWorkbench } from '../context/WorkbenchContext';
import { EventModal, LongPlanModal, TaskModal } from '../components/Modals';
import type {
  AccentKey,
  CalendarEvent,
  LongPlan,
  LongPlanRoutine,
  TaskItem,
} from '../types/workbench';
import {
  addDays,
  formatDate,
  fromISO,
  iso,
  planCovers,
  planProgress,
  today,
  uid,
  weekday,
} from '../utils/defaults';
import {
  formatRoutineCadenceLabel,
  inferRoutinesFromExistingPlan,
  isRoutineScheduledOnDate,
} from '../utils/obsidianMarkdown';

const EVENT_BG: Record<AccentKey, string> = {
  rose: 'bg-[#b78f8b]/25 text-[var(--ink)]',
  sage: 'bg-[#8f9e85]/28 text-[var(--ink)]',
  sand: 'bg-[#b89f79]/28 text-[var(--ink)]',
  lavender: 'bg-[#9994ad]/28 text-[var(--ink)]',
};

const PLAN_BORDER: Record<AccentKey, string> = {
  rose: 'border-l-[#b78f8b] bg-[#b78f8b]/10',
  sage: 'border-l-[#8f9e85] bg-[#8f9e85]/12',
  sand: 'border-l-[#b89f79] bg-[#b89f79]/12',
  lavender: 'border-l-[#9994ad] bg-[#9994ad]/12',
};

const PLAN_DOT: Record<AccentKey, string> = {
  rose: 'bg-[#b78f8b]',
  sage: 'bg-[#8f9e85]',
  sand: 'bg-[#b89f79]',
  lavender: 'bg-[#9994ad]',
};

const CADENCE_PRIORITY: Record<LongPlanRoutine['cadence'], number> = {
  every_n_days: 0,
  weekly_n: 1,
  daily: 2,
};

export const CalendarView: React.FC = () => {
  const {
    state,
    saveEvent,
    deleteEvent,
    saveLongPlan,
    deleteLongPlan,
    toggleLongPlanRoutine,
    saveTask,
    toggleTask,
    toast,
  } = useWorkbench();

  const [cursor, setCursor] = useState(`${today().slice(0, 7)}-01`);
  const [selectedDate, setSelectedDate] = useState(today());
  const [editingEvent, setEditingEvent] = useState<Partial<CalendarEvent> | null>(null);
  const [editingLongPlan, setEditingLongPlan] = useState<LongPlan | null>(null);
  const [creatingLongPlan, setCreatingLongPlan] = useState(false);
  const [editingTask, setEditingTask] = useState<Partial<TaskItem> | null>(null);
  const [confirmDeletePlanId, setConfirmDeletePlanId] = useState<string | null>(null);
  const [confirmDeleteEventId, setConfirmDeleteEventId] = useState<string | null>(null);

  const cursorDate = fromISO(cursor);
  const year = cursorDate.getFullYear();
  const month = cursorDate.getMonth();

  const gridDays = useMemo(() => {
    const first = new Date(year, month, 1);
    const offset = (first.getDay() + 6) % 7;
    const start = new Date(year, month, 1 - offset);
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [year, month]);

  const activeTasks = useMemo(() => state.tasks.filter((t) => !t.deleted), [state.tasks]);
  const eventIdSet = useMemo(() => new Set(state.events.map((e) => e.id)), [state.events]);
  const eventLinkedTaskMap = useMemo(() => {
    const map = new Map<string, TaskItem>();
    for (const task of state.tasks) {
      if (task.recurrenceSourceId?.startsWith('ev_')) {
        map.set(task.recurrenceSourceId.slice(3), task);
      }
    }
    return map;
  }, [state.tasks]);
  const standaloneActiveTasks = useMemo(
    () =>
      activeTasks.filter(
        (t) => !(t.recurrenceSourceId?.startsWith('ev_') && eventIdSet.has(t.recurrenceSourceId.slice(3))),
      ),
    [activeTasks, eventIdSet],
  );

  const selectedEvents = useMemo(
    () =>
      state.events
        .filter((e) => e.date === selectedDate)
        .sort((a, b) => (a.start || a.end || '99:99').localeCompare(b.start || b.end || '99:99')),
    [state.events, selectedDate],
  );
  const selectedTasks = useMemo(
    () =>
      standaloneActiveTasks
        .filter((t) => t.due === selectedDate)
        .sort((a, b) => (a.time || '').localeCompare(b.time || '')),
    [standaloneActiveTasks, selectedDate],
  );
  const selectedLongPlans = useMemo(
    () => state.longPlans.filter((p) => planCovers(p, selectedDate)),
    [state.longPlans, selectedDate],
  );

  const totalPlanRoutines = useMemo(
    () => state.longPlans.reduce((sum, p) => sum + (p.routines?.length || 0), 0),
    [state.longPlans],
  );

  const shiftMonth = (delta: number) => {
    const d = fromISO(cursor);
    d.setMonth(d.getMonth() + delta);
    setCursor(`${iso(d).slice(0, 7)}-01`);
  };

  const jumpToPlan = (plan: LongPlan) => {
    const nowStr = today();
    const target = planCovers(plan, nowStr) ? nowStr : plan.start;
    setSelectedDate(target);
    setCursor(`${target.slice(0, 7)}-01`);
  };

  const schedulePlanRoutinesToEvents = (plansToSchedule: LongPlan[], label?: string) => {
    const existingKeys = new Set(
      state.events.map((e) => `${e.date}|${e.title.trim().toLowerCase()}`),
    );
    const nowStr = today();
    let created = 0;

    for (const plan of plansToSchedule) {
      const routines = plan.routines || [];
      if (routines.length === 0) continue;

      const baseStart = planCovers(plan, selectedDate)
        ? selectedDate
        : plan.end >= nowStr
          ? plan.start > nowStr
            ? plan.start
            : nowStr
          : plan.start;
      const horizonEnd = addDays(baseStart, 30);
      const windowEnd = plan.end < horizonEnd ? plan.end : horizonEnd;

      let cur = baseStart;
      let guard = 0;
      while (cur <= windowEnd && guard < 32) {
        for (const rt of routines) {
          if (!isRoutineScheduledOnDate(plan, rt, cur)) continue;
          const evTitle = `[${plan.title}] ${rt.title}`;
          const key = `${cur}|${evTitle.trim().toLowerCase()}`;
          if (existingKeys.has(key)) continue;
          existingKeys.add(key);
          saveEvent({
            id: uid(),
            title: evTitle,
            date: cur,
            start: '',
            end: '',
            color: plan.color,
            note: `按周期排程 · ${formatRoutineCadenceLabel(rt)}`,
          });
          created += 1;
        }
        cur = addDays(cur, 1);
        guard += 1;
      }
    }

    const prefix = label ? `「${label}」` : '长期计划';
    if (created > 0) {
      toast(`已为${prefix}按周期排入 ${created} 条日程（未来 30 天内）`);
    } else {
      toast(`${prefix}在该周期内的日程已全部排好，无新增重复项`);
    }
  };

  const applyInferredRoutines = (plan: LongPlan) => {
    const inferred = inferRoutinesFromExistingPlan(plan);
    if (inferred.length === 0) {
      setEditingLongPlan(plan);
      toast('未在文字中检测到明确频率，已打开编辑窗口供手动设置周期');
      return;
    }
    saveLongPlan({
      ...plan,
      routines: [...(plan.routines || []), ...inferred],
    });
    toast(`已为「${plan.title}」提取 ${inferred.length} 项周期执行计划`);
  };

  return (
    <div className="max-w-6xl mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
        <div>
          <h1 className="font-serif-display text-2xl font-bold text-[var(--ink)]">日历规划</h1>
          <p className="text-xs text-[var(--muted)] mt-1">
            日程、长期计划周期执行项与截止任务，一屏按周期总览
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            aria-label="上个月"
            className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] hover:bg-[var(--surface-subtle)]"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="font-serif-display text-base font-bold min-w-[120px] text-center tabular-nums">
            {year} 年 {month + 1} 月
          </span>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            aria-label="下个月"
            className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] hover:bg-[var(--surface-subtle)]"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              const t = today();
              setSelectedDate(t);
              setCursor(`${t.slice(0, 7)}-01`);
            }}
            className="px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] whitespace-nowrap"
          >
            回今天
          </button>
        </div>
      </div>

      {/* Long-Term Plan Cycle Overview Strip */}
      {state.longPlans.length > 0 && (
        <section className="mb-5 rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2">
              <Repeat className="w-3.5 h-3.5 text-[var(--accent-deep)]" />
              <span className="text-xs font-semibold text-[var(--ink)]">
                长期计划周期总览（{state.longPlans.length}）
              </span>
              <span className="text-[11px] text-[var(--muted)] hidden sm:inline">
                点击计划跳转到对应周期月份，或点右侧编辑调整起止日期与频率
              </span>
            </div>
            {totalPlanRoutines > 0 && (
              <button
                type="button"
                onClick={() => schedulePlanRoutinesToEvents(state.longPlans)}
                className="px-2.5 py-1 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent)]/10 text-[11px] font-medium text-[var(--accent-deep)] hover:bg-[var(--accent)]/15 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <CalendarPlus className="w-3.5 h-3.5" /> 全部按周期排入日程
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {state.longPlans.map((p) => {
              const rtCount = (p.routines || []).length;
              const activeNow = planCovers(p, selectedDate);
              return (
                <div
                  key={p.id}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                    activeNow
                      ? 'border-[var(--accent)]/50 bg-[var(--surface)]'
                      : 'border-[var(--line)] bg-[var(--surface)]/70 hover:border-[var(--line-strong)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => jumpToPlan(p)}
                    className="inline-flex items-center gap-1.5 text-left"
                    title={`跳转到 ${p.start} ~ ${p.end}`}
                  >
                    <span className={`w-2 h-2 rounded-full shrink-0 ${PLAN_DOT[p.color]}`} />
                    <span className="font-medium text-[var(--ink)] max-w-[140px] truncate">
                      {p.title}
                    </span>
                    <span className="font-mono-num text-[10px] text-[var(--muted)]">
                      {p.start.slice(5)}–{p.end.slice(5)}
                    </span>
                    <span className="text-[10px] text-[var(--accent-secondary)] font-medium">
                      {rtCount > 0 ? `${rtCount}项周期` : '未设频率'}
                    </span>
                  </button>
                  <button
                    type="button"
                    title={`编辑「${p.title}」的周期与执行频率`}
                    onClick={() => setEditingLongPlan(p)}
                    className="ml-0.5 text-[var(--muted)] hover:text-[var(--ink)] p-0.5"
                  >
                    <Edit3 className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[1.75fr_1fr] gap-5 items-start">
        {/* Monthly Grid */}
        <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] p-3 sm:p-4">
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5 mb-2">
            {['周一', '周二', '周三', '周四', '周五', '周六', '周日'].map((w) => (
              <div key={w} className="text-center text-[11px] font-medium text-[var(--muted)] py-1">
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {gridDays.map((d) => {
              const dateStr = iso(d);
              const isOther = d.getMonth() !== month;
              const isToday = dateStr === today();
              const isSel = dateStr === selectedDate;
              const dayEvents = state.events.filter((e) => e.date === dateStr);
              const dayPlans = state.longPlans.filter((p) => planCovers(p, dateStr));
              const dayTasks = standaloneActiveTasks.filter((t) => t.due === dateStr);

              const dayRoutines: Array<{
                plan: LongPlan;
                routine: LongPlanRoutine;
                done: boolean;
              }> = [];
              for (const p of dayPlans) {
                for (const rt of p.routines || []) {
                  if (isRoutineScheduledOnDate(p, rt, dateStr)) {
                    dayRoutines.push({
                      plan: p,
                      routine: rt,
                      done: (rt.logs || []).includes(dateStr),
                    });
                  }
                }
              }
              dayRoutines.sort(
                (a, b) =>
                  CADENCE_PRIORITY[a.routine.cadence] - CADENCE_PRIORITY[b.routine.cadence],
              );

              const visiblePlans = dayPlans.slice(0, dayRoutines.length > 0 ? 1 : 2);
              const visibleRoutines = dayRoutines.slice(0, 2);
              const hiddenRoutineCount = Math.max(0, dayRoutines.length - visibleRoutines.length);
              const visibleEvents = dayEvents.slice(0, 2);

              return (
                <div
                  key={dateStr}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedDate(dateStr)}
                  onDoubleClick={() => setEditingEvent({ date: dateStr })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedDate(dateStr);
                    }
                  }}
                  className={`group relative min-h-[78px] sm:min-h-[106px] rounded-xl border p-1.5 sm:p-2 text-left cursor-pointer transition-colors overflow-hidden ${
                    isOther ? 'opacity-40' : ''
                  } ${
                    isSel
                      ? 'border-[var(--accent)] bg-[var(--surface)]'
                      : 'border-transparent bg-[var(--surface)]/75 hover:border-[var(--line-strong)]'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span
                      className={`w-6 h-6 rounded-md font-mono-num text-[11px] flex items-center justify-center ${
                        isToday ? 'bg-[var(--accent)] text-white font-semibold' : 'text-[var(--ink)]'
                      }`}
                    >
                      {d.getDate()}
                    </span>
                    <button
                      type="button"
                      title="新增日程"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedDate(dateStr);
                        setEditingEvent({ date: dateStr });
                      }}
                      className="hidden sm:inline-flex opacity-0 group-hover:opacity-100 text-[var(--muted)] hover:text-[var(--ink)] p-0.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="space-y-0.5">
                    {visiblePlans.map((p) => (
                      <div
                        key={p.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedDate(dateStr);
                          setEditingLongPlan(p);
                        }}
                        title={`长期计划：${p.title}（${p.start} ~ ${p.end}）`}
                        className={`truncate rounded px-1 py-0.5 text-[10px] border-l-2 border border-dashed border-[var(--line-strong)] text-[var(--soft-ink)] ${PLAN_BORDER[p.color]}`}
                      >
                        {p.title}
                      </div>
                    ))}
                    {visibleRoutines.map(({ plan, routine, done }) => (
                      <div
                        key={`${plan.id}_${routine.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedDate(dateStr);
                          toggleLongPlanRoutine(plan.id, routine.id, dateStr);
                        }}
                        title={`${plan.title} · ${routine.title}（${formatRoutineCadenceLabel(routine)}，点击打卡）`}
                        className={`truncate rounded px-1 py-0.5 text-[10px] flex items-center gap-0.5 ${
                          done
                            ? 'bg-[var(--accent-secondary)]/18 text-[var(--muted)] line-through'
                            : EVENT_BG[plan.color]
                        }`}
                      >
                        <span className="shrink-0 font-mono-num">{done ? '✓' : '↻'}</span>
                        <span className="truncate">{routine.title}</span>
                      </div>
                    ))}
                    {hiddenRoutineCount > 0 && (
                      <div className="text-[9px] text-[var(--muted)] px-1 font-mono-num">
                        +{hiddenRoutineCount} 项周期
                      </div>
                    )}
                    {visibleEvents.map((ev) => (
                      <div
                        key={ev.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingEvent(ev);
                        }}
                        className={`truncate rounded px-1 py-0.5 text-[10px] ${EVENT_BG[ev.color]}`}
                      >
                        {(ev.start || ev.end) && (
                          <span className="hidden sm:inline font-mono-num mr-1">
                            {ev.start ? ev.start : `止${ev.end}`}
                          </span>
                        )}
                        {ev.title}
                      </div>
                    ))}
                    {dayEvents.length > visibleEvents.length && (
                      <div className="text-[9px] text-[var(--muted)] px-1 font-mono-num">
                        +{dayEvents.length - visibleEvents.length} 日程
                      </div>
                    )}
                  </div>

                  {dayTasks.length > 0 && (
                    <div className="flex items-center gap-1 mt-1.5">
                      {dayTasks.slice(0, 5).map((t) => (
                        <span
                          key={t.id}
                          title={t.title}
                          className={`w-1.5 h-1.5 rounded-full bg-[var(--accent)] ${
                            t.done ? 'opacity-25' : ''
                          }`}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Agenda Sidebar */}
        <aside className="rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] p-5 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-[var(--line)]">
            <div>
              <h2 className="font-serif-display text-base font-bold text-[var(--ink)]">
                {formatDate(selectedDate)} · {weekday(selectedDate)}
              </h2>
              {selectedDate === today() && (
                <span className="text-[11px] text-[var(--muted)]">今天</span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCreatingLongPlan(true)}
                className="px-2.5 py-1.5 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" /> 长期计划
              </button>
              <button
                type="button"
                onClick={() => setEditingEvent({ date: selectedDate })}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" /> 新增日程
              </button>
            </div>
          </div>

          {/* Long Plans & Periodic Routines */}
          <section>
            <h3 className="text-xs font-medium text-[var(--muted)] mb-2.5">
              长期计划与周期执行 · {selectedLongPlans.length}
            </h3>
            {selectedLongPlans.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">
                这一天没有进行中的长期计划。
                {state.longPlans.length > 0 && ' 可点击上方「长期计划周期总览」快速跳转。'}
              </p>
            ) : (
              <div className="space-y-3">
                {selectedLongPlans.map((p) => {
                  const msDone = p.milestones.filter((m) => m.done).length;
                  const routines = p.routines || [];
                  const inferredCount =
                    routines.length === 0 ? inferRoutinesFromExistingPlan(p).length : 0;

                  return (
                    <div
                      key={p.id}
                      className={`rounded-xl border border-dashed border-[var(--line-strong)] border-l-[3px] p-3 ${PLAN_BORDER[p.color]}`}
                    >
                      <div className="flex items-center gap-2">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${PLAN_DOT[p.color]}`} />
                        <strong className="flex-1 text-xs font-semibold text-[var(--ink)] truncate">
                          {p.title}
                        </strong>
                        <button
                          type="button"
                          title="编辑计划与周期"
                          onClick={() => setEditingLongPlan(p)}
                          className="text-[var(--muted)] hover:text-[var(--ink)] p-1"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {confirmDeletePlanId === p.id ? (
                          <button
                            type="button"
                            onClick={() => {
                              deleteLongPlan(p.id);
                              setConfirmDeletePlanId(null);
                            }}
                            onBlur={() => setConfirmDeletePlanId(null)}
                            className="px-1.5 py-0.5 rounded bg-[var(--danger)] text-white text-[10px] font-medium"
                          >
                            确认删
                          </button>
                        ) : (
                          <button
                            type="button"
                            title="删除长期计划"
                            onClick={() => setConfirmDeletePlanId(p.id)}
                            className="text-[var(--muted)] hover:text-[var(--danger)] p-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <p className="text-[11px] text-[var(--muted)] mt-1 tabular-nums">
                        {formatDate(p.start)} – {formatDate(p.end)} · 已过 {planProgress(p)}%
                        {p.milestones.length > 0 ? ` · 里程碑 ${msDone}/${p.milestones.length}` : ''}
                      </p>
                      {p.note && (
                        <p className="text-[11px] text-[var(--soft-ink)] mt-1 line-clamp-2">
                          {p.note}
                        </p>
                      )}

                      {/* Periodic Routines List */}
                      {routines.length > 0 ? (
                        <div className="mt-2.5 pt-2.5 border-t border-[var(--line)]/80 space-y-1.5">
                          {routines.map((rt) => {
                            const scheduledToday = isRoutineScheduledOnDate(p, rt, selectedDate);
                            const doneToday = (rt.logs || []).includes(selectedDate);
                            return (
                              <div
                                key={rt.id}
                                className={`flex items-center gap-2 py-1 px-1.5 rounded-lg transition-colors ${
                                  scheduledToday ? 'bg-[var(--surface-strong)]/90' : 'opacity-70'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => toggleLongPlanRoutine(p.id, rt.id, selectedDate)}
                                  className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                                    doneToday
                                      ? 'bg-[var(--accent-secondary)] border-[var(--accent-secondary)] text-white'
                                      : 'border-[var(--line-strong)] hover:border-[var(--accent)]'
                                  }`}
                                  title={doneToday ? '取消本日打卡' : '标记本日完成'}
                                >
                                  {doneToday && <Check className="w-2.5 h-2.5" />}
                                </button>
                                <span
                                  className={`flex-1 text-xs truncate ${
                                    doneToday
                                      ? 'line-through text-[var(--muted)]'
                                      : 'text-[var(--ink)]'
                                  }`}
                                >
                                  {rt.title}
                                </span>
                                <span className="text-[10px] text-[var(--muted)] shrink-0">
                                  {formatRoutineCadenceLabel(rt)}
                                </span>
                                {scheduledToday && !doneToday && (
                                  <span className="text-[10px] font-medium text-[var(--accent-deep)] shrink-0">
                                    本日
                                  </span>
                                )}
                              </div>
                            );
                          })}

                          <div className="pt-1.5 flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => schedulePlanRoutinesToEvents([p], p.title)}
                              className="px-2.5 py-1 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] hover:bg-[var(--surface-subtle)] text-[11px] font-medium text-[var(--soft-ink)] hover:text-[var(--ink)] inline-flex items-center gap-1"
                            >
                              <CalendarPlus className="w-3 h-3" /> 按周期排入日程
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-2.5 pt-2 border-t border-[var(--line)]/80 flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] text-[var(--muted)]">
                            尚未设置周期执行项
                          </span>
                          <div className="flex items-center gap-1.5">
                            {inferredCount > 0 && (
                              <button
                                type="button"
                                onClick={() => applyInferredRoutines(p)}
                                className="px-2 py-1 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent)]/10 text-[11px] font-medium text-[var(--accent-deep)] hover:bg-[var(--accent)]/15 inline-flex items-center gap-1"
                              >
                                <Sparkles className="w-3 h-3" /> 提取 {inferredCount} 项周期
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setEditingLongPlan(p)}
                              className="px-2 py-1 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-[11px] font-medium text-[var(--soft-ink)] hover:text-[var(--ink)] inline-flex items-center gap-1"
                            >
                              <Repeat className="w-3 h-3" /> 设置周期
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Events */}
          <section className="pt-4 border-t border-[var(--line)]">
            <h3 className="text-xs font-medium text-[var(--muted)] mb-2.5">
              日程 · {selectedEvents.length}
            </h3>
            {selectedEvents.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">这一天还没有日程。</p>
            ) : (
              <div className="space-y-2">
                {selectedEvents.map((ev) => {
                  const linkedTask = eventLinkedTaskMap.get(ev.id);
                  const isDone = Boolean(linkedTask?.done);
                  return (
                    <div
                      key={ev.id}
                      className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3"
                    >
                      <div className="flex items-center gap-2">
                        {linkedTask && (
                          <button
                            type="button"
                            onClick={() => toggleTask(linkedTask.id)}
                            title={isDone ? '标记为未完成（同步待办）' : '标记为已完成（同步待办）'}
                            className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                              isDone
                                ? 'bg-[var(--accent-secondary)] border-[var(--accent-secondary)] text-white'
                                : 'border-[var(--line-strong)] hover:border-[var(--accent)]'
                            }`}
                          >
                            {isDone && <Check className="w-2.5 h-2.5" />}
                          </button>
                        )}
                        <strong
                          className={`flex-1 text-xs font-semibold ${
                            isDone ? 'line-through text-[var(--muted)]' : 'text-[var(--ink)]'
                          }`}
                        >
                          {ev.title}
                        </strong>
                        <button
                          type="button"
                          onClick={() => setEditingEvent(ev)}
                          className="text-[var(--muted)] hover:text-[var(--ink)] p-1"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {confirmDeleteEventId === ev.id ? (
                          <button
                            type="button"
                            onClick={() => {
                              deleteEvent(ev.id);
                              setConfirmDeleteEventId(null);
                            }}
                            onBlur={() => setConfirmDeleteEventId(null)}
                            className="px-1.5 py-0.5 rounded bg-[var(--danger)] text-white text-[10px] font-medium"
                          >
                            确认删
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteEventId(ev.id)}
                            className="text-[var(--muted)] hover:text-[var(--danger)] p-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] text-[var(--muted)] mt-1 font-mono-num">
                        {ev.start && ev.end
                          ? `${ev.start} – ${ev.end}`
                          : ev.start
                            ? ev.start
                            : ev.end
                              ? `截止 ${ev.end}`
                              : '全天'}
                        {ev.note ? ` · ${ev.note}` : ''}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Due Tasks */}
          <section className="pt-4 border-t border-[var(--line)]">
            <h3 className="text-xs font-medium text-[var(--muted)] mb-2.5">
              当日到期任务 · {selectedTasks.length}
            </h3>
            {selectedTasks.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">没有当天到期的任务。</p>
            ) : (
              <div className="divide-y divide-[var(--line)]">
                {selectedTasks.map((t) => (
                  <div key={t.id} className="flex items-center gap-2.5 py-2">
                    <button
                      type="button"
                      onClick={() => toggleTask(t.id)}
                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                        t.done
                          ? 'bg-[var(--accent-secondary)] border-[var(--accent-secondary)] text-white'
                          : 'border-[var(--line-strong)]'
                      }`}
                    >
                      {t.done && <Check className="w-2.5 h-2.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingTask(t)}
                      className={`flex-1 text-left text-xs truncate inline-flex items-center gap-1.5 min-w-0 ${
                        t.done ? 'line-through text-[var(--muted)]' : 'text-[var(--ink)]'
                      }`}
                    >
                      {!t.done && t.rolledOverFrom && (
                        <span
                          title={`未完成自动顺延（原定 ${t.rolledOverFrom}）`}
                          className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full bg-[var(--danger)] text-white text-[9px] font-bold shrink-0"
                        >
                          !
                        </span>
                      )}
                      <span className="truncate">{t.title}</span>
                    </button>
                    <span className="font-mono-num text-[11px] text-[var(--muted)]">{t.time}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>

      {editingEvent && (
        <EventModal
          initial={editingEvent}
          defaultDate={selectedDate}
          onSave={saveEvent}
          onClose={() => setEditingEvent(null)}
        />
      )}
      {(creatingLongPlan || editingLongPlan) && (
        <LongPlanModal
          initial={editingLongPlan}
          defaultDate={selectedDate}
          onSave={saveLongPlan}
          onClose={() => {
            setCreatingLongPlan(false);
            setEditingLongPlan(null);
          }}
        />
      )}
      {editingTask && (
        <TaskModal
          initial={editingTask}
          onSave={saveTask}
          onClose={() => setEditingTask(null)}
        />
      )}
    </div>
  );
};
