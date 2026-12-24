import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  Lock,
  PictureInPicture2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ScanSearch,
  Terminal,
} from 'lucide-react';
import { dispatchMarketMiniEvent } from '../components/MarketMiniWidget';
import { useWorkbench } from '../context/WorkbenchContext';
import {
  clonePortfolioState,
  cloneTeamState,
  DEFAULT_PORTFOLIO_20W,
  DEFAULT_TEAM_STATE,
  migratePortfolioState,
  type EtfScanIndexSummary,
  type MarketQuotesPayload,
  type Portfolio20wState,
  type PortfolioTargetConfig,
  type TeamPositionState,
} from '../types/market';
import { downloadFile } from '../utils/defaults';
import { buildApiUrl, fetchApiWithFallback } from '../utils/serverEndpoint';

const LOCAL_TEAM_KEY = 'shiguang-market-team-v1';
const LOCAL_PORTFOLIO_KEY = 'shiguang-market-portfolio-v1';
const LOCAL_QUOTES_CACHE_KEY = 'shiguang-market-quotes-cache-v1';

function loadCachedQuotes(): MarketQuotesPayload | null {
  try {
    const raw = localStorage.getItem(LOCAL_QUOTES_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MarketQuotesPayload>;
    if (parsed && Array.isArray(parsed.dayQuotes) && Array.isArray(parsed.morningQuotes) && parsed.indicators) {
      return parsed as MarketQuotesPayload;
    }
  } catch {
    // ignore
  }
  return null;
}

function loadLocalTeam(): TeamPositionState {
  try {
    const raw = localStorage.getItem(LOCAL_TEAM_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<TeamPositionState>;
      if (parsed && typeof parsed.direct_stock === 'number' && parsed.indices) {
        return {
          updated_at: String(parsed.updated_at || DEFAULT_TEAM_STATE.updated_at),
          direct_stock: parsed.direct_stock,
          indices: parsed.indices,
        };
      }
    }
  } catch {
    // ignore
  }
  return cloneTeamState();
}

function loadLocalPortfolio(): Portfolio20wState {
  try {
    const raw = localStorage.getItem(LOCAL_PORTFOLIO_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Portfolio20wState>;
      if (parsed && typeof parsed.total_budget === 'number' && parsed.targets) {
        const { state, migrated } = migratePortfolioState(parsed);
        if (migrated) {
          try {
            localStorage.setItem(LOCAL_PORTFOLIO_KEY, JSON.stringify(state));
          } catch {
            // ignore storage quota
          }
        }
        return state;
      }
    }
  } catch {
    // ignore
  }
  return clonePortfolioState();
}

function fmtNum(val: number, decimals = 1): string {
  if (!Number.isFinite(val)) return '-';
  return val.toLocaleString('zh-CN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function fmtSignedPct(val: number, decimals = 2): string {
  if (!Number.isFinite(val)) return '-';
  return `${val > 0 ? '+' : ''}${val.toFixed(decimals)}%`;
}

function fmtPriceAuto(val: number): string {
  if (!Number.isFinite(val)) return '-';
  return val >= 1000 ? val.toFixed(1) : val.toFixed(2);
}

function pctToneClass(val: number): string {
  if (val > 0.001) return 'text-[#c0483e] dark:text-[#e57368]';
  if (val < -0.001) return 'text-[#2e7d5b] dark:text-[#66bb95]';
  return 'text-[var(--muted)]';
}

interface EvaluatedTargetRow {
  name: string;
  cfg: PortfolioTargetConfig;
  close: number | null;
  ma60: number | null;
  ma250: number | null;
  dev60: number | null;
  dev250: number | null;
  aboveMa60Days: number;
  latestDate: string;
  nextDesc: string;
  distStr: string;
  statusKind: 'trigger' | 'near' | 'wait' | 'done' | 'error';
  statusText: string;
  alertText?: string;
}

export const MarketWatchView: React.FC = () => {
  const {
    serverSyncConnected,
    serverSyncAvailable,
    connectServerSync,
    getServerAuthHeaders,
    toast,
  } = useWorkbench();

  const [quotes, setQuotes] = useState<MarketQuotesPayload | null>(() => loadCachedQuotes());
  const [loadingQuotes, setLoadingQuotes] = useState(true);
  const [quotesError, setQuotesError] = useState<string | null>(null);

  const [teamState, setTeamState] = useState<TeamPositionState>(() => loadLocalTeam());
  const [portfolio, setPortfolio] = useState<Portfolio20wState>(() => loadLocalPortfolio());
  const [serverDataDir, setServerDataDir] = useState<string>('/www/wwwroot/shiguang/data/market');
  const [hasEtfSnapshot, setHasEtfSnapshot] = useState<boolean>(false);
  const [stateSyncedWithServer, setStateSyncedWithServer] = useState<boolean>(false);

  const [quoteTab, setQuoteTab] = useState<'all' | 'day' | 'morning'>('all');
  const [expandedTargets, setExpandedTargets] = useState<Record<string, boolean>>({});
  const [divDraft, setDivDraft] = useState<string>(() =>
    portfolio.dividend_yield !== null && portfolio.dividend_yield !== undefined ? String(portfolio.dividend_yield) : '',
  );

  // Team manual delta & scan preview
  const [previewDeltas, setPreviewDeltas] = useState<Record<string, number>>({});
  const [previewScanItems, setPreviewScanItems] = useState<Record<string, EtfScanIndexSummary> | null>(null);
  const [scanningEtf, setScanningEtf] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [quickAddStr, setQuickAddStr] = useState('');
  const [manualDeltas, setManualDeltas] = useState<Record<string, string>>({});
  const [showScriptGuide, setShowScriptGuide] = useState(false);

  // Inline unlock when server sync is available but not yet unlocked in this browser session
  const [unlockPassphrase, setUnlockPassphrase] = useState('');
  const [unlocking, setUnlocking] = useState(false);

  const persistLocalTeam = useCallback((next: TeamPositionState) => {
    setTeamState(next);
    try {
      localStorage.setItem(LOCAL_TEAM_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota
    }
  }, []);

  const persistLocalPortfolio = useCallback((next: Portfolio20wState) => {
    setPortfolio(next);
    try {
      localStorage.setItem(LOCAL_PORTFOLIO_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  const fetchQuotes = useCallback(async (force = false) => {
    setLoadingQuotes(true);
    setQuotesError(null);
    try {
      const res = await fetchApiWithFallback(
        `/api/market/quotes${force ? '?refresh=1' : ''}`,
        { cache: 'no-store' },
        { preferSameOrigin: true, timeoutMs: 25_000 },
      );
      const data = (await res.json().catch(() => ({}))) as MarketQuotesPayload & { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `拉取实时行情失败 (${res.status})`);
      }
      setQuotes(data);
      try {
        localStorage.setItem(LOCAL_QUOTES_CACHE_KEY, JSON.stringify(data));
      } catch {
        // ignore storage quota
      }
      if (data.etfScan?.items && Object.keys(data.etfScan.items).length > 0) {
        setPreviewScanItems(data.etfScan.items);
      }
      if (force) toast('实时行情与均线指标已刷新');
    } catch (err) {
      setQuotesError(
        navigator.onLine
          ? err instanceof Error
            ? err.message
            : '行情接口暂不可用'
          : '当前处于离线模式，已展示最近一次缓存行情',
      );
    } finally {
      setLoadingQuotes(false);
    }
  }, [toast]);

  const fetchServerMarketState = useCallback(async () => {
    const headers = getServerAuthHeaders();
    if (!headers.Authorization) {
      setStateSyncedWithServer(false);
      return;
    }
    try {
      const res = await fetch(buildApiUrl('/api/market/state'), { headers, cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as {
        ok?: boolean;
        dataDir?: string;
        teamState?: TeamPositionState;
        portfolio?: Portfolio20wState;
        hasEtfSnapshot?: boolean;
      };
      if (data.ok && data.teamState && data.portfolio) {
        const { state: migratedPortfolio } = migratePortfolioState(data.portfolio);
        persistLocalTeam(data.teamState);
        persistLocalPortfolio(migratedPortfolio);
        setDivDraft(
          migratedPortfolio.dividend_yield !== null && migratedPortfolio.dividend_yield !== undefined
            ? String(migratedPortfolio.dividend_yield)
            : '',
        );
        if (data.dataDir) setServerDataDir(data.dataDir);
        setHasEtfSnapshot(Boolean(data.hasEtfSnapshot));
        setStateSyncedWithServer(true);
      }
    } catch {
      // keep local state
    }
  }, [getServerAuthHeaders, persistLocalPortfolio, persistLocalTeam]);

  useEffect(() => {
    void fetchQuotes(false);
  }, [fetchQuotes]);

  useEffect(() => {
    if (serverSyncConnected) {
      void fetchServerMarketState();
    } else {
      setStateSyncedWithServer(false);
    }
  }, [serverSyncConnected, fetchServerMarketState]);

  const handleUnlockSync = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockPassphrase.trim()) return;
    setUnlocking(true);
    try {
      const ok = await connectServerSync(unlockPassphrase.trim(), 'merge');
      if (ok) {
        setUnlockPassphrase('');
        await fetchServerMarketState();
      }
    } finally {
      setUnlocking(false);
    }
  };

  // Evaluate 20w portfolio rows using exact index_flow_monitor.py logic
  const parsedDiv = useMemo(() => {
    const trimmed = divDraft.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }, [divDraft]);

  const portfolioEval = useMemo(() => {
    const rows: EvaluatedTargetRow[] = [];
    const alerts: string[] = [];
    const planBNotes: Array<{
      indexKey: string;
      close: number;
      ma60: number;
      dev60: number;
      aboveMa60Days: number;
    }> = [];
    let usedCash = 0;

    for (const [name, cfg] of Object.entries(portfolio.targets)) {
      const bought = Math.max(0, Math.min(cfg.batches.length, cfg.bought || 0));
      usedCash += cfg.batches.slice(0, bought).reduce((s, b) => s + b.amt, 0);

      const ind = quotes?.indicators?.[cfg.index_key];
      if (!ind) {
        rows.push({
          name,
          cfg,
          close: null,
          ma60: null,
          ma250: null,
          dev60: null,
          dev250: null,
          aboveMa60Days: 0,
          latestDate: '',
          nextDesc: `进度 ${bought}/${cfg.batches.length}`,
          distStr: '-',
          statusKind: 'error',
          statusText: loadingQuotes ? '拉取中' : '暂缺数据',
        });
        continue;
      }

      const { close, ma60, ma250, dev60, dev250, aboveMa60Days, latestDate } = ind;
      if (cfg.plan_b) {
        planBNotes.push({ indexKey: cfg.index_key, close, ma60, dev60, aboveMa60Days });
      }

      if (bought >= cfg.batches.length) {
        rows.push({
          name,
          cfg,
          close,
          ma60,
          ma250,
          dev60,
          dev250,
          aboveMa60Days,
          latestDate,
          nextDesc: '已全部打满',
          distStr: '-',
          statusKind: 'done',
          statusText: '已打满',
        });
        continue;
      }

      const nxt = cfg.batches[bought];
      const stepNo = bought + 1;
      let nextDesc = '';
      let distStr = '-';
      let statusKind: EvaluatedTargetRow['statusKind'] = 'wait';
      let statusText = '等待';
      let alertText: string | undefined;

      if (cfg.mode === 'ma250_div') {
        const tgtDev = nxt.ma250_dev ?? 0;
        const tgtDiv = nxt.div ?? 5.0;
        nextDesc = `第${stepNo}批 年线${tgtDev >= 0 ? '+' : ''}${tgtDev.toFixed(0)}% & 股息≥${tgtDiv}% (${nxt.amt}万)`;
        const dist = dev250 - tgtDev;
        distStr = `年线差 ${dist > 0 ? '+' : ''}${dist.toFixed(1)}%`;
        const hitMa = dev250 <= tgtDev;
        if (parsedDiv !== null) {
          const hit = hitMa && parsedDiv >= tgtDiv;
          if (hit) {
            statusKind = 'trigger';
            statusText = '双条件触发';
            alertText = `${name} 触发第${stepNo}批双条件（${nxt.amt}万），年线与股息率均达标。`;
          } else if (hitMa) {
            statusKind = 'near';
            statusText = `缺股息(${parsedDiv.toFixed(2)}%)`;
          } else if (dist <= 3.0) {
            statusKind = 'near';
            statusText = '逼近';
          }
        } else {
          if (hitMa) {
            statusKind = 'trigger';
            statusText = '触年线(核股息)';
            alertText = `${name} 触及第${stepNo}批年线条件（${nxt.amt}万），确认股息率≥${tgtDiv}%即可执行。`;
          } else if (dist <= 3.0) {
            statusKind = 'near';
            statusText = '逼近';
          }
        }
      } else if (cfg.mode === 'pt_and_ma250') {
        const tgtPt = nxt.pt ?? 0;
        const tgtDev = nxt.ma250_dev ?? 0;
        nextDesc = `第${stepNo}批 ${tgtPt}点 & 年线${tgtDev >= 0 ? '+' : ''}${tgtDev.toFixed(0)}% (${nxt.amt}万)`;
        const distPt = (tgtPt / close - 1) * 100;
        distStr = `点位 ${distPt > 0 ? '+' : ''}${distPt.toFixed(1)}%`;
        const hitPt = close <= tgtPt;
        const hitMa = dev250 <= tgtDev;
        if (hitPt && hitMa) {
          statusKind = 'trigger';
          statusText = '双条件触发';
          alertText = `${name} 同时击穿 ${tgtPt} 点且偏离年线 ${tgtDev}%，触发第${stepNo}批买点（${nxt.amt}万），可叠加核对 PE≤11 倍。`;
        } else if (hitPt) {
          statusKind = 'near';
          statusText = '触点位(待年线)';
        } else if (hitMa) {
          statusKind = 'near';
          statusText = '触年线(待点位)';
        } else if (distPt >= -3.5 && dev250 - tgtDev <= 3.0) {
          statusKind = 'near';
          statusText = '逼近';
        }
      } else if (cfg.mode === 'pt_or_ma250') {
        const tgtPt = nxt.pt ?? 0;
        const tgtDev = nxt.ma250_dev ?? 0;
        nextDesc = `第${stepNo}批 ${tgtPt} 或 年线${tgtDev >= 0 ? '+' : ''}${tgtDev.toFixed(0)}% (${nxt.amt}万)`;
        const distPt = (tgtPt / close - 1) * 100;
        distStr = `点位 ${distPt > 0 ? '+' : ''}${distPt.toFixed(1)}%`;
        const hit = close <= tgtPt || dev250 <= tgtDev;
        const near = distPt >= -3.5 || dev250 - tgtDev <= 3.0;
        if (hit) {
          statusKind = 'trigger';
          statusText = '触发买点';
          alertText = `${name} 触发第${stepNo}批买点（${nxt.amt}万），可叠加核对 PE≤11 倍。`;
        } else if (near) {
          statusKind = 'near';
          statusText = '逼近';
        }
      } else {
        const tgtPt = nxt.pt ?? 0;
        const ddStr =
          typeof cfg.high_ref === 'number' && cfg.high_ref > 0
            ? ` · 距前高回撤 ${(((close / cfg.high_ref) - 1) * 100).toFixed(1)}%`
            : '';
        nextDesc = `第${stepNo}批 ${tgtPt}点 (${nxt.amt}万)${ddStr}`;
        const distPt = (tgtPt / close - 1) * 100;
        distStr = `${distPt > 0 ? '+' : ''}${distPt.toFixed(1)}%`;
        const hit = close <= tgtPt;
        const near = distPt >= -3.5;
        if (hit) {
          statusKind = 'trigger';
          statusText = '触发买点';
          const tip = name.includes('标普') ? '（务必核对场内QDII溢价率≤2%，否则买场外联接）' : '';
          alertText = `${name} 击穿 ${tgtPt} 点，触发第${stepNo}批买入 ${nxt.amt} 万${tip}`;
        } else if (near) {
          statusKind = 'near';
          statusText = '逼近';
        }
      }

      if (alertText) alerts.push(alertText);
      rows.push({
        name,
        cfg,
        close,
        ma60,
        ma250,
        dev60,
        dev250,
        aboveMa60Days,
        latestDate,
        nextDesc,
        distStr,
        statusKind,
        statusText,
        alertText,
      });
    }

    const totalBudget = portfolio.total_budget || 20;
    const remCash = Math.max(0, totalBudget - usedCash);
    const deadlineMs = Date.parse(portfolio.plan_b_deadline || '2027-03-31');
    const daysLeft = Number.isFinite(deadlineMs) ? Math.max(0, Math.ceil((deadlineMs - Date.now()) / 86400_000)) : 0;

    return { rows, alerts, planBNotes, usedCash, remCash, totalBudget, daysLeft };
  }, [portfolio, quotes, parsedDiv, loadingQuotes]);

  // Evaluate National Team metrics
  const teamEval = useMemo(() => {
    const entries = Object.entries(teamState.indices);
    const totPeak = entries.reduce((s, [, v]) => s + v.peak, 0);
    const totCur = entries.reduce((s, [, v]) => s + v.cur, 0);
    const totDelta = Object.values(previewDeltas).reduce((s, d) => s + d, 0);
    const directStock = teamState.direct_stock || 35600;
    const peakEtfRatio = totPeak > 0 ? (totPeak / (totPeak + directStock)) * 100 : 0;
    const curEtfRatio = totCur > 0 ? (totCur / (totCur + directStock)) * 100 : 0;
    const ratioRecovery = peakEtfRatio > 0 ? (curEtfRatio / peakEtfRatio) * 100 : 0;
    const scaleRecovery = totPeak > 0 ? (totCur / totPeak) * 100 : 0;
    return {
      entries,
      totPeak,
      totCur,
      totDelta,
      directStock,
      peakEtfRatio,
      curEtfRatio,
      ratioRecovery,
      scaleRecovery,
    };
  }, [teamState, previewDeltas]);

  const handleBuyStep = async (targetName: string, action: 'buy' | 'undo') => {
    const headers = getServerAuthHeaders();
    if (headers.Authorization) {
      try {
        const res = await fetch(buildApiUrl('/api/market/portfolio/buy'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({ targetName, action }),
        });
        const data = (await res.json()) as { ok?: boolean; portfolio?: Portfolio20wState; error?: string };
        if (!res.ok || !data.ok || !data.portfolio) throw new Error(data.error || '操作失败');
        persistLocalPortfolio(data.portfolio);
        toast(action === 'buy' ? `已登记 ${targetName} 下一批买入（已同步至服务器）` : `已撤销 ${targetName} 上一批登记`);
        return;
      } catch (err) {
        toast(err instanceof Error ? err.message : '服务器写入失败');
        return;
      }
    }

    // Local fallback when server sync is not connected
    const next = clonePortfolioState(portfolio);
    const tgt = next.targets[targetName];
    if (!tgt) return;
    tgt.bought = Math.max(0, Math.min(tgt.batches.length, tgt.bought + (action === 'buy' ? 1 : -1)));
    persistLocalPortfolio(next);
    toast(action === 'buy' ? `已在本地登记 ${targetName} 买入（连接服务器后可共享给脚本）` : `已撤销 ${targetName} 上一批`);
  };

  const handleSaveDividend = async () => {
    const val = parsedDiv;
    const headers = getServerAuthHeaders();
    if (headers.Authorization) {
      try {
        const res = await fetch(buildApiUrl('/api/market/portfolio/dividend'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({ dividendYield: val }),
        });
        const data = (await res.json()) as { ok?: boolean; portfolio?: Portfolio20wState; error?: string };
        if (!res.ok || !data.ok || !data.portfolio) throw new Error(data.error || '保存失败');
        persistLocalPortfolio(data.portfolio);
        toast(val !== null ? `红利低波100 股息率已更新为 ${val.toFixed(2)}%` : '已清空股息率核对值');
        return;
      } catch (err) {
        toast(err instanceof Error ? err.message : '保存失败');
        return;
      }
    }
    const next = clonePortfolioState(portfolio);
    next.dividend_yield = val;
    persistLocalPortfolio(next);
    toast(val !== null ? `已记录股息率 ${val.toFixed(2)}%` : '已清空股息率');
  };

  const handleAutoScanEtf = async (commitToTeamState: boolean) => {
    setScanningEtf(true);
    try {
      const headers = getServerAuthHeaders();
      if (headers.Authorization) {
        const res = await fetch(buildApiUrl('/api/market/team/auto-scan'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({ save: commitToTeamState }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          scan?: { hasBaseline: boolean; scannedAt: string; items: Record<string, EtfScanIndexSummary> };
          teamState?: TeamPositionState;
          committed?: boolean;
          error?: string;
        };
        if (!res.ok || !data.ok) throw new Error(data.error || '扫描失败');
        if (data.scan?.items) {
          setPreviewScanItems(data.scan.items);
          const nextDeltas: Record<string, number> = {};
          for (const [k, v] of Object.entries(data.scan.items)) {
            nextDeltas[k] = v.deltaYi;
          }
          setPreviewDeltas(nextDeltas);
          setHasEtfSnapshot(true);
        }
        if (data.teamState) persistLocalTeam(data.teamState);
        if (commitToTeamState) {
          toast(
            data.committed
              ? '已完成核心ETF扫描并将净增量归档至 index_position_state.json'
              : '已保存首次核心ETF规模基线，下次扫描即可自动估算净增量',
          );
        } else {
          toast(
            data.scan?.hasBaseline
              ? '已扫描核心ETF并更新预估净增量'
              : '已建立核心ETF规模基线，下次扫描即可输出净增量',
          );
        }
        return;
      }

      // If not connected to server sync, refresh public quotes for turnover preview
      await fetchQuotes(true);
      toast('已刷新核心ETF实时成交额（连接服务器后支持自动归档净增量）');
    } catch (err) {
      toast(err instanceof Error ? err.message : '自动扫描失败');
    } finally {
      setScanningEtf(false);
    }
  };

  const handleSubmitManualDeltas = async () => {
    const deltas: Record<string, number> = {};
    // Parse quick string like "沪深300:12.5,科创50:18.0"
    if (quickAddStr.trim()) {
      for (const part of quickAddStr.split(/[,，]/)) {
        if (!part.includes(':') && !part.includes('：')) continue;
        const [kRaw, vRaw] = part.split(/[:：]/, 2);
        const k = kRaw.trim();
        const v = Number(vRaw.trim());
        if (k in teamState.indices && Number.isFinite(v) && v !== 0) {
          deltas[k] = v;
        }
      }
    }
    // Merge per-index inputs
    for (const [k, raw] of Object.entries(manualDeltas)) {
      const v = Number(raw);
      if (k in teamState.indices && raw.trim() !== '' && Number.isFinite(v) && v !== 0) {
        deltas[k] = v;
      }
    }

    if (Object.keys(deltas).length === 0) {
      toast('请先输入至少一项非零增量（单位：亿元）');
      return;
    }

    const headers = getServerAuthHeaders();
    if (headers.Authorization) {
      try {
        const res = await fetch(buildApiUrl('/api/market/team/add'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({ deltas }),
        });
        const data = (await res.json()) as { ok?: boolean; teamState?: TeamPositionState; error?: string };
        if (!res.ok || !data.ok || !data.teamState) throw new Error(data.error || '归档失败');
        persistLocalTeam(data.teamState);
        setPreviewDeltas(deltas);
        setQuickAddStr('');
        setManualDeltas({});
        setShowAddForm(false);
        toast('国家队指数增量已归档至服务器');
        return;
      } catch (err) {
        toast(err instanceof Error ? err.message : '归档失败');
        return;
      }
    }

    const next = cloneTeamState(teamState);
    for (const [k, d] of Object.entries(deltas)) {
      if (next.indices[k]) {
        next.indices[k].cur = Number(Math.max(0, next.indices[k].cur + d).toFixed(2));
      }
    }
    next.updated_at = new Date().toISOString().slice(0, 16).replace('T', ' ');
    persistLocalTeam(next);
    setPreviewDeltas(deltas);
    setQuickAddStr('');
    setManualDeltas({});
    setShowAddForm(false);
    toast('国家队指数增量已保存到本地');
  };

  const visibleQuotes = useMemo(() => {
    if (!quotes) return [];
    if (quoteTab === 'day') return quotes.dayQuotes;
    if (quoteTab === 'morning') return quotes.morningQuotes;
    return [...quotes.dayQuotes, ...quotes.morningQuotes];
  }, [quotes, quoteTab]);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <header className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[var(--line)]">
        <div className="min-w-0">
          <h1 className="font-serif-display text-2xl font-bold text-[var(--ink)] tracking-tight">
            看盘监控
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--muted)] tabular-nums">
            <span>国家队指数仓位 &amp; 20万定稿方案买点</span>
            <span aria-hidden="true">·</span>
            <span>{quotes ? `行情更新 ${quotes.fetchedAt}` : loadingQuotes ? '正在拉取行情…' : '等待刷新'}</span>
            <span aria-hidden="true">·</span>
            <span>{stateSyncedWithServer ? '已关联服务器脚本状态文件' : '当前使用本机缓存状态'}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => dispatchMarketMiniEvent('pip')}
            title="弹出桌面置顶小窗（Chrome/Edge 桌面端支持跨软件置顶，其他环境自动切换为页内可拖动悬浮小窗）"
            className="px-3.5 py-2 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent)]/10 text-xs font-medium text-[var(--accent-deep)] hover:bg-[var(--accent)]/15 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <PictureInPicture2 className="w-3.5 h-3.5" />
            <span>桌面小窗</span>
          </button>
          <button
            type="button"
            onClick={() => setShowScriptGuide((v) => !v)}
            className="px-3.5 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>脚本联动</span>
          </button>
          <button
            type="button"
            disabled={loadingQuotes}
            onClick={() => void fetchQuotes(true)}
            className="px-4 py-2 rounded-lg bg-[var(--accent)] text-xs font-medium text-white hover:opacity-90 disabled:opacity-60 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-opacity"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingQuotes ? 'animate-spin' : ''}`} />
            <span>刷新行情</span>
          </button>
        </div>
      </header>

      {/* Optional inline server unlock bar so web & Python script share data/market/*.json */}
      {serverSyncAvailable && !serverSyncConnected && (
        <form
          onSubmit={handleUnlockSync}
          className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 text-xs text-[var(--soft-ink)] min-w-0">
            <Lock className="w-4 h-4 text-[var(--accent-deep)] shrink-0" />
            <span>
              输入工作台同步口令解锁后，登记买点与国家队归档将直接读写服务器 <span className="font-mono-num text-[var(--ink)]">{serverDataDir}</span>，与 Python 脚本双向同步。
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <input
              type="password"
              value={unlockPassphrase}
              onChange={(e) => setUnlockPassphrase(e.target.value)}
              placeholder="同步口令"
              className="w-36 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-2.5 py-1.5 text-xs text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
            />
            <button
              type="submit"
              disabled={unlocking || !unlockPassphrase.trim()}
              className="px-3.5 py-1.5 rounded-lg bg-[var(--ink)] text-[var(--surface-strong)] text-xs font-medium hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {unlocking ? '连接中…' : '解锁联动'}
            </button>
          </div>
        </form>
      )}

      {/* Script Integration & JSON Bridge Drawer */}
      {showScriptGuide && (
        <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[var(--ink)]">与 index_flow_monitor.py 双向共享状态文件</h2>
              <p className="text-xs text-[var(--muted)] mt-0.5">
                工作台后端直接读写标准 JSON（结构与你的 Python 脚本完全一致），不需要安装 Python 也能看实时均线和一键扫描。
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => downloadFile(JSON.stringify(teamState, null, 2), 'index_position_state.json')}
                className="px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" /> 导出国家队JSON
              </button>
              <button
                type="button"
                onClick={() => downloadFile(JSON.stringify(portfolio, null, 2), 'portfolio_20w_state.json')}
                className="px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" /> 导出20万方案JSON
              </button>
            </div>
          </div>
          <div className="rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] p-3 text-xs font-mono-num text-[var(--soft-ink)] overflow-x-auto space-y-1">
            <div># 共享数据目录（把 index_flow_monitor.py 放进这里运行即可与网页实时互通）</div>
            <div className="text-[var(--ink)]">{serverDataDir}/index_position_state.json</div>
            <div className="text-[var(--ink)]">{serverDataDir}/index_etf_snapshot.json</div>
            <div className="text-[var(--ink)]">{serverDataDir}/portfolio_20w_state.json</div>
          </div>
        </section>
      )}

      {/* Live Quotes Strip (Day Core + Global/Gold) */}
      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-xs font-semibold text-[var(--soft-ink)] tracking-wide">实时行情速览</h2>
          <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-[var(--surface-subtle)] border border-[var(--line)]">
            {(
              [
                ['all', '全部'],
                ['day', '日内核心'],
                ['morning', '外盘与黄金'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setQuoteTab(id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors ${
                  quoteTab === id
                    ? 'bg-[var(--surface-strong)] text-[var(--ink)] shadow-2xs'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {quotesError && (
          <div className="text-xs text-[var(--muted)] pb-2">{quotesError}</div>
        )}
        {loadingQuotes && !quotes ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="h-[62px] rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] animate-pulse" />
            ))}
          </div>
        ) : quotes ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
            {visibleQuotes.map((q) => (
              <div
                key={`${q.group}-${q.code}`}
                className="rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-3 py-2"
              >
                <div className="flex items-center justify-between gap-1 text-[11px] text-[var(--muted)]">
                  <span className="truncate font-medium text-[var(--soft-ink)]">{q.name}</span>
                  {q.unit && <span className="text-[10px] shrink-0">{q.unit}</span>}
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-1 font-mono-num">
                  <span className="text-sm font-semibold text-[var(--ink)]">{fmtPriceAuto(q.price)}</span>
                  <span className={`text-[11px] font-medium ${pctToneClass(q.pct)}`}>{fmtSignedPct(q.pct)}</span>
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </section>

      {/* ================= 看板二：20万定稿方案 7标的买点监控 (Primary Focal Anchor) ================= */}
      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[var(--line)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif-display text-lg font-bold text-[var(--ink)]">
              20万定稿方案 · 7标的买点与均线偏离
            </h2>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              自动拉取 300 日收盘序列计算 60 日线与年线（250日）偏离，触发后一键登记已买批次
            </p>
          </div>

          {/* Inline --div input for 红利低波100 */}
          <div className="flex items-center gap-2 shrink-0">
            <label htmlFor="div-yield-input" className="text-xs text-[var(--muted)] whitespace-nowrap">
              红利低波100股息率(%)
            </label>
            <input
              id="div-yield-input"
              type="number"
              step="0.01"
              min="0"
              max="20"
              value={divDraft}
              onChange={(e) => setDivDraft(e.target.value)}
              placeholder="如 5.05"
              className="w-24 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-2.5 py-1.5 text-xs font-mono-num text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
            />
            <button
              type="button"
              onClick={() => void handleSaveDividend()}
              className="px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] whitespace-nowrap"
            >
              核对保存
            </button>
          </div>
        </div>

        {/* 4-column Capital & Plan B KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--line)] border-b border-[var(--line)] bg-[var(--surface-strong)]">
          <div className="p-4">
            <div className="text-[11px] text-[var(--muted)]">总配置预算</div>
            <div className="mt-1 font-mono-num text-xl font-bold text-[var(--ink)]">
              {portfolioEval.totalBudget.toFixed(2)} 万
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--muted)]">7大宽基/红利/现金流标的</div>
          </div>
          <div className="p-4">
            <div className="text-[11px] text-[var(--muted)]">已投入资金</div>
            <div className="mt-1 font-mono-num text-xl font-bold text-[var(--ink)]">
              {portfolioEval.usedCash.toFixed(2)} 万
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--muted)] font-mono-num">
              进度 {((portfolioEval.usedCash / portfolioEval.totalBudget) * 100).toFixed(1)}%
            </div>
          </div>
          <div className="p-4">
            <div className="text-[11px] text-[var(--muted)]">剩余弹药（吃底息）</div>
            <div className="mt-1 font-mono-num text-xl font-bold text-[var(--accent-deep)]">
              {portfolioEval.remCash.toFixed(2)} 万
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--muted)] font-mono-num">
              占比 {((portfolioEval.remCash / portfolioEval.totalBudget) * 100).toFixed(1)}%
            </div>
          </div>
          <div className="p-4">
            <div className="text-[11px] text-[var(--muted)]">方案B右侧截止</div>
            <div className="mt-1 font-mono-num text-xl font-bold text-[var(--ink)]">
              余 {portfolioEval.daysLeft} 天
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--muted)] font-mono-num">
              截止 {portfolio.plan_b_deadline}
            </div>
          </div>
        </div>

        {/* Action Alerts & Plan B Strip */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--line)] bg-[var(--surface)] space-y-2">
          {portfolioEval.alerts.length > 0 ? (
            <div className="rounded-lg border border-[#c0483e]/35 bg-[#c0483e]/8 px-3.5 py-2.5 space-y-1">
              <div className="text-xs font-semibold text-[#c0483e] dark:text-[#e57368]">今日触发行动提醒</div>
              {portfolioEval.alerts.map((msg, i) => (
                <div key={i} className="text-xs text-[var(--ink)] leading-relaxed">
                  · {msg}
                </div>
              ))}
            </div>
          ) : (
            <div className="text-xs text-[var(--soft-ink)]">
              今日动作：暂无标的触发正式买点，继续拿稳剩余现金吃货币 / 短债底息。
            </div>
          )}

          {portfolioEval.planBNotes.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[var(--muted)] pt-0.5">
              <span className="font-medium text-[var(--soft-ink)]">方案B右侧监测（不破3800且连站60日线3~5日）：</span>
              {portfolioEval.planBNotes.map((n) => (
                <span key={n.indexKey} className="font-mono-num">
                  <strong className="font-medium text-[var(--ink)]">{n.indexKey}</strong> 现价 {n.close.toFixed(1)} · 60日线{' '}
                  {n.ma60.toFixed(1)} ({fmtSignedPct(n.dev60, 1)}) · 连站{' '}
                  <strong className="font-semibold text-[var(--ink)]">{n.aboveMa60Days}</strong> 天
                </span>
              ))}
            </div>
          )}
        </div>

        {/* 7-Target High-Density Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[820px]">
            <thead>
              <tr className="border-b border-[var(--line)] bg-[var(--surface)] text-[11px] font-medium text-[var(--muted)]">
                <th className="py-2.5 pl-4 pr-3">标的与进度</th>
                <th className="py-2.5 px-3 text-right">最新点位</th>
                <th className="py-2.5 px-3 text-right">60日偏离</th>
                <th className="py-2.5 px-3 text-right">年线偏离</th>
                <th className="py-2.5 px-3">下一批触发线</th>
                <th className="py-2.5 px-3 text-right">距触发</th>
                <th className="py-2.5 px-3 text-right">状态</th>
                <th className="py-2.5 pl-3 pr-4 text-right">登记操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)] bg-[var(--surface-strong)] text-xs">
              {portfolioEval.rows.map((row) => {
                const isExpanded = Boolean(expandedTargets[row.name]);
                const bought = row.cfg.bought;
                const totalSteps = row.cfg.batches.length;
                const statusColor =
                  row.statusKind === 'trigger'
                    ? 'text-[#c0483e] dark:text-[#e57368] font-semibold'
                    : row.statusKind === 'near'
                      ? 'text-[#b47324] dark:text-[#e0a856] font-semibold'
                      : row.statusKind === 'done'
                        ? 'text-[#2e7d5b] dark:text-[#66bb95] font-medium'
                        : 'text-[var(--muted)]';

                return (
                  <React.Fragment key={row.name}>
                    <tr className="hover:bg-[var(--surface)] transition-colors">
                      <td className="py-3 pl-4 pr-3">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedTargets((prev) => ({ ...prev, [row.name]: !prev[row.name] }))
                          }
                          className="flex items-center gap-1.5 text-left group"
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5 text-[var(--muted)] shrink-0" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5 text-[var(--muted)] shrink-0" />
                          )}
                          <div>
                            <div className="font-medium text-[var(--ink)] group-hover:text-[var(--accent-deep)]">
                              {row.name}
                            </div>
                            <div className="text-[11px] text-[var(--muted)] font-mono-num">
                              预算 {row.cfg.budget}万 · 已买 {bought}/{totalSteps} 批
                            </div>
                          </div>
                        </button>
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num font-semibold text-[var(--ink)]">
                        {row.close !== null ? row.close.toFixed(1) : '-'}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono-num ${
                          row.dev60 !== null ? pctToneClass(row.dev60) : 'text-[var(--muted)]'
                        }`}
                      >
                        {row.dev60 !== null ? fmtSignedPct(row.dev60, 1) : '-'}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono-num ${
                          row.dev250 !== null ? pctToneClass(row.dev250) : 'text-[var(--muted)]'
                        }`}
                      >
                        {row.dev250 !== null ? fmtSignedPct(row.dev250, 1) : '-'}
                      </td>
                      <td className="py-3 px-3 text-[var(--soft-ink)] font-mono-num">{row.nextDesc}</td>
                      <td className="py-3 px-3 text-right font-mono-num text-[var(--soft-ink)]">{row.distStr}</td>
                      <td className={`py-3 px-3 text-right whitespace-nowrap ${statusColor}`}>
                        {row.statusText}
                      </td>
                      <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={bought >= totalSteps}
                            onClick={() => void handleBuyStep(row.name, 'buy')}
                            className="px-2.5 py-1 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] text-[11px] font-medium text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent-deep)] disabled:opacity-40 whitespace-nowrap"
                          >
                            登记已买
                          </button>
                          {bought > 0 && (
                            <button
                              type="button"
                              title="撤销上一批买入登记"
                              onClick={() => void handleBuyStep(row.name, 'undo')}
                              className="p-1 rounded-md text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr className="bg-[var(--surface)]/75">
                        <td colSpan={8} className="px-9 py-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--muted)] mb-2 font-mono-num">
                            <span>
                              60日均线：{row.ma60 !== null ? row.ma60.toFixed(1) : '-'} · 年线(250日)：
                              {row.ma250 !== null ? row.ma250.toFixed(1) : '-'}
                              {row.latestDate ? ` · 最新收盘日 ${row.latestDate}` : ''}
                            </span>
                            <span>分批网格档位（共 {totalSteps} 批）</span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                            {row.cfg.batches.map((b, idx) => {
                              const done = idx < bought;
                              const isNext = idx === bought;
                              const cond =
                                row.cfg.mode === 'ma250_div'
                                  ? `年线${(b.ma250_dev ?? 0) >= 0 ? '+' : ''}${b.ma250_dev}% & 股息≥${b.div}%`
                                  : row.cfg.mode === 'pt_and_ma250'
                                    ? `${b.pt}点 & 年线${b.ma250_dev}%`
                                    : row.cfg.mode === 'pt_or_ma250'
                                      ? `${b.pt}点 或 年线${b.ma250_dev}%`
                                      : `${b.pt} 点`;
                              return (
                                <div
                                  key={idx}
                                  className={`rounded-lg border px-2.5 py-2 text-[11px] font-mono-num ${
                                    done
                                      ? 'border-[#2e7d5b]/35 bg-[#2e7d5b]/8 text-[var(--ink)]'
                                      : isNext
                                        ? 'border-[var(--accent)] bg-[var(--surface-strong)] text-[var(--ink)]'
                                        : 'border-[var(--line)] bg-[var(--surface-strong)]/60 text-[var(--muted)]'
                                  }`}
                                >
                                  <div className="flex items-center justify-between">
                                    <span className="font-semibold">第 {idx + 1} 批</span>
                                    <span>{done ? '已买' : isNext ? '下一档' : '待触发'}</span>
                                  </div>
                                  <div className="mt-1 text-[var(--soft-ink)]">{cond}</div>
                                  <div className="mt-0.5 font-semibold text-[var(--ink)]">{b.amt} 万元</div>
                                </div>
                              );
                            })}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* ================= 看板一：国家队按指数聚合仓位 & 峰值占比 ================= */}
      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[var(--line)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif-display text-lg font-bold text-[var(--ink)]">
              国家队指数仓位 &amp; 峰值占比监控
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--muted)] font-mono-num">
              <span>基线更新：{teamState.updated_at}</span>
              <span aria-hidden="true">·</span>
              <span>汇金直接持股底仓：{fmtNum(teamEval.directStock, 0)} 亿</span>
              <span aria-hidden="true">·</span>
              <span>{hasEtfSnapshot ? 'ETF快照基线已就绪' : '首次扫描将建立ETF规模基线'}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={scanningEtf}
              onClick={() => void handleAutoScanEtf(false)}
              className="px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] text-xs font-medium text-[var(--soft-ink)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <ScanSearch className="w-3.5 h-3.5" />
              <span>扫描核心ETF</span>
            </button>
            <button
              type="button"
              disabled={scanningEtf}
              onClick={() => void handleAutoScanEtf(true)}
              className="px-3 py-1.5 rounded-lg border border-[var(--accent)]/50 bg-[var(--surface-strong)] text-xs font-medium text-[var(--accent-deep)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>扫描并归档</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="px-3 py-1.5 rounded-lg bg-[var(--ink)] text-[var(--surface-strong)] text-xs font-medium hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>录入增量</span>
            </button>
          </div>
        </div>

        {/* 3-Column National Team Summary Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[var(--line)] border-b border-[var(--line)] bg-[var(--surface-strong)]">
          <div className="p-4">
            <div className="text-[11px] text-[var(--muted)]">宽基合计当前 / 峰值</div>
            <div className="mt-1 font-mono-num text-lg font-bold text-[var(--ink)]">
              {fmtNum(teamEval.totCur, 1)} 亿{' '}
              <span className="text-xs font-normal text-[var(--muted)]">/ {fmtNum(teamEval.totPeak, 1)} 亿</span>
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--muted)] font-mono-num">
              恢复至峰值 {teamEval.scaleRecovery.toFixed(1)}%
            </div>
          </div>
          <div className="p-4">
            <div className="text-[11px] text-[var(--muted)]">本次统计净增量</div>
            <div className={`mt-1 font-mono-num text-lg font-bold ${pctToneClass(teamEval.totDelta)}`}>
              {teamEval.totDelta > 0 ? '+' : ''}
              {teamEval.totDelta.toFixed(1)} 亿
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--muted)]">来自核心ETF自动扫描或手动录入</div>
          </div>
          <div className="p-4">
            <div className="text-[11px] text-[var(--muted)]">ETF 占总仓位比值</div>
            <div className="mt-1 font-mono-num text-lg font-bold text-[var(--ink)]">
              {teamEval.curEtfRatio.toFixed(2)}%{' '}
              <span className="text-xs font-normal text-[var(--muted)]">（峰值 {teamEval.peakEtfRatio.toFixed(2)}%）</span>
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--muted)] font-mono-num">
              比值恢复度 {teamEval.ratioRecovery.toFixed(1)}%
            </div>
          </div>
        </div>

        {/* Manual Delta Form (--add) */}
        {showAddForm && (
          <div className="p-4 sm:p-5 border-b border-[var(--line)] bg-[var(--surface)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[var(--ink)]">手动录入国家队指数净增量（亿元，支持负数减仓）</div>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="text-xs text-[var(--muted)] hover:text-[var(--ink)]"
              >
                收起
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={quickAddStr}
                onChange={(e) => setQuickAddStr(e.target.value)}
                placeholder='快速粘贴格式：沪深300:12.5,科创50:18.0'
                className="flex-1 min-w-[240px] rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-3 py-2 text-xs font-mono-num text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
              />
              <button
                type="button"
                onClick={() => void handleSubmitManualDeltas()}
                className="px-4 py-2 rounded-lg bg-[var(--accent)] text-xs font-medium text-white hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Check className="w-3.5 h-3.5" /> 确认并归档
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {teamEval.entries.map(([idxName]) => (
                <label key={idxName} className="block space-y-1">
                  <span className="text-[11px] text-[var(--muted)]">{idxName}</span>
                  <input
                    type="number"
                    step="0.1"
                    value={manualDeltas[idxName] || ''}
                    onChange={(e) => setManualDeltas((prev) => ({ ...prev, [idxName]: e.target.value }))}
                    placeholder="0.0"
                    className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface-strong)] px-2.5 py-1.5 text-xs font-mono-num text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </label>
              ))}
            </div>
          </div>
        )}

        {/* National Team 7-Index Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[740px]">
            <thead>
              <tr className="border-b border-[var(--line)] bg-[var(--surface)] text-[11px] font-medium text-[var(--muted)]">
                <th className="py-2.5 pl-4 pr-3">宽基指数</th>
                <th className="py-2.5 px-3 text-right">本次增量(亿)</th>
                <th className="py-2.5 px-3 text-right">当前估算(亿)</th>
                <th className="py-2.5 px-3 text-right">当前占比</th>
                <th className="py-2.5 px-3 text-right">峰值仓位(亿)</th>
                <th className="py-2.5 px-3 text-right">峰值占比</th>
                <th className="py-2.5 px-3 text-right">当前 / 峰值</th>
                <th className="py-2.5 pl-3 pr-4 text-right">核心ETF聚合额(亿)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)] bg-[var(--surface-strong)] text-xs font-mono-num">
              {teamEval.entries.map(([idxName, v]) => {
                const delta = previewDeltas[idxName] ?? 0;
                const curShare = teamEval.totCur > 0 ? (v.cur / teamEval.totCur) * 100 : 0;
                const peakShare = teamEval.totPeak > 0 ? (v.peak / teamEval.totPeak) * 100 : 0;
                const ratio = v.peak > 0 ? (v.cur / v.peak) * 100 : 0;
                const scanInfo = previewScanItems?.[idxName];

                return (
                  <tr key={idxName} className="hover:bg-[var(--surface)] transition-colors">
                    <td className="py-3 pl-4 pr-3 font-sans font-medium text-[var(--ink)]">{idxName}</td>
                    <td className={`py-3 px-3 text-right ${pctToneClass(delta)}`}>
                      {delta > 0 ? '+' : ''}
                      {delta.toFixed(1)}
                    </td>
                    <td className="py-3 px-3 text-right font-semibold text-[var(--ink)]">{v.cur.toFixed(1)}</td>
                    <td className="py-3 px-3 text-right text-[var(--soft-ink)]">{curShare.toFixed(1)}%</td>
                    <td className="py-3 px-3 text-right text-[var(--muted)]">{v.peak.toFixed(1)}</td>
                    <td className="py-3 px-3 text-right text-[var(--muted)]">{peakShare.toFixed(1)}%</td>
                    <td className="py-3 px-3 text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        <div className="w-16 h-1.5 rounded-full bg-[var(--surface-subtle)] overflow-hidden hidden sm:block">
                          <div
                            className="h-full rounded-full bg-[var(--accent)]"
                            style={{ width: `${Math.min(100, Math.max(0, ratio))}%` }}
                          />
                        </div>
                        <span className="text-[var(--ink)] w-12 text-right">{ratio.toFixed(1)}%</span>
                      </div>
                    </td>
                    <td className="py-3 pl-3 pr-4 text-right text-[var(--soft-ink)]">
                      {scanInfo ? `${scanInfo.turnoverYi.toFixed(1)}` : '-'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
