import React, { useMemo, useState } from 'react';
import { Check, Plus, RotateCcw, Search, Star, Trash2 } from 'lucide-react';
import { useWorkbench } from '../context/WorkbenchContext';
import type { ShoppingItem } from '../types/workbench';
import { SHOPPING_CATS } from '../utils/defaults';

type StatusFilter = 'all' | 'todo' | 'done';

export const ShoppingView: React.FC = () => {
  const {
    state,
    addShoppingItem,
    toggleShoppingItem,
    toggleShoppingStar,
    deleteShoppingItem,
    clearDoneShopping,
    mergeDefaultShopping,
  } = useWorkbench();

  const [name, setName] = useState('');
  const [category, setCategory] = useState(SHOPPING_CATS[1]); // Default: 食材
  const [note, setNote] = useState('');
  const [starred, setStarred] = useState(false);

  const [activeCat, setActiveCat] = useState<string>('全部');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [starOnly, setStarOnly] = useState(false);
  const [search, setSearch] = useState('');

  const items = state.shoppingList;

  const categories = useMemo(() => {
    const set = new Set<string>(SHOPPING_CATS);
    items.forEach((it) => {
      if (it.category) set.add(it.category);
    });
    return Array.from(set);
  }, [items]);

  const counts = useMemo(() => {
    const todo = items.filter((i) => !i.done).length;
    const done = items.length - todo;
    const starredTotal = items.filter((i) => i.starred).length;
    const starredTodo = items.filter((i) => !i.done && i.starred).length;
    return { total: items.length, todo, done, starredTotal, starredTodo };
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (activeCat !== '全部' && it.category !== activeCat) return false;
      if (statusFilter === 'todo' && it.done) return false;
      if (statusFilter === 'done' && !it.done) return false;
      if (starOnly && !it.starred) return false;
      if (q && !it.name.toLowerCase().includes(q) && !it.note.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, activeCat, statusFilter, starOnly, search]);

  const grouped = useMemo(() => {
    const map = new Map<string, ShoppingItem[]>();
    filtered.forEach((it) => {
      const cat = it.category || '其他';
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat)!.push(it);
    });
    map.forEach((list) => {
      list.sort((a, b) => {
        if (a.done !== b.done) return a.done ? 1 : -1;
        if (a.starred !== b.starred) return a.starred ? -1 : 1;
        return a.name.localeCompare(b.name, 'zh-CN');
      });
    });

    const orderedCats = [...categories.filter((c) => map.has(c))];
    map.forEach((_, k) => {
      if (!orderedCats.includes(k)) orderedCats.push(k);
    });
    return orderedCats.map((cat) => ({ cat, list: map.get(cat)! }));
  }, [filtered, categories]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    addShoppingItem({ name, category, note, starred });
    setName('');
    setNote('');
    setStarred(false);
  };

  return (
    <div className="space-y-4">
      {/* Compact Header */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">Shopping List</p>
          <h1 className="font-serif-display text-2xl font-bold text-[var(--ink)] mt-0.5">
            购物清单
          </h1>
          <p className="text-xs text-[var(--muted)] mt-0.5 tabular-nums">
            待买 {counts.todo} 项 · 星标重点 {counts.starredTodo} 项 · 已购 {counts.done} 项
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={mergeDefaultShopping}
            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" /> 补全内置清单
          </button>
          {counts.done > 0 && (
            <button
              type="button"
              onClick={clearDoneShopping}
              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--danger)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" /> 清除已购 ({counts.done})
            </button>
          )}
        </div>
      </header>

      {/* Compact Quick Add Form */}
      <form
        onSubmit={handleAdd}
        className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-3 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end"
      >
        <div className="md:col-span-4">
          <label className="block text-[11px] text-[var(--soft-ink)] mb-1">物品名称</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="例如：软毛刷、支撑跑鞋、防晒伞…"
            maxLength={80}
            className="w-full min-h-[38px] rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div className="md:col-span-3">
          <label className="block text-[11px] text-[var(--soft-ink)] mb-1">分类</label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full min-h-[38px] rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3">
          <label className="block text-[11px] text-[var(--soft-ink)] mb-1">备注（规格 / 小类）</label>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="可选，如：无糖 / 500g"
            maxLength={80}
            className="w-full min-h-[38px] rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div className="md:col-span-2 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setStarred((v) => !v)}
            aria-label="标记重点"
            title="重点优先采购"
            className={`min-h-[38px] min-w-[38px] rounded-lg border flex items-center justify-center transition-colors shrink-0 ${
              starred
                ? 'border-[var(--accent-sand)] bg-[var(--accent-sand)]/15 text-[var(--accent-sand)]'
                : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]'
            }`}
          >
            <Star className={`w-4 h-4 ${starred ? 'fill-current' : ''}`} />
          </button>
          <button
            type="submit"
            className="flex-1 min-h-[38px] px-3 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center justify-center gap-1 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" /> 添加
          </button>
        </div>
      </form>

      {/* Filters & Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        {/* Category filter tabs (now includes 其他) */}
        <div className="flex flex-wrap items-center gap-1.5">
          {['全部', ...categories].map((cat) => {
            const active = activeCat === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCat(cat)}
                className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[var(--ink)] text-[var(--surface-strong)]'
                    : 'bg-[var(--surface-strong)] border border-[var(--line)] text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Star filter + Status segmented + Search */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setStarOnly((v) => !v)}
            className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              starOnly
                ? 'border-[var(--accent-sand)] bg-[var(--accent-sand)]/18 text-[var(--ink)]'
                : 'border-[var(--line)] bg-[var(--surface-strong)] text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${starOnly ? 'fill-current text-[var(--accent-sand)]' : ''}`} />
            <span>仅看星标</span>
            <span className="font-mono-num text-[11px] opacity-75">({counts.starredTotal})</span>
          </button>

          <div className="inline-flex rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] p-0.5">
            {(
              [
                ['all', '全部'],
                ['todo', '待买'],
                ['done', '已购'],
              ] as Array<[StatusFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  statusFilter === key
                    ? 'bg-[var(--surface-subtle)] text-[var(--ink)]'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative flex-1 sm:flex-none sm:w-44">
            <Search className="w-3.5 h-3.5 text-[var(--muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索物品或备注…"
              className="w-full min-h-[32px] rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] pl-8 pr-2.5 py-1 text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
        </div>
      </div>

      {/* Grouped Compact Shopping Cards */}
      {grouped.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--line)] bg-[var(--surface-strong)] py-10 text-center">
          <p className="text-sm text-[var(--soft-ink)]">当前筛选条件下没有购物项</p>
          <p className="text-xs text-[var(--muted)] mt-1">
            {starOnly ? '点击「仅看星标」可取消星标筛选，或为物品标星' : '可在上方快速添加，或切换分类与状态查看'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {grouped.map(({ cat, list }) => {
            const todoCnt = list.filter((i) => !i.done).length;
            return (
              <section
                key={cat}
                className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-3.5"
              >
                <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-[var(--line)]">
                  <h2 className="font-serif-display text-sm font-bold text-[var(--ink)]">{cat}</h2>
                  <span className="text-xs text-[var(--muted)] tabular-nums">
                    待买 {todoCnt} / {list.length}
                  </span>
                </div>

                <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-1.5">
                  {list.map((item) => (
                    <li
                      key={item.id}
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border transition-colors ${
                        item.done
                          ? 'border-transparent bg-[var(--surface)]/55 opacity-70'
                          : item.starred
                            ? 'border-[var(--accent-sand)]/40 bg-[var(--accent-sand)]/6'
                            : 'border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleShoppingItem(item.id)}
                        aria-label={item.done ? '取消已购' : '标记已购'}
                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                          item.done
                            ? 'bg-[var(--accent-secondary)] border-[var(--accent-secondary)] text-white animate-check-pop'
                            : 'border-[var(--line-strong)] bg-[var(--surface-strong)] hover:border-[var(--accent)]'
                        }`}
                      >
                        {item.done && <Check className="w-2.5 h-2.5" />}
                      </button>

                      <div
                        onClick={() => toggleShoppingItem(item.id)}
                        className="flex-1 min-w-0 cursor-pointer"
                      >
                        <div className="flex items-baseline gap-1.5">
                          <span
                            className={`text-xs font-medium truncate ${
                              item.done ? 'line-through text-[var(--muted)]' : 'text-[var(--ink)]'
                            }`}
                          >
                            {item.name}
                          </span>
                          {item.note && (
                            <span className="text-[11px] text-[var(--muted)] truncate">
                              · {item.note}
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => toggleShoppingStar(item.id)}
                        aria-label="切换星标"
                        className={`p-1 rounded transition-colors shrink-0 ${
                          item.starred
                            ? 'text-[var(--accent-sand)]'
                            : 'text-[var(--muted)] opacity-45 hover:opacity-100'
                        }`}
                      >
                        <Star className={`w-3.5 h-3.5 ${item.starred ? 'fill-current' : ''}`} />
                      </button>

                      <button
                        type="button"
                        onClick={() => deleteShoppingItem(item.id)}
                        aria-label="删除项目"
                        className="p-1 rounded text-[var(--muted)] opacity-45 hover:opacity-100 hover:text-[var(--danger)] transition-colors shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
