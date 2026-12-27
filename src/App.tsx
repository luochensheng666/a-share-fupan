import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { AiAndNotesPanel } from './components/AiAndNotesPanel';
import { BreakingNewsTicker } from './components/BreakingNewsTicker';
import { DisciplineCoach } from './components/DisciplineCoach';
import { HeaderBar, type ActivePage } from './components/HeaderBar';
import { LimitUpLadder } from './components/LimitUpLadder';
import { LiveNewsPanel } from './components/LiveNewsPanel';
import { MarketOverview } from './components/MarketOverview';
import { PortfolioCenter } from './components/PortfolioCenter';
import { PwaInstallBanner } from './components/PwaInstallBanner';
import { SectorFlow } from './components/SectorFlow';
import { SentimentPanel } from './components/SentimentPanel';
import type { DailyReviewData, ReviewIndexFile } from './types/market';
import type { LiveNewsItem, NewsAlertSettings } from './types/news';
import type { HoldingItem } from './types/portfolio';
import { computePositionTrafficLight } from './utils/disciplineService';
import { formatAmount, formatPct } from './utils/format';
import {
  fetchAllLiveNews,
  NEWS_SETTINGS_STORAGE_KEY,
  playAlertBeep,
} from './utils/newsService';
import { PORTFOLIO_CASH_KEY, PORTFOLIO_STORAGE_KEY } from './utils/portfolioService';

const NOTE_STORAGE_PREFIX = 'a-share-fupan-note:';
const INDEX_CACHE_KEY = 'a-share-fupan:cache:index:v1';
const DAY_CACHE_PREFIX = 'a-share-fupan:cache:day:v1:';

/**
 * 带自动指数退避重试的 JSON 拉取器（防止 GitHub Pages 偶发连接抖动触发 Failed to fetch）
 */
