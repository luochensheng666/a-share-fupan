export type TrafficLightLevel = 'green' | 'yellow' | 'red';

export interface PositionTrafficLight {
  level: TrafficLightLevel;
  title: string;           // 如：红灯 · 严控防守 / 黄灯 · 震荡控仓 / 绿灯 · 顺势出击
  maxTotalPosPct: number;  // 建议总仓位上限 %
  maxSinglePosPct: number; // 建议单票仓位上限 %
  actionSummary: string;   // 一句话核心操盘纪律
  reasons: string[];       // 触发当前信号灯的客观盘面依据
}

export interface PdfSignalTag {
  type: 'danger' | 'warn' | 'opportunity';
  label: string;
  detail: string;
}

export interface StockTrendLine {
  code: string;
  ma5: number;
  ma20: number;
  low20: number;
  high20: number;
  lastClose: number;
  aboveMa20: boolean;
  ma20BiasPct: number;     // (现价 - MA20) / MA20 * 100
  protectLine?: number;    // PDF 止盈保护线参考价（最近有效阳线低点 / MA5 综合参考）
  pdfSignals?: PdfSignalTag[]; // 自动扫描出的 PDF 量价风控/低吸信号
}

export const MISTAKE_TAGS = [
  '盘中冲动追高',
  '破止损位没卖(硬扛深套)',
  '退潮期满仓/重仓',
  '单票仓位过重(>25%)',
  '逆势抄底空头(破MA20)',
  '听消息/无逻辑盲买',
  '浮盈回吐未及时止盈',
  '频繁换股/卖飞追回',
] as const;

export interface MistakeRecord {
  id: string;
  date: string;         // YYYY-MM-DD
  code: string;
  name: string;
  pnlAmount: number;    // 盈亏金额（亏损填负数，例如 -3500）
  pnlPct?: number;      // 盈亏比例 %（可选）
  reasons: string[];    // 死因标签
  lesson: string;       // 下次具体改进纪律
  createdAt: string;
}
