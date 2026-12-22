import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowUpRight,
  GripHorizontal,
  Minus,
  PictureInPicture2,
  RefreshCw,
  TrendingUp,
  X,
} from 'lucide-react';
import type { MarketQuotesPayload } from '../types/market';
import { fetchApiWithFallback } from '../utils/serverEndpoint';
import { useWorkbench } from '../context/WorkbenchContext';

const LOCAL_QUOTES_CACHE_KEY = 'shiguang-market-quotes-cache-v1';

interface DocumentPiPApi {
  requestWindow: (opts?: { width?: number; height?: number }) => Promise<Window>;
  window?: Window | null;
}

declare global {
  interface Window {
    documentPictureInPicture?: DocumentPiPApi;
  }
}

export type MarketMiniRequestMode = 'pip' | 'floating' | 'close';

export function dispatchMarketMiniEvent(mode: MarketMiniRequestMode) {
  window.dispatchEvent(new CustomEvent('shiguang:market-mini', { detail: { mode } }));
}

function loadCachedQuotes(): MarketQuotesPayload | null {
  try {
    const raw = localStorage.getItem(LOCAL_QUOTES_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MarketQuotesPayload>;
    if (parsed && Array.isArray(parsed.dayQuotes) && Array.isArray(parsed.morningQuotes)) {
      return parsed as MarketQuotesPayload;
    }
  } catch {
    // ignore
  }
  return null;
}

function fmtPrice(val: number): string {
  if (!Number.isFinite(val)) return '-';
  return val >= 1000 ? val.toFixed(1) : val.toFixed(2);
}

function fmtPct(val: number): string {
  if (!Number.isFinite(val)) return '-';
  return `${val > 0 ? '+' : ''}${val.toFixed(2)}%`;
}

function pctTone(val: number): string {
  if (val > 0.001) return 'text-[#c0483e] dark:text-[#e57368]';
  if (val < -0.001) return 'text-[#2e7d5b] dark:text-[#66bb95]';
  return 'text-[var(--muted)]';
}

function copyStylesToWindow(targetWin: Window) {
  const srcDoc = document;
  const dstDoc = targetWin.document;

  dstDoc.documentElement.className = srcDoc.documentElement.className;
  dstDoc.documentElement.style.cssText = srcDoc.documentElement.style.cssText;
  Array.from(srcDoc.documentElement.attributes).forEach((attr) => {
    if (attr.name.startsWith('data-')) {
      dstDoc.documentElement.setAttribute(attr.name, attr.value);
    }
  });

  Array.from(srcDoc.styleSheets).forEach((sheet) => {
    try {
      const cssRules = Array.from(sheet.cssRules)
        .map((rule) => rule.cssText)
        .join('\n');
      const style = dstDoc.createElement('style');
      style.textContent = cssRules;
      dstDoc.head.appendChild(style);
    } catch {
      if (sheet.href) {
        const link = dstDoc.createElement('link');
        link.rel = 'stylesheet';
        link.href = sheet.href;
        dstDoc.head.appendChild(link);
      }
    }
  });

  dstDoc.title = '看盘小窗 · 拾光工作台';
  dstDoc.body.style.margin = '0';
  dstDoc.body.style.padding = '0';
  dstDoc.body.style.background = 'var(--canvas, #f7f4ee)';
  dstDoc.body.style.color = 'var(--ink, #26231f)';
  dstDoc.body.style.overflowX = 'hidden';
}

interface MiniPanelContentProps {
  quotes: MarketQuotesPayload | null;
  loading: boolean;
  error: string | null;
  autoRefresh: boolean;
  isPiP: boolean;
  onToggleAutoRefresh: () => void;
  onRefresh: () => void;
  onPopoutPiP?: () => void;
  onJumpFull: () => void;
  onClose: () => void;
}

const MiniPanelContent: React.FC<MiniPanelContentProps> = ({
  quotes,
  loading,
  error,
  autoRefresh,
  isPiP,
  onToggleAutoRefresh,
  onRefresh,
  onPopoutPiP,
  onJumpFull,
  onClose,
}) => {
  const [tab, setTab] = useState<'day' | 'morning' | 'ma'>('day');

  const indicatorRows = useMemo(() => {
    if (!quotes?.indicators) return [];
    return Object.entries(quotes.indicators).map(([name, snap]) => ({
      name,
      close: snap.close,
      dev60: snap.dev60,
      dev250: snap.dev250,
    }));
  }, [quotes]);

  const rows =
    tab === 'day'
      ? quotes?.dayQuotes || []
      : tab === 'morning'
        ? quotes?.morningQuotes || []
        : [];

  return (
    <div className="flex flex-col h-full bg-[var(--surface-strong)] text-[var(--ink)] select-none">
      {/* Compact Controls Row */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[var(--line)] bg-[var(--surface)]">
        <div className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] p-0.5 text-[11px]">
          {(
            [
              ['day', 'A股'],
              ['morning', '外盘/金'],
              ['ma', '均线'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
                tab === key
                  ? 'bg-[var(--accent)] text-white'
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleAutoRefresh}
            title={autoRefresh ? '已开启 30 秒自动刷新（点击暂停）' : '已暂停自动刷新（点击开启）'}
            className={`px-1.5 py-0.5 rounded text-[10px] font-medium border transition-colors ${
              autoRefresh
                ? 'border-[var(--accent-secondary)]/50 bg-[var(--accent-secondary)]/12 text-[var(--accent-secondary)]'
                : 'border-[var(--line)] text-[var(--muted)]'
            }`}
          >
            {autoRefresh ? '30s自动' : '手动'}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onRefresh}
            title="立即刷新行情"
            className="p-1 rounded hover:bg-[var(--surface-subtle)] text-[var(--soft-ink)] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {!isPiP && onPopoutPiP && (
            <button
              type="button"
              onClick={onPopoutPiP}
              title="弹出为桌面置顶独立小窗（需 Chrome / Edge 桌面端）"
              className="p-1 rounded hover:bg-[var(--surface-subtle)] text-[var(--accent-deep)]"
            >
              <PictureInPicture2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onJumpFull}
            title="回到完整看盘页面"
            className="p-1 rounded hover:bg-[var(--surface-subtle)] text-[var(--soft-ink)]"
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
          {isPiP && (
            <button
              type="button"
              onClick={onClose}
              title="关闭小窗"
              className="p-1 rounded hover:bg-[var(--surface-subtle)] text-[var(--muted)] hover:text-[var(--ink)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Quotes Body */}
      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
        {error && (
          <div className="rounded-lg border border-[var(--danger)]/30 bg-[var(--danger)]/8 px-2.5 py-1.5 text-[11px] text-[var(--danger)]">
            {error}
          </div>
        )}

        {tab !== 'ma' ? (
          rows.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--muted)]">
              {loading ? '正在拉取实时行情…' : '暂无行情数据，点击右上角刷新'}
            </div>
          ) : (
            rows.map((item) => (
              <div
                key={item.code}
                className="flex items-center justify-between gap-2 py-1.5 px-2 rounded-lg bg-[var(--surface)]/80 border border-[var(--line)]/60"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[var(--ink)] truncate">{item.name}</div>
                  <div className="text-[10px] font-mono-num text-[var(--muted)]">{item.code}</div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-mono-num font-semibold text-[var(--ink)] tabular-nums">
                    {fmtPrice(item.price)}
                  </div>
                  <div className={`text-[11px] font-mono-num font-medium tabular-nums ${pctTone(item.pct)}`}>
                    {fmtPct(item.pct)}
                  </div>
                </div>
              </div>
            ))
          )
        ) : indicatorRows.length === 0 ? (
          <div className="py-8 text-center text-xs text-[var(--muted)]">暂无均线偏离数据</div>
        ) : (
          indicatorRows.map((row) => (
            <div
              key={row.name}
              className="flex items-center justify-between gap-2 py-1.5 px-2 rounded-lg bg-[var(--surface)]/80 border border-[var(--line)]/60"
            >
              <div className="min-w-0">
                <div className="text-xs font-medium text-[var(--ink)] truncate">{row.name}</div>
                <div className="text-[10px] font-mono-num text-[var(--muted)]">
                  收 {fmtPrice(row.close)}
                </div>
              </div>
              <div className="text-right font-mono-num text-[11px] shrink-0 tabular-nums space-y-0.5">
                <div className={pctTone(row.dev60)}>
                  <span className="text-[10px] text-[var(--muted)] mr-1">MA60</span>
                  {fmtPct(row.dev60)}
                </div>
                <div className={pctTone(row.dev250)}>
                  <span className="text-[10px] text-[var(--muted)] mr-1">MA250</span>
                  {fmtPct(row.dev250)}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Footer Timestamp */}
      <div className="px-3 py-1.5 border-t border-[var(--line)] bg-[var(--surface)] flex items-center justify-between text-[10px] text-[var(--muted)] font-mono-num">
        <span>{quotes?.fetchedAt ? `更新 ${quotes.fetchedAt}` : '等待行情…'}</span>
        <span>{isPiP ? '桌面置顶小窗' : '页内悬浮小窗'}</span>
      </div>
    </div>
  );
};

export const MarketMiniWidget: React.FC = () => {
  const { setPage, toast } = useWorkbench();

  const [floatingOpen, setFloatingOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [pipWin, setPipWin] = useState<Window | null>(null);
  const [pipContainer, setPipContainer] = useState<HTMLElement | null>(null);

  const [quotes, setQuotes] = useState<MarketQuotesPayload | null>(() => loadCachedQuotes());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const [pos, setPos] = useState<{ x: number; y: number }>(() => ({
    x: typeof window !== 'undefined' ? Math.max(16, window.innerWidth - 336) : 24,
    y: 72,
  }));
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  const isActive = floatingOpen || Boolean(pipWin);

  const fetchQuotes = useCallback(async (force = false) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchApiWithFallback(
        `/api/market/quotes${force ? '?refresh=1' : ''}`,
        { cache: 'no-store' },
        { preferSameOrigin: true, timeoutMs: 25_000 },
      );
      const data = (await res.json().catch(() => ({}))) as MarketQuotesPayload & { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `拉取行情失败 (${res.status})`);
      }
      setQuotes(data);
      try {
        localStorage.setItem(LOCAL_QUOTES_CACHE_KEY, JSON.stringify(data));
      } catch {
        // ignore quota
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '行情刷新失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isActive) return;
    void fetchQuotes(false);
    if (!autoRefresh) return;
    const timer = window.setInterval(() => {
      void fetchQuotes(false);
    }, 30000);
    return () => window.clearInterval(timer);
  }, [isActive, autoRefresh, fetchQuotes]);

  const closePiP = useCallback(() => {
    if (pipWin && !pipWin.closed) {
      try {
        pipWin.close();
      } catch {
        // ignore
      }
    }
    setPipWin(null);
    setPipContainer(null);
  }, [pipWin]);

  const openPiP = useCallback(async () => {
    const api = window.documentPictureInPicture;
    if (!api || typeof api.requestWindow !== 'function') {
      setFloatingOpen(true);
      setMinimized(false);
      toast('当前浏览器不支持桌面置顶画中画，已自动切换为页内可拖动悬浮小窗');
      return;
    }

    try {
      if (pipWin && !pipWin.closed) {
        pipWin.focus();
        return;
      }
      const win = await api.requestWindow({ width: 350, height: 460 });
      copyStylesToWindow(win);
      const root = win.document.createElement('div');
      root.style.height = '100vh';
      root.style.display = 'flex';
      root.style.flexDirection = 'column';
      win.document.body.appendChild(root);

      win.addEventListener('pagehide', () => {
        setPipWin(null);
        setPipContainer(null);
      });

      setFloatingOpen(false);
      setPipWin(win);
      setPipContainer(root);
      toast('已弹出桌面置顶看盘小窗，切换其他软件时也会保持在最前端');
    } catch {
      setFloatingOpen(true);
      setMinimized(false);
      toast('当前预览环境限制弹出独立桌面窗，已为你开启页内可拖动悬浮小窗（独立浏览器打开后可弹出桌面置顶窗）');
    }
  }, [pipWin, toast]);

  useEffect(() => {
    const onRequest = (ev: Event) => {
      const mode = (ev as CustomEvent<{ mode: MarketMiniRequestMode }>).detail?.mode;
      if (mode === 'pip') {
        void openPiP();
      } else if (mode === 'floating') {
        closePiP();
        setFloatingOpen(true);
        setMinimized(false);
      } else if (mode === 'close') {
        closePiP();
        setFloatingOpen(false);
      }
    };
    window.addEventListener('shiguang:market-mini', onRequest);
    return () => window.removeEventListener('shiguang:market-mini', onRequest);
  }, [closePiP, openPiP]);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (!dragRef.current) return;
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      const maxX = Math.max(8, window.innerWidth - 328);
      const maxY = Math.max(8, window.innerHeight - 60);
      setPos({
        x: Math.min(maxX, Math.max(8, dragRef.current.origX + dx)),
        y: Math.min(maxY, Math.max(8, dragRef.current.origY + dy)),
      });
    };
    const onPointerUp = () => {
      dragRef.current = null;
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  const handleJumpFull = () => {
    setPage('market');
    window.focus();
  };

  return (
    <>
      {/* Native Always-On-Top Desktop Picture-in-Picture Window */}
      {pipContainer &&
        createPortal(
          <MiniPanelContent
            quotes={quotes}
            loading={loading}
            error={error}
            autoRefresh={autoRefresh}
            isPiP
            onToggleAutoRefresh={() => setAutoRefresh((v) => !v)}
            onRefresh={() => void fetchQuotes(true)}
            onJumpFull={handleJumpFull}
            onClose={closePiP}
          />,
          pipContainer,
        )}

      {/* In-App Draggable Floating Mini Window */}
      {floatingOpen && (
        <div
          style={{ left: pos.x, top: pos.y }}
          className="no-print fixed z-40 w-[316px] rounded-2xl border border-[var(--line-strong)] bg-[var(--surface-strong)] shadow-2xl overflow-hidden flex flex-col"
        >
          {/* Draggable Title Bar */}
          <div
            onPointerDown={(e) => {
              if ((e.target as HTMLElement).closest('button')) return;
              dragRef.current = {
                startX: e.clientX,
                startY: e.clientY,
                origX: pos.x,
                origY: pos.y,
              };
            }}
            className="flex items-center justify-between gap-2 px-3 py-2 bg-[var(--ink)] text-[var(--surface-strong)] cursor-grab active:cursor-grabbing"
          >
            <div className="flex items-center gap-1.5 text-xs font-medium min-w-0">
              <GripHorizontal className="w-3.5 h-3.5 opacity-60 shrink-0" />
              <TrendingUp className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
              <span className="truncate">看盘小窗</span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setMinimized((v) => !v)}
                title={minimized ? '展开' : '折叠'}
                className="p-0.5 rounded hover:bg-white/15"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setFloatingOpen(false)}
                title="关闭悬浮窗"
                className="p-0.5 rounded hover:bg-white/15"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {!minimized && (
            <div className="h-[340px] flex flex-col">
              <MiniPanelContent
                quotes={quotes}
                loading={loading}
                error={error}
                autoRefresh={autoRefresh}
                isPiP={false}
                onToggleAutoRefresh={() => setAutoRefresh((v) => !v)}
                onRefresh={() => void fetchQuotes(true)}
                onPopoutPiP={() => void openPiP()}
                onJumpFull={handleJumpFull}
                onClose={() => setFloatingOpen(false)}
              />
            </div>
          )}
        </div>
      )}
    </>
  );
};
