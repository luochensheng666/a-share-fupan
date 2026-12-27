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
  oneWordLimitDownCount?: number;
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
  isOneWord?: boolean;
  reasonTag?: string;
  reasonDetail?: string;
  announcementUrl?: string;
  outlookLevel?: 'high' | 'medium' | 'low';
  outlookTag?: string;
  outlookComment?: string;
  lowBuyCandidate?: boolean;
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
  isOneWord?: boolean;
  lastSealTime?: string;
  reasonTag?: string;
  reasonDetail?: string;
  announcementUrl?: string;
  bottomLevel?: 'forbid' | 'avoid' | 'watch';
  bottomTag?: string;
  bottomComment?: string;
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

export interface TailThreeMinIndexItem {
  code: string;
  name: string;
  tailAmount: number;    // 尾盘3分钟成交额（元）
  totalAmount: number;   // 全天成交额（元）
  ratioPct: number;      // 占全天成交额比例 %
  tailMovePct: number;   // 14:57 -> 15:00 涨跌变动 %
}

export interface TailThreeMinStats {
  totalTailAmount: number;   // 沪深两市尾盘3分钟合计成交额（元）
  totalDayAmount: number;    // 沪深两市全天合计成交额（元）
  totalRatioPct: number;     // 沪深两市尾盘3分钟占比 %
  deltaRatioPct: number;     // 较前一日占比变化（百分点）
  direction: '抢筹拉升' | '砸盘压尾' | '平稳收官';
  signal: '显著异动' | '小幅活跃' | '常规水平';
  indices: TailThreeMinIndexItem[];
}

export interface DailyReviewData {
  date: string;
  updatedAt: string;
  isHistoricalOnly?: boolean;
  indices: IndexQuote[];
  breadth: MarketBreadth;
  tailThreeMin?: TailThreeMinStats;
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
  oneWordLimitDownCount?: number;
  brokenCount: number;
  sealRate: number;
  maxContinuous: number;
  prevLimitUpPremium: number;
  upCount: number;
  downCount: number;
  tailThreeMinRatioPct?: number;
}

export interface ReviewIndexFile {
  latestDate: string;
  updatedAt: string;
  availableDates: string[];
  trends: TrendPoint[];
}
