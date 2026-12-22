import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  clonePortfolioState,
  cloneTeamState,
  DEFAULT_PORTFOLIO_20W,
  DEFAULT_TEAM_STATE,
  type EtfScanIndexSummary,
  type IndexTechnicalSnapshot,
  type LiveTickerQuote,
  type MarketQuotesPayload,
  type MarketServerStatePayload,
  type Portfolio20wState,
  type TeamPositionState,
} from '../src/types/market.ts';

const HEADERS_QT = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
  Connection: 'close',
};

const HEADERS_SINA = {
  Referer: 'https://finance.sina.com.cn',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
  Connection: 'close',
};

const INDEX_ETF_MAP: Record<string, string[]> = {
  沪深300: ['sh510300', 'sh510310', 'sh510330', 'sz159919'],
  创业板指: ['sz159915'],
  科创50: ['sh588000', 'sh588080'],
  中证1000: ['sh512100', 'sz159845', 'sh560010'],
  中证500: ['sh510500'],
  上证50: ['sh510050'],
};

const CACHE_TTL_MS = 60_000;

interface CloseBar {
  date: string;
  close: number;
}

function formatBeijingTimestamp(): string {
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute}`;
}

function getBeijingYmd(offsetDays = 0): string {
  const dt = new Date(Date.now() + offsetDays * 86400_000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(dt);
  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  const m = parts.find((p) => p.type === 'month')?.value || '01';
  const d = parts.find((p) => p.type === 'day')?.value || '01';
  return `${y}${m}${d}`;
}

async function fetchDecodedText(url: string, headers: Record<string, string>, encoding = 'gbk'): Promise<string> {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  return new TextDecoder(encoding).decode(buf);
}

async function fetchTencentSpot(codes: string[]): Promise<Record<string, string[]>> {
  const txt = await fetchDecodedText(`https://qt.gtimg.cn/q=${codes.join(',')}`, HEADERS_QT, 'gbk');
  const out: Record<string, string[]> = {};
  for (const line of txt.split(';')) {
    const m = line.match(/v_([^=]+)="([^"]+)"/);
    if (!m) continue;
    out[m[1]] = m[2].split('~');
  }
  return out;
}

async function fetchSinaSpot(codes: string[]): Promise<Record<string, string[]>> {
  const txt = await fetchDecodedText(`https://hq.sinajs.cn/list=${codes.join(',')}`, HEADERS_SINA, 'gbk');
  const out: Record<string, string[]> = {};
  for (const line of txt.split(';')) {
    const m = line.match(/hq_str_([^=]+)="([^"]*)"/);
    if (!m || !m[2]) continue;
    out[m[1]] = m[2].split(',');
  }
  return out;
}

