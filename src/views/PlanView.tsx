import React, { useState } from 'react';
import { ArrowRightLeft, Check, ChevronLeft, ChevronRight, GripVertical, X } from 'lucide-react';
import { useWorkbench } from '../context/WorkbenchContext';
import type { DayPeriod } from '../types/workbench';
import { addDays, emptyDayPlan, formatDate, today, uid, weekday } from '../utils/defaults';

const PERIODS: Array<[DayPeriod, string]> = [
  ['morning', '上午'],
  ['afternoon', '下午'],
  ['evening', '晚上'],
];

export const PlanView: React.FC = () => {
  const { state, updateDayPlan, toast } = useWorkbench();
  const [planDate, setPlanDate] = useState(today());
  const [drafts, setDrafts] = useState<Record<DayPeriod, { title: string; taskId: string }>>({
    morning: { title: '', taskId: '' },
    afternoon: { title: '', taskId: '' },
    evening: { title: '', taskId: '' },
  });
  const [dragging, setDragging] = useState<{ id: string; source: DayPeriod } | null>(null);
  const [dragOver, setDragOver] = useState<DayPeriod | null>(null);

  const plan = state.plans[planDate] || emptyDayPlan();
  const activeOpenTasks = state.tasks.filter((t) => !t.deleted && !t.done);
  const allItems = [...plan.morning, ...plan.afternoon, ...plan.evening];
  const doneCount = allItems.filter((i) => i.done).length;
  const percent = allItems.length ? Math.round((doneCount / allItems.length) * 100) : 0;

  const handleAdd = (period: DayPeriod, e: React.FormEvent) => {
    e.preventDefault();
    const draft = drafts[period];
    const title = draft.title.trim();
    if (!title) return;
    updateDayPlan(planDate, (p) => {
      p[period].push({
        id: uid(),
        title,
        done: false,
        taskId: draft.taskId || null,
      });
      return p;
    });
    setDrafts((prev) => ({ ...prev, [period]: { title: '', taskId: '' } }));
  };

  const handleMove = (itemId: string, source: DayPeriod, dest: DayPeriod, targetItemId?: string) => {
    updateDayPlan(planDate, (p) => {
      const idx = p[source].findIndex((i) => i.id === itemId);
      if (idx < 0) return p;
      const [item] = p[source].splice(idx, 1);
      if (targetItemId) {
        const tIdx = p[dest].findIndex((i) => i.id === targetItemId);
        if (tIdx >= 0) p[dest].splice(tIdx, 0, item);
        else p[dest].push(item);
      } else {
        p[dest].push(item);
      }
      return p;
    });
    toast('计划顺序已同步');
  };

  const cyclePeriod = (source: DayPeriod): DayPeriod =>
    source === 'morning' ? 'afternoon' : source === 'afternoon' ? 'evening' : 'morning';

  return (
    <div className="max-w-6xl mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="font-serif-display text-2xl font-bold text-[var(--ink)]">今日计划</h1>
          <p className="text-xs text-[var(--muted)] mt-1">把一天拆成上午、下午、晚上三段清晰时光，支持拖拽排序</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setPlanDate((d) => addDays(d, -1))}
            aria-label="前一天"
            className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] hover:bg-[var(--surface-subtle)]"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <input
            type="date"
            value={planDate}
            onChange={(e) => e.target.value && setPlanDate(e.target.value)}
            className="rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-3 py-2 text-xs font-mono-num text-[var(--ink)]"
          />
          <button
            type="button"
            onClick={() => setPlanDate((d) => addDays(d, 1))}
            aria-label="后一天"
            className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] hover:bg-[var(--surface-subtle)]"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setPlanDate(today())}
            className="px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] whitespace-nowrap"
          >
            回今天
          </button>
        </div>
      </div>

      {/* Progress Banner */}
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] p-5 mb-5">
        <div className="flex flex-wrap items-center gap-4">
          <span className="text-sm font-semibold text-[var(--ink)]">
            {planDate === today() ? '今天 · ' : ''}
            {formatDate(planDate)} · {weekday(planDate)}
          </span>
          <div className="flex-1 min-w-[140px] h-1.5 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
              style={{ width: `${percent}%` }}
            />
          </div>
          <span className="font-mono-num text-base font-semibold text-[var(--accent-deep)]">{percent}%</span>
        </div>
        <p className="text-xs text-[var(--muted)] mt-2 tabular-nums">
          {doneCount} / {allItems.length} 已完成{allItems.length ? '，每一步都算数' : '，从一件小事开始吧'}
        </p>
      </section>

      {/* 3 Columns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        {PERIODS.map(([period, label]) => (
          <section
            key={period}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(period);
            }}
            onDragLeave={() => setDragOver((cur) => (cur === period ? null : cur))}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(null);
              if (dragging) {
                handleMove(dragging.id, dragging.source, period);
                setDragging(null);
              }
            }}
            className={`rounded-2xl border bg-[var(--surface-strong)] p-4 transition-colors ${
              dragOver === period ? 'border-[var(--accent)] bg-[var(--surface)]' : 'border-[var(--line)]'
            }`}
          >
            <div className="flex items-center justify-between mb-3.5 pb-2.5 border-b border-[var(--line)]">
              <h2 className="text-sm font-semibold text-[var(--ink)]">{label}</h2>
              <span className="text-xs font-mono-num text-[var(--muted)]">{plan[period].length} 项</span>
            </div>

            <div className="space-y-2 min-h-[96px]">
              {plan[period].length === 0 ? (
                <p className="text-xs text-[var(--muted)] py-6 text-center">拖到这里，或在下方添加计划</p>
              ) : (
                plan[period].map((item) => (
                  <div
                    key={item.id}
                    draggable
                    onDragStart={() => setDragging({ id: item.id, source: period })}
                    onDragEnd={() => {
                      setDragging(null);
                      setDragOver(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setDragOver(null);
                      if (dragging && dragging.id !== item.id) {
                        handleMove(dragging.id, dragging.source, period, item.id);
                        setDragging(null);
                      }
                    }}
                    className={`group flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 cursor-grab active:cursor-grabbing ${
                      dragging?.id === item.id ? 'opacity-45' : ''
                    }`}
                  >
                    <GripVertical className="w-3.5 h-3.5 text-[var(--muted)] shrink-0 hidden sm:block" />
                    <button
                      type="button"
                      aria-label={item.done ? '标记未完成' : '标记完成'}
                      onClick={() =>
                        updateDayPlan(planDate, (p) => {
                          p[period] = p[period].map((x) =>
                            x.id === item.id ? { ...x, done: !x.done } : x,
                          );
                          return p;
                        })
                      }
                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                        item.done
                          ? 'bg-[var(--accent-secondary)] border-[var(--accent-secondary)] text-white'
                          : 'border-[var(--line-strong)]'
                      }`}
                    >
                      {item.done && <Check className="w-2.5 h-2.5" />}
                    </button>
                    <span
                      className={`flex-1 min-w-0 text-xs break-words ${
                        item.done ? 'line-through text-[var(--muted)]' : 'text-[var(--ink)]'
                      }`}
                    >
                      {item.title}
                    </span>
                    {item.taskId && (
                      <span className="text-[10px] text-[var(--muted)] shrink-0">关联</span>
                    )}
                    <button
                      type="button"
                      title="移至下一时段"
                      onClick={() => handleMove(item.id, period, cyclePeriod(period))}
                      className="text-[var(--muted)] hover:text-[var(--ink)] p-1 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="删除"
                      onClick={() =>
                        updateDayPlan(planDate, (p) => {
                          p[period] = p[period].filter((x) => x.id !== item.id);
                          return p;
                        })
                      }
                      className="text-[var(--muted)] hover:text-[var(--danger)] p-1 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={(e) => handleAdd(period, e)} className="grid grid-cols-[1fr_92px] gap-2 mt-3.5 pt-3 border-t border-[var(--line)]">
              <input
                required
                value={drafts[period].title}
                onChange={(e) =>
                  setDrafts((prev) => ({
                    ...prev,
                    [period]: { ...prev[period], title: e.target.value },
                  }))
                }
                placeholder={`添加${label}计划，回车创建`}
                className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-2 text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
              />
              <select
                value={drafts[period].taskId}
                onChange={(e) =>
                  setDrafts((prev) => ({
                    ...prev,
                    [period]: { ...prev[period], taskId: e.target.value },
                  }))
                }
                className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 py-2 text-xs text-[var(--soft-ink)]"
              >
                <option value="">不关联</option>
                {activeOpenTasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </form>
          </section>
        ))}
      </div>
    </div>
  );
};
