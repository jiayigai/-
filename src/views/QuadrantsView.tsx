import React, { useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { useWorkbench } from '../context/WorkbenchContext';
import { TaskModal } from '../components/Modals';
import type { QuadrantKey, TaskItem, TaskProgressStep } from '../types/workbench';
import { compareTasksDefault, dueLabel, isOverdue, PRIORITY_NAMES, QUADRANT_INFO, taskProgress } from '../utils/defaults';

const QUAD_TOP_COLORS: Record<QuadrantKey, string> = {
  q1: 'border-t-[var(--accent)]',
  q2: 'border-t-[var(--accent-secondary)]',
  q3: 'border-t-[var(--accent-sand)]',
  q4: 'border-t-[var(--accent-lavender)]',
};

const QUAD_PROGRESS_STEPS: Array<[TaskProgressStep, string]> = [
  [25, '¼'],
  [50, '½'],
  [75, '¾'],
  [100, '全'],
];

export const QuadrantsView: React.FC = () => {
  const { state, saveTask, toggleTask, setTaskProgress, moveTaskQuadrant, toast } = useWorkbench();
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [overQuad, setOverQuad] = useState<QuadrantKey | null>(null);
  const [editingTask, setEditingTask] = useState<Partial<TaskItem> | null>(null);

  const openTasks = state.tasks.filter((t) => !t.deleted && !t.done);

  return (
    <div className="max-w-6xl mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="font-serif-display text-2xl font-bold text-[var(--ink)]">要事第一</h1>
          <p className="text-xs text-[var(--muted)] mt-1">艾森豪威尔四象限 · 拖动卡片或使用快捷下拉调整优先级</p>
        </div>
        <button
          type="button"
          onClick={() => setEditingTask({})}
          className="px-4 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" /> 新建任务
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {(Object.entries(QUADRANT_INFO) as Array<[QuadrantKey, { title: string; desc: string; label: string }]>).map(
          ([key, info]) => {
            const list = openTasks
              .filter((t) => t.quadrant === key)
              .sort(compareTasksDefault);

            return (
              <section
                key={key}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOverQuad(key);
                }}
                onDragLeave={() => setOverQuad((cur) => (cur === key ? null : cur))}
                onDrop={(e) => {
                  e.preventDefault();
                  setOverQuad(null);
                  if (draggingId) {
                    moveTaskQuadrant(draggingId, key);
                    toast(`已移动到「${info.title}」`);
                    setDraggingId(null);
                  }
                }}
                className={`rounded-2xl border border-t-[3px] ${QUAD_TOP_COLORS[key]} bg-[var(--surface-strong)] p-5 min-h-[260px] transition-colors ${
                  overQuad === key ? 'border-[var(--accent)] bg-[var(--surface)]' : 'border-[var(--line)]'
                }`}
              >
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div>
                    <h2 className="font-serif-display text-base font-bold text-[var(--ink)]">{info.title}</h2>
                    <p className="text-xs text-[var(--muted)] mt-0.5">
                      {info.label} · {info.desc} · {list.length} 项
                    </p>
                  </div>
                  <button
                    type="button"
                    title="添加任务到此象限"
                    onClick={() => setEditingTask({ quadrant: key })}
                    className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-2.5">
                  {list.length === 0 ? (
                    <p className="text-xs text-[var(--muted)] py-10 text-center">将任务拖到这里</p>
                  ) : (
                    list.map((task) => {
                      const overdue = isOverdue(task);
                      return (
                        <article
                          key={task.id}
                          draggable
                          onDragStart={() => setDraggingId(task.id)}
                          onDragEnd={() => {
                            setDraggingId(null);
                            setOverQuad(null);
                          }}
                          className={`rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 cursor-grab active:cursor-grabbing hover:border-[var(--line-strong)] transition-colors ${
                            draggingId === task.id ? 'opacity-45' : ''
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            <button
                              type="button"
                              aria-label="完成任务"
                              onClick={() => toggleTask(task.id)}
                              className="mt-0.5 w-4 h-4 rounded-full border border-[var(--line-strong)] hover:border-[var(--accent)] flex items-center justify-center shrink-0"
                            >
                              {task.done && <Check className="w-2.5 h-2.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingTask(task)}
                              className="flex-1 text-left text-xs font-medium text-[var(--ink)] hover:underline break-words inline-flex items-center gap-1.5 min-w-0"
                            >
                              {!task.done && task.rolledOverFrom && (
                                <span
                                  title={`未完成自动顺延（原定 ${task.rolledOverFrom}）`}
                                  className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[var(--danger)] text-white text-[10px] font-bold shrink-0"
                                >
                                  !
                                </span>
                              )}
                              <span className="min-w-0 break-words">{task.title}</span>
                            </button>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 mt-2 pl-6 text-[11px] text-[var(--muted)]">
                            <span
                              className={`tabular-nums ${
                                overdue || (!task.done && task.rolledOverFrom) ? 'text-[var(--danger)] font-medium' : ''
                              }`}
                            >
                              {dueLabel(task)}
                              {!task.done && task.rolledOverFrom ? ' · 顺延' : ''}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <div className="inline-flex items-center gap-0.5 rounded border border-[var(--line)] bg-[var(--surface-strong)] p-0.5">
                                {QUAD_PROGRESS_STEPS.map(([step, label]) => {
                                  const prog = taskProgress(task);
                                  const active = step === 100 ? task.done : !task.done && prog === step;
                                  const passed = !task.done && step < 100 && prog >= step;
                                  return (
                                    <button
                                      key={step}
                                      type="button"
                                      title={`设为 ${step}%`}
                                      onClick={() => setTaskProgress(task.id, step)}
                                      className={`px-1.5 py-0.2 rounded text-[10px] font-medium transition-colors ${
                                        active
                                          ? step === 100
                                            ? 'bg-[var(--accent-secondary)] text-white'
                                            : 'bg-[var(--accent)] text-white'
                                          : passed
                                            ? 'bg-[var(--accent)]/15 text-[var(--accent-deep)]'
                                            : 'text-[var(--muted)] hover:text-[var(--ink)]'
                                      }`}
                                    >
                                      {label}
                                    </button>
                                  );
                                })}
                              </div>
                              <span className="tabular-nums">
                                {PRIORITY_NAMES[task.priority]}
                              </span>
                              <select
                                aria-label="切换象限"
                                value={task.quadrant}
                                onChange={(e) => {
                                  const nextQ = e.target.value as QuadrantKey;
                                  moveTaskQuadrant(task.id, nextQ);
                                  toast(`已移动到「${QUADRANT_INFO[nextQ].title}」`);
                                }}
                                className="rounded border border-[var(--line)] bg-[var(--surface-strong)] px-1.5 py-0.5 text-[10px] text-[var(--soft-ink)]"
                              >
                                <option value="q1">一象限</option>
                                <option value="q2">二象限</option>
                                <option value="q3">三象限</option>
                                <option value="q4">四象限</option>
                              </select>
                            </div>
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              </section>
            );
          },
        )}
      </div>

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
