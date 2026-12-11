export interface TeamIndexPosition {
  peak: number;
  cur: number;
}

export interface TeamPositionState {
  updated_at: string;
  direct_stock: number;
  indices: Record<string, TeamIndexPosition>;
}

export interface PortfolioBatch {
  pt?: number;
  ma250_dev?: number;
  div?: number;
  amt: number;
}

export type PortfolioTargetMode = 'pt' | 'ma250_div' | 'pt_or_ma250';

export interface PortfolioTargetConfig {
  index_key: string;
  market: 'cn' | 'hk' | 'us';
  symbol: string;
  em_alt?: string;
  high_ref?: number;
  budget: number;
  bought: number;
  mode: PortfolioTargetMode;
  plan_b?: boolean;
  batches: PortfolioBatch[];
}

export interface Portfolio20wState {
  total_budget: number;
  plan_b_deadline: string;
  dividend_yield?: number | null;
  targets: Record<string, PortfolioTargetConfig>;
}

export interface LiveTickerQuote {
  code: string;
  name: string;
  group: 'day' | 'morning';
  price: number;
  pct: number;
  unit?: string;
}

export interface IndexTechnicalSnapshot {
  indexKey: string;
  symbol: string;
  close: number;
  ma60: number;
  ma250: number;
  dev60: number;
  dev250: number;
  aboveMa60Days: number;
  latestDate: string;
  source: string;
}

export interface EtfScanIndexSummary {
  indexName: string;
  mvYi: number;
  turnoverYi: number;
  weightedPct: number;
  deltaYi: number;
  etfCount: number;
}

export interface MarketQuotesPayload {
  fetchedAt: string;
  fromCache: boolean;
  dayQuotes: LiveTickerQuote[];
  morningQuotes: LiveTickerQuote[];
  indicators: Record<string, IndexTechnicalSnapshot>;
  etfScan: {
    hasBaseline: boolean;
    scannedAt: string;
    items: Record<string, EtfScanIndexSummary>;
  };
}

export interface MarketServerStatePayload {
  dataDir: string;
  teamState: TeamPositionState;
  portfolio: Portfolio20wState;
  hasEtfSnapshot: boolean;
}

export const DEFAULT_TEAM_STATE: TeamPositionState = {
  updated_at: '2026-12-10',
  direct_stock: 35600.0,
  indices: {
    沪深300: { peak: 9780.2, cur: 4300.0 },
    创业板指: { peak: 600.0, cur: 1200.0 },
    科创50: { peak: 400.0, cur: 1100.0 },
    中证1000: { peak: 1555.5, cur: 1100.0 },
    中证500: { peak: 1233.7, cur: 850.0 },
    上证50: { peak: 1516.6, cur: 800.0 },
    其他宽基: { peak: 214.0, cur: 150.0 },
  },
};

export const DEFAULT_PORTFOLIO_20W: Portfolio20wState = {
  total_budget: 20.0,
  plan_b_deadline: '2027-03-31',
  dividend_yield: null,
  targets: {
    '中证A500(锚沪深300)': {
      index_key: '沪深300',
      market: 'cn',
      symbol: '000300',
      em_alt: 'sh000300',
      budget: 4.0,
      bought: 0,
      mode: 'pt',
      plan_b: true,
      batches: [
        { pt: 3600, amt: 1.0 },
        { pt: 3400, amt: 1.0 },
        { pt: 3200, amt: 1.0 },
        { pt: 3000, amt: 1.0 },
      ],
    },
    中证500: {
      index_key: '中证500',
      market: 'cn',
      symbol: '000905',
      em_alt: 'sh000905',
      budget: 2.0,
      bought: 0,
      mode: 'pt',
      plan_b: true,
      batches: [
        { pt: 5700, amt: 0.5 },
        { pt: 5200, amt: 0.5 },
        { pt: 4800, amt: 0.5 },
        { pt: 4400, amt: 0.5 },
      ],
    },
    '创业板/科创综指': {
      index_key: '创业板指',
      market: 'cn',
      symbol: '399006',
      em_alt: 'sz399006',
      budget: 3.0,
      bought: 1,
      mode: 'pt',
      batches: [
        { pt: 2300, amt: 0.2 },
        { pt: 2100, amt: 0.5 },
        { pt: 1900, amt: 0.7 },
        { pt: 1750, amt: 0.8 },
        { pt: 1600, amt: 0.8 },
      ],
    },
    恒生科技: {
      index_key: '恒生科技',
      market: 'hk',
      symbol: 'HSTECH',
      budget: 3.0,
      bought: 1,
      mode: 'pt',
      batches: [
        { pt: 4100, amt: 1.0 },
        { pt: 3300, amt: 0.5 },
        { pt: 3000, amt: 0.7 },
        { pt: 2700, amt: 0.8 },
      ],
    },
    标普500: {
      index_key: '标普500',
      market: 'us',
      symbol: '.INX',
      em_alt: '标普500',
      high_ref: 7845.0,
      budget: 4.0,
      bought: 0,
      mode: 'pt',
      batches: [
        { pt: 6900, amt: 0.6 },
        { pt: 6430, amt: 0.9 },
        { pt: 5880, amt: 1.2 },
        { pt: 5335, amt: 1.3 },
      ],
    },
    红利低波100: {
      index_key: '红利低波100',
      market: 'cn',
      symbol: '930955',
      em_alt: 'csi930955',
      budget: 2.0,
      bought: 0,
      mode: 'ma250_div',
      batches: [
        { ma250_dev: 0.0, div: 5.0, amt: 0.6 },
        { ma250_dev: -5.0, div: 5.3, amt: 0.7 },
        { ma250_dev: -8.0, div: 5.6, amt: 0.7 },
      ],
    },
    国证自由现金流: {
      index_key: '国证自由现金流',
      market: 'cn',
      symbol: '980092',
      em_alt: 'sz980092',
      budget: 2.0,
      bought: 0,
      mode: 'pt_or_ma250',
      batches: [
        { pt: 4500, ma250_dev: 0.0, amt: 0.6 },
        { pt: 4200, ma250_dev: -6.0, amt: 0.7 },
        { pt: 3900, ma250_dev: -12.0, amt: 0.7 },
      ],
    },
  },
};

export function cloneTeamState(src: TeamPositionState = DEFAULT_TEAM_STATE): TeamPositionState {
  return JSON.parse(JSON.stringify(src)) as TeamPositionState;
}

export function clonePortfolioState(src: Portfolio20wState = DEFAULT_PORTFOLIO_20W): Portfolio20wState {
  return JSON.parse(JSON.stringify(src)) as Portfolio20wState;
}