async function fetchJsonWithRetry<T>(relativePath: string, retries = 3): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < retries; i++) {
    try {
      const resp = await fetch(relativePath, { cache: 'no-cache' });
      if (!resp.ok) {
        throw new Error(`数据加载失败 (HTTP ${resp.status})`);
      }
      return (await resp.json()) as T;
    } catch (err) {
      lastErr = err;
      if (i < retries - 1) {
        await new Promise((r) => window.setTimeout(r, 450 * (i + 1)));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('网络连接波动，请点击重试');
}

const DEFAULT_NEWS_SETTINGS: NewsAlertSettings = {
  autoRefreshSec: 30,
  watchKeywords: ['算力', '机器人', '芯片', '降息'],
  browserNotifyEnabled: false,
  notifyOnlyHigh: true,
};

export default function App() {
  const [activePage, setActivePage] = useState<ActivePage>('market');
  const [indexData, setIndexData] = useState<ReviewIndexFile | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [dayData, setDayData] = useState<DailyReviewData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [note, setNote] = useState<string>('');

  // 本机隐私持仓
  const [holdings, setHoldings] = useState<HoldingItem[]>(() => {
    try {
      const raw = localStorage.getItem(PORTFOLIO_STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  // 7x24 实时快讯状态与配置
  const [newsList, setNewsList] = useState<LiveNewsItem[]>([]);
  const [newsLoading, setNewsLoading] = useState<boolean>(false);
  const [newsLastUpdated, setNewsLastUpdated] = useState<string>('');
  const [newsError, setNewsError] = useState<string>('');
  const [newsSettings, setNewsSettings] = useState<NewsAlertSettings>(() => {
    try {
      const raw = localStorage.getItem(NEWS_SETTINGS_STORAGE_KEY);
      return raw ? { ...DEFAULT_NEWS_SETTINGS, ...JSON.parse(raw) } : DEFAULT_NEWS_SETTINGS;
    } catch {
      return DEFAULT_NEWS_SETTINGS;
    }
  });

  const seenNewsIdsRef = useRef<Set<string>>(new Set());
  const firstNewsLoadRef = useRef<boolean>(true);

  const handleHoldingsChange = (next: HoldingItem[]) => {
    setHoldings(next);
    localStorage.setItem(PORTFOLIO_STORAGE_KEY, JSON.stringify(next));
  };

  const handleUpdateNewsSettings = (next: NewsAlertSettings) => {
    setNewsSettings(next);
    localStorage.setItem(NEWS_SETTINGS_STORAGE_KEY, JSON.stringify(next));
  };

  // 拉取 7x24 实时快讯，并在开启浏览器桌面提醒时对新到的利好/利空/持仓消息弹窗提示
  const refreshLiveNews = useCallback(async () => {
    setNewsLoading(true);
    setNewsError('');
    try {
      const list = await fetchAllLiveNews();
      setNewsList(list);
      setNewsLastUpdated(new Date().toLocaleTimeString('zh-CN', { hour12: false }));

      if (firstNewsLoadRef.current) {
        list.forEach((item) => seenNewsIdsRef.current.add(item.id));
        firstNewsLoadRef.current = false;
      } else {
        const fresh = list.filter((item) => !seenNewsIdsRef.current.has(item.id));
        fresh.forEach((item) => seenNewsIdsRef.current.add(item.id));

        if (fresh.length > 0 && newsSettings.browserNotifyEnabled && 'Notification' in window && Notification.permission === 'granted') {
          const holdingCodes = new Set(holdings.map((h) => h.code));
          const highFresh = fresh.filter((item) => {
            const hitHolding = item.relatedCodes.some((c) => holdingCodes.has(c));
            const hitWatch = newsSettings.watchKeywords.some((w) => w && (item.title.includes(w) || item.summary.includes(w)));
            if (!newsSettings.notifyOnlyHigh) return true;
            return item.sentiment !== 'neutral' || item.isImportant || hitHolding || hitWatch;
          });

          if (highFresh.length > 0) {
            const top = highFresh[0];
            const tag = top.sentiment === 'bullish' ? '🔴【利好】' : top.sentiment === 'bearish' ? '🟢【利空】' : '🔥【重磅】';
            playAlertBeep(top.sentiment === 'bearish');
            new Notification(`${tag} ${top.title}`, {
              body: top.summary.slice(0, 90),
              icon: './icon.svg',
            });
          }
        }
      }
    } catch (err) {
      setNewsError(err instanceof Error ? err.message : '拉取实时快讯失败');
    } finally {
      setNewsLoading(false);
    }
  }, [holdings, newsSettings.browserNotifyEnabled, newsSettings.notifyOnlyHigh, newsSettings.watchKeywords]);

  useEffect(() => {
    refreshLiveNews();
  }, [refreshLiveNews]);

  useEffect(() => {
    if (newsSettings.autoRefreshSec <= 0) return;
    const timer = window.setInterval(() => {
      refreshLiveNews();
    }, newsSettings.autoRefreshSec * 1000);
    return () => window.clearInterval(timer);
  }, [newsSettings.autoRefreshSec, refreshLiveNews]);

  const newsPolarCount = useMemo(
    () => newsList.filter((i) => i.sentiment !== 'neutral' || i.isImportant).length,
    [newsList]
  );

  // 今日大盘水温 -> 新手仓位红绿灯
  const trafficLight = useMemo(
    () => computePositionTrafficLight(dayData, indexData?.trends || []),
    [dayData, indexData?.trends]
  );

  // 基于本地持仓成本 + 可用现金估算总资产与仓位（供「防亏护栏」定仓计算器自动带入）
  const portfolioEstimate = useMemo(() => {
    const costSum = holdings.reduce((s, h) => s + h.shares * h.costPrice, 0);
    const cash = Math.max(0, Number(localStorage.getItem(PORTFOLIO_CASH_KEY)) || 0);
    const total = costSum + cash;
    const ratio = total > 0 ? (costSum / total) * 100 : 0;
    return { total, ratio };
  }, [holdings, activePage]);

  // 1. 加载历史索引 index.json（带自动重试与本地缓存秒开兜底）
  const loadIndex = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const json = await fetchJsonWithRetry<ReviewIndexFile>('./data/index.json');
      setIndexData(json);
      try {
        localStorage.setItem(INDEX_CACHE_KEY, JSON.stringify(json));
      } catch {
        // 忽略配额限制
      }
      if (json.latestDate) {
        setSelectedDate((prev) => prev || json.latestDate);
      }
    } catch (err) {
      // 网络波动时降级使用最近一次成功加载的本地索引缓存
      const cachedRaw = localStorage.getItem(INDEX_CACHE_KEY);
      if (cachedRaw) {
        try {
          const cached: ReviewIndexFile = JSON.parse(cachedRaw);
          setIndexData(cached);
          if (cached.latestDate) setSelectedDate((prev) => prev || cached.latestDate);
          setError('网络暂有波动，当前展示本地缓存数据（可点击重试同步最新）');
          return;
        } catch {
          // 缓存损坏则走正常报错
        }
      }
      setError(err instanceof Error ? err.message : '加载复盘索引失败，请检查网络后重试');
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadIndex();
  }, [loadIndex]);

  // 2. 加载所选交易日快照 + 本地复盘笔记（带自动重试与本地缓存兜底）
  useEffect(() => {
    if (!selectedDate) return;
    let cancelled = false;
    setLoading(true);
    setError('');

    const savedNote = localStorage.getItem(`${NOTE_STORAGE_PREFIX}${selectedDate}`) || '';
    setNote(savedNote);

    fetchJsonWithRetry<DailyReviewData>(`./data/${selectedDate}.json`)
      .then((json) => {
        if (!cancelled) {
          setDayData(json);
          setLoading(false);
          try {
            localStorage.setItem(`${DAY_CACHE_PREFIX}${selectedDate}`, JSON.stringify(json));
          } catch {
            // 忽略
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          const cachedDay = localStorage.getItem(`${DAY_CACHE_PREFIX}${selectedDate}`);
          if (cachedDay) {
            try {
              setDayData(JSON.parse(cachedDay));
              setError(`网络暂有波动，当前展示 ${selectedDate} 本地缓存（点击重试可刷新）`);
              setLoading(false);
              return;
            } catch {
              // 忽略
            }
          }
          setError(err instanceof Error ? err.message : `未找到 ${selectedDate} 的复盘数据`);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedDate]);

  const handleNoteChange = (val: string) => {
    setNote(val);
    if (selectedDate) {
      localStorage.setItem(`${NOTE_STORAGE_PREFIX}${selectedDate}`, val);
    }
  };

  // 一键导出当日完整 Markdown 复盘文档
  const handleExportMarkdown = () => {
    if (!dayData) return;
    const sh = dayData.indices[0];
    const lines = [
      `# 大A每日复盘（${dayData.date}）`,
      '',
      `> ${dayData.aiReview.headline}`,
      '',
      '## 一、大盘核心指标',
      `- **上证指数**：${sh?.close.toFixed(2)} (${formatPct(sh?.changePct ?? 0)})`,
      `- **沪深两市成交额**：${formatAmount(dayData.breadth.totalAmount)}（较昨日 ${dayData.breadth.amountDelta >= 0 ? '放量' : '缩量'} ${formatAmount(Math.abs(dayData.breadth.amountDelta))}）`,
      ...(dayData.tailThreeMin
        ? [
            `- **尾盘 3 分钟占全天成交比**：${dayData.tailThreeMin.totalRatioPct.toFixed(2)}%（成交 ${formatAmount(dayData.tailThreeMin.totalTailAmount)} · ${dayData.tailThreeMin.direction}）`,
          ]
        : []),
      `- **短线情绪温度**：${dayData.sentiment.score} 分（${dayData.sentiment.stage}）`,
      `- **涨停 / 跌停 / 炸板**：${dayData.sentiment.limitUpCount} / ${dayData.sentiment.limitDownCount}（一字跌停 ${dayData.limitDownPool.filter((s) => s.isOneWord).length} 家） / ${dayData.sentiment.brokenCount}（封板率 ${dayData.sentiment.sealRate}%）`,
      `- **连板高度 / 昨涨停溢价**：${dayData.sentiment.maxContinuous}板 / ${formatPct(dayData.sentiment.prevLimitUpPremium)}`,
      '',
      '## 二、高标连板天梯',
      ...dayData.limitUpPool
        .filter((s) => s.continuous >= 2)
        .sort((a, b) => b.continuous - a.continuous)
        .map((s) => `- **${s.continuous}板** ${s.name} (${s.code}) · ${s.industry} · 首封 ${s.firstSealTime.slice(0, 5)} · 封单 ${formatAmount(s.sealAmount)}`),
      '',
      '## 三、一字跌停核按钮监控',
      ...(dayData.limitDownPool.filter((s) => s.isOneWord).length > 0
        ? dayData.limitDownPool
            .filter((s) => s.isOneWord)
            .map(
              (s) =>
                `- **${s.continuousDown}连跌停** ${s.name} (${s.code}) · 封单 ${formatAmount(s.sealAmount)} · 原因：**${s.reasonTag || '一字跌停'}**（${s.reasonDetail || ''}）`
            )
        : ['- 当日无一字跌停个股']),
      '',
      '## 四、AI 复盘结论',
      `- **大盘与量能**：${dayData.aiReview.marketSummary}`,
      `- **情绪与梯队**：${dayData.aiReview.sentimentAnalysis}`,
      `- **主线与资金**：${dayData.aiReview.themeAnalysis}`,
      `- **明日推演**：${dayData.aiReview.tomorrowOutlook}`,
      '',
      '## 四、个人复盘笔记',
      note || '_（暂未填写个人笔记）_',
      '',
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `大A复盘-${dayData.date}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen pb-20 md:pb-12">
      <HeaderBar
        activePage={activePage}
        onChangePage={setActivePage}
        holdingCount={holdings.length}
        newsPolarCount={newsPolarCount}
        trafficLight={trafficLight}
        availableDates={indexData?.availableDates || []}
        selectedDate={selectedDate}
        onSelectDate={setSelectedDate}
        data={dayData}
        onExportMarkdown={handleExportMarkdown}
      />

      <main className="mx-auto max-w-[1440px] space-y-4 px-3.5 pt-4 sm:space-y-5 sm:px-6 sm:pt-5">
        <PwaInstallBanner />

        {activePage === 'portfolio' && (
          <PortfolioCenter
            dayData={dayData}
            trafficLight={trafficLight}
            holdings={holdings}
            onHoldingsChange={handleHoldingsChange}
            onOpenDiscipline={() => setActivePage('discipline')}
          />
        )}

        {activePage === 'discipline' && (
          <DisciplineCoach
            trafficLight={trafficLight}
            estimatedTotalAssets={portfolioEstimate.total}
            currentPositionRatioPct={portfolioEstimate.ratio}
            todayDate={dayData?.date || new Date().toISOString().slice(0, 10)}
          />
        )}

        {activePage === 'news' && (
          <LiveNewsPanel
            news={newsList}
            loading={newsLoading}
            lastUpdated={newsLastUpdated}
            error={newsError}
            holdings={holdings}
            settings={newsSettings}
            onUpdateSettings={handleUpdateNewsSettings}
            onRefresh={refreshLiveNews}
            onOpenPortfolio={() => setActivePage('portfolio')}
          />
        )}

        {activePage === 'market' && (
          <>
            {/* 大盘复盘顶部：最新重磅利好/利空快讯滚动条 */}
            <BreakingNewsTicker
              news={newsList}
              holdings={holdings}
              onOpenNewsPage={() => setActivePage('news')}
            />

            {loading && !dayData && (
              <div className="flex flex-col items-center justify-center py-28 text-slate-400">
                <Loader2 className="h-7 w-7 animate-spin text-rose-400" />
                <p className="mt-3 text-xs">正在加载大A收盘复盘终端数据...</p>
              </div>
            )}

            {error && (
              <div className="terminal-card flex flex-wrap items-center justify-between gap-3 rounded-xl border-rose-500/40 p-4 text-sm text-rose-300">
                <span>{error}</span>
                <button
                  type="button"
                  onClick={loadIndex}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1 text-xs hover:bg-rose-500/20"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  重试加载
                </button>
              </div>
            )}

            {dayData && (
              <>
                <MarketOverview
                  data={dayData}
                  trends={indexData?.trends || []}
                  trafficLight={trafficLight}
                  onOpenDiscipline={() => setActivePage('discipline')}
                />
                <SentimentPanel
                  data={dayData}
                  trends={indexData?.trends || []}
                  onSelectDate={setSelectedDate}
                />
                <LimitUpLadder key={dayData.date} data={dayData} />
                <SectorFlow data={dayData} />
                <AiAndNotesPanel data={dayData} note={note} onNoteChange={handleNoteChange} />
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
