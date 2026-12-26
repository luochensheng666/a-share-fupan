import { useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  ExternalLink,
  Flame,
  Loader2,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Smartphone,
  Sparkles,
  Tag,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import type { LiveNewsItem, NewsAiInterpretation, NewsAlertSettings } from '../types/news';
import type { HoldingItem, LocalLlmConfig } from '../types/portfolio';
import { eastmoneyStockUrl } from '../utils/format';
import { interpretNewsWithAi } from '../utils/newsService';
import { DEFAULT_LLM_CONFIG, LLM_CONFIG_STORAGE_KEY } from '../utils/portfolioService';

interface LiveNewsPanelProps {
  news: LiveNewsItem[];
  loading: boolean;
  lastUpdated: string;
  error: string;
  holdings: HoldingItem[];
  settings: NewsAlertSettings;
  onUpdateSettings: (next: NewsAlertSettings) => void;
  onRefresh: () => void;
  onOpenPortfolio: () => void;
}

type FilterMode = 'all' | 'bullish' | 'bearish' | 'important' | 'holding' | 'watch';

export function LiveNewsPanel({
  news,
  loading,
  lastUpdated,
  error,
  holdings,
  settings,
  onUpdateSettings,
  onRefresh,
  onOpenPortfolio,
}: LiveNewsPanelProps) {
  const [filter, setFilter] = useState<FilterMode>('all');
  const [keyword, setKeyword] = useState('');
  const [newWatchWord, setNewWatchWord] = useState('');
  const [aiMap, setAiMap] = useState<Record<string, NewsAiInterpretation>>({});
  const [aiLoadingId, setAiLoadingId] = useState<string>('');
  const [aiErrMap, setAiErrMap] = useState<Record<string, string>>({});

  const holdingCodes = useMemo(() => new Set(holdings.map((h) => h.code)), [holdings]);
  const holdingNames = useMemo(() => holdings.map((h) => h.name).filter(Boolean), [holdings]);

  const isHoldingHit = (item: LiveNewsItem) =>
    item.relatedCodes.some((c) => holdingCodes.has(c)) ||
    holdingNames.some((name) => name.length >= 2 && (item.title.includes(name) || item.summary.includes(name)));

  const matchedWatchWords = (item: LiveNewsItem) =>
    settings.watchKeywords.filter((w) => w && (item.title.includes(w) || item.summary.includes(w)));

  // 实时消息面多空统计
  const stats = useMemo(() => {
    let bullish = 0;
    let bearish = 0;
    let important = 0;
    let holdingHit = 0;
    let watchHit = 0;

    for (const item of news) {
      if (item.sentiment === 'bullish') bullish++;
      if (item.sentiment === 'bearish') bearish++;
      if (item.isImportant) important++;
      if (isHoldingHit(item)) holdingHit++;
      if (matchedWatchWords(item).length > 0) watchHit++;
    }
    const polarTotal = bullish + bearish;
    const bullPct = polarTotal > 0 ? Math.round((bullish / polarTotal) * 100) : 50;
    return { total: news.length, bullish, bearish, important, holdingHit, watchHit, bullPct };
  }, [news, holdingCodes, holdingNames, settings.watchKeywords]);

  const filteredNews = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return news.filter((item) => {
      if (filter === 'bullish' && item.sentiment !== 'bullish') return false;
      if (filter === 'bearish' && item.sentiment !== 'bearish') return false;
      if (filter === 'important' && !item.isImportant) return false;
      if (filter === 'holding' && !isHoldingHit(item)) return false;
      if (filter === 'watch' && matchedWatchWords(item).length === 0) return false;
      if (q) {
        const hay = `${item.title} ${item.summary} ${item.impactSectors.join(' ')} ${item.relatedCodes.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [news, filter, keyword, holdingCodes, holdingNames, settings.watchKeywords]);

  const addWatchWord = () => {
    const w = newWatchWord.trim();
    if (!w || settings.watchKeywords.includes(w)) return;
    onUpdateSettings({ ...settings, watchKeywords: [...settings.watchKeywords, w] });
    setNewWatchWord('');
  };

  const removeWatchWord = (w: string) => {
    onUpdateSettings({ ...settings, watchKeywords: settings.watchKeywords.filter((k) => k !== w) });
  };

  const toggleBrowserNotify = async () => {
    if (settings.browserNotifyEnabled) {
      onUpdateSettings({ ...settings, browserNotifyEnabled: false });
      return;
    }
    if (typeof Notification === 'undefined') {
      window.alert('当前浏览器不支持桌面通知功能');
      return;
    }
    const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (perm === 'granted') {
      onUpdateSettings({ ...settings, browserNotifyEnabled: true });
    } else {
      window.alert('浏览器通知权限被拒绝，请在地址栏左侧允许通知后重试。');
    }
  };

  const handleAiInterpret = async (item: LiveNewsItem) => {
    setAiLoadingId(item.id);
    setAiErrMap((prev) => ({ ...prev, [item.id]: '' }));
    try {
      let cfg: LocalLlmConfig = DEFAULT_LLM_CONFIG;
      const raw = localStorage.getItem(LLM_CONFIG_STORAGE_KEY);
      if (raw) cfg = { ...DEFAULT_LLM_CONFIG, ...JSON.parse(raw) };
      const res = await interpretNewsWithAi(item, cfg);
      setAiMap((prev) => ({ ...prev, [item.id]: res }));
    } catch (err) {
      setAiErrMap((prev) => ({
        ...prev,
        [item.id]: err instanceof Error ? err.message : 'AI 解读失败',
      }));
    } finally {
      setAiLoadingId('');
    }
  };

  return (
    <div className="space-y-4">
      {/* 顶部实时雷达状态栏与多空情绪条 */}
      <div className="terminal-card rounded-xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2.5">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-rose-500/35 bg-rose-500/15 text-rose-400">
              <Radio className="h-5 w-5 animate-pulse" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="text-sm font-bold text-slate-100">7×24 实时财经电报 · 利好/利空雷达</h2>
                <span className="rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                  东方财富 + 华尔街见闻直连
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-400">
                实时自动打标重大利好/利空、识别关联行业并监控持仓异动
                {lastUpdated ? ` · 最近同步 ${lastUpdated}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              aria-label="自动刷新频率"
              value={settings.autoRefreshSec}
              onChange={(e) => onUpdateSettings({ ...settings, autoRefreshSec: Number(e.target.value) })}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              <option value={15}>每 15 秒刷新</option>
              <option value={30}>每 30 秒刷新</option>
              <option value={60}>每 60 秒刷新</option>
              <option value={0}>暂停自动刷新</option>
            </select>

            <button
              type="button"
              onClick={toggleBrowserNotify}
              className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 font-medium transition ${
                settings.browserNotifyEnabled
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
              }`}
            >
              {settings.browserNotifyEnabled ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
              {settings.browserNotifyEnabled ? '桌面弹窗已开' : '开网页弹窗提醒'}
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={onRefresh}
              className="inline-flex items-center gap-1 rounded-lg bg-sky-500 px-3 py-1.5 font-medium text-slate-950 hover:bg-sky-400 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              立即刷新
            </button>
          </div>
        </div>

        {/* 实时消息面多空统计 */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
          <div className="rounded-lg border border-slate-800 bg-slate-900/65 px-3 py-2">
            <div className="text-[11px] text-slate-400">最新收录电报</div>
            <div className="mt-0.5 text-lg font-bold text-slate-100 tabular-nums">{stats.total} 条</div>
          </div>
          <div className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-2">
            <div className="flex items-center gap-1 text-[11px] text-rose-300">
              <TrendingUp className="h-3.5 w-3.5" />
              利好催化
            </div>
            <div className="mt-0.5 text-lg font-bold text-[#ff4d5a] tabular-nums">{stats.bullish} 条</div>
          </div>
          <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2">
            <div className="flex items-center gap-1 text-[11px] text-emerald-300">
              <TrendingDown className="h-3.5 w-3.5" />
              利空预警
            </div>
            <div className="mt-0.5 text-lg font-bold text-[#16c784] tabular-nums">{stats.bearish} 条</div>
          </div>
          <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2">
            <div className="text-[11px] text-amber-300">命中我的持仓</div>
            <div className="mt-0.5 text-lg font-bold text-amber-200 tabular-nums">{stats.holdingHit} 条</div>
          </div>
          <div className="col-span-2 flex flex-col justify-center rounded-lg border border-slate-800 bg-slate-900/65 px-3 py-2 sm:col-span-1">
            <div className="flex justify-between text-[10px] tabular-nums">
              <span className="text-[#ff4d5a]">利好 {stats.bullPct}%</span>
              <span className="text-[#16c784]">利空 {100 - stats.bullPct}%</span>
            </div>
            <div className="mt-1.5 flex h-2 w-full overflow-hidden rounded-full bg-slate-800">
              <div style={{ width: `${stats.bullPct}%` }} className="bg-[#ff4d5a]" />
              <div style={{ width: `${100 - stats.bullPct}%` }} className="bg-[#16c784]" />
            </div>
            <div className="mt-1 text-[10px] text-slate-500">当前消息面多空温度</div>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
          快讯拉取提示：{error}
        </div>
      )}

      {/* 主体两栏：左侧 8 列快讯流 + 右侧 4 列监控词 & 手机端离屏推送配置 */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 左侧实时电报流 */}
        <div className="terminal-card rounded-xl p-4 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-800 pb-3">
            <div className="flex flex-wrap gap-1.5 text-xs">
              {(
                [
                  ['all', `全部 (${stats.total})`],
                  ['bullish', `利好 (${stats.bullish})`],
                  ['bearish', `利空 (${stats.bearish})`],
                  ['important', `重磅 (${stats.important})`],
                  ['holding', `持仓相关 (${stats.holdingHit})`],
                  ['watch', `自选词 (${stats.watchHit})`],
                ] as Array<[FilterMode, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`rounded-lg border px-2.5 py-1 font-medium transition ${
                    filter === key
                      ? key === 'bullish'
                        ? 'border-[#ff4d5a]/50 bg-[#ff4d5a]/20 text-[#ff6b76]'
                        : key === 'bearish'
                          ? 'border-[#16c784]/50 bg-[#16c784]/20 text-[#22d393]'
                          : 'border-sky-500/50 bg-sky-500/20 text-sky-200'
                      : 'border-slate-800 bg-slate-900/80 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜关键词 / 板块 / 代码"
                className="w-48 rounded-lg border border-slate-700/80 bg-slate-950 py-1 pl-8 pr-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-3 space-y-2.5">
            {loading && news.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-xs text-slate-400">
                <Loader2 className="h-6 w-6 animate-spin text-sky-400" />
                <span className="mt-2">正在接入 7×24 财经实时电报...</span>
              </div>
            ) : filteredNews.length === 0 ? (
              <div className="py-16 text-center text-xs text-slate-500">当前筛选条件下暂无快讯</div>
            ) : (
              filteredNews.map((item) => {
                const hitHolding = isHoldingHit(item);
                const hitWatch = matchedWatchWords(item);
                const aiInfo = aiMap[item.id];
                const aiErr = aiErrMap[item.id];

                return (
                  <article
                    key={item.id}
                    className={`rounded-xl border p-3.5 transition ${
                      hitHolding
                        ? 'border-amber-500/50 bg-amber-500/5'
                        : item.sentiment === 'bullish'
                          ? 'border-rose-500/25 bg-[#12131c]'
                          : item.sentiment === 'bearish'
                            ? 'border-emerald-500/25 bg-[#0e1718]'
                            : 'border-slate-800/80 bg-slate-900/45'
                    }`}
                  >
                    {/* 第一行：时间 + 来源 + 情绪徽章 + AI解读按钮 */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="font-mono font-semibold text-slate-400 tabular-nums">
                          {item.showTime.slice(5, 19)}
                        </span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                          {item.source}
                        </span>

                        {item.sentiment === 'bullish' && (
                          <span className="inline-flex items-center gap-0.5 rounded border border-[#ff4d5a]/40 bg-[#ff4d5a]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#ff5c68]">
                            <TrendingUp className="h-3 w-3" />
                            利好
                          </span>
                        )}
                        {item.sentiment === 'bearish' && (
                          <span className="inline-flex items-center gap-0.5 rounded border border-[#16c784]/40 bg-[#16c784]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#22d393]">
                            <TrendingDown className="h-3 w-3" />
                            利空
                          </span>
                        )}
                        {item.isImportant && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-rose-500/25 px-1.5 py-0.5 text-[10px] font-bold text-rose-200">
                            <Flame className="h-3 w-3" />
                            重磅
                          </span>
                        )}
                        {hitHolding && (
                          <span className="rounded bg-amber-500/25 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                            命中持仓
                          </span>
                        )}
                        {hitWatch.map((w) => (
                          <span key={w} className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
                            #{w}
                          </span>
                        ))}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={aiLoadingId === item.id}
                          onClick={() => handleAiInterpret(item)}
                          className="inline-flex items-center gap-1 rounded-md border border-violet-500/35 bg-violet-500/10 px-2 py-0.5 text-[10px] font-medium text-violet-300 transition hover:bg-violet-500/20 disabled:opacity-50"
                        >
                          {aiLoadingId === item.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Sparkles className="h-3 w-3" />
                          )}
                          AI 解读
                        </button>
                        {item.url && (
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-slate-500 hover:text-slate-200"
                            title="查看原文"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                    </div>

                    {/* 标题与正文 */}
                    <h3 className={`mt-2 text-xs font-semibold leading-snug sm:text-sm ${item.isImportant ? 'text-rose-200' : 'text-slate-100'}`}>
                      {item.title}
                    </h3>
                    {item.summary && item.summary !== item.title && (
                      <p className="mt-1 text-xs leading-relaxed text-slate-300/90">{item.summary}</p>
                    )}

                    {/* 标签行：触发词 + 影响板块 + 关联个股 */}
                    {(item.hitKeywords.length > 0 || item.impactSectors.length > 0 || item.relatedCodes.length > 0) && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                        {item.hitKeywords.map((kw) => (
                          <span key={kw} className="rounded border border-slate-700/80 bg-slate-800/80 px-1.5 py-0.5 text-slate-300">
                            特征：{kw}
                          </span>
                        ))}
                        {item.impactSectors.map((sec) => (
                          <span key={sec} className="rounded border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 text-sky-300">
                            板块：{sec}
                          </span>
                        ))}
                        {item.relatedCodes.map((code) => (
                          <a
                            key={code}
                            href={eastmoneyStockUrl(code)}
                            target="_blank"
                            rel="noreferrer"
                            className={`rounded border px-1.5 py-0.5 font-mono transition ${
                              holdingCodes.has(code)
                                ? 'border-amber-400/50 bg-amber-500/20 font-bold text-amber-200'
                                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-rose-400 hover:text-rose-300'
                            }`}
                          >
                            {holdingCodes.has(code) ? '★ ' : ''}
                            {code}
                          </a>
                        ))}
                      </div>
                    )}

                    {/* AI 单条深度解读卡片 */}
                    {aiErr && (
                      <div className="mt-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-[11px] text-rose-200">
                        {aiErr}
                      </div>
                    )}
                    {aiInfo && (
                      <div className="mt-2.5 rounded-lg border border-violet-500/30 bg-violet-500/10 p-3 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-violet-200">AI 研判：{aiInfo.verdict}</span>
                          {aiInfo.impactSectors.map((s) => (
                            <span key={s} className="rounded bg-violet-500/20 px-1.5 py-0.5 text-[10px] text-violet-200">
                              {s}
                            </span>
                          ))}
                        </div>
                        <p className="mt-1.5 leading-relaxed text-slate-200">{aiInfo.analysis}</p>
                        <p className="mt-1 text-[11px] text-amber-200/90">应对要点：{aiInfo.tradingTip}</p>
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>
        </div>

        {/* 右侧 4 列：自选监控词 + 手机端离屏推送接入指南 */}
        <div className="space-y-4 lg:col-span-4">
          {/* 1. 自定义关键词监控雷达 */}
          <div className="terminal-card rounded-xl p-4">
            <div className="flex items-center gap-2">
              <Tag className="h-4 w-4 text-sky-400" />
              <h3 className="text-sm font-semibold text-slate-100">自选主线 / 关键词雷达</h3>
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              添加你重点盯防的题材或个股名称，快讯命中即自动标亮并可独立筛选
            </p>

            <div className="mt-3 flex gap-1.5">
              <input
                type="text"
                value={newWatchWord}
                onChange={(e) => setNewWatchWord(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addWatchWord()}
                placeholder="如：固态电池、算力、降息"
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={addWatchWord}
                className="inline-flex items-center gap-1 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-medium text-slate-950 hover:bg-sky-400"
              >
                <Plus className="h-3.5 w-3.5" />
                添加
              </button>
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {settings.watchKeywords.map((w) => (
                <span
                  key={w}
                  className="inline-flex items-center gap-1 rounded-full border border-sky-500/35 bg-sky-500/15 px-2.5 py-0.5 text-[11px] text-sky-200"
                >
                  #{w}
                  <button type="button" onClick={() => removeWatchWord(w)} className="hover:text-rose-300">
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
              {settings.watchKeywords.length === 0 && (
                <span className="text-[11px] text-slate-500">暂无监控词</span>
              )}
            </div>

            {/* 持仓监控状态 */}
            <div className="mt-4 flex items-center justify-between border-t border-slate-800 pt-3 text-xs">
              <span className="text-slate-400">
                当前联动监控持仓：<b className="text-amber-300">{holdings.length}</b> 只
              </span>
              <button type="button" onClick={onOpenPortfolio} className="text-sky-400 hover:text-sky-300">
                管理持仓 →
              </button>
            </div>
          </div>

          {/* 2. 手机端离屏推送配置指南（GitHub Actions 全自动推送） */}
          <div className="terminal-card rounded-xl p-4">
            <div className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-emerald-400" />
              <h3 className="text-sm font-semibold text-slate-100">手机端离屏推送（关网页也能收）</h3>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
              项目已内置 <code className="text-sky-300">.github/workflows/news-push.yml</code> 定时推送流水线：
              每个交易日盘前、盘中、盘后及晚间自动筛选重磅<b>利好 / 利空</b>并自动去重推送到你的手机。
            </p>

            <div className="mt-3 space-y-2 text-[11px]">
              <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-2.5">
                <div className="font-semibold text-slate-200">在 GitHub Secrets 中任填以下 1 个或多个即可启用：</div>
                <ul className="mt-1.5 space-y-1.5 font-mono text-[10px] text-slate-300">
                  <li>
                    <span className="text-emerald-300">SERVERCHAN_KEY</span> — 微信「Server酱」SendKey（直推微信）
                  </li>
                  <li>
                    <span className="text-sky-300">WECOM_WEBHOOK</span> — 企业微信群机器人 Webhook
                  </li>
                  <li>
                    <span className="text-violet-300">FEISHU_WEBHOOK</span> — 飞书自定义群机器人 Webhook
                  </li>
                  <li>
                    <span className="text-amber-300">DINGTALK_WEBHOOK</span> — 钉钉群机器人 Webhook
                  </li>
                  <li>
                    <span className="text-rose-300">BARK_URL</span> — iOS Bark 推送链接（如 https://api.day.app/你的Key）
                  </li>
                </ul>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-900/40 p-2.5 text-[11px] text-slate-400">
                可选补充 Secret：<code className="text-slate-200">WATCH_KEYWORDS</code>（如 <code className="text-slate-200">算力,机器人,降息,600519</code>），命中任意关键词的消息无论利好利空都会强制立即推送到手机！
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
