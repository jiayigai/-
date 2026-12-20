import React, { useMemo, useState } from 'react';
import { Check, Clock, Edit3, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { useWorkbench } from '../context/WorkbenchContext';
import { ModalShell, TaskModal } from '../components/Modals';
import type { TaskItem, TaskProgressStep } from '../types/workbench';
import { compareTasksDefault, dueLabel, isOverdue, PRIORITY_NAMES, taskProgress } from '../utils/defaults';

type TaskFilter = 'all' | 'active' | 'done' | 'overdue' | 'trash';
type TaskSort = 'smart' | 'due' | 'created' | 'progress';

const PROGRESS_STAGES: Array<{ step: TaskProgressStep; short: string; label: string }> = [
  { step: 25, short: '¼', label: '四分之一 (25%)' },
  { step: 50, short: '½', label: '二分之一 (50%)' },
  { step: 75, short: '¾', label: '四分之三 (75%)' },
  { step: 100, short: '完成', label: '全部完成 (100%)' },
];

export const TasksView: React.FC = () => {
  const {
    state,
    saveTask,
    toggleTask,
    setTaskProgress,
    toggleSubtask,
    softDeleteTask,
    restoreTask,
    deleteTaskForever,
    emptyTaskTrash,
  } = useWorkbench();

  const [filter, setFilter] = useState<TaskFilter>('all');
  const [selectedTag, setSelectedTag] = useState<string>('all');
  const [sortBy, setSortBy] = useState<TaskSort>('smart');
  const [search, setSearch] = useState('');
  const [editingTask, setEditingTask] = useState<Partial<TaskItem> | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);

  const activeTasks = useMemo(() => state.tasks.filter((t) => !t.deleted), [state.tasks]);
  const trashCount = useMemo(() => state.tasks.filter((t) => t.deleted).length, [state.tasks]);
  const allTags = useMemo(
    () => [...new Set(activeTasks.flatMap((t) => t.tags || []))],
    [activeTasks],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list =
      filter === 'trash'
        ? state.tasks.filter((t) => t.deleted)
        : filter === 'done'
          ? state.tasks.filter((t) => t.done)
          : [...activeTasks];
    if (filter === 'active') list = list.filter((t) => !t.done);
    if (filter === 'overdue') list = list.filter(isOverdue);
    if (selectedTag !== 'all' && filter !== 'trash') {
      list = list.filter((t) => (t.tags || []).includes(selectedTag));
    }
    if (q) {
      list = list.filter((t) =>
        `${t.title} ${t.note} ${(t.tags || []).join(' ')}`.toLowerCase().includes(q),
      );
    }
    list.sort(
      sortBy === 'smart'
        ? compareTasksDefault
        : sortBy === 'created'
          ? (a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')
          : sortBy === 'progress'
            ? (a, b) => taskProgress(b) - taskProgress(a) || compareTasksDefault(a, b)
            : (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || a.time.localeCompare(b.time) || taskProgress(b) - taskProgress(a),
    );
    return list;
  }, [activeTasks, filter, search, selectedTag, sortBy, state.tasks]);

  const filters: Array<[TaskFilter, string]> = [
    ['all', '全部'],
    ['active', '进行中'],
    ['done', '已完成'],
    ['overdue', '已逾期'],
    ['trash', trashCount > 0 ? `回收站 ${trashCount}` : '回收站'],
  ];

  return (
    <div className="max-w-5xl mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="font-serif-display text-2xl font-bold text-[var(--ink)]">待办事项</h1>
          <p className="text-xs text-[var(--muted)] mt-1">已完成的任务会自动收纳进回收站，随时可恢复或一键清空</p>
        </div>
        <div className="flex items-center gap-2">
          {filter === 'trash' && trashCount > 0 && (
            <button
              type="button"
              onClick={() => setConfirmEmptyTrash(true)}
              className="px-3.5 py-2 rounded-lg border border-[var(--danger)]/40 bg-[var(--surface-strong)] text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger)]/10 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" /> 清空回收站 ({trashCount})
            </button>
          )}
          <button
            type="button"
            onClick={() => setEditingTask({})}
            className="px-4 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" /> 新建任务
          </button>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="w-4 h-4 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索任务、备注或标签…"
            className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] pl-9 pr-3 py-2 text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] overflow-x-auto">
          {filters.map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilter(k)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                filter === k
                  ? 'bg-[var(--accent)] text-white'
                  : 'text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as TaskSort)}
          className="rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-3 py-2 text-xs text-[var(--soft-ink)]"
        >
          <option value="smart">默认排序（优先级→时间→完成度）</option>
          <option value="due">按截止时间优先</option>
          <option value="progress">按完成度优先</option>
          <option value="created">按创建时间</option>
        </select>
      </div>

      {/* Tags filter */}
      {allTags.length > 0 && filter !== 'trash' && (
        <div className="flex flex-wrap items-center gap-1.5 mb-5">
          <button
            type="button"
            onClick={() => setSelectedTag('all')}
            className={`px-2.5 py-1 rounded-md text-xs transition-colors ${
              selectedTag === 'all'
                ? 'bg-[var(--surface-strong)] border border-[var(--line-strong)] text-[var(--ink)] font-medium'
                : 'text-[var(--muted)] hover:text-[var(--ink)]'
            }`}
          >
            全部标签
          </button>
          {allTags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setSelectedTag(tag)}
              className={`px-2.5 py-1 rounded-md text-xs transition-colors ${
                selectedTag === tag
                  ? 'bg-[var(--surface-strong)] border border-[var(--line-strong)] text-[var(--ink)] font-medium'
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              # {tag}
            </button>
          ))}
        </div>
      )}

      {/* Task List */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] py-14 px-6 text-center">
            <h3 className="font-serif-display text-base font-bold text-[var(--ink)] mb-1.5">
              {filter === 'trash' ? '回收站是空的' : '没有符合条件的任务'}
            </h3>
            <p className="text-xs text-[var(--muted)] mb-4">
              {filter === 'trash'
                ? '已完成的任务与手动删除的任务都会暂存在回收站，支持随时恢复或彻底删除'
                : '新建一个任务，或调整筛选条件'}
            </p>
            {filter !== 'trash' && (
              <button
                type="button"
                onClick={() => setEditingTask({})}
                className="px-4 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90"
              >
                创建第一条任务
              </button>
            )}
          </div>
        ) : (
          filtered.map((task) => {
            const overdue = isOverdue(task);
            const prog = taskProgress(task);
            const isTrash = filter === 'trash' || task.deleted;

            return (
              <article
                key={task.id}
                className={`group rounded-2xl border bg-[var(--surface-strong)] p-4 transition-colors ${
                  overdue && !isTrash ? 'border-[var(--danger)]/45' : 'border-[var(--line)]'
                }`}
              >
                <div className="flex items-start gap-3">
                  {!isTrash && (
                    <button
                      type="button"
                      aria-label={task.done ? '标记未完成' : '标记完成'}
                      onClick={() => toggleTask(task.id)}
                      className={`mt-0.5 w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                        task.done
                          ? 'bg-[var(--accent-secondary)] border-[var(--accent-secondary)] text-white'
                          : 'border-[var(--line-strong)] hover:border-[var(--accent)]'
                      }`}
                    >
                      {task.done && <Check className="w-3 h-3" />}
                    </button>
                  )}

                  <div className="flex-1 min-w-0">
                    <div
                      className={`flex items-center gap-1.5 text-sm font-medium break-words ${
                        task.done ? 'line-through text-[var(--muted)]' : 'text-[var(--ink)]'
                      }`}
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
                    </div>

                    {/* Clean unboxed metadata separated by typographic dots */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1.5 text-xs text-[var(--muted)]">
                      {isTrash && (
                        <>
                          <span className={task.done ? 'text-[var(--accent-secondary)] font-medium' : 'text-[var(--muted)]'}>
                            {task.done ? '已完成（自动归档）' : '已手动删除'}
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      <span
                        className={`inline-flex items-center gap-1 tabular-nums ${
                          overdue || (!task.done && task.rolledOverFrom) ? 'text-[var(--danger)] font-medium' : ''
                        }`}
                      >
                        <Clock className="w-3 h-3" />
                        {dueLabel(task)}
                        {overdue ? ' · 已逾期' : !task.done && task.rolledOverFrom ? ` · 顺延自 ${task.rolledOverFrom}` : ''}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          task.priority === 'high'
                            ? 'text-[var(--danger)]'
                            : task.priority === 'low'
                              ? 'text-[var(--accent-secondary)]'
                              : ''
                        }
                      >
                        {PRIORITY_NAMES[task.priority]}
                      </span>
                      {task.repeat !== 'none' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            {{ daily: '每天', weekly: '每周', monthly: '每月' }[task.repeat]}重复
                          </span>
                        </>
                      )}
                      {(task.tags || []).map((tag) => (
                        <React.Fragment key={tag}>
                          <span aria-hidden="true">·</span>
                          <span>#{tag}</span>
                        </React.Fragment>
                      ))}
                    </div>

                    {task.note && (
                      <p className="text-xs text-[var(--soft-ink)] mt-2 whitespace-pre-wrap leading-relaxed">
                        {task.note}
                      </p>
                    )}

                    {!isTrash && task.subtasks.length > 0 && (
                      <div className="mt-3 space-y-1.5 pl-1">
                        {task.subtasks.map((sub) => (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => toggleSubtask(task.id, sub.id)}
                            className="flex items-center gap-2 text-xs text-left text-[var(--soft-ink)] hover:text-[var(--ink)]"
                          >
                            <span
                              className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
                                sub.done
                                  ? 'bg-[var(--accent-secondary)] border-[var(--accent-secondary)] text-white'
                                  : 'border-[var(--line-strong)]'
                              }`}
                            >
                              {sub.done && <Check className="w-2.5 h-2.5" />}
                            </span>
                            <span className={sub.done ? 'line-through text-[var(--muted)]' : ''}>
                              {sub.title}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {!isTrash && (
                      <div className="flex flex-wrap items-center gap-2.5 mt-3">
                        <div className="flex items-center gap-2 flex-1 min-w-[120px]">
                          <div className="flex-1 h-1.5 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                prog >= 75
                                  ? 'bg-[var(--accent-secondary)]'
                                  : prog >= 25
                                    ? 'bg-[var(--accent)]'
                                    : 'bg-[var(--line-strong)]'
                              }`}
                              style={{ width: `${prog}%` }}
                            />
                          </div>
                          <span className="font-mono-num text-[11px] text-[var(--muted)] w-8 text-right">
                            {prog}%
                          </span>
                        </div>
                        <div
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] p-0.5"
                          role="group"
                          aria-label="完成进度挡位"
                        >
                          {PROGRESS_STAGES.map((st) => {
                            const active = st.step === 100 ? task.done : !task.done && prog === st.step;
                            const passed = !task.done && st.step < 100 && prog >= st.step;
                            return (
                              <button
                                key={st.step}
                                type="button"
                                title={st.label}
                                onClick={() => setTaskProgress(task.id, st.step)}
                                className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                                  active
                                    ? st.step === 100
                                      ? 'bg-[var(--accent-secondary)] text-white'
                                      : 'bg-[var(--accent)] text-white'
                                    : passed
                                      ? 'bg-[var(--accent)]/15 text-[var(--accent-deep)]'
                                      : 'text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)]'
                                }`}
                              >
                                {st.short}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {isTrash ? (
                      <>
                        <button
                          type="button"
                          title="恢复"
                          onClick={() => restoreTask(task.id)}
                          className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                        >
                          <RotateCcw className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          title="彻底删除"
                          onClick={() => setConfirmDeleteId(task.id)}
                          className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-[var(--danger)] hover:bg-[var(--surface-subtle)]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          title="编辑"
                          onClick={() => setEditingTask(task)}
                          className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          title="移入回收站"
                          onClick={() => softDeleteTask(task.id)}
                          className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--danger)]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>

      {editingTask && (
        <TaskModal
          initial={editingTask}
          onSave={saveTask}
          onClose={() => setEditingTask(null)}
        />
      )}

      {confirmDeleteId && (
        <ModalShell title="确认彻底删除任务？" onClose={() => setConfirmDeleteId(null)}>
          <p className="text-sm text-[var(--soft-ink)] leading-relaxed mb-5">
            彻底删除后该任务将无法恢复，确定继续吗？
          </p>
          <div className="flex justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setConfirmDeleteId(null)}
              className="px-4 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]"
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => {
                deleteTaskForever(confirmDeleteId);
                setConfirmDeleteId(null);
              }}
              className="px-4 py-2 rounded-lg text-xs font-medium text-white bg-[var(--danger)] hover:opacity-90"
            >
              确认彻底删除
            </button>
          </div>
        </ModalShell>
      )}

      {confirmEmptyTrash && (
        <ModalShell title="确认清空回收站？" onClose={() => setConfirmEmptyTrash(false)}>
          <p className="text-sm text-[var(--soft-ink)] leading-relaxed mb-5">
            将永久删除回收站中的全部 {trashCount} 条任务（包括已完成的归档任务），清空后无法恢复。
          </p>
          <div className="flex justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setConfirmEmptyTrash(false)}
              className="px-4 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]"
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => {
                emptyTaskTrash();
                setConfirmEmptyTrash(false);
              }}
              className="px-4 py-2 rounded-lg text-xs font-medium text-white bg-[var(--danger)] hover:opacity-90"
            >
              确认清空
            </button>
          </div>
        </ModalShell>
      )}
    </div>
  );
};
