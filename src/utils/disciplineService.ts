import type { DailyReviewData, TrendPoint } from '../types/market';
import type { MistakeRecord, PdfSignalTag, PositionTrafficLight, StockTrendLine } from '../types/discipline';
import { toEastmoneySecid } from './portfolioService';

export const MISTAKES_STORAGE_KEY = 'a-share-fupan:mistakes:v1';

// 会话级 MA20 均线缓存，避免切换页面反复请求
const trendLineCache = new Map<string, StockTrendLine>();

/**
 * 根据当日大A真实盘面数据，生成客观「仓位红绿灯」与新手仓位上限护栏
 */
export function computePositionTrafficLight(
  dayData: DailyReviewData | null,
  trends: TrendPoint[] = []
): PositionTrafficLight {
  if (!dayData) {
    return {
      level: 'yellow',
      title: '黄灯 · 等待数据',
      maxTotalPosPct: 40,
      maxSinglePosPct: 20,
      actionSummary: '盘面数据加载中，先保持轻仓观望，切忌盘中冲动下单。',
      reasons: ['等待当日盘面情绪评估'],
    };
  }

  const { sentiment, limitDownPool, breadth } = dayData;
  const oneWordDown =
    sentiment.oneWordLimitDownCount ?? limitDownPool.filter((s) => s.isOneWord).length;

  // 若有近期趋势序列，判断上证相对近 10 日均价的短期强弱
  const shClose = dayData.indices.find((i) => i.code === '000001')?.close ?? 0;
  const recentCloses = trends.slice(-10).map((t) => t.shClose).filter((v) => v > 0);
  const shMa10 =
    recentCloses.length >= 5
      ? recentCloses.reduce((a, b) => a + b, 0) / recentCloses.length
      : 0;
  const shBelowShortMa = shMa10 > 0 && shClose < shMa10;

  const reasons: string[] = [];
  reasons.push(`短线情绪 ${sentiment.score}分（${sentiment.stage}）`);
  if (sentiment.limitDownCount > 0) {
    reasons.push(
      `跌停 ${sentiment.limitDownCount} 家${oneWordDown > 0 ? `（含一字跌停 ${oneWordDown} 家）` : ''}`
    );
  }
  reasons.push(
    `昨涨停溢价 ${sentiment.prevLimitUpPremium >= 0 ? '+' : ''}${sentiment.prevLimitUpPremium.toFixed(2)}%`
  );
  if (breadth.total > 0) {
    reasons.push(`全市场上涨占比 ${breadth.upRatio.toFixed(1)}%`);
  }
  if (shMa10 > 0) {
    reasons.push(shBelowShortMa ? '上证位于短期均线下方' : '上证站稳短期均线');
  }

  // 红灯防守判定：情绪 <= 32 或跌停 >= 30 或一字跌停 >= 8 或（情绪 <= 40 且 昨涨停负溢价 <= -1.5%）
  const isRed =
    sentiment.score <= 32 ||
    sentiment.limitDownCount >= 30 ||
    oneWordDown >= 8 ||
    (sentiment.score <= 40 && sentiment.prevLimitUpPremium <= -1.5);

  if (isRed) {
    return {
      level: 'red',
      title: '红灯 · 严控防守（管住手）',
      maxTotalPosPct: 25,
      maxSinglePosPct: 15,
      actionSummary:
        '当前亏钱效应占优，严禁追高和逆势补仓！高仓位账户应优先借反抽降仓至 3 成以内，留足现金等风险出清。',
      reasons,
    };
  }

  // 绿灯顺势判定：情绪 >= 60 且 跌停 <= 12 且 一字跌停 <= 4 且 昨涨停溢价 >= 0
  const isGreen =
    sentiment.score >= 60 &&
    sentiment.limitDownCount <= 12 &&
    oneWordDown <= 4 &&
    sentiment.prevLimitUpPremium >= 0 &&
    !shBelowShortMa;

  if (isGreen) {
    return {
      level: 'green',
      title: '绿灯 · 顺势出击（仍守纪律）',
      maxTotalPosPct: 75,
      maxSinglePosPct: 25,
      actionSummary:
        '市场赚钱效应较好，可围绕主线前排顺势操作；但新手仍严守单票 ≤25% 与硬止损纪律，不借情绪高潮满仓押单票。',
      reasons,
    };
  }

  // 默认黄灯震荡控仓
  return {
    level: 'yellow',
    title: '黄灯 · 震荡控仓（只低吸不追高）',
    maxTotalPosPct: 50,
    maxSinglePosPct: 20,
    actionSummary:
      '盘面处于分化轮动阶段，追涨容错率低。建议总仓位控制在半仓以内，只做站稳 20 日线的回踩低吸，跌破防守位果断减仓。',
    reasons,
  };
}

