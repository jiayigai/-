import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  BookmarkPlus,
  ExternalLink,
  Eye,
  EyeOff,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Shuffle,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useWorkbench } from '../context/WorkbenchContext';
import { today } from '../utils/defaults';
import {
  MICRO_CARDS,
  MICRO_DIET_TIPS,
  MICRO_FIN_COMPANIES,
  MICRO_IELTS_PROMPTS,
  MICRO_JOKES,
  MICRO_LIFE_TIPS,
  MICRO_PAINTINGS,
  MICRO_POEMS,
  MICRO_SCIENCE_FACTS,
  MICRO_SPECIES,
  MICRO_TRAVEL_SPOTS,
  MICRO_WIKI_FALLBACK,
  type FinCompany,
  type IeltsPrompt,
  type MicroCardId,
  type MicroJoke,
  type MicroKnowledgeItem,
  type MicroPainting,
  type MicroPoem,
  type MicroSpecies,
  type TravelSpot,
  type WikiArticle,
} from '../utils/microData';
import { ModalShell } from '../components/Modals';

const TIMER_KEY = 'morandi-micro-timer-v1';

interface PersistedTimer {
  running: boolean;
  endAt: number | null;
  remainingSec: number;
}

type EnergyFilter = 'all' | 'clear' | 'steady' | 'tired';

const ENERGY_OPTIONS: Array<{ key: EnergyFilter; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'clear', label: '清醒' },
  { key: 'steady', label: '平稳' },
  { key: 'tired', label: '眼酸放松' },
];

const ENERGY_LABELS: Record<'clear' | 'steady' | 'tired', string> = {
  clear: '清醒',
  steady: '平稳',
  tired: '放松',
};

function pickDifferent<T>(pool: T[], current: T): T {
  if (pool.length <= 1) return pool[0];
  const others = pool.filter((x) => x !== current);
  return others[Math.floor(Math.random() * others.length)] || pool[0];
}

function playChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.14);
      gain.gain.setValueAtTime(0.001, ctx.currentTime + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + i * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.14 + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.14);
      osc.stop(ctx.currentTime + i * 0.14 + 0.6);
    });
  } catch {
    // Ignore audio context block
  }
}

function loadTimer(defaultMinutes: number): PersistedTimer {
  try {
    const raw = localStorage.getItem(TIMER_KEY);
    if (!raw) return { running: false, endAt: null, remainingSec: defaultMinutes * 60 };
    const parsed = JSON.parse(raw) as PersistedTimer;
    if (parsed.running && parsed.endAt) {
      const left = Math.max(0, Math.ceil((parsed.endAt - Date.now()) / 1000));
      return { running: left > 0, endAt: left > 0 ? parsed.endAt : null, remainingSec: left };
    }
    return {
      running: false,
      endAt: null,
      remainingSec: Math.max(0, Number(parsed.remainingSec) || defaultMinutes * 60),
    };
  } catch {
    return { running: false, endAt: null, remainingSec: defaultMinutes * 60 };
  }
}

function countNoteLines(text?: string): number {
  if (!text) return 0;
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean).length;
}

