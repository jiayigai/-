import React, { useEffect, useState } from 'react';
import { Check, Plus, Repeat, Sparkles, X } from 'lucide-react';
import type {
  AccentKey,
  CalendarEvent,
  LongPlan,
  LongPlanRoutine,
  PriorityLevel,
  QuadrantKey,
  RepeatRule,
  RoutineCadence,
  Subtask,
  TaskItem,
} from '../types/workbench';
import { addDays, createFootCarePreset, PRIORITY_NAMES, QUADRANT_INFO, today, uid } from '../utils/defaults';

interface ModalShellProps {
  title: string;
  onClose: () => void;
  wide?: boolean;
  children: React.ReactNode;
}

export const ModalShell: React.FC<ModalShellProps> = ({ title, onClose, wide = false, children }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        className={`w-full ${wide ? 'max-w-3xl' : 'max-w-xl'} max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] p-6 shadow-xl`}
      >
        <div className="flex items-center justify-between gap-4 mb-5">
          <h2 className="font-serif-display text-lg font-bold text-[var(--ink)]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭窗口"
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
};

interface TaskModalProps {
  initial?: Partial<TaskItem> | null;
  onSave: (task: TaskItem) => void;
  onClose: () => void;
}

export const TaskModal: React.FC<TaskModalProps> = ({ initial, onSave, onClose }) => {
  const isEdit = Boolean(initial?.id);
  const [title, setTitle] = useState(initial?.title || '');
  const [due, setDue] = useState(initial?.due ?? today());
  const [time, setTime] = useState(initial?.time || '');
  const [priority, setPriority] = useState<PriorityLevel>(initial?.priority || 'medium');
  const [quadrant, setQuadrant] = useState<QuadrantKey>(initial?.quadrant || 'q2');
  const [repeat, setRepeat] = useState<RepeatRule>(initial?.repeat || 'none');
  const [note, setNote] = useState(initial?.note || '');
  const [subtasks, setSubtasks] = useState<Subtask[]>(
    (initial?.subtasks || []).map((s) => ({ ...s })),
  );
  const [subDraft, setSubDraft] = useState('');

  const addSub = () => {
    const t = subDraft.trim();
    if (!t) return;
    setSubtasks((prev) => [...prev, { id: uid(), title: t, done: false }]);
    setSubDraft('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const task: TaskItem = {
      id: initial?.id || uid(),
      title: title.trim(),
      note: note.trim(),
      due,
      time,
      priority,
      quadrant,
      repeat,
      tags: initial?.tags || [],
      done: initial?.done ?? false,
      completedAt: initial?.completedAt ?? null,
      createdAt: initial?.createdAt || new Date().toISOString(),
      deleted: initial?.deleted ?? false,
      deletedAt: initial?.deletedAt ?? null,
      subtasks,
      focusMinutes: initial?.focusMinutes ?? 0,
      ...(initial?.recurrenceSourceId ? { recurrenceSourceId: initial.recurrenceSourceId } : {}),
      ...(initial?.recurrenceDate ? { recurrenceDate: initial.recurrenceDate } : {}),
      ...(initial?.rolledOverFrom && (!due || due <= today()) ? { rolledOverFrom: initial.rolledOverFrom } : {}),
    };
    onSave(task);
    onClose();
  };

  return (
    <ModalShell title={isEdit ? '编辑任务' : '新建任务'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs text-[var(--soft-ink)] mb-1.5">任务名称</label>
          <input
            autoFocus
            required
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="准备做什么？"
            className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs text-[var(--soft-ink)] mb-1.5">截止日期</label>
            <input
              type="date"
              value={due}
              onChange={(e) => setDue(e.target.value)}
              className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm tabular-nums text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--soft-ink)] mb-1.5">时间</label>
            <input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm tabular-nums text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--soft-ink)] mb-1.5">优先级</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as PriorityLevel)}
              className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
            >
              {Object.entries(PRIORITY_NAMES).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[var(--soft-ink)] mb-1.5">所属象限</label>
            <select
              value={quadrant}
              onChange={(e) => setQuadrant(e.target.value as QuadrantKey)}
              className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
            >
              {Object.entries(QUADRANT_INFO).map(([k, q]) => (
                <option key={k} value={k}>
                  {q.title}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs text-[var(--soft-ink)] mb-1.5">重复规则</label>
            <select
              value={repeat}
              onChange={(e) => setRepeat(e.target.value as RepeatRule)}
              className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
            >
              <option value="none">不重复</option>
              <option value="daily">每天</option>
              <option value="weekly">每周</option>
              <option value="monthly">每月</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs text-[var(--soft-ink)] mb-1.5">备注</label>
          <textarea
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="补充背景、链接或注意事项…"
            className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div>
          <label className="block text-xs text-[var(--soft-ink)] mb-1.5">子任务</label>
          <div className="space-y-1.5 mb-2">
            {subtasks.map((s) => (
              <div
                key={s.id}
                className="flex items-center gap-2 rounded-lg bg-[var(--surface)] border border-[var(--line)] px-2.5 py-1.5 text-xs"
              >
                <button
                  type="button"
                  onClick={() =>
                    setSubtasks((prev) =>
                      prev.map((item) => (item.id === s.id ? { ...item, done: !item.done } : item)),
                    )
                  }
                  className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                    s.done
                      ? 'bg-[var(--accent-secondary)] border-[var(--accent-secondary)] text-white'
                      : 'border-[var(--line-strong)]'
                  }`}
                >
                  {s.done && <Check className="w-2.5 h-2.5" />}
                </button>
                <span className={`flex-1 ${s.done ? 'line-through text-[var(--muted)]' : ''}`}>{s.title}</span>
                <button
                  type="button"
                  onClick={() => setSubtasks((prev) => prev.filter((item) => item.id !== s.id))}
                  className="text-[var(--muted)] hover:text-[var(--danger)] p-1"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={subDraft}
              onChange={(e) => setSubDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addSub();
                }
              }}
              placeholder="输入子任务，按 Enter 添加"
              className="flex-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
            />
            <button
              type="button"
              onClick={addSub}
              className="px-3 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" /> 添加
            </button>
          </div>
        </div>

        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]"
          >
            取消
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5"
          >
            <Check className="w-3.5 h-3.5" /> {isEdit ? '保存修改' : '创建任务'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

interface EventModalProps {
  initial?: Partial<CalendarEvent> | null;
  defaultDate?: string;
  onSave: (ev: CalendarEvent) => void;
  onClose: () => void;
}

export const EventModal: React.FC<EventModalProps> = ({ initial, defaultDate, onSave, onClose }) => {
  const isEdit = Boolean(initial?.id);
  const [title, setTitle] = useState(initial?.title || '');
  const [date, setDate] = useState(initial?.date || defaultDate || today());
  const [start, setStart] = useState(initial?.start || '');
  const [end, setEnd] = useState(initial?.end || '');
  const [color, setColor] = useState<AccentKey>(initial?.color || 'rose');
  const [note, setNote] = useState(initial?.note || '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onSave({
      id: initial?.id || uid(),
      title: title.trim(),
      date,
      start: start.trim(),
      end: end.trim(),
      color,
      note: note.trim(),
    });
    onClose();
  };

  return (
    <ModalShell title={isEdit ? '编辑日程' : '新增日程'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs text-[var(--soft-ink)] mb-1.5">日程名称</label>
          <input
            autoFocus
            required
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="有什么安排？"
            className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="sm:col-span-2">
            <label className="block text-xs text-[var(--soft-ink)] mb-1.5">日期</label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm tabular-nums text-[var(--ink)]"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs text-[var(--soft-ink)]">开始时间（选填）</label>
              {start && (
                <button
                  type="button"
                  onClick={() => setStart('')}
                  className="text-[11px] text-[var(--muted)] hover:text-[var(--ink)]"
                >
                  清空
                </button>
              )}
            </div>
            <input
              type="time"
              value={start}
              onChange={(e) => setStart(e.target.value)}
              className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm tabular-nums text-[var(--ink)]"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs text-[var(--soft-ink)]">截止时间（选填）</label>
              {end && (
                <button
                  type="button"
                  onClick={() => setEnd('')}
                  className="text-[11px] text-[var(--muted)] hover:text-[var(--ink)]"
                >
                  清空
                </button>
              )}
            </div>
            <input
              type="time"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
              className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm tabular-nums text-[var(--ink)]"
            />
          </div>
          <p className="sm:col-span-2 -mt-1.5 text-[11px] text-[var(--muted)]">
            默认不填时间（全天），可只选开始时间或截止时间；保存后会自动同步到对应日期的待办事项。
          </p>
          <div className="sm:col-span-2">
            <label className="block text-xs text-[var(--soft-ink)] mb-1.5">色系标记</label>
            <select
              value={color}
              onChange={(e) => setColor(e.target.value as AccentKey)}
              className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)]"
            >
              <option value="rose">雾粉</option>
              <option value="sage">鼠尾草绿</option>
              <option value="sand">燕麦色</option>
              <option value="lavender">灰紫</option>
            </select>
          </div>
        </div>
        <div>
          <label className="block text-xs text-[var(--soft-ink)] mb-1.5">备注</label>
          <textarea
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="地点、参与人或准备事项…"
            className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)]"
          />
        </div>
        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]"
          >
            取消
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5"
          >
            <Check className="w-3.5 h-3.5" /> 保存日程
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

interface LongPlanModalProps {
  initial?: LongPlan | null;
  defaultDate?: string;
  onSave: (plan: LongPlan) => void;
  onClose: () => void;
}

export const LongPlanModal: React.FC<LongPlanModalProps> = ({
  initial,
  defaultDate,
  onSave,
  onClose,
}) => {
  const isEdit = Boolean(initial?.id);
  const startBase = defaultDate || today();
  const [title, setTitle] = useState(initial?.title || '');
  const [start, setStart] = useState(initial?.start || startBase);
  const [end, setEnd] = useState(initial?.end || addDays(startBase, 29));
  const [color, setColor] = useState<AccentKey>(initial?.color || 'sage');
  const [note, setNote] = useState(initial?.note || '');
  const [msText, setMsText] = useState(
    (initial?.milestones || []).map((m) => m.title).join('\n'),
  );
  const [routines, setRoutines] = useState<LongPlanRoutine[]>(
    (initial?.routines || []).map((r) => ({ ...r, logs: [...(r.logs || [])] })),
  );

  // Draft for adding a new multi-frequency routine
  const [rtTitle, setRtTitle] = useState('');
  const [rtCadence, setRtCadence] = useState<RoutineCadence>('daily');
  const [rtTarget, setRtTarget] = useState('3');
  const [rtInterval, setRtInterval] = useState('3');
  const [rtSync, setRtSync] = useState(true);

  const addRoutine = () => {
    const clean = rtTitle.trim();
    if (!clean) return;
    const item: LongPlanRoutine = {
      id: `rt_${uid()}`,
      title: clean,
      cadence: rtCadence,
      ...(rtCadence === 'weekly_n' ? { targetCount: Math.min(7, Math.max(1, Number(rtTarget) || 3)) } : {}),
      ...(rtCadence === 'every_n_days' ? { intervalDays: Math.min(30, Math.max(2, Number(rtInterval) || 3)) } : {}),
      logs: [],
      syncToTodo: rtSync,
    };
    setRoutines((prev) => [...prev, item]);
    setRtTitle('');
  };

  const applyFootCareTemplate = () => {
    const preset = createFootCarePreset(start || today());
    setTitle(preset.title);
    setStart(preset.start);
    setEnd(preset.end);
    setColor(preset.color);
    setNote(preset.note);
    setMsText(preset.milestones.map((m) => m.title).join('\n'));
    setRoutines(preset.routines || []);
  };

  const cadenceSummary = (r: LongPlanRoutine) => {
    if (r.cadence === 'daily') return '每日';
    if (r.cadence === 'weekly_n') return `每周 ${r.targetCount || 3} 次`;
    return `每 ${r.intervalDays || 3} 天一次`;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const oldMap = new Map((initial?.milestones || []).map((m) => [m.title, m]));
    const milestones = msText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((t) => {
        const prev = oldMap.get(t);
        return prev ? { ...prev, title: t } : { id: `ms_${uid()}`, title: t, done: false };
      });
    onSave({
      id: initial?.id || uid(),
      title: title.trim(),
      start: start <= end ? start : end,
      end: start <= end ? end : start,
      color,
      note: note.trim(),
      milestones,
      routines,
    });
    onClose();
  };

  return (
    <ModalShell title={isEdit ? '编辑长期计划' : '新增长期计划'} onClose={onClose} wide>
      <form onSubmit={handleSubmit} className="space-y-4">
        {!isEdit && (
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[var(--soft-ink)]">
              支持同一计划下混排「每日 / 每周 N 次 / 每 N 天」多频率习惯并自动同步今日待办
            </span>
            <button
              type="button"
              onClick={applyFootCareTemplate}
              className="min-h-[32px] px-2.5 py-1 rounded-lg border border-[var(--accent)]/45 bg-[var(--accent)]/10 text-xs font-medium text-[var(--accent-deep)] hover:bg-[var(--accent)]/15 inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" /> 套用模板：脚臭改善护理
            </button>
          </div>
        )}

        <div>
          <label className="block text-xs text-[var(--soft-ink)] mb-1.5">计划名称</label>
          <input
            autoFocus
            required
            maxLength={80}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="例如：脚臭改善护理周期 / 季度体能重塑"
            className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs text-[var(--soft-ink)] mb-1.5">开始日期</label>
            <input
              type="date"
              required
              value={start}
              onChange={(e) => setStart(e.target.value)}
              className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm tabular-nums text-[var(--ink)]"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--soft-ink)] mb-1.5">结束日期</label>
            <input
              type="date"
              required
              value={end}
              onChange={(e) => setEnd(e.target.value)}
              className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm tabular-nums text-[var(--ink)]"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--soft-ink)] mb-1.5">色系标记</label>
            <select
              value={color}
              onChange={(e) => setColor(e.target.value as AccentKey)}
              className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)]"
            >
              <option value="sage">鼠尾草绿</option>
              <option value="rose">雾粉</option>
              <option value="sand">燕麦色</option>
              <option value="lavender">灰紫</option>
            </select>
          </div>
        </div>

        {/* Multi-Frequency Routine Builder */}
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Repeat className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
              <label className="text-xs font-semibold text-[var(--ink)]">
                周期执行项（每日 / 每周 N 次 / 每 N 天）
              </label>
            </div>
            <span className="text-[11px] text-[var(--muted)] tabular-nums">已配置 {routines.length} 项</span>
          </div>

          {routines.length > 0 && (
            <div className="space-y-1.5">
              {routines.map((rt) => (
                <div
                  key={rt.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-medium text-[var(--ink)] truncate">{rt.title}</span>
                    <span className="font-mono-num text-[11px] text-[var(--accent-deep)] shrink-0">
                      · {cadenceSummary(rt)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <label className="inline-flex items-center gap-1 text-[11px] text-[var(--soft-ink)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rt.syncToTodo}
                        onChange={(e) =>
                          setRoutines((prev) =>
                            prev.map((x) => (x.id === rt.id ? { ...x, syncToTodo: e.target.checked } : x)),
                          )
                        }
                        className="rounded border-[var(--line-strong)]"
                      />
                      <span>同步今日待办</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setRoutines((prev) => prev.filter((x) => x.id !== rt.id))}
                      aria-label="删除周期项"
                      className="p-1 rounded text-[var(--muted)] hover:text-[var(--danger)]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Add Routine Row */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1">
            <input
              value={rtTitle}
              maxLength={80}
              onChange={(e) => setRtTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addRoutine();
                }
              }}
              placeholder="输入动作，如：硫磺皂洗脚 / 茶叶泡脚 / 换鞋洗鞋垫"
              className="sm:col-span-5 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-3 py-2 text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
            />
            <select
              value={rtCadence}
              onChange={(e) => setRtCadence(e.target.value as RoutineCadence)}
              className="sm:col-span-3 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-2.5 py-2 text-xs text-[var(--ink)]"
            >
              <option value="daily">每日执行</option>
              <option value="weekly_n">每周 N 次</option>
              <option value="every_n_days">每 N 天一次</option>
            </select>
            {rtCadence === 'weekly_n' ? (
              <div className="sm:col-span-2 flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-2">
                <input
                  type="number"
                  min={1}
                  max={7}
                  value={rtTarget}
                  onChange={(e) => setRtTarget(e.target.value)}
                  className="w-full py-1.5 text-xs font-mono-num text-center bg-transparent text-[var(--ink)] focus:outline-none"
                />
                <span className="text-[11px] text-[var(--muted)] shrink-0">次/周</span>
              </div>
            ) : rtCadence === 'every_n_days' ? (
              <div className="sm:col-span-2 flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-2">
                <input
                  type="number"
                  min={2}
                  max={30}
                  value={rtInterval}
                  onChange={(e) => setRtInterval(e.target.value)}
                  className="w-full py-1.5 text-xs font-mono-num text-center bg-transparent text-[var(--ink)] focus:outline-none"
                />
                <span className="text-[11px] text-[var(--muted)] shrink-0">天/次</span>
              </div>
            ) : (
              <label className="sm:col-span-2 flex items-center justify-center gap-1 text-[11px] text-[var(--soft-ink)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={rtSync}
                  onChange={(e) => setRtSync(e.target.checked)}
                  className="rounded border-[var(--line-strong)]"
                />
                <span>入待办</span>
              </label>
            )}
            <button
              type="button"
              onClick={addRoutine}
              className="sm:col-span-2 min-h-[36px] px-3 py-1.5 rounded-lg bg-[var(--ink)] text-[var(--surface-strong)] text-xs font-medium hover:opacity-90 inline-flex items-center justify-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> 添加
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs text-[var(--soft-ink)] mb-1.5">
            阶段里程碑（可选，每行 1 个关键验收节点）
          </label>
          <textarea
            rows={3}
            value={msText}
            onChange={(e) => setMsText(e.target.value)}
            placeholder={'第 2 周复查：症状明显缓解\n第 4 周巩固：形成稳定护理节奏'}
            className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--ink)]"
          />
        </div>
        <div>
          <label className="block text-xs text-[var(--soft-ink)] mb-1.5">备注</label>
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="目标说明或关键注意事项…"
            className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--ink)]"
          />
        </div>
        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]"
          >
            取消
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5"
          >
            <Check className="w-3.5 h-3.5" /> 保存计划
          </button>
        </div>
      </form>
    </ModalShell>
  );
};