/**
 * 拉取单只股票/ETF 的近 20 日前复权 K 线，计算真实 MA5 / MA20 生命线
 * 优先走东方财富 push2his（原生 CORS），失败自动切换腾讯财经 web.ifzq.gtimg.cn 兜底
 */
export async function fetchSingleStockTrendLine(code: string, livePrice?: number): Promise<StockTrendLine | null> {
  const clean = code.trim();
  if (!/^\d{6}$/.test(clean)) return null;

  const cached = trendLineCache.get(clean);
  if (cached) {
    if (livePrice && livePrice > 0 && cached.ma20 > 0) {
      return {
        ...cached,
        aboveMa20: livePrice >= cached.ma20,
        ma20BiasPct: Number((((livePrice - cached.ma20) / cached.ma20) * 100).toFixed(2)),
      };
    }
    return cached;
  }

  interface Bar {
    o: number;
    c: number;
    h: number;
    l: number;
    v: number;
  }
  let bars: Bar[] = [];

  // 源 1：东方财富前复权 20 日完整 OHLCV K 线
  try {
    const secid = toEastmoneySecid(clean);
    const url = `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${secid}&fields1=f1,f2&fields2=f51,f52,f53,f54,f55,f56&klt=101&fqt=1&end=20500101&lmt=20`;
    const res = await fetch(url);
    if (res.ok) {
      const json = await res.json();
      for (const row of json?.data?.klines || []) {
        const p = String(row).split(',');
        const o = Number(p[1]);
        const c = Number(p[2]);
        const h = Number(p[3]);
        const l = Number(p[4]);
        const v = Number(p[5]);
        if (Number.isFinite(c) && c > 0) {
          bars.push({
            o: Number.isFinite(o) && o > 0 ? o : c,
            c,
            h: Number.isFinite(h) && h > 0 ? h : c,
            l: Number.isFinite(l) && l > 0 ? l : c,
            v: Number.isFinite(v) ? v : 0,
          });
        }
      }
    }
  } catch {
    // 切换腾讯兜底
  }

  // 源 2：腾讯财经前复权 20 日 OHLCV K 线兜底
  if (bars.length < 5) {
    try {
      const prefix = clean.startsWith('6') || clean.startsWith('5') ? 'sh' : clean.startsWith('8') || clean.startsWith('4') ? 'bj' : 'sz';
      const sym = `${prefix}${clean}`;
      const res = await fetch(`https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=${sym},day,,,20,qfq`);
      if (res.ok) {
        const json = await res.json();
        const rows = json?.data?.[sym]?.qfqday || json?.data?.[sym]?.day || [];
        bars = [];
        for (const r of rows) {
          const o = Number(r[1]);
          const c = Number(r[2]);
          const h = Number(r[3]);
          const l = Number(r[4]);
          const v = Number(r[5]);
          if (Number.isFinite(c) && c > 0) {
            bars.push({
              o: Number.isFinite(o) && o > 0 ? o : c,
              c,
              h: Number.isFinite(h) && h > 0 ? h : c,
              l: Number.isFinite(l) && l > 0 ? l : c,
              v: Number.isFinite(v) ? v : 0,
            });
          }
        }
      }
    } catch {
      // 静默返回 null
    }
  }

  if (bars.length < 5) return null;

  const closes = bars.map((b) => b.c);
  const highs = bars.map((b) => b.h);
  const lows = bars.map((b) => b.l);
  const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;
  const ma5 = Number(avg(closes.slice(-5)).toFixed(3));
  const ma20 = Number(avg(closes).toFixed(3));
  const lastBar = bars[bars.length - 1];
  const lastClose = lastBar.c;
  const refPrice = livePrice && livePrice > 0 ? livePrice : lastClose;
  const aboveMa20 = refPrice >= ma20;

  // PDF 止盈/防守保护线：取最近 5 天内实体阳线的最低价，若无阳线则取 MA5
  const recentYang = bars.slice(-5).filter((b) => b.c > b.o * 1.008);
  const protectLine = Number((recentYang.length > 0 ? recentYang[recentYang.length - 1].l : ma5).toFixed(2));

  // 自动扫描《佳佳财经 PDF》量价核心风控与低吸信号
  const pdfSignals: PdfSignalTag[] = [];
  const avgVol10 = avg(bars.slice(-10).map((b) => b.v));
  const avgVol5 = avg(bars.slice(-5).map((b) => b.v));

  // 1. 下跌趋势首次高量 = 诱多（PDF P52 第20条）
  const recentHighVol = bars.slice(-2).some((b) => avgVol10 > 0 && b.v >= avgVol10 * 1.55);
  if (!aboveMa20 && recentHighVol) {
    pdfSignals.push({
      type: 'danger',
      label: '下跌趋势放量·防诱多',
      detail: '处于 MA20 下方空头趋势且近 2 日突发高量（≥10日均量 1.55 倍），符合 PDF「下跌趋势首次高量=诱多」警示，切忌抄底！',
    });
  }

  // 2. 高量收长上影线 = 抛压风险（PDF P52 第14条）
  const upperShadowRisk = bars.slice(-3).some((b) => {
    const body = Math.max(Math.abs(b.c - b.o), b.c * 0.005);
    const upper = b.h - Math.max(b.o, b.c);
    return avgVol10 > 0 && b.v >= avgVol10 * 1.3 && upper >= body * 1.4 && upper / b.c >= 0.025;
  });
  if (upperShadowRisk) {
    pdfSignals.push({
      type: 'danger',
      label: '高量长上影·遇阻风险',
      detail: '近 3 日放量收出明显长上影线，上方抛压沉重，符合 PDF「高量3天内收上影线=风险」规则。',
    });
  }

  // 3. 缩量弱反弹 = 观望（PDF P52 第19条）
  if (!aboveMa20 && lastBar.c > lastBar.o && avgVol5 > 0 && lastBar.v < avgVol5 * 0.85) {
    pdfSignals.push({
      type: 'warn',
      label: '空头缩量反弹·只观不追',
      detail: '处于均线下方收阳但量能萎缩，属弱反抽信号，符合 PDF「缩量反弹=观」铁律。',
    });
  }

  // 4. 连红≥4天后见真阴线 -> 止盈保护提醒（PDF P52 第1条）
  if (bars.length >= 6) {
    const prev4 = bars.slice(-5, -1);
    const allRed = prev4.every((b) => b.c >= b.o);
    if (allRed && lastBar.c < lastBar.o && lastBar.c < bars[bars.length - 2].c) {
      pdfSignals.push({
        type: 'warn',
        label: '连涨后首阴·守保护线',
        detail: '前期连续 4 日收阳后今日见真阴线，按 PDF「连红见绿卖≥4天」与止盈保护线策略，严守保护线防利润大幅回吐。',
      });
    }
  }

  // 5. 多头缩量回踩 MA20 / MA5（PDF 均线共振低吸思路）
  if (aboveMa20 && ma5 >= ma20 && refPrice <= ma20 * 1.045 && avgVol10 > 0 && lastBar.v <= avgVol10 * 0.95) {
    pdfSignals.push({
      type: 'opportunity',
      label: '多头缩量回踩生命线',
      detail: `MA5(${ma5.toFixed(2)}) 位于 MA20(${ma20.toFixed(2)}) 上方，当前缩量贴近 20 日生命线，可观察企稳低吸（破 MA20 严格止损）。`,
    });
  }

  // 6. 自然涨停后缩量回调 3~5 日不破首板低点（PDF 注册制涨停回调低吸）
  if (bars.length >= 7) {
    for (let i = bars.length - 6; i <= bars.length - 3; i++) {
      if (i <= 0) continue;
      const pct = (bars[i].c - bars[i - 1].c) / bars[i - 1].c;
      const isNaturalZt = pct >= 0.095 && bars[i].l < bars[i].h;
      if (isNaturalZt) {
        const after = bars.slice(i + 1);
        const neverBrokeLow = after.every((b) => b.c >= bars[i].l * 0.99);
        const shrunkVol = avg(after.map((b) => b.v)) < bars[i].v * 0.85;
        if (neverBrokeLow && shrunkVol) {
          pdfSignals.push({
            type: 'opportunity',
            label: '首板缩量回调不破底',
            detail: `近 ${after.length} 日自然涨停后缩量回调未跌破涨停低点 ${bars[i].l.toFixed(2)}（防守线），符合 PDF 注册制回调低吸观察形态。`,
          });
          break;
        }
      }
    }
  }

  const result: StockTrendLine = {
    code: clean,
    ma5,
    ma20,
    low20: Number(Math.min(...lows).toFixed(3)),
    high20: Number(Math.max(...highs).toFixed(3)),
    lastClose,
    aboveMa20,
    ma20BiasPct: ma20 > 0 ? Number((((refPrice - ma20) / ma20) * 100).toFixed(2)) : 0,
    protectLine,
    pdfSignals,
  };

  trendLineCache.set(clean, result);
  return result;
}

/**
 * 批量拉取多只持仓股的 MA20 趋势生命线
 */
export async function fetchBatchTrendLines(
  items: Array<{ code: string; livePrice?: number }>
): Promise<Record<string, StockTrendLine>> {
  const map: Record<string, StockTrendLine> = {};
  const settled = await Promise.allSettled(
    items.map(async (it) => {
      const line = await fetchSingleStockTrendLine(it.code, it.livePrice);
      if (line) map[it.code] = line;
    })
  );
  void settled;
  return map;
}

/**
 * 错题本本地读写工具
 */
export function loadMistakes(): MistakeRecord[] {
  try {
    const raw = localStorage.getItem(MISTAKES_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveMistakes(list: MistakeRecord[]): void {
  try {
    localStorage.setItem(MISTAKES_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // 忽略配额限制
  }
}
