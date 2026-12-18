import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, CheckSquare, Compass, Search, ShoppingBag, StickyNote, Target, X } from 'lucide-react';
import { useWorkbench } from '../context/WorkbenchContext';
import type { NavPageId } from '../types/workbench';

const PAGE_ENTRIES: Array<{ id: NavPageId; title: string; subtitle: string; keywords: string }> = [
  { id: 'home', title: '今日首页 · 每日计划表', subtitle: '日期切换、5段时间块、三件要事、备忘录与打印A4', keywords: 'home daily sheet print 备忘录 时间块 明日计划' },
  { id: 'memos', title: '全屏备忘录', subtitle: '永久编号备忘、一键加入日程或四象限', keywords: 'memo notes 备忘录 随手记 编号' },
  { id: 'market', title: '看盘监控 · 国家队与20万买点', subtitle: '实时行情、7标的均线偏离、买点登记与国家队ETF扫描', keywords: 'market watch etf 国家队 看盘 买点 标普 恒生科技 沪深300' },
  { id: 'tasks', title: '待办清单', subtitle: '筛选、标签、子任务与回收站', keywords: 'tasks todo list 待办 任务 回收站' },
  { id: 'quadrants', title: '四象限矩阵', subtitle: '重要紧急艾森豪威尔决策看板', keywords: 'quadrants matrix 象限 紧急 重要' },
  { id: 'calendar', title: '日历与长期计划', subtitle: '月历网格、日程安排与跨天长期计划条', keywords: 'calendar events long plans 日历 日程' },
  { id: 'summary', title: '阶段总结与复盘', subtitle: '长期计划进度、14天趋势、红线复盘', keywords: 'summary insights review 总结 复盘 统计' },
  { id: 'score', title: '习惯打分 v2.0', subtitle: '每日打分、奖励商店、规则定价与流水', keywords: 'score habit points reward 打分 积分 奖励' },
  { id: 'micro', title: '5–8 分钟微休', subtitle: '倒计时、维基百科、云旅游、财报与口语', keywords: 'micro break timer wiki travel finance ielts 微休' },
  { id: 'shopping', title: '购物清单', subtitle: '分类采购、星标优先与已购清理', keywords: 'shopping buy groceries 购物 清单 食材' },
  { id: 'settings', title: '多端同步与设置', subtitle: '自有服务器实时同步、PWA安装、主题与备份', keywords: 'settings sync cloud pwa theme backup 设置 同步 备份' },
];

interface SearchResult {
  id: string;
  kind: 'page' | 'task' | 'plan' | 'shopping' | 'memo';
  title: string;
  meta: string;
  targetPage: NavPageId;
}

export const QuickSearchModal: React.FC = () => {
  const { state, quickSearchOpen, setQuickSearchOpen, setPage } = useWorkbench();
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);

  useEffect(() => {
    if (quickSearchOpen) {
      setQuery('');
      setSelectedIdx(0);
    }
  }, [quickSearchOpen]);

  const results = useMemo<SearchResult[]>(() => {
    const q = query.trim().toLowerCase();
    const out: SearchResult[] = [];

    PAGE_ENTRIES.forEach((p) => {
      if (!q || p.title.toLowerCase().includes(q) || p.subtitle.toLowerCase().includes(q) || p.keywords.toLowerCase().includes(q)) {
        out.push({ id: `p_${p.id}`, kind: 'page', title: p.title, meta: p.subtitle, targetPage: p.id });
      }
    });

    if (q) {
      state.tasks
        .filter((t) => !t.deleted && (t.title.toLowerCase().includes(q) || t.note.toLowerCase().includes(q) || t.tags.some((tg) => tg.toLowerCase().includes(q))))
        .slice(0, 6)
        .forEach((t) => {
          out.push({
            id: `t_${t.id}`,
            kind: 'task',
            title: t.title,
            meta: `${t.done ? '已完成' : '待办'}${t.due ? ` · ${t.due}` : ''}`,
            targetPage: 'tasks',
          });
        });

      state.longPlans
        .filter((p) => p.title.toLowerCase().includes(q) || p.note.toLowerCase().includes(q))
        .slice(0, 4)
        .forEach((p) => {
          out.push({
            id: `lp_${p.id}`,
            kind: 'plan',
            title: p.title,
            meta: `长期计划 · ${p.start} ~ ${p.end}`,
            targetPage: 'summary',
          });
        });

      (state.memos || [])
        .map((m, idx) => ({ m, order: idx + 1 }))
        .filter(({ m }) => m.content.toLowerCase().includes(q))
        .slice(0, 5)
        .forEach(({ m, order }) => {
          out.push({
            id: `m_${m.id}`,
            kind: 'memo',
            title: `${order}. ${m.content.split(/\r?\n/)[0]}`,
            meta: '永久备忘录',
            targetPage: 'memos',
          });
        });

      state.shoppingList
        .filter((s) => s.name.toLowerCase().includes(q) || s.note.toLowerCase().includes(q) || s.category.toLowerCase().includes(q))
        .slice(0, 5)
        .forEach((s) => {
          out.push({
            id: `s_${s.id}`,
            kind: 'shopping',
            title: s.name,
            meta: `购物清单 · ${s.category}${s.done ? ' · 已购' : ''}`,
            targetPage: 'shopping',
          });
        });
    }

    return out;
  }, [query, state.tasks, state.longPlans, state.memos, state.shoppingList]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  if (!quickSearchOpen) return null;

  const choose = (item: SearchResult) => {
    setPage(item.targetPage);
    setQuickSearchOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setQuickSearchOpen(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && results[selectedIdx]) {
      e.preventDefault();
      choose(results[selectedIdx]);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/35 backdrop-blur-sm p-4 pt-[12vh]"
      onClick={(e) => {
        if (e.target === e.currentTarget) setQuickSearchOpen(false);
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="全局快速检索"
        onKeyDown={handleKeyDown}
        className="w-full max-w-xl rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--line)] px-4 py-3">
          <Search className="w-4 h-4 text-[var(--muted)] shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="跳转模块，或搜索待办、长期计划、购物清单…"
            className="flex-1 bg-transparent text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setQuickSearchOpen(false)}
            aria-label="关闭搜索"
            className="p-1 rounded-md text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2">
          {results.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--muted)]">没有找到匹配项</div>
          ) : (
            results.map((item, idx) => {
              const active = idx === selectedIdx;
              const Icon =
                item.kind === 'task'
                  ? CheckSquare
                  : item.kind === 'plan'
                    ? Target
                    : item.kind === 'memo'
                      ? StickyNote
                      : item.kind === 'shopping'
                        ? ShoppingBag
                        : Compass;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onClick={() => choose(item)}
                  className={`w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                    active ? 'bg-[var(--surface-subtle)] text-[var(--ink)]' : 'text-[var(--soft-ink)]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 text-[var(--accent-deep)] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[var(--ink)] truncate">{item.title}</div>
                      <div className="text-[11px] text-[var(--muted)] truncate">{item.meta}</div>
                    </div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-[var(--muted)] shrink-0" />
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-[11px] text-[var(--muted)]">
          <span>↑↓ 选择 · Enter 跳转 · Esc 关闭</span>
          <span className="font-mono-num">Ctrl / ⌘ K</span>
        </div>
      </div>
    </div>
  );
};
