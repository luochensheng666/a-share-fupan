export type NewsSentiment = 'bullish' | 'bearish' | 'neutral';
export type NewsChannel = 'all' | 'astock' | 'company' | 'industry';

export interface LiveNewsItem {
  id: string;
  source: '东方财富' | '华尔街见闻' | '新浪财经';
  channel: NewsChannel;
  showTime: string;      // YYYY-MM-DD HH:mm:ss
  timestamp: number;     // 毫秒时间戳
  title: string;
  summary: string;
  isImportant: boolean;  // 官方加红/重磅
  sentiment: NewsSentiment;
  sentimentScore: number; // >0 偏利好，<0 偏利空
  hitKeywords: string[];  // 触发利好/利空的关键词
  impactSectors: string[];// 涉及热门板块/主题
  relatedCodes: string[]; // 关联 6 位 A 股代码
  url?: string;
}

export interface NewsAlertSettings {
  autoRefreshSec: number;        // 自动刷新秒数（0 表示暂停）
  watchKeywords: string[];       // 自定义监控关键词（如 算力、机器人、降息）
  browserNotifyEnabled: boolean; // 可选：网页打开时的浏览器桌面提醒
  notifyOnlyHigh: boolean;       // 仅提醒利好/利空/重磅/持仓相关
}

export interface NewsAiInterpretation {
  newsId: string;
  generatedAt: string;
  verdict: '重大利好' | '偏多利好' | '中性观察' | '偏空利空' | '重大利空';
  impactSectors: string[];
  analysis: string;
  tradingTip: string;
}