export const MicroBreakView: React.FC = () => {
  const { state, updateMicroBreak, toast } = useWorkbench();
  const mb = state.microBreak;
  const t = today();
  const todayDoneCount = mb.doneDate === t ? mb.doneCount : 0;

  const [timer, setTimer] = useState<PersistedTimer>(() => loadTimer(mb.minutes || 6));
  const [energy, setEnergy] = useState<EnergyFilter>('all');
  const [activeModal, setActiveModal] = useState<MicroCardId | null>(null);
  const [showNotesModal, setShowNotesModal] = useState(false);
  const [notesSearch, setNotesSearch] = useState('');
  const [notesOnlyFilled, setNotesOnlyFilled] = useState(true);

  // Curated draw states (11 pools)
  const [species, setSpecies] = useState<MicroSpecies>(MICRO_SPECIES[0]);
  const [wikiLang, setWikiLang] = useState<'zh' | 'en'>('zh');
  const [wikiArticle, setWikiArticle] = useState<WikiArticle>(MICRO_WIKI_FALLBACK[0]);
  const [wikiLoading, setWikiLoading] = useState(false);
  const [spot, setSpot] = useState<TravelSpot>(MICRO_TRAVEL_SPOTS[0]);
  const [company, setCompany] = useState<FinCompany>(MICRO_FIN_COMPANIES[0]);
  const [ielts, setIelts] = useState<IeltsPrompt>(MICRO_IELTS_PROMPTS[0]);
  const [showAnswer, setShowAnswer] = useState(false);
  const [lifeTip, setLifeTip] = useState<MicroKnowledgeItem>(MICRO_LIFE_TIPS[0]);
  const [scienceItem, setScienceItem] = useState<MicroKnowledgeItem>(MICRO_SCIENCE_FACTS[0]);
  const [dietItem, setDietItem] = useState<MicroKnowledgeItem>(MICRO_DIET_TIPS[0]);
  const [painting, setPainting] = useState<MicroPainting>(MICRO_PAINTINGS[0]);
  const [joke, setJoke] = useState<MicroJoke>(MICRO_JOKES[0]);
  const [poem, setPoem] = useState<MicroPoem>(MICRO_POEMS[0]);

  const mutedRef = useRef(mb.muted);
  mutedRef.current = mb.muted;

  const totalSavedNoteLines = useMemo(() => {
    return MICRO_CARDS.reduce((sum, card) => sum + countNoteLines(mb.notes[card.id]), 0);
  }, [mb.notes]);

  const saveTimerStorage = useCallback((next: PersistedTimer) => {
    try {
      localStorage.setItem(TIMER_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  const finishBreak = useCallback(() => {
    if (!mutedRef.current) playChime();
    updateMicroBreak((prev) => {
      const curDate = today();
      const baseCount = prev.doneDate === curDate ? prev.doneCount : 0;
      return { ...prev, doneDate: curDate, doneCount: baseCount + 1 };
    });
    toast('微休完成！今日微休次数已 +1');
  }, [toast, updateMicroBreak]);

  useEffect(() => {
    if (!timer.running || !timer.endAt) return;
    const id = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((timer.endAt! - Date.now()) / 1000));
      if (left <= 0) {
        window.clearInterval(id);
        const doneState: PersistedTimer = {
          running: false,
          endAt: null,
          remainingSec: (mb.minutes || 6) * 60,
        };
        setTimer(doneState);
        saveTimerStorage(doneState);
        finishBreak();
      } else {
        setTimer((prev) => ({ ...prev, remainingSec: left }));
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [timer.running, timer.endAt, mb.minutes, saveTimerStorage, finishBreak]);

  const selectMinutes = (mins: number) => {
    updateMicroBreak((prev) => ({ ...prev, minutes: mins }));
    const next: PersistedTimer = { running: false, endAt: null, remainingSec: mins * 60 };
    setTimer(next);
    saveTimerStorage(next);
  };

  const toggleTimer = () => {
    if (timer.running) {
      const left = timer.endAt ? Math.max(1, Math.ceil((timer.endAt - Date.now()) / 1000)) : timer.remainingSec;
      const next: PersistedTimer = { running: false, endAt: null, remainingSec: left };
      setTimer(next);
      saveTimerStorage(next);
    } else {
      const secs = timer.remainingSec > 0 ? timer.remainingSec : (mb.minutes || 6) * 60;
      const next: PersistedTimer = { running: true, endAt: Date.now() + secs * 1000, remainingSec: secs };
      setTimer(next);
      saveTimerStorage(next);
    }
  };

  const resetTimer = () => {
    const next: PersistedTimer = { running: false, endAt: null, remainingSec: (mb.minutes || 6) * 60 };
    setTimer(next);
    saveTimerStorage(next);
  };

  const mm = String(Math.floor(timer.remainingSec / 60)).padStart(2, '0');
  const ss = String(timer.remainingSec % 60).padStart(2, '0');

  const fetchRandomWiki = useCallback(async (lang: 'zh' | 'en') => {
    setWikiLoading(true);
    try {
      const endpoint =
        lang === 'zh'
          ? 'https://zh.wikipedia.org/api/rest_v1/page/random/summary'
          : 'https://en.wikipedia.org/api/rest_v1/page/random/summary';
      const res = await fetch(endpoint, { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error('Wiki API unavailable');
      const data = await res.json();
      setWikiArticle({
        title: String(data.title || '随机词条'),
        extract: String(data.extract || '暂无摘要'),
        thumb: data.thumbnail?.source,
        url: data.content_urls?.desktop?.page || `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(data.title || '')}`,
      });
    } catch {
      const pick = MICRO_WIKI_FALLBACK[Math.floor(Math.random() * MICRO_WIKI_FALLBACK.length)];
      setWikiArticle({ ...pick, offline: true });
    } finally {
      setWikiLoading(false);
    }
  }, []);

  const openCardModal = (cardId: MicroCardId) => {
    setActiveModal(cardId);
    if (cardId === 'species') {
      setSpecies(MICRO_SPECIES[Math.floor(Math.random() * MICRO_SPECIES.length)]);
    } else if (cardId === 'wiki') {
      void fetchRandomWiki(wikiLang);
    } else if (cardId === 'travel') {
      setSpot(MICRO_TRAVEL_SPOTS[Math.floor(Math.random() * MICRO_TRAVEL_SPOTS.length)]);
    } else if (cardId === 'finance') {
      setCompany(MICRO_FIN_COMPANIES[Math.floor(Math.random() * MICRO_FIN_COMPANIES.length)]);
    } else if (cardId === 'ielts') {
      setIelts(MICRO_IELTS_PROMPTS[Math.floor(Math.random() * MICRO_IELTS_PROMPTS.length)]);
      setShowAnswer(false);
    } else if (cardId === 'lifeTip') {
      setLifeTip(MICRO_LIFE_TIPS[Math.floor(Math.random() * MICRO_LIFE_TIPS.length)]);
    } else if (cardId === 'science') {
      setScienceItem(MICRO_SCIENCE_FACTS[Math.floor(Math.random() * MICRO_SCIENCE_FACTS.length)]);
    } else if (cardId === 'diet') {
      setDietItem(MICRO_DIET_TIPS[Math.floor(Math.random() * MICRO_DIET_TIPS.length)]);
    } else if (cardId === 'painting') {
      setPainting(MICRO_PAINTINGS[Math.floor(Math.random() * MICRO_PAINTINGS.length)]);
    } else if (cardId === 'joke') {
      setJoke(MICRO_JOKES[Math.floor(Math.random() * MICRO_JOKES.length)]);
    } else if (cardId === 'poem') {
      setPoem(MICRO_POEMS[Math.floor(Math.random() * MICRO_POEMS.length)]);
    }
  };

  const visibleCards = useMemo(() => {
    if (energy === 'all') return MICRO_CARDS;
    return MICRO_CARDS.filter((c) => c.energies.includes(energy));
  }, [energy]);

  const handleRandomPick = () => {
    const pool = visibleCards.length ? visibleCards : MICRO_CARDS;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    openCardModal(picked.id);
  };

  const appendNote = (cardId: string, line: string) => {
    updateMicroBreak((prev) => {
      const cur = prev.notes[cardId] || '';
      const nextText = cur ? `${cur}\n${line}` : line;
      return { ...prev, notes: { ...prev.notes, [cardId]: nextText } };
    });
    toast('已存入微笔记并同步云端');
  };

  const openNotesViewer = () => {
    setNotesOnlyFilled(totalSavedNoteLines > 0);
    setNotesSearch('');
    setShowNotesModal(true);
  };

  const filteredNoteCards = useMemo(() => {
    const kw = notesSearch.trim().toLowerCase();
    return MICRO_CARDS.filter((card) => {
      const text = (mb.notes[card.id] || '').trim();
      if (notesOnlyFilled && !text) return false;
      if (!kw) return true;
      return card.title.toLowerCase().includes(kw) || text.toLowerCase().includes(kw);
    });
  }, [mb.notes, notesOnlyFilled, notesSearch]);

  const renderKnowledgeModal = (
    title: string,
    cardId: 'lifeTip' | 'science' | 'diet',
    item: MicroKnowledgeItem,
    pool: MicroKnowledgeItem[],
    setter: (next: MicroKnowledgeItem) => void,
  ) => (
    <ModalShell title={title} onClose={() => setActiveModal(null)}>
      <div className="space-y-4">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-2.5">
          <div className="text-[11px] font-medium text-[var(--accent-deep)]">{item.category}</div>
          <h3 className="font-serif-display text-lg font-bold text-[var(--ink)]">{item.title}</h3>
          <p className="text-sm text-[var(--soft-ink)] leading-relaxed">{item.body}</p>
          <p className="text-xs font-medium text-[var(--ink)] pt-2 border-t border-[var(--line)]">
            要点：{item.takeaway}
          </p>
        </div>

        <div className="flex items-center justify-between pt-1">
          <button
            type="button"
            onClick={() => setter(pickDifferent(pool, item))}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" /> 换一条
          </button>
          <button
            type="button"
            onClick={() => appendNote(cardId, `【${item.title}】${item.takeaway}`)}
            className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5"
          >
            <BookmarkPlus className="w-3.5 h-3.5" /> 存入微笔记
          </button>
        </div>
      </div>
    </ModalShell>
  );

  return (
    <div className="space-y-4">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">Micro-Break Hub</p>
          <h1 className="font-serif-display text-2xl font-bold text-[var(--ink)] mt-0.5">
            5–8 分钟高质微休
          </h1>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            11 类轻输入集成抽签台 · 倒计时跨页面断点续跑
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openNotesViewer}
            className="min-h-[40px] px-3.5 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5 text-[var(--accent-deep)]" />
            查看微笔记
            {totalSavedNoteLines > 0 && (
              <span className="font-mono-num text-[11px] text-[var(--muted)]">({totalSavedNoteLines})</span>
            )}
          </button>
          <button
            type="button"
            onClick={handleRandomPick}
            className="min-h-[40px] px-4 py-1.5 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Shuffle className="w-3.5 h-3.5" /> 全池随机抽一个
          </button>
        </div>
      </header>

      {/* Compact Timer Hero Card */}
      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="font-mono-num text-3xl sm:text-4xl font-semibold tracking-tight text-[var(--ink)]">
            {mm}:{ss}
          </div>
          <div className="space-y-1">
            <div className="text-xs font-medium text-[var(--soft-ink)]">
              今日已完成 <span className="font-mono-num font-semibold text-[var(--accent-secondary)]">{todayDoneCount}</span> 次微休
            </div>
            <div className="flex items-center gap-1">
              {[5, 6, 7, 8].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => selectMinutes(m)}
                  className={`min-h-[28px] px-2.5 py-0.5 rounded-md text-xs font-mono-num transition-colors ${
                    mb.minutes === m
                      ? 'bg-[var(--ink)] text-[var(--surface-strong)]'
                      : 'bg-[var(--surface)] border border-[var(--line)] text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  {m}m
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleTimer}
            className="min-h-[40px] px-4 py-1.5 rounded-lg text-xs font-medium text-white bg-[var(--accent-secondary)] hover:opacity-90 inline-flex items-center gap-1.5"
          >
            {timer.running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {timer.running ? '暂停计时' : '开始微休'}
          </button>
          <button
            type="button"
            onClick={resetTimer}
            className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" /> 重置
          </button>
          <button
            type="button"
            onClick={() => updateMicroBreak((prev) => ({ ...prev, muted: !prev.muted }))}
            aria-label={mb.muted ? '取消静音' : '静音提示音'}
            className="min-h-[40px] min-w-[40px] rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center justify-center"
            title={mb.muted ? '当前已静音' : '结束时轻音提示'}
          >
            {mb.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </section>

      {/* Unified Integrated Draw Hub (11 Pools, No Inline Note Bars) */}
      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--line)] pb-3">
          <div>
            <h2 className="font-serif-display text-base font-bold text-[var(--ink)]">微休集成抽签台</h2>
            <p className="text-[11px] text-[var(--muted)] mt-0.5">
              点击任一分类立即抽取 · 看到喜欢的随时点「存入微笔记」集中归档
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {ENERGY_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setEnergy(opt.key)}
                className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                  energy === opt.key
                    ? 'bg-[var(--ink)] text-[var(--surface-strong)]'
                    : 'bg-[var(--surface)] border border-[var(--line)] text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {visibleCards.map((card) => {
            const noteCount = countNoteLines(mb.notes[card.id]);
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => openCardModal(card.id)}
                className="group min-h-[76px] text-left rounded-lg border border-[var(--line)] bg-[var(--surface)] hover:border-[var(--accent)] hover:bg-[var(--surface-subtle)] px-3 py-2.5 transition-all active:scale-[0.98] flex flex-col justify-between gap-1.5"
              >
                <div className="flex items-start justify-between gap-1.5 w-full">
                  <span className="font-serif-display text-[13px] font-bold text-[var(--ink)] group-hover:text-[var(--accent-deep)] transition-colors leading-snug">
                    {card.title}
                  </span>
                  {noteCount > 0 ? (
                    <span
                      className="font-mono-num text-[10px] text-[var(--accent-deep)] shrink-0 mt-0.5"
                      title={`已存 ${noteCount} 条微笔记`}
                    >
                      {noteCount}记
                    </span>
                  ) : (
                    <span className="text-[10px] text-[var(--muted)] shrink-0 mt-0.5">
                      {ENERGY_LABELS[card.energies[0]]}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[var(--muted)] line-clamp-1 leading-snug">{card.tip}</p>
              </button>
            );
          })}
        </div>

        {/* Quiet External Discovery Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--line)] text-xs text-[var(--muted)]">
          <div className="flex flex-wrap items-center gap-3">
            <span>快捷外链：</span>
            <a
              href="https://wikitok.vercel.app/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--soft-ink)] hover:text-[var(--ink)] inline-flex items-center gap-1"
            >
              WikiTok <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href="https://www.mapcrunch.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--soft-ink)] hover:text-[var(--ink)] inline-flex items-center gap-1"
            >
              MapCrunch 随机街景 <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href="https://www.window-swap.com/Window"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--soft-ink)] hover:text-[var(--ink)] inline-flex items-center gap-1"
            >
              WindowSwap 窗景 <ExternalLink className="w-3 h-3" />
            </a>
          </div>
          <span className="font-mono-num text-[11px]">
            当前展示 {visibleCards.length} / {MICRO_CARDS.length} 类
          </span>
        </div>
      </section>

      {/* Consolidated Micro-Notes Viewer Modal */}
      {showNotesModal && (
        <ModalShell title="微笔记归档" onClose={() => setShowNotesModal(false)} wide>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={notesSearch}
                  onChange={(e) => setNotesSearch(e.target.value)}
                  placeholder="搜索已收藏的知识、物种、诗句或表达…"
                  className="w-full min-h-[38px] rounded-lg border border-[var(--line)] bg-[var(--surface)] pl-8 pr-3 py-1.5 text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div className="inline-flex rounded-lg border border-[var(--line)] bg-[var(--surface)] p-0.5">
                <button
                  type="button"
                  onClick={() => setNotesOnlyFilled(true)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                    notesOnlyFilled
                      ? 'bg-[var(--surface-strong)] text-[var(--ink)] shadow-xs'
                      : 'text-[var(--muted)]'
                  }`}
                >
                  仅看有记录
                </button>
                <button
                  type="button"
                  onClick={() => setNotesOnlyFilled(false)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                    !notesOnlyFilled
                      ? 'bg-[var(--surface-strong)] text-[var(--ink)] shadow-xs'
                      : 'text-[var(--muted)]'
                  }`}
                >
                  全部 {MICRO_CARDS.length} 类
                </button>
              </div>
            </div>

            {filteredNoteCards.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--line)] bg-[var(--surface)] px-4 py-8 text-center space-y-2">
                <p className="text-sm font-medium text-[var(--ink)]">
                  {totalSavedNoteLines === 0 ? '还没有存过微笔记' : '没有匹配的微笔记'}
                </p>
                <p className="text-xs text-[var(--muted)]">
                  在任意抽签弹窗中点击「存入微笔记」，内容会自动归档到这里并同步云端。
                </p>
                {notesOnlyFilled && totalSavedNoteLines === 0 && (
                  <button
                    type="button"
                    onClick={() => setNotesOnlyFilled(false)}
                    className="mt-1 px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)]"
                  >
                    展开全部类别直接书写
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3 max-h-[58vh] overflow-y-auto pr-1">
                {filteredNoteCards.map((card) => {
                  const val = mb.notes[card.id] || '';
                  const lines = countNoteLines(val);
                  return (
                    <div
                      key={card.id}
                      className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <h3 className="text-xs font-bold text-[var(--ink)]">{card.title}</h3>
                          {lines > 0 && (
                            <span className="font-mono-num text-[11px] text-[var(--muted)]">{lines} 条</span>
                          )}
                        </div>
                        {val.trim() && (
                          <button
                            type="button"
                            onClick={() => {
                              updateMicroBreak((prev) => ({
                                ...prev,
                                notes: { ...prev.notes, [card.id]: '' },
                              }));
                              toast(`已清空「${card.title}」微笔记`);
                            }}
                            className="text-[11px] text-[var(--muted)] hover:text-[var(--danger)] inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" /> 清空
                          </button>
                        )}
                      </div>
                      <textarea
                        rows={Math.min(6, Math.max(2, lines + 1))}
                        value={val}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          updateMicroBreak(
                            (prev) => ({ ...prev, notes: { ...prev.notes, [card.id]: nextVal } }),
                            true,
                          );
                        }}
                        placeholder={`记录「${card.title}」的微笔记（自动同步）…`}
                        className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-2.5 py-2 text-xs text-[var(--ink)] leading-relaxed focus:outline-none focus:border-[var(--accent)] resize-y"
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </ModalShell>
      )}

      {/* New Modal: Species Draw */}
      {activeModal === 'species' && (
        <ModalShell title="抽一个奇特物种" onClose={() => setActiveModal(null)}>
          <div className="space-y-4">
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-2.5">
              <div className="text-[11px] font-medium text-[var(--accent-deep)]">{species.group}</div>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-serif-display text-lg font-bold text-[var(--ink)]">{species.name}</h3>
                <span className="font-mono-num italic text-xs text-[var(--muted)]">{species.latin}</span>
              </div>
              <p className="text-xs text-[var(--muted)]">栖息地：{species.habitat}</p>
              <div className="rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] p-3 space-y-1">
                <div className="text-[11px] font-semibold text-[var(--accent-secondary)]">演化超能力</div>
                <p className="text-sm text-[var(--ink)] leading-relaxed">{species.superpower}</p>
              </div>
              <p className="text-xs text-[var(--soft-ink)] leading-relaxed pt-1">{species.fact}</p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSpecies(pickDifferent(MICRO_SPECIES, species))}
                  className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> 换一个物种
                </button>
                <a
                  href={species.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[40px] px-3 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1"
                >
                  百科词条 <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <button
                type="button"
                onClick={() => appendNote('species', `【${species.name} · ${species.latin}】${species.superpower}`)}
                className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5"
              >
                <BookmarkPlus className="w-3.5 h-3.5" /> 存入微笔记
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Knowledge Modals: Life Tip, Science, Diet */}
      {activeModal === 'lifeTip' && renderKnowledgeModal('生活小常识', 'lifeTip', lifeTip, MICRO_LIFE_TIPS, setLifeTip)}
      {activeModal === 'science' && renderKnowledgeModal('科普小知识', 'science', scienceItem, MICRO_SCIENCE_FACTS, setScienceItem)}
      {activeModal === 'diet' && renderKnowledgeModal('饮食与营养', 'diet', dietItem, MICRO_DIET_TIPS, setDietItem)}

      {/* Modal: Painting */}
      {activeModal === 'painting' && (
        <ModalShell title="一幅名画 · 色彩与赏析" onClose={() => setActiveModal(null)}>
          <div className="space-y-4">
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden">
              <div className="grid grid-cols-4 h-16">
                {painting.palette.map((hex) => (
                  <div key={hex} style={{ backgroundColor: hex }} title={hex} />
                ))}
              </div>
              <div className="p-4 space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="font-serif-display text-lg font-bold text-[var(--ink)]">{painting.title}</h3>
                  <span className="font-mono-num text-xs text-[var(--muted)]">{painting.year}</span>
                </div>
                <p className="text-xs text-[var(--accent-deep)]">
                  {painting.artist} · 藏于 {painting.museum}
                </p>
                <p className="text-sm text-[var(--soft-ink)] leading-relaxed pt-1">{painting.story}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPainting(pickDifferent(MICRO_PAINTINGS, painting))}
                  className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> 换一幅画
                </button>
                <a
                  href={painting.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[40px] px-3 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1"
                >
                  高清原图与介绍 <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <button
                type="button"
                onClick={() => appendNote('painting', `《${painting.title}》— ${painting.artist}（${painting.year}）`)}
                className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5"
              >
                <BookmarkPlus className="w-3.5 h-3.5" /> 存入微笔记
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Modal: Joke */}
      {activeModal === 'joke' && (
        <ModalShell title="一个笑话" onClose={() => setActiveModal(null)}>
          <div className="space-y-4">
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
              <h3 className="font-serif-display text-base font-bold text-[var(--ink)]">{joke.title}</h3>
              <p className="text-sm text-[var(--soft-ink)] leading-relaxed">{joke.setup}</p>
              <p className="text-sm font-medium text-[var(--ink)] leading-relaxed pt-2 border-t border-dashed border-[var(--line)]">
                {joke.punchline}
              </p>
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => setJoke(pickDifferent(MICRO_JOKES, joke))}
                className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" /> 再听一个
              </button>
              <button
                type="button"
                onClick={() => appendNote('joke', `【${joke.title}】${joke.setup} ${joke.punchline}`)}
                className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5"
              >
                <BookmarkPlus className="w-3.5 h-3.5" /> 存入微笔记
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Modal: Poem */}
      {activeModal === 'poem' && (
        <ModalShell title="一首好诗" onClose={() => setActiveModal(null)}>
          <div className="space-y-4">
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-5 space-y-3 text-center">
              <div>
                <h3 className="font-serif-display text-lg font-bold text-[var(--ink)]">{poem.title}</h3>
                <p className="text-xs text-[var(--muted)] mt-0.5">
                  [{poem.era}] {poem.author}
                </p>
              </div>
              <div className="space-y-1.5 py-2 font-serif-display text-sm sm:text-base text-[var(--ink)] leading-relaxed">
                {poem.lines.map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>
              <p className="text-xs text-[var(--soft-ink)] text-left pt-3 border-t border-[var(--line)] leading-relaxed">
                赏析：{poem.note}
              </p>
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => setPoem(pickDifferent(MICRO_POEMS, poem))}
                className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" /> 换一首诗
              </button>
              <button
                type="button"
                onClick={() => appendNote('poem', `《${poem.title}》${poem.author}：${poem.lines[0]}`)}
                className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5"
              >
                <BookmarkPlus className="w-3.5 h-3.5" /> 存入微笔记
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Modal: WikiTok / Random Wikipedia */}
      {activeModal === 'wiki' && (
        <ModalShell title="随机维基词条" onClose={() => setActiveModal(null)} wide>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-lg border border-[var(--line)] bg-[var(--surface)] p-0.5">
                {(['zh', 'en'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => {
                      setWikiLang(lang);
                      void fetchRandomWiki(lang);
                    }}
                    className={`px-3 py-1 rounded-md text-xs font-medium ${
                      wikiLang === lang
                        ? 'bg-[var(--surface-strong)] text-[var(--ink)] shadow-xs'
                        : 'text-[var(--muted)]'
                    }`}
                  >
                    {lang === 'zh' ? '中文维基' : 'English Wiki'}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={wikiLoading}
                onClick={() => void fetchRandomWiki(wikiLang)}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${wikiLoading ? 'animate-spin' : ''}`} /> 换一条
              </button>
            </div>

            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-serif-display text-lg font-bold text-[var(--ink)]">{wikiArticle.title}</h3>
                {wikiArticle.offline && <span className="text-[11px] text-[var(--muted)]">内置离线精选</span>}
              </div>
              {wikiArticle.thumb && (
                <img
                  src={wikiArticle.thumb}
                  alt={wikiArticle.title}
                  className="max-h-48 rounded-lg object-cover border border-[var(--line)]"
                />
              )}
              <p className="text-sm text-[var(--soft-ink)] leading-relaxed">{wikiArticle.extract}</p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={wikiArticle.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5"
                >
                  阅读全文 <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <a
                  href="https://wikitok.vercel.app/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5"
                >
                  打开 WikiTok <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
              <button
                type="button"
                onClick={() => appendNote('wiki', `【${wikiArticle.title}】${wikiArticle.extract.slice(0, 80)}…`)}
                className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5"
              >
                <BookmarkPlus className="w-3.5 h-3.5" /> 存入微笔记
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Modal: Random Travel Spot */}
      {activeModal === 'travel' && (
        <ModalShell title="随机街景云旅游" onClose={() => setActiveModal(null)}>
          <div className="space-y-4">
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-2">
              <h3 className="font-serif-display text-lg font-bold text-[var(--ink)]">{spot.name}</h3>
              <p className="font-mono-num text-xs text-[var(--muted)]">
                坐标：{spot.lat.toFixed(4)}, {spot.lng.toFixed(4)}
              </p>
              <p className="text-sm text-[var(--soft-ink)] leading-relaxed">{spot.tip}</p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <a
                href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${spot.lat},${spot.lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-3.5 py-2.5 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center justify-center gap-1.5"
              >
                Google 街景 <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href={`https://www.google.com/maps/@${spot.lat},${spot.lng},15z/data=!3m1!1e3`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-3.5 py-2.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center justify-center gap-1.5"
              >
                卫星俯瞰 <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href="https://www.mapcrunch.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-3.5 py-2.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center justify-center gap-1.5"
              >
                MapCrunch 随机空降 <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href="https://www.window-swap.com/Window"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-3.5 py-2.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center justify-center gap-1.5"
              >
                WindowSwap 窗景 <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => setSpot(pickDifferent(MICRO_TRAVEL_SPOTS, spot))}
                className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" /> 换一座城市
              </button>
              <button
                type="button"
                onClick={() => appendNote('travel', `想去：${spot.name} — ${spot.tip}`)}
                className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5"
              >
                <BookmarkPlus className="w-3.5 h-3.5" /> 存入微笔记
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Modal: Company Financial Report */}
      {activeModal === 'finance' && (
        <ModalShell title="公司财报 · 5 分钟拆解" onClose={() => setActiveModal(null)} wide>
          <div className="space-y-4">
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-serif-display text-lg font-bold text-[var(--ink)]">{company.name}</h3>
                <span className="font-mono-num text-xs text-[var(--muted)]">{company.code}</span>
              </div>
              <p className="text-xs text-[var(--accent-deep)] leading-relaxed">核心看点：{company.focus}</p>
              <div className="space-y-1.5 pt-1">
                <p className="text-xs font-medium text-[var(--soft-ink)]">本次必看 3 个章节：</p>
                <ol className="list-decimal pl-5 space-y-1 text-xs text-[var(--ink)] leading-relaxed">
                  {company.chapters.map((ch, i) => (
                    <li key={i}>{ch}</li>
                  ))}
                </ol>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <a
                href={`https://xueqiu.com/k?q=${encodeURIComponent(`${company.name} 财报 深度分析`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center justify-center gap-1"
              >
                雪球拆解 <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href={`https://data.eastmoney.com/report/stock.jshtml?code=${encodeURIComponent(company.code)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center justify-center gap-1"
              >
                东方财富研报 <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href={`https://www.zhihu.com/search?type=content&q=${encodeURIComponent(`${company.name} 财报分析`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center justify-center gap-1"
              >
                知乎分析 <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href={`http://www.cninfo.com.cn/new/fulltextSearch?notautosubmit=&keyWord=${encodeURIComponent(company.name)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center justify-center gap-1"
              >
                巨潮公告 <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => setCompany(pickDifferent(MICRO_FIN_COMPANIES, company))}
                className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" /> 换一家公司
              </button>
              <button
                type="button"
                onClick={() => appendNote('finance', `【${company.name} ${company.code}】${company.focus}`)}
                className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5"
              >
                <BookmarkPlus className="w-3.5 h-3.5" /> 存入微笔记
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Modal: IELTS Speaking & Writing */}
      {activeModal === 'ielts' && (
        <ModalShell title="口语与写作练习" onClose={() => setActiveModal(null)} wide>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--accent-deep)]">{ielts.part}</span>
              <div className="inline-flex rounded-lg border border-[var(--line)] bg-[var(--surface)] p-0.5">
                {(
                  [
                    ['speak', '出声口述'],
                    ['silent', '默念构思'],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => updateMicroBreak((prev) => ({ ...prev, ieltsMode: mode }))}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                      mb.ieltsMode === mode
                        ? 'bg-[var(--surface-strong)] text-[var(--ink)] shadow-xs'
                        : 'text-[var(--muted)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-2.5">
              <p className="text-sm font-semibold text-[var(--ink)] leading-relaxed">{ielts.q}</p>
              <p className="text-xs text-[var(--soft-ink)] leading-relaxed">审题思路：{ielts.hints}</p>
            </div>

            <div>
              <button
                type="button"
                onClick={() => setShowAnswer((v) => !v)}
                className="min-h-[38px] px-3.5 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5"
              >
                {showAnswer ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                {showAnswer ? '收起参考范文' : '查看 Band 7.5+ 参考范文与高分表达'}
              </button>

              {showAnswer && (
                <div className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
                  <p className="text-sm text-[var(--ink)] leading-relaxed">{ielts.answer}</p>
                  <div className="border-t border-[var(--line)] pt-2.5 space-y-1">
                    <p className="text-[11px] font-medium text-[var(--muted)]">可迁移表达：</p>
                    <ul className="list-disc pl-5 text-xs text-[var(--soft-ink)] space-y-1">
                      {ielts.exprs.map((ex, i) => (
                        <li key={i}>{ex}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => {
                  setIelts(pickDifferent(MICRO_IELTS_PROMPTS, ielts));
                  setShowAnswer(false);
                }}
                className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[var(--line)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" /> 换一道题
              </button>
              <button
                type="button"
                onClick={() => appendNote('ielts', `【${ielts.part}】${ielts.exprs.join('；')}`)}
                className="min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-medium text-white bg-[var(--accent)] hover:opacity-90 inline-flex items-center gap-1.5"
              >
                <BookmarkPlus className="w-3.5 h-3.5" /> 存入微笔记
              </button>
            </div>
          </div>
        </ModalShell>
      )}
    </div>
  );
};
