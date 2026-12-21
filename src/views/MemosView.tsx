import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CalendarPlus,
  Check,
  Edit3,
  Grid2x2,
  ListPlus,
  Plus,
  Search,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { useWorkbench } from '../context/WorkbenchContext';
import { EventModal, TaskModal } from '../components/Modals';
import type { CalendarEvent, MemoItem, QuadrantKey, TaskItem } from '../types/workbench';
import { QUADRANT_INFO, today, uid } from '../utils/defaults';

const firstLineOf = (text: string) => {
  const first = text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .find(Boolean);
  return first || text.trim();
};

export const MemosView: React.FC = () => {
  const {
    state,
    setPage,
    addMemo,
    updateMemo,
    deleteMemo,
    saveEvent,
    saveTask,
    toast,
  } = useWorkbench();

const MEMO_DRAFT_STORAGE_KEY = 'shiguang-memo-draft-v1';

  const [draft, setDraft] = useState<string>(() => {
    try {
      return localStorage.getItem(MEMO_DRAFT_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [quadMenuMemoId, setQuadMenuMemoId] = useState<string | null>(null);
  const [eventModalInit, setEventModalInit] = useState<Partial<CalendarEvent> | null>(null);
  const [taskModalInit, setTaskModalInit] = useState<Partial<TaskItem> | null>(null);

  const activeEditRef = useRef<{ id: string | null; text: string }>({ id: null, text: '' });
  activeEditRef.current = { id: editingId, text: editingText };

  useEffect(() => {
    try {
      if (draft) localStorage.setItem(MEMO_DRAFT_STORAGE_KEY, draft);
      else localStorage.removeItem(MEMO_DRAFT_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }, [draft]);

  // Auto-save any active inline edit if the user leaves MemosView without clicking Save
  useEffect(() => {
    return () => {
      const { id, text } = activeEditRef.current;
      const cleaned = text.trim();
      if (id && cleaned) {
        updateMemo(id, cleaned);
      }
    };
  }, [updateMemo]);

  const memos = state.memos || [];

  const indexedMemos = useMemo(
    () => memos.map((memo, index) => ({ memo, order: index + 1 })),
    [memos],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return indexedMemos;
    return indexedMemos.filter(
      ({ memo, order }) =>
        memo.content.toLowerCase().includes(q) || String(order) === q,
    );
  }, [indexedMemos, search]);

  const hasMultipleLinesInDraft = draft.trim().includes('\n');

  const handleAddSingle = () => {
    const text = draft.trim();
    if (!text) return;
    addMemo(text);
    setDraft('');
    toast('已添加到备忘录');
  };

  const handleAddSplitLines = () => {
    const lines = draft
      .split(/\r?\n/)
      .map((l) => l.trim().replace(/^\d+[.、)]\s*/, '').trim())
      .filter(Boolean);
    if (lines.length === 0) return;
    lines.forEach((line) => addMemo(line));
    setDraft('');
    toast(`已按行拆分添加 ${lines.length} 条备忘`);
  };

  const startEdit = (memo: MemoItem) => {
    setEditingId(memo.id);
    setEditingText(memo.content);
  };

  const commitEdit = (id: string) => {
    const cleaned = editingText.trim();
    if (cleaned) {
      updateMemo(id, cleaned);
      toast('备忘已更新');
    }
    setEditingId(null);
    setEditingText('');
  };

  const quickAddToQuadrant = (memo: MemoItem, quadrant: QuadrantKey) => {
    const title = firstLineOf(memo.content).slice(0, 120);
    const task: TaskItem = {
      id: uid(),
      title,
      note: memo.content.includes('\n') ? memo.content : `来自备忘录：${memo.content}`,
      due: today(),
      time: '',
      priority: quadrant === 'q1' ? 'high' : quadrant === 'q2' ? 'medium' : 'low',
      tags: ['备忘录'],
      repeat: 'none',
      quadrant,
      done: false,
      completedAt: null,
      createdAt: new Date().toISOString(),
      deleted: false,
      deletedAt: null,
      subtasks: [],
      focusMinutes: 0,
    };
    saveTask(task);
    setQuadMenuMemoId(null);
    toast(`已加入「${QUADRANT_INFO[quadrant].title}」（原备忘保留）`);
  };

  const openScheduleModal = (memo: MemoItem) => {
    setQuadMenuMemoId(null);
    setEventModalInit({
      title: firstLineOf(memo.content).slice(0, 80),
      date: today(),
      start: '',
      end: '',
      note: memo.content,
      color: 'rose',
    });
  };

  const openTaskModal = (memo: MemoItem) => {
    setQuadMenuMemoId(null);
    setTaskModalInit({
      title: firstLineOf(memo.content).slice(0, 120),
      due: today(),
      time: '',
      note: memo.content,
      quadrant: 'q1',
      priority: 'high',
      tags: ['备忘录'],
    });
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (editingId && editingText.trim()) {
                  updateMemo(editingId, editingText.trim());
                }
                setPage('home');
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-2.5 py-1 text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> 返回今日首页
            </button>
            <span className="text-[11px] font-mono-num text-[var(--muted)]">
              共 {memos.length} 条永久备忘
            </span>
          </div>
          <h1 className="font-serif-display text-2xl sm:text-3xl font-bold text-[var(--ink)] pt-1">
            全屏备忘录
          </h1>
          <p className="text-xs text-[var(--muted)]">
            每条自动编号并永久保留，除非主动删除否则不会随日期消失；支持随时一键加入日程或四象限
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索备忘或序号…"
            className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] pl-9 pr-3 py-2 text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>
      </header>

      {/* Quick Add Card */}
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] p-4 sm:p-5 space-y-3 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink)]">
            <StickyNote className="w-4 h-4 text-[var(--accent-deep)]" />
            <span>新增备忘（自动排为第 {memos.length + 1} 条）</span>
          </div>
          <span className="text-[11px] text-[var(--muted)] hidden sm:inline">
            Enter 立即添加 · Shift + Enter 换行
          </span>
        </div>
        <textarea
          rows={3}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              handleAddSingle();
            }
          }}
          placeholder="写下随时冒出的念头、待查事项、长期提醒或购物灵感……"
          className="w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--ink)] leading-relaxed resize-y focus:outline-none focus:border-[var(--accent)]"
        />
        <div className="flex flex-wrap items-center justify-end gap-2">
          {hasMultipleLinesInDraft && (
            <button
              type="button"
              onClick={handleAddSplitLines}
              className="min-h-[36px] px-3.5 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5"
            >
              <ListPlus className="w-3.5 h-3.5 text-[var(--accent-deep)]" /> 按行拆分为多条
            </button>
          )}
          <button
            type="button"
            disabled={!draft.trim()}
            onClick={handleAddSingle}
            className="min-h-[36px] px-4 py-1.5 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 disabled:opacity-50 inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" /> 添加备忘
          </button>
        </div>
      </section>

      {/* Numbered Persistent Memo List */}
      <section className="space-y-2.5">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] py-14 px-6 text-center space-y-2">
            <h2 className="font-serif-display text-base font-bold text-[var(--ink)]">
              {search.trim() ? '没有找到匹配的备忘' : '备忘录还是空的'}
            </h2>
            <p className="text-xs text-[var(--muted)]">
              {search.trim()
                ? '换个关键词试试，或清空搜索框查看全部'
                : '在上方写下第一条备忘，它会一直陪伴在这里，直到你主动删除'}
            </p>
          </div>
        ) : (
          filtered.map(({ memo, order }) => {
            const isEditing = editingId === memo.id;
            const isQuadOpen = quadMenuMemoId === memo.id;

            return (
              <article
                key={memo.id}
                className="rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] p-4 transition-colors hover:border-[var(--line-strong)]"
              >
                <div className="flex items-start gap-3">
                  {/* Sequential Number */}
                  <span className="mt-0.5 min-w-[28px] h-7 px-1.5 rounded-lg bg-[var(--surface)] border border-[var(--line)] font-mono-num text-xs font-semibold text-[var(--accent-deep)] inline-flex items-center justify-center shrink-0">
                    {order}.
                  </span>

                  {/* Content or Inline Editor */}
                  <div className="flex-1 min-w-0">
                    {isEditing ? (
                      <div className="space-y-2">
                        <textarea
                          autoFocus
                          rows={Math.max(2, editingText.split('\n').length + 1)}
                          value={editingText}
                          onChange={(e) => setEditingText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              setEditingId(null);
                              setEditingText('');
                            } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                              e.preventDefault();
                              commitEdit(memo.id);
                            }
                          }}
                          className="w-full rounded-lg border border-[var(--accent)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] leading-relaxed focus:outline-none"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => commitEdit(memo.id)}
                            className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white text-xs font-medium inline-flex items-center gap-1 hover:opacity-90"
                          >
                            <Check className="w-3.5 h-3.5" /> 保存修改
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setEditingText('');
                            }}
                            className="px-3 py-1.5 rounded-lg border border-[var(--line)] text-xs text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1"
                          >
                            <X className="w-3.5 h-3.5" /> 取消
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div
                          onClick={() => startEdit(memo)}
                          title="点击编辑备忘内容"
                          className="text-sm text-[var(--ink)] whitespace-pre-wrap break-words leading-relaxed cursor-text"
                        >
                          {memo.content}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 mt-2.5 text-[11px] text-[var(--muted)]">
                          <span className="font-mono-num">
                            记录于 {new Date(memo.createdAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })}
                          </span>
                          <span aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={() => openScheduleModal(memo)}
                            className="inline-flex items-center gap-1 text-[var(--soft-ink)] hover:text-[var(--accent-deep)] font-medium transition-colors"
                          >
                            <CalendarPlus className="w-3.5 h-3.5" /> 加入日程
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setQuadMenuMemoId((cur) => (cur === memo.id ? null : memo.id))
                            }
                            className="inline-flex items-center gap-1 text-[var(--soft-ink)] hover:text-[var(--accent-deep)] font-medium transition-colors"
                          >
                            <Grid2x2 className="w-3.5 h-3.5" /> 加入四象限
                          </button>
                          <button
                            type="button"
                            onClick={() => startEdit(memo)}
                            className="inline-flex items-center gap-1 text-[var(--muted)] hover:text-[var(--ink)] transition-colors"
                          >
                            <Edit3 className="w-3 h-3" /> 编辑
                          </button>
                        </div>

                        {/* Quick Four-Quadrants Picker */}
                        {isQuadOpen && (
                          <div className="mt-2.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2.5 space-y-2">
                            <div className="flex items-center justify-between text-[11px] text-[var(--muted)]">
                              <span>选择目标象限（原备忘仍会保留）</span>
                              <button
                                type="button"
                                onClick={() => setQuadMenuMemoId(null)}
                                className="text-[var(--muted)] hover:text-[var(--ink)] p-0.5"
                                aria-label="关闭象限选择"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                              {(['q1', 'q2', 'q3', 'q4'] as QuadrantKey[]).map((qKey) => (
                                <button
                                  key={qKey}
                                  type="button"
                                  onClick={() => quickAddToQuadrant(memo, qKey)}
                                  className="rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-2.5 py-1.5 text-left hover:border-[var(--accent)] transition-colors"
                                >
                                  <div className="text-[11px] font-semibold text-[var(--ink)]">
                                    {QUADRANT_INFO[qKey].label}
                                  </div>
                                  <div className="text-[10px] text-[var(--muted)] truncate">
                                    {QUADRANT_INFO[qKey].title}
                                  </div>
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() => openTaskModal(memo)}
                                className="rounded-lg border border-dashed border-[var(--line-strong)] bg-[var(--surface-strong)] px-2.5 py-1.5 text-center text-[11px] font-medium text-[var(--accent-deep)] hover:border-[var(--accent)] transition-colors flex items-center justify-center"
                              >
                                自定义日期…
                              </button>
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {/* Explicit Delete Button (the ONLY way a memo disappears) */}
                  {!isEditing && (
                    <button
                      type="button"
                      title="删除备忘"
                      aria-label={`删除第 ${order} 条备忘`}
                      onClick={() => deleteMemo(memo.id)}
                      className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--danger)] shrink-0 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </article>
            );
          })
        )}
      </section>

      {eventModalInit && (
        <EventModal
          initial={eventModalInit}
          defaultDate={today()}
          onSave={(ev) => {
            saveEvent(ev);
            toast('已加入日程（原备忘保留）');
          }}
          onClose={() => setEventModalInit(null)}
        />
      )}

      {taskModalInit && (
        <TaskModal
          initial={taskModalInit}
          onSave={(task) => {
            saveTask(task);
            toast(`已加入「${QUADRANT_INFO[task.quadrant].title}」（原备忘保留）`);
          }}
          onClose={() => setTaskModalInit(null)}
        />
      )}
    </div>
  );
};
