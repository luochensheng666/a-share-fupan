export interface IndexQuote {
  code: string;
  name: string;
  close: number;
  change: number;
  changePct: number;
  amount: number;
  upCount?: number;
  downCount?: number;
  flatCount?: number;
}

export interface MarketBreadth {
  up: number;
  down: number;
  flat: number;
  total: number;
  upRatio: number;
  totalAmount: number;
  allAmount: number;
  amountDelta: number;
  amountDeltaPct: number;
}

export interface SentimentMetrics {
  score: number;
  stage: string;
  stageColor: 'emerald' | 'teal' | 'amber' | 'orange' | 'rose' | 'red' | 'slate';
  limitUpCount: number;
  limitDownCount: number;
  brokenCount: number;
  sealRate: number;
  maxContinuous: number;
  continuousCount: number;
  prevLimitUpCount: number;
  promotionRate: number;
  prevLimitUpPremium: number;
  prevContinuousPremium: number;
}

export interface LimitUpStock {
  code: string;
  name: string;
  price: number;
  changePct: number;
  turnoverRate: number;
  amount: number;
  floatMarketCap: number;
  sealAmount: number;
  firstSealTime: string;
  lastSealTime: string;
  openTimes: number;
  continuous: number;
  boardStat: string;
  industry: string;
}

export interface BrokenStock {
  code: string;
  name: string;
  price: number;
  changePct: number;
  turnoverRate: number;
  amount: number;
  firstSealTime: string;
  openTimes: number;
  amplitude: number;
  industry: string;
}

export interface LimitDownStock {
  code: string;
  name: string;
  price: number;
  changePct: number;
  turnoverRate: number;
  amount: number;
  sealAmount: number;
  continuousDown: number;
  openTimes: number;
  industry: string;
}

export interface SectorTheme {
  name: string;
  count: number;
  maxContinuous: number;
  leaders: string[];
}

export interface SectorItem {
  code: string;
  name: string;
  changePct: number;
  netInflow: number;
  upCount: number;
  downCount: number;
  leaderName: string;
  leaderCode: string;
  leaderChangePct: number;
}

export interface CapitalFlowStock {
  code: string;
  name: string;
  price: number;
  changePct: number;
  netInflow: number;
  netInflowRatio: number;
  amount: number;
  industry: string;
}

export interface AiReviewSection {
  mode: 'llm' | 'rule';
  model: string;
  generatedAt: string;
  headline: string;
  marketSummary: string;
  sentimentAnalysis: string;
  themeAnalysis: string;
  tomorrowOutlook: string;
  riskAlerts: string[];
}

export interface DailyReviewData {
  date: string;
  updatedAt: string;
  isHistoricalOnly?: boolean;
  indices: IndexQuote[];
  breadth: MarketBreadth;
  sentiment: SentimentMetrics;
  limitUpPool: LimitUpStock[];
  brokenPool: BrokenStock[];
  limitDownPool: LimitDownStock[];
  sectorThemes: SectorTheme[];
  topIndustries: SectorItem[];
  bottomIndustries: SectorItem[];
  topConcepts: SectorItem[];
  topCapitalInflow: CapitalFlowStock[];
  topCapitalOutflow: CapitalFlowStock[];
  aiReview: AiReviewSection;
}

export interface TrendPoint {
  date: string;
  shClose: number;
  shChangePct: number;
  totalAmountYi: number;
  sentimentScore: number;
  sentimentStage: string;
  limitUpCount: number;
  limitDownCount: number;
  brokenCount: number;
  sealRate: number;
  maxContinuous: number;
  prevLimitUpPremium: number;
  upCount: number;
  downCount: number;
}

export interface ReviewIndexFile {
  latestDate: string;
  updatedAt: string;
  availableDates: string[];
  trends: TrendPoint[];
}
