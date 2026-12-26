export interface HoldingItem {
  id: string;
  code: string;        // 6位证券代码（如 600519、002101）
  name: string;        // 股票名称
  shares: number;      // 持仓数量（股）
  costPrice: number;   // 成本价（元）
  stopLoss?: number;   // 止损防守位（可选）
  targetPrice?: number;// 目标止盈位（可选）
  thesis?: string;     // 买入逻辑/备注（可选）
  updatedAt: string;
}

export interface LiveQuote {
  code: string;
  name: string;
  price: number;
  prevClose: number;
  change: number;
  changePct: number;
  turnoverRate: number;
  amount: number;
  industry: string;
}

export interface EnrichedHolding extends HoldingItem {
  livePrice: number;
  prevClose: number;
  changePct: number;
  industry: string;
  marketValue: number;
  costAmount: number;
  totalPnl: number;
  totalPnlPct: number;
  dayPnl: number;
  weightPct: number;       // 占持仓总市值比例 %
  alphaVsSh: number;       // 当日跑赢/跑输上证指数百分点
  marketTags: string[];    // 联动每日复盘标签：涨停/炸板/跌停/主力流入等
}

export interface LocalLlmConfig {
  apiKey: string;
  baseUrl: string;
  chatModel: string;
  visionModel: string;     // 识别同花顺截图用的多模态模型（若主模型不支持视觉可单独指定）
  visionApiKey?: string;   // 可选：截图识别使用不同服务商的 Key
  visionBaseUrl?: string;  // 可选：截图识别使用不同服务商的 Base URL
}

export interface HoldingDiagnosisItem {
  code: string;
  name: string;
  action: '继续持有' | '逢高减仓' | '观察防守' | '重点止损' | '逢低补仓';
  comment: string;
}

export interface PortfolioDiagnosis {
  generatedAt: string;
  model: string;
  overallScore: number; // 0-100 组合健康度评分
  summary: string;
  positionAdvice: string;
  riskWarnings: string[];
  perStockAdvice: HoldingDiagnosisItem[];
  tomorrowPlan: string;
}

export interface ParsedHoldingCandidate {
  code: string;
  name: string;
  shares: number;
  costPrice: number;
  rawLine?: string;
}