async function fetchTencentKline(qqSymbol: string): Promise<CloseBar[]> {
  const url = `https://proxy.finance.qq.com/ifzqgtimg/appstock/app/newfqkline/get?param=${encodeURIComponent(qqSymbol)},day,,,300,`;
  const res = await fetch(url, { headers: HEADERS_QT, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Tencent kline HTTP ${res.status}`);
  const j = (await res.json()) as {
    data?: Record<string, { day?: unknown[][]; qfqday?: unknown[][] }>;
  };
  const node = j?.data?.[qqSymbol];
  const raw = node?.day?.length ? node.day : node?.qfqday || [];
  const bars: CloseBar[] = [];
  for (const row of raw) {
    if (!Array.isArray(row) || row.length < 3) continue;
    const date = String(row[0] || '');
    const close = Number(row[2]);
    if (date && Number.isFinite(close) && close > 0) {
      bars.push({ date, close });
    }
  }
  return bars.slice(-300);
}

async function fetchCsi930955Kline(): Promise<CloseBar[]> {
  const startDate = getBeijingYmd(-440);
  const endDate = getBeijingYmd(2);
  const url = `https://www.csindex.com.cn/csindex-home/perf/index-perf?indexCode=930955&startDate=${startDate}&endDate=${endDate}`;
  const res = await fetch(url, { headers: HEADERS_QT, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`CSI HTTP ${res.status}`);
  const j = (await res.json()) as { data?: Array<{ tradeDate?: string; close?: number | string }> };
  const bars: CloseBar[] = [];
  for (const row of j?.data || []) {
    const rawDate = String(row.tradeDate || '');
    const date =
      rawDate.length === 8 ? `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}` : rawDate;
    const close = Number(row.close);
    if (date && Number.isFinite(close) && close > 0) {
      bars.push({ date, close });
    }
  }
  return bars.slice(-300);
}

async function fetchCni980092Kline(): Promise<CloseBar[]> {
  const startRaw = getBeijingYmd(-440);
  const endRaw = getBeijingYmd(2);
  const startDate = `${startRaw.slice(0, 4)}-${startRaw.slice(4, 6)}-${startRaw.slice(6, 8)}`;
  const endDate = `${endRaw.slice(0, 4)}-${endRaw.slice(4, 6)}-${endRaw.slice(6, 8)}`;
  const url = `https://hq.cnindex.com.cn/market/market/getIndexDailyDataWithDataFormat?indexCode=980092&startDate=${startDate}&endDate=${endDate}&frequency=day`;
  const res = await fetch(url, { headers: HEADERS_QT, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`CNI HTTP ${res.status}`);
  const j = (await res.json()) as { data?: { data?: unknown[][] } };
  const rows = j?.data?.data || [];
  const bars: CloseBar[] = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 6) continue;
    const date = String(row[0] || '');
    const close = Number(row[5]);
    if (date && Number.isFinite(close) && close > 0) {
      bars.push({ date, close });
    }
  }
  // CNI returns newest-first; sort chronologically ascending
  bars.sort((a, b) => a.date.localeCompare(b.date));
  return bars.slice(-300);
}

function calcIndicators(indexKey: string, symbol: string, source: string, bars: CloseBar[]): IndexTechnicalSnapshot {
  const closes = bars.map((b) => b.close);
  const latest = closes[closes.length - 1];
  const latestDate = bars[bars.length - 1]?.date || '';

  const rollingMean = (arr: number[], win: number): number[] => {
    const out: number[] = new Array(arr.length).fill(NaN);
    let sum = 0;
    for (let i = 0; i < arr.length; i++) {
      sum += arr[i];
      if (i >= win) sum -= arr[i - win];
      if (i >= win - 1) out[i] = sum / win;
    }
    return out;
  };

  const avgAll = closes.reduce((a, b) => a + b, 0) / closes.length;
  const ma60Arr = rollingMean(closes, 60);
  const ma250Arr = rollingMean(closes, 250);
  const ma60 = Number.isFinite(ma60Arr[ma60Arr.length - 1]) ? ma60Arr[ma60Arr.length - 1] : avgAll;
  const ma250 = Number.isFinite(ma250Arr[ma250Arr.length - 1]) ? ma250Arr[ma250Arr.length - 1] : avgAll;

  let aboveMa60Days = 0;
  for (let i = closes.length - 1; i >= 0; i--) {
    if (!Number.isFinite(ma60Arr[i])) break;
    if (closes[i] >= ma60Arr[i]) aboveMa60Days += 1;
    else break;
  }

  return {
    indexKey,
    symbol,
    close: Number(latest.toFixed(2)),
    ma60: Number(ma60.toFixed(2)),
    ma250: Number(ma250.toFixed(2)),
    dev60: Number((((latest / ma60) - 1) * 100).toFixed(2)),
    dev250: Number((((latest / ma250) - 1) * 100).toFixed(2)),
    aboveMa60Days,
    latestDate,
    source,
  };
}

export function createMarketService(baseDataDir: string) {
  const marketDir = path.resolve(process.env.MARKET_DATA_DIR || path.join(baseDataDir, 'market'));
  const teamStateFile = path.join(marketDir, 'index_position_state.json');
  const etfSnapshotFile = path.join(marketDir, 'index_etf_snapshot.json');
  const portfolioFile = path.join(marketDir, 'portfolio_20w_state.json');

  let quotesCache: { expiresAt: number; payload: MarketQuotesPayload } | null = null;
  let writeChain: Promise<void> = Promise.resolve();

  const enqueue = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = writeChain.then(fn, fn);
    writeChain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  };

  const ensureDir = async () => {
    await fs.mkdir(marketDir, { recursive: true });
  };

  const atomicWrite = async (targetPath: string, data: unknown) => {
    await ensureDir();
    const tmp = `${targetPath}.${crypto.randomBytes(5).toString('hex')}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
    await fs.rename(tmp, targetPath);
  };

  const loadTeamState = async (): Promise<TeamPositionState> => {
    try {
      const raw = await fs.readFile(teamStateFile, 'utf8');
      const parsed = JSON.parse(raw) as Partial<TeamPositionState>;
      if (parsed && typeof parsed.direct_stock === 'number' && parsed.indices && typeof parsed.indices === 'object') {
        return {
          updated_at: String(parsed.updated_at || DEFAULT_TEAM_STATE.updated_at),
          direct_stock: parsed.direct_stock,
          indices: parsed.indices,
        };
      }
    } catch {
      // create default lazily
    }
    const def = cloneTeamState(DEFAULT_TEAM_STATE);
    await atomicWrite(teamStateFile, def).catch(() => undefined);
    return def;
  };

  const loadPortfolioState = async (): Promise<Portfolio20wState> => {
    try {
      const raw = await fs.readFile(portfolioFile, 'utf8');
      const parsed = JSON.parse(raw) as Partial<Portfolio20wState>;
      if (parsed && typeof parsed.total_budget === 'number' && parsed.targets && typeof parsed.targets === 'object') {
        return {
          total_budget: parsed.total_budget,
          plan_b_deadline: String(parsed.plan_b_deadline || DEFAULT_PORTFOLIO_20W.plan_b_deadline),
          dividend_yield: typeof parsed.dividend_yield === 'number' ? parsed.dividend_yield : null,
          targets: parsed.targets,
        };
      }
    } catch {
      // create default lazily
    }
    const def = clonePortfolioState(DEFAULT_PORTFOLIO_20W);
    await atomicWrite(portfolioFile, def).catch(() => undefined);
    return def;
  };

  const loadEtfSnapshot = async (): Promise<Record<string, number> | null> => {
    try {
      const raw = await fs.readFile(etfSnapshotFile, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object') {
        const out: Record<string, number> = {};
        for (const [k, v] of Object.entries(parsed)) {
          const n = Number(v);
          if (Number.isFinite(n) && n >= 0) out[k] = n;
        }
        if (Object.keys(out).length > 0) return out;
      }
    } catch {
      // no baseline yet
    }
    return null;
  };

  const getServerState = async (): Promise<MarketServerStatePayload> => {
    const [teamState, portfolio, snap] = await Promise.all([
      loadTeamState(),
      loadPortfolioState(),
      loadEtfSnapshot(),
    ]);
    return {
      dataDir: marketDir,
      teamState,
      portfolio,
      hasEtfSnapshot: Boolean(snap),
    };
  };

  const scanCoreEtfs = async (saveSnapshot: boolean): Promise<{
    hasBaseline: boolean;
    scannedAt: string;
    items: Record<string, EtfScanIndexSummary>;
    currentMv: Record<string, number>;
  }> => {
    const allCodes = Object.values(INDEX_ETF_MAP).flat();
    const [spotMap, prevSnap] = await Promise.all([
      fetchTencentSpot(allCodes).catch(() => ({} as Record<string, string[]>)),
      loadEtfSnapshot(),
    ]);

    const items: Record<string, EtfScanIndexSummary> = {};
    const currentMv: Record<string, number> = {};

    for (const [idxName, codes] of Object.entries(INDEX_ETF_MAP)) {
      let mvSum = 0;
      let turnoverSum = 0;
      let weightedRetNum = 0;
      let count = 0;

      for (const code of codes) {
        const p = spotMap[code];
        if (!p || p.length < 46) continue;
        const price = Number(p[3]);
        const pct = Number(p[32]) || 0;
        const turnoverYi = (Number(p[37]) || 0) / 10000;
        let mvYi = Number(p[45]) || 0;
        if (mvYi <= 0 && price > 0) {
          const totalShares = Number(p[72]) || 0;
          if (totalShares > 0) mvYi = (price * totalShares) / 1e8;
        }
        if (mvYi > 0) {
          mvSum += mvYi;
          weightedRetNum += mvYi * (pct / 100);
          count += 1;
        }
        if (turnoverYi > 0) turnoverSum += turnoverYi;
      }

      const mvRounded = Number(mvSum.toFixed(2));
      const weightedRet = mvSum > 0 ? weightedRetNum / mvSum : 0;
      const prevMv = prevSnap?.[idxName];
      const deltaYi =
        typeof prevMv === 'number' && prevMv > 0
          ? Number((mvRounded - prevMv * (1 + weightedRet)).toFixed(2))
          : 0;

      currentMv[idxName] = mvRounded;
      items[idxName] = {
        indexName: idxName,
        mvYi: mvRounded,
        turnoverYi: Number(turnoverSum.toFixed(2)),
        weightedPct: Number((weightedRet * 100).toFixed(2)),
        deltaYi,
        etfCount: count,
      };
    }

    if (saveSnapshot && Object.keys(currentMv).length > 0) {
      await enqueue(() => atomicWrite(etfSnapshotFile, currentMv));
    }

    return {
      hasBaseline: Boolean(prevSnap),
      scannedAt: formatBeijingTimestamp(),
      items,
      currentMv,
    };
  };

  const fetchLiveQuotesAndIndicators = async (forceRefresh = false): Promise<MarketQuotesPayload> => {
    if (!forceRefresh && quotesCache && quotesCache.expiresAt > Date.now()) {
      return { ...quotesCache.payload, fromCache: true };
    }

    const qtCodes = [
      'sh000300',
      'sz399006',
      'sh000905',
      'sz399808',
      'r_hkHSTECH',
      'r_hkHSIII',
      'us.INX',
      'us.IXIC',
    ];
    const sinaCodes = ['hf_XAU', 'nf_AU0', 'nf_LC0', 'gb_$inx', 'gb_ixic', 'int_nikkei', 'znb_KOSPI', 'b_KOSPI'];

    const [
      qtSpot,
      sinaSpot,
      k300,
      k500,
      kCyb,
      kHstech,
      kSpx,
      k930955,
      k980092,
      etfScanRes,
    ] = await Promise.all([
      fetchTencentSpot(qtCodes).catch(() => ({} as Record<string, string[]>)),
      fetchSinaSpot(sinaCodes).catch(() => ({} as Record<string, string[]>)),
      fetchTencentKline('sh000300').catch(() => [] as CloseBar[]),
      fetchTencentKline('sh000905').catch(() => [] as CloseBar[]),
      fetchTencentKline('sz399006').catch(() => [] as CloseBar[]),
      fetchTencentKline('hkHSTECH').catch(() => [] as CloseBar[]),
      fetchTencentKline('us.INX').catch(() => [] as CloseBar[]),
      fetchCsi930955Kline().catch(() => [] as CloseBar[]),
      fetchTencentKline('sz980092')
        .then((bars) => (bars.length >= 20 ? bars : fetchCni980092Kline()))
        .catch(() => fetchCni980092Kline().catch(() => [] as CloseBar[])),
      scanCoreEtfs(false).catch(() => ({
        hasBaseline: false,
        scannedAt: formatBeijingTimestamp(),
        items: {} as Record<string, EtfScanIndexSummary>,
        currentMv: {},
      })),
    ]);

    const parseQtRow = (code: string): { price: number; pct: number } | null => {
      const p = qtSpot[code];
      if (!p) return null;
      const price = Number(p[3]);
      const prev = Number(p[4]);
      let pct = Number(p[32]);
      if (!Number.isFinite(pct) && prev > 0) pct = ((price - prev) / prev) * 100;
      if (!Number.isFinite(price) || price <= 0) return null;
      return { price, pct: Number.isFinite(pct) ? pct : 0 };
    };

    const dayQuotes: LiveTickerQuote[] = [];
    const dayDefs: Array<[string, string]> = [
      ['sh000300', '沪深300'],
      ['sz399006', '创业板指'],
      ['sh000905', '中证500'],
      ['sz399808', '新能源指'],
      ['r_hkHSTECH', '恒生科技'],
      ['r_hkHSIII', '恒生互联'],
    ];
    for (const [code, name] of dayDefs) {
      const row = parseQtRow(code);
      if (row) dayQuotes.push({ code, name, group: 'day', ...row });
    }
    if (sinaSpot.nf_LC0?.length > 10) {
      const last = Number(sinaSpot.nf_LC0[8]);
      const prev = Number(sinaSpot.nf_LC0[10]) || Number(sinaSpot.nf_LC0[5]);
      if (last > 0 && prev > 0) {
        dayQuotes.push({
          code: 'nf_LC0',
          name: '碳酸锂',
          group: 'day',
          price: last,
          pct: ((last - prev) / prev) * 100,
        });
      }
    }

    const morningQuotes: LiveTickerQuote[] = [];
    if (sinaSpot.hf_XAU?.length > 7) {
      const last = Number(sinaSpot.hf_XAU[0]);
      const prev = Number(sinaSpot.hf_XAU[7]);
      if (last > 0 && prev > 0) {
        morningQuotes.push({
          code: 'XAU',
          name: '国际黄金',
          group: 'morning',
          price: last,
          pct: ((last - prev) / prev) * 100,
          unit: 'USD',
        });
      }
    }
    if (sinaSpot.nf_AU0?.length > 10) {
      const last = Number(sinaSpot.nf_AU0[8]);
      const prev = Number(sinaSpot.nf_AU0[10]) || Number(sinaSpot.nf_AU0[5]);
      if (last > 0 && prev > 0) {
        morningQuotes.push({
          code: 'AU9999',
          name: '国内黄金',
          group: 'morning',
          price: last,
          pct: ((last - prev) / prev) * 100,
          unit: '元/克',
        });
      }
    }
    const spxRow = parseQtRow('us.INX');
    if (spxRow) {
      morningQuotes.push({ code: 'SPX', name: '标普500', group: 'morning', ...spxRow });
    } else if (sinaSpot['gb_$inx']?.length > 2) {
      morningQuotes.push({
        code: 'SPX',
        name: '标普500',
        group: 'morning',
        price: Number(sinaSpot['gb_$inx'][1]),
        pct: Number(sinaSpot['gb_$inx'][2]) || 0,
      });
    }
    const ndxRow = parseQtRow('us.IXIC');
    if (ndxRow) {
      morningQuotes.push({ code: 'NDX', name: '纳指', group: 'morning', ...ndxRow });
    } else if (sinaSpot.gb_ixic?.length > 2) {
      morningQuotes.push({
        code: 'NDX',
        name: '纳指',
        group: 'morning',
        price: Number(sinaSpot.gb_ixic[1]),
        pct: Number(sinaSpot.gb_ixic[2]) || 0,
      });
    }
    if (sinaSpot.int_nikkei?.length > 3) {
      morningQuotes.push({
        code: 'N225',
        name: '日经225',
        group: 'morning',
        price: Number(sinaSpot.int_nikkei[1]),
        pct: Number(sinaSpot.int_nikkei[3]) || 0,
      });
    }
    const kospi = sinaSpot.znb_KOSPI?.length > 3 ? sinaSpot.znb_KOSPI : sinaSpot.b_KOSPI;
    if (kospi?.length > 3) {
      morningQuotes.push({
        code: 'KS11',
        name: '韩国KOSPI',
        group: 'morning',
        price: Number(kospi[1]),
        pct: Number(kospi[3]) || 0,
      });
    }

    const indicators: Record<string, IndexTechnicalSnapshot> = {};
    const addInd = (key: string, symbol: string, source: string, bars: CloseBar[]) => {
      if (bars.length >= 20) {
        indicators[key] = calcIndicators(key, symbol, source, bars);
      }
    };
    addInd('沪深300', '000300', '腾讯日线', k300);
    addInd('中证500', '000905', '腾讯日线', k500);
    addInd('创业板指', '399006', '腾讯日线', kCyb);
    addInd('恒生科技', 'HSTECH', '腾讯日线', kHstech);
    addInd('标普500', '.INX', '腾讯日线', kSpx);
    addInd('红利低波100', '930955', '中证官网', k930955);
    addInd('国证自由现金流', '980092', '腾讯/国证', k980092);

    const hasAnyData = dayQuotes.length > 0 || morningQuotes.length > 0 || Object.keys(indicators).length > 0;
    if (!hasAnyData && quotesCache?.payload) {
      return { ...quotesCache.payload, fromCache: true };
    }

    const payload: MarketQuotesPayload = {
      fetchedAt: formatBeijingTimestamp(),
      fromCache: false,
      dayQuotes,
      morningQuotes,
      indicators,
      etfScan: {
        hasBaseline: etfScanRes.hasBaseline,
        scannedAt: etfScanRes.scannedAt,
        items: etfScanRes.items,
      },
    };

    if (hasAnyData) {
      quotesCache = { expiresAt: Date.now() + CACHE_TTL_MS, payload };
    }
    return payload;
  };

  const applyTeamDeltas = async (
    deltas: Record<string, number>,
    options?: { saveEtfSnapshot?: boolean },
  ): Promise<{ teamState: TeamPositionState; appliedDeltas: Record<string, number> }> => {
    return enqueue(async () => {
      const current = await loadTeamState();
      const appliedDeltas: Record<string, number> = {};
      for (const [k, rawVal] of Object.entries(deltas)) {
        const val = Number(rawVal);
        if (!Number.isFinite(val) || !(k in current.indices)) continue;
        current.indices[k].cur = Number(Math.max(0, current.indices[k].cur + val).toFixed(2));
        appliedDeltas[k] = Number(val.toFixed(2));
      }
      current.updated_at = formatBeijingTimestamp();
      await atomicWrite(teamStateFile, current);
      if (options?.saveEtfSnapshot) {
        const scan = await scanCoreEtfs(false);
        if (Object.keys(scan.currentMv).length > 0) {
          await atomicWrite(etfSnapshotFile, scan.currentMv);
        }
      }
      quotesCache = null;
      return { teamState: current, appliedDeltas };
    });
  };

  const updateTeamStateFull = async (next: TeamPositionState): Promise<TeamPositionState> => {
    return enqueue(async () => {
      const safe: TeamPositionState = {
        updated_at: formatBeijingTimestamp(),
        direct_stock: Math.max(0, Number(next.direct_stock) || DEFAULT_TEAM_STATE.direct_stock),
        indices: {},
      };
      for (const [k, v] of Object.entries(next.indices || {})) {
        safe.indices[k] = {
          peak: Math.max(0.1, Number(v?.peak) || 0.1),
          cur: Math.max(0, Number(v?.cur) || 0),
        };
      }
      await atomicWrite(teamStateFile, safe);
      return safe;
    });
  };

  const runAutoScanAndSave = async (commitToTeamState: boolean) => {
    const scan = await scanCoreEtfs(true);
    const deltas: Record<string, number> = {};
    for (const [idxName, info] of Object.entries(scan.items)) {
      deltas[idxName] = info.deltaYi;
    }
    let teamState = await loadTeamState();
    if (commitToTeamState && scan.hasBaseline) {
      const res = await applyTeamDeltas(deltas);
      teamState = res.teamState;
    }
    quotesCache = null;
    return {
      scan: {
        hasBaseline: scan.hasBaseline,
        scannedAt: scan.scannedAt,
        items: scan.items,
      },
      teamState,
      committed: commitToTeamState && scan.hasBaseline,
    };
  };

  const stepPortfolioBuy = async (targetName: string, delta: 1 | -1): Promise<Portfolio20wState> => {
    return enqueue(async () => {
      const portfolio = await loadPortfolioState();
      const target = portfolio.targets[targetName];
      if (!target) throw new Error(`未找到标的：${targetName}`);
      const nextBought = Math.max(0, Math.min(target.batches.length, target.bought + delta));
      target.bought = nextBought;
      await atomicWrite(portfolioFile, portfolio);
      return portfolio;
    });
  };

  const updateDividendYield = async (div: number | null): Promise<Portfolio20wState> => {
    return enqueue(async () => {
      const portfolio = await loadPortfolioState();
      portfolio.dividend_yield = div !== null && Number.isFinite(div) && div >= 0 ? Number(div.toFixed(2)) : null;
      await atomicWrite(portfolioFile, portfolio);
      return portfolio;
    });
  };

  return {
    marketDir,
    getServerState,
    fetchLiveQuotesAndIndicators,
    applyTeamDeltas,
    updateTeamStateFull,
    runAutoScanAndSave,
    stepPortfolioBuy,
    updateDividendYield,
  };
}
