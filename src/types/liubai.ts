export interface LiubaiSettings {
  paydayDayOfMonth: number;
  customPaydayOverride?: string;
  emotionBudgetPerCycle: number;
  experienceBudgetPerCycle: number;
  etfTotalTarget: number;
  lastSalary: number;
}

export interface EtfCategory {
  id: string;
  name: string;
  targetRatio: number;
  color: string;
}

export interface EtfHolding {
  id: string;
  categoryId: string;
  name: string;
  subtitle?: string;
  targetAmount: number;
  costBasis: number;
  marketValue: number;
}

export interface OtherInvestment {
  id: string;
  name: string;
  costBasis: number;
  marketValue: number;
  note?: string;
}

export interface WeeklyAssetSnapshot {
  id: string;
  date: string;
  liquidCash: number;
  etfCostBasis: number;
  etfMarketValue: number;
  otherCostBasis: number;
  otherMarketValue: number;
}

export interface PaydayRecord {
  id: string;
  paydayDate: string;
  cycleStart: string;
  cycleEnd: string;
  salary: number;
  extraIncome: number;
  liquidCashAfter: number;
  totalInvestCost: number;
  totalInvestMarketValue: number;
  loggedSpending: number;
  resaleIncome: number;
  inferredEssential: number;
  note?: string;
}

export type LongTermStatus = 'active' | 'retired';

export interface LongTermItem {
  id: string;
  name: string;
  category: string;
  price: number;
  purchaseDate: string;
  status: LongTermStatus;
  retiredDate?: string;
  resaleAmount?: number;
  isLegacy?: boolean;
  note?: string;
}

export type EmotionReviewStatus = 'pending' | 'worth' | 'neutral' | 'regret';

export interface EmotionalExpense {
  id: string;
  name: string;
  amount: number;
  date: string;
  trigger: string;
  review: EmotionReviewStatus;
  reviewNote?: string;
}

export type SelfGrowthStatus = 'not_started' | 'in_progress' | 'completed' | 'abandoned';

export interface SelfGrowthItem {
  id: string;
  name: string;
  category: string;
  amount: number;
  purchaseDate: string;
  status: SelfGrowthStatus;
  takeaway?: string;
}

export type ExperienceStatus = 'wishlist' | 'completed';

export interface LifeExperienceItem {
  id: string;
  title: string;
  category: string;
  amount: number;
  date: string;
  status: ExperienceStatus;
  companions?: string;
  memoryDividend?: string;
  rating?: number;
}

export type CoolingTargetPart = 'longterm' | 'emotion' | 'growth' | 'experience';
export type CoolingStatus = 'cooling' | 'saved' | 'bought';

export interface CoolingItem {
  id: string;
  name: string;
  price: number;
  targetPart: CoolingTargetPart;
  coolingDays: number;
  createdDate: string;
  reason?: string;
  status: CoolingStatus;
  resolvedDate?: string;
}

export interface LiubaiState {
  settings: LiubaiSettings;
  liquidCash: number;
  etfCategories: EtfCategory[];
  etfHoldings: EtfHolding[];
  otherInvestments: OtherInvestment[];
  weeklySnapshots: WeeklyAssetSnapshot[];
  paydayRecords: PaydayRecord[];
  longTermItems: LongTermItem[];
  emotionalExpenses: EmotionalExpense[];
  selfGrowthItems: SelfGrowthItem[];
  lifeExperiences: LifeExperienceItem[];
  coolingItems: CoolingItem[];
}

export interface MarketQuoteItem {
  key: string;
  name: string;
  market: 'A股' | '港股' | '期货';
  price: number;
  change: number;
  pct: number;
  isAlert: boolean;
  source: 'tencent' | 'sina';
}

export interface MarketQuotesResponse {
  ok: boolean;
  updatedAt: string;
  cached?: boolean;
  thresholdPct: number;
  quotes: MarketQuoteItem[];
  errors?: string[];
}

export interface ObsidianStatusInfo {
  ok: boolean;
  vaultConfigured: boolean;
  vaultWritable: boolean;
  usingFallbackDir: boolean;
  autoSync: boolean;
  vaultLabel: string;
  folderName: string;
  lastSyncedAt: string | null;
  syncedFiles: string[];
}

export interface ObsidianSyncResult {
  ok: boolean;
  syncedAt: string;
  folderName: string;
  files: string[];
  usingFallbackDir: boolean;
}
