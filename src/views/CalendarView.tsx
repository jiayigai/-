import React, { useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Edit3, Plus, Trash2 } from 'lucide-react';
import { useWorkbench } from '../context/WorkbenchContext';
import { EventModal, LongPlanModal, TaskModal } from '../components/Modals';
import type { AccentKey, CalendarEvent, LongPlan, TaskItem } from '../types/workbench';
import {
  formatDate,
  fromISO,
  iso,
  planCovers,
  planProgress,
  today,
  weekday,
} from '../utils/defaults';

const EVENT_BG: Record<AccentKey, string> = {
  rose: 'bg-[#b78f8b]/25 text-[var(--ink)]',
  sage: 'bg-[#8f9e85]/28 text-[var(--ink)]',
  sand: 'bg-[#b89f79]/28 text-[var(--ink)]',
  lavender: 'bg-[#9994ad]/28 text-[var(--ink)]',
};

export const CalendarView: React.FC = () => {
  const {
    state,
    saveEvent,
    deleteEvent,
    saveLongPlan,
    deleteLongPlan,
    saveTask,
    toggleTask,
  } = useWorkbench();

  const [cursor, setCursor] = useState(`${today().slice(0, 7)}-01`);
  const [selectedDate, setSelectedDate] = useState(today());
  const [editingEvent, setEditingEvent] = useState<Partial<CalendarEvent> | null>(null);
  const [editingLongPlan, setEditingLongPlan] = useState<LongPlan | null>(null);
  const [creatingLongPlan, setCreatingLongPlan] = useState(false);
  const [editingTask, setEditingTask] = useState<Partial<TaskItem> | null>(null);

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

  const selectedEvents = useMemo(
    () =>
      state.events
        .filter((e) => e.date === selectedDate)
        .sort((a, b) => (a.start || a.end || '99:99').localeCompare(b.start || b.end || '99:99')),
    [state.events, selectedDate],
  );
  const selectedTasks = useMemo(
    () =>
      activeTasks
        .filter((t) => t.due === selectedDate)
        .sort((a, b) => (a.time || '').localeCompare(b.time || '')),
    [activeTasks, selectedDate],
  );
  const selectedLongPlans = useMemo(
    () => state.longPlans.filter((p) => planCovers(p, selectedDate)),
    [state.longPlans, selectedDate],
  );

  const shiftMonth = (delta: number) => {
    const d = fromISO(cursor);
    d.setMonth(d.getMonth() + delta);
    setCursor(`${iso(d).slice(0, 7)}-01`);
  };

  return (
    <div className="max-w-6xl mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="font-serif-display text-2xl font-bold text-[var(--ink)]">日历</h1>
          <p className="text-xs text-[var(--muted)] mt-1">日程、跨天长期计划与截止任务，一屏总览</p>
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
              const dayTasks = activeTasks.filter((t) => t.due === dateStr);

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
                  className={`group relative min-h-[70px] sm:min-h-[96px] rounded-xl border p-1.5 sm:p-2 text-left cursor-pointer transition-colors overflow-hidden ${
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
                    {dayPlans.slice(0, 2).map((p) => (
                      <div
                        key={p.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingLongPlan(p);
                        }}
                        title={`长期计划：${p.title}`}
                        className="truncate rounded px-1 py-0.5 text-[10px] border border-dashed border-[var(--line-strong)] bg-[var(--surface-strong)] text-[var(--soft-ink)]"
                      >
                        {p.title}
                      </div>
                    ))}
                    {dayEvents.slice(0, 2).map((ev) => (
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

          {/* Long Plans */}
          <section>
            <h3 className="text-xs font-medium text-[var(--muted)] mb-2.5">
              长期计划 · {selectedLongPlans.length}
            </h3>
            {selectedLongPlans.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">这一天没有长期计划。</p>
            ) : (
              <div className="space-y-2">
                {selectedLongPlans.map((p) => {
                  const msDone = p.milestones.filter((m) => m.done).length;
                  return (
                    <div
                      key={p.id}
                      className="rounded-xl border border-dashed border-[var(--line-strong)] bg-[var(--surface)] p-3"
                    >
                      <div className="flex items-center gap-2">
                        <strong className="flex-1 text-xs font-semibold text-[var(--ink)] truncate">
                          {p.title}
                        </strong>
                        <button
                          type="button"
                          onClick={() => setEditingLongPlan(p)}
                          className="text-[var(--muted)] hover:text-[var(--ink)] p-1"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`删除长期计划「${p.title}」吗？`)) {
                              deleteLongPlan(p.id);
                            }
                          }}
                          className="text-[var(--muted)] hover:text-[var(--danger)] p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-[11px] text-[var(--muted)] mt-1 tabular-nums">
                        {formatDate(p.start)} – {formatDate(p.end)} · 时间已过 {planProgress(p)}%
                        {p.milestones.length > 0 ? ` · 里程碑 ${msDone}/${p.milestones.length}` : ''}
                      </p>
                      {p.note && <p className="text-[11px] text-[var(--soft-ink)] mt-1">{p.note}</p>}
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
                {selectedEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3"
                  >
                    <div className="flex items-center gap-2">
                      <strong className="flex-1 text-xs font-semibold text-[var(--ink)]">
                        {ev.title}
                      </strong>
                      <button
                        type="button"
                        onClick={() => setEditingEvent(ev)}
                        className="text-[var(--muted)] hover:text-[var(--ink)] p-1"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm('删除这个日程吗？')) deleteEvent(ev.id);
                        }}
                        className="text-[var(--muted)] hover:text-[var(--danger)] p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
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
                ))}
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
