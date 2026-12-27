import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts';
import {
  AlertTriangle,
  Camera,
  Check,
  Copy,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  PieChart,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wallet,
} from 'lucide-react';
import type { PositionTrafficLight, StockTrendLine } from '../types/discipline';
import type { DailyReviewData } from '../types/market';
import type {
  HoldingItem,
  LiveQuote,
  LocalLlmConfig,
  ParsedHoldingCandidate,
  PortfolioDiagnosis,
} from '../types/portfolio';
import { fetchBatchTrendLines } from '../utils/disciplineService';
import { eastmoneyStockUrl, formatPct, pctBgBadge, pctColor } from '../utils/format';
import {
  buildDesensitizedPrompt,
  DEFAULT_LLM_CONFIG,
  enrichHoldings,
  fetchLiveQuotes,
  LLM_CONFIG_STORAGE_KEY,
  PORTFOLIO_CASH_KEY,
  PORTFOLIO_DIAGNOSIS_KEY,
  PORTFOLIO_STORAGE_KEY,
  runLocalAiDiagnosis,
} from '../utils/portfolioService';
import {
  CsvImportModal,
  HoldingEditorModal,
  LlmSettingsModal,
  ScreenshotImportModal,
} from './PortfolioModals';

interface PortfolioCenterProps {
  dayData: DailyReviewData | null;
  trafficLight?: PositionTrafficLight;
  holdings: HoldingItem[];
  onHoldingsChange: (next: HoldingItem[]) => void;
  onOpenDiscipline?: () => void;
}

function formatMoney(val: number, showSign = false): string {
  if (!Number.isFinite(val)) return '--';
  const sign = showSign && val > 0 ? '+' : val < 0 ? '-' : '';
  const abs = Math.abs(val);
  if (abs >= 1e8) return `${sign}¥${(abs / 1e8).toFixed(2)}亿`;
  if (abs >= 1e4) return `${sign}¥${(abs / 1e4).toFixed(2)}万`;
  return `${sign}¥${abs.toFixed(0)}`;
}

function actionBadgeStyle(action: string): string {
  switch (action) {
    case '继续持有':
      return 'bg-sky-500/15 text-sky-300 border-sky-500/35';
    case '逢高减仓':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/35';
    case '重点止损':
      return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
    case '逢低补仓':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35';
    default:
      return 'bg-slate-700/50 text-slate-300 border-slate-600/50';
  }
}

export function PortfolioCenter({
  dayData,
  trafficLight,
  holdings,
  onHoldingsChange,
  onOpenDiscipline,
}: PortfolioCenterProps) {
  const [cash, setCash] = useState<number>(() => {
    const raw = localStorage.getItem(PORTFOLIO_CASH_KEY);
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  });
  const [quotes, setQuotes] = useState<Record<string, LiveQuote>>({});
  const [trendLines, setTrendLines] = useState<Record<string, StockTrendLine>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [quoteTime, setQuoteTime] = useState<string>('');
  const [quoteError, setQuoteError] = useState<string>('');

  const [llmConfig, setLlmConfig] = useState<LocalLlmConfig>(() => {
    try {
      const raw = localStorage.getItem(LLM_CONFIG_STORAGE_KEY);
      return raw ? { ...DEFAULT_LLM_CONFIG, ...JSON.parse(raw) } : DEFAULT_LLM_CONFIG;
    } catch {
      return DEFAULT_LLM_CONFIG;
    }
  });

  const [diagnosis, setDiagnosis] = useState<PortfolioDiagnosis | null>(() => {
    try {
      const raw = localStorage.getItem(PORTFOLIO_DIAGNOSIS_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [diagnosing, setDiagnosing] = useState(false);
  const [diagError, setDiagError] = useState('');
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  // 弹窗状态
  const [editingItem, setEditingItem] = useState<HoldingItem | null | undefined>(undefined);
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [showShotModal, setShowShotModal] = useState(false);
  const [showLlmModal, setShowLlmModal] = useState(false);

  const pieRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);

  const refreshQuotes = useCallback(async (list: HoldingItem[]) => {
    if (list.length === 0) return;
    setRefreshing(true);
    setQuoteError('');
    try {
      const map = await fetchLiveQuotes(list.map((h) => h.code));
      setQuotes(map);
      setQuoteTime(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
      // 同步拉取每只持仓股的真实 MA5 / MA20 生命线
      fetchBatchTrendLines(list.map((h) => ({ code: h.code, livePrice: map[h.code]?.price }))).then((lines) => {
        setTrendLines(lines);
      });
    } catch (err) {
      setQuoteError(err instanceof Error ? err.message : '拉取最新行情失败');
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    refreshQuotes(holdings);
  }, [holdings, refreshQuotes]);

  const enriched = useMemo(() => enrichHoldings(holdings, quotes, dayData), [holdings, quotes, dayData]);

  // 账户核心汇总统计
  const summary = useMemo(() => {
    const totalMarketValue = enriched.reduce((s, h) => s + h.marketValue, 0);
    const totalCost = enriched.reduce((s, h) => s + h.costAmount, 0);
    const totalPnl = totalMarketValue - totalCost;
    const totalPnlPct = totalCost > 0 ? (totalPnl / totalCost) * 100 : 0;
    const dayPnl = enriched.reduce((s, h) => s + h.dayPnl, 0);
    const prevTotalMv = totalMarketValue - dayPnl;
    const dayPnlPct = prevTotalMv > 0 ? (dayPnl / prevTotalMv) * 100 : 0;
    const totalAssets = totalMarketValue + Math.max(0, cash);
    const positionRatio = totalAssets > 0 ? (totalMarketValue / totalAssets) * 100 : 0;

    // 行业分布汇总
    const indMap = new Map<string, { name: string; value: number; weight: number }>();
    for (const h of enriched) {
      const prev = indMap.get(h.industry) || { name: h.industry, value: 0, weight: 0 };
      prev.value += h.marketValue;
      indMap.set(h.industry, prev);
    }
    const industries = Array.from(indMap.values())
      .map((item) => ({
        ...item,
        weight: totalMarketValue > 0 ? Number(((item.value / totalMarketValue) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.weight - a.weight);

      const topIndustry = industries[0];
    const maxSingleHolding = enriched[0];
    const brokenMa20List = enriched.filter((h) => trendLines[h.code] && !trendLines[h.code].aboveMa20);
    const missingStopLossCount = enriched.filter((h) => !h.stopLoss).length;

    const riskAlerts: string[] = [];
    if (trafficLight && positionRatio > trafficLight.maxTotalPosPct + 5) {
      riskAlerts.push(
        `当前总仓位 ${positionRatio.toFixed(1)}%，超出今日「${trafficLight.title}」建议上限（≤${trafficLight.maxTotalPosPct}%）达 +${(positionRatio - trafficLight.maxTotalPosPct).toFixed(1)}%，严禁继续加仓，优先逢反抽降仓！`
      );
    }
    if (maxSingleHolding && maxSingleHolding.weightPct > 25) {
      riskAlerts.push(
        `单票严重超重：${maxSingleHolding.name} 占持仓市值 ${maxSingleHolding.weightPct}%（远超新手 25% 单票红线），极易因单只票回撤拖垮全账户。`
      );
    }
    if (brokenMa20List.length > 0) {
      riskAlerts.push(
        `${brokenMa20List.length} 只持仓跌破 20 日生命线（${brokenMa20List.map((s) => s.name).join('、')}），处于空头弱势区间，切忌逆势摊低成本。`
      );
    }
    if (missingStopLossCount > 0) {
      riskAlerts.push(
        `有 ${missingStopLossCount} 只持仓未设定硬止损位，点击行末编辑图标补上防守价，防止小亏拖成深套。`
      );
    }

    return {
      totalMarketValue,
      totalCost,
      totalPnl,
      totalPnlPct,
      dayPnl,
      dayPnlPct,
      totalAssets,
      positionRatio,
      industries,
      topIndustry,
      riskAlerts,
    };
  }, [enriched, cash, trafficLight, trendLines]);

  // ECharts 1：个股仓位环图
  useEffect(() => {
    if (!pieRef.current || enriched.length === 0) return;
    const chart = echarts.init(pieRef.current);
    chart.setOption({
      tooltip: {
        trigger: 'item',
        backgroundColor: '#0f172a',
        borderColor: '#334155',
        textStyle: { color: '#e2e8f0', fontSize: 12 },
        formatter: '{b}<br/>市值占比：{d}%',
      },
      series: [
        {
          type: 'pie',
          radius: ['46%', '76%'],
          center: ['50%', '50%'],
          itemStyle: { borderRadius: 6, borderColor: '#0c111c', borderWidth: 2 },
          label: { color: '#cbd5e1', fontSize: 11, formatter: '{b} {d}%' },
          data: enriched.map((h) => ({ name: h.name, value: Number(h.marketValue.toFixed(0)) })),
        },
      ],
    });
    const onResize = () => chart.resize();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      chart.dispose();
    };
  }, [enriched]);

  // ECharts 2：行业集中度水平条形图
  useEffect(() => {
    if (!barRef.current || summary.industries.length === 0) return;
    const chart = echarts.init(barRef.current);
    const topInds = summary.industries.slice(0, 7).reverse();
    chart.setOption({
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: '#0f172a',
        borderColor: '#334155',
        textStyle: { color: '#e2e8f0', fontSize: 12 },
        formatter: '{b}：{c}%',
      },
      grid: { left: 78, right: 38, top: 12, bottom: 18 },
      xAxis: {
        type: 'value',
        max: 100,
        axisLabel: { color: '#64748b', fontSize: 10, formatter: '{value}%' },
        splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } },
      },
      yAxis: {
        type: 'category',
        data: topInds.map((i) => i.name),
        axisLine: { lineStyle: { color: '#334155' } },
        axisLabel: { color: '#cbd5e1', fontSize: 11 },
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 16,
          itemStyle: {
            borderRadius: [0, 4, 4, 0],
            color: (p: { value: number }) => (p.value >= 50 ? '#ff4d5a' : p.value >= 30 ? '#f59e0b' : '#38bdf8'),
          },
          label: { show: true, position: 'right', color: '#cbd5e1', fontSize: 11, formatter: '{c}%' },
          data: topInds.map((i) => i.weight),
        },
      ],
    });
    const onResize = () => chart.resize();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      chart.dispose();
    };
  }, [summary.industries]);

  const handleSaveHolding = (payload: Omit<HoldingItem, 'id' | 'updatedAt'>, editId?: string) => {
    const now = new Date().toISOString();
    if (editId) {
      onHoldingsChange(holdings.map((h) => (h.id === editId ? { ...h, ...payload, updatedAt: now } : h)));
    } else {
      const existing = holdings.find((h) => h.code === payload.code);
      if (existing) {
        onHoldingsChange(holdings.map((h) => (h.code === payload.code ? { ...h, ...payload, updatedAt: now } : h)));
      } else {
        onHoldingsChange([...holdings, { ...payload, id: `${payload.code}-${Date.now()}`, updatedAt: now }]);
      }
    }
    setEditingItem(undefined);
  };

  const handleBatchImport = (items: ParsedHoldingCandidate[], mode: 'replace' | 'merge') => {
    const now = new Date().toISOString();
    const mapped: HoldingItem[] = items
      .filter((i) => /^\d{6}$/.test(i.code))
      .map((i, idx) => ({
        id: `${i.code}-${Date.now()}-${idx}`,
        code: i.code,
        name: i.name || i.code,
        shares: i.shares,
        costPrice: i.costPrice,
        updatedAt: now,
      }));

    if (mode === 'replace') {
      onHoldingsChange(mapped);
    } else {
      const map = new Map(holdings.map((h) => [h.code, h]));
      for (const item of mapped) {
        const old = map.get(item.code);
        map.set(item.code, old ? { ...old, ...item, id: old.id } : item);
      }
      onHoldingsChange(Array.from(map.values()));
    }
    setShowCsvModal(false);
    setShowShotModal(false);
  };

  const handleLoadDemo = () => {
    const now = new Date().toISOString();
    onHoldingsChange([
      { id: 'demo-1', code: '002101', name: '广东鸿图', shares: 3000, costPrice: 9.85, stopLoss: 9.3, thesis: '汽车零部件高标连板核心' },
      { id: 'demo-2', code: '600392', name: '盛和资源', shares: 2000, costPrice: 14.6, stopLoss: 13.8, thesis: '稀土主力净流入前排' },
      { id: 'demo-3', code: '600519', name: '贵州茅台', shares: 100, costPrice: 1520.0, targetPrice: 1650.0, thesis: '底仓蓝筹防守' },
    ].map((x) => ({ ...x, updatedAt: now })));
    setCash(50000);
    localStorage.setItem(PORTFOLIO_CASH_KEY, '50000');
  };

  const handleSaveLlmConfig = (cfg: LocalLlmConfig) => {
    setLlmConfig(cfg);
    localStorage.setItem(LLM_CONFIG_STORAGE_KEY, JSON.stringify(cfg));
    setShowLlmModal(false);
  };

  const handleCopyPrompt = async () => {
    const prompt = buildDesensitizedPrompt(enriched, cash, dayData);
    await navigator.clipboard.writeText(prompt);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 2000);
  };

  const handleRunDiagnosis = async () => {
    if (enriched.length === 0) return;
    setDiagnosing(true);
    setDiagError('');
    try {
      const res = await runLocalAiDiagnosis(enriched, cash, dayData, llmConfig);
      setDiagnosis(res);
      localStorage.setItem(PORTFOLIO_DIAGNOSIS_KEY, JSON.stringify(res));
    } catch (err) {
      setDiagError(err instanceof Error ? err.message : 'AI 持仓诊断失败');
    } finally {
      setDiagnosing(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* 隐私声明与操作工具栏 */}
      <div className="terminal-card flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-100">
              纯本机隐私持仓中心（数据 100% 存于你当前浏览器，不入库、不联网泄露）
            </div>
            <div className="text-[11px] text-slate-400">
              支持同花顺 CSV 表格导入、手机持仓截图 AI 识别，并与当日大A情绪与涨跌停数据实时联动
              {quoteTime ? ` · 行情同步于 ${quoteTime}` : ''}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setEditingItem(null)}
            className="inline-flex items-center gap-1 rounded-lg bg-rose-500 px-3 py-1.5 font-medium text-white transition hover:bg-rose-400"
          >
            <Plus className="h-3.5 w-3.5" />
            添加持仓
          </button>
          <button
            type="button"
            onClick={() => setShowCsvModal(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 font-medium text-sky-300 transition hover:bg-sky-500/25"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            同花顺 CSV/粘贴导入
          </button>
          <button
            type="button"
            onClick={() => setShowShotModal(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-violet-500/40 bg-violet-500/15 px-3 py-1.5 font-medium text-violet-300 transition hover:bg-violet-500/25"
          >
            <Camera className="h-3.5 w-3.5" />
            截图 AI 识别
          </button>
          <button
            type="button"
            onClick={() => setShowLlmModal(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-300 transition hover:border-amber-500/50 hover:text-amber-300"
          >
            <KeyRound className="h-3.5 w-3.5" />
            AI 接口设置
          </button>
          {holdings.length > 0 && (
            <button
              type="button"
              disabled={refreshing}
              onClick={() => refreshQuotes(holdings)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-300 hover:border-slate-500"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin text-sky-400' : ''}`} />
              刷新行情
            </button>
          )}
        </div>
      </div>

      {quoteError && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
          行情拉取提示：{quoteError}
        </div>
      )}

      {/* 空态引导 */}
      {holdings.length === 0 ? (
        <div className="terminal-card flex flex-col items-center justify-center rounded-2xl px-6 py-16 text-center">
          <Wallet className="h-10 w-10 text-slate-600" />
          <h3 className="mt-3 text-base font-semibold text-slate-200">还没有录入你的同花顺持仓</h3>
          <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
            你可以直接导入同花顺 PC 端导出的持仓 CSV、上传同花顺手机持仓截图由 AI 自动识别，或手动添加几只股票。所有持仓仅保存在你本机浏览器。
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5 text-xs">
            <button
              type="button"
              onClick={() => setShowCsvModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 font-medium text-slate-950 hover:bg-sky-400"
            >
              <FileSpreadsheet className="h-4 w-4" />
              同花顺 CSV / 粘贴导入
            </button>
            <button
              type="button"
              onClick={() => setShowShotModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-violet-500 px-4 py-2 font-medium text-white hover:bg-violet-400"
            >
              <Camera className="h-4 w-4" />
              手机持仓截图 AI 识别
            </button>
            <button
              type="button"
              onClick={handleLoadDemo}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-slate-300 hover:border-slate-500 hover:text-white"
            >
              填入示例持仓先体验
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* 实战风控红牌预警横幅（超仓 / 单票超25% / 破MA20 / 未设止损） */}
          {summary.riskAlerts.length > 0 && (
            <div className="terminal-card rounded-xl border-rose-500/45 bg-rose-500/10 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-rose-300">
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  <span>触发 {summary.riskAlerts.length} 项新手防亏风控警报</span>
                </div>
                {onOpenDiscipline && (
                  <button
                    type="button"
                    onClick={onOpenDiscipline}
                    className="rounded-md border border-rose-400/50 bg-rose-500/20 px-2.5 py-1 text-[11px] font-medium text-rose-200 hover:bg-rose-500/30"
                  >
                    打开防亏护栏 / 记错题 →
                  </button>
                )}
              </div>
              <ul className="mt-2 space-y-1 text-rose-100/90">
                {summary.riskAlerts.map((msg, i) => (
                  <li key={i} className="leading-relaxed">
                    • {msg}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* 5 项账户全景 KPI 卡 */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <div className="terminal-card rounded-xl p-3.5">
              <div className="text-[11px] text-slate-400">持仓总市值（{enriched.length} 只）</div>
              <div className="mt-1 text-xl font-bold text-slate-100 tabular-nums">{formatMoney(summary.totalMarketValue)}</div>
              <div className="mt-1 text-[11px] text-slate-500 tabular-nums">持仓成本 {formatMoney(summary.totalCost)}</div>
            </div>

            <div className="terminal-card rounded-xl p-3.5">
              <div className="text-[11px] text-slate-400">当日估算盈亏</div>
              <div className={`mt-1 text-xl font-bold tabular-nums ${pctColor(summary.dayPnl)}`}>
                {formatMoney(summary.dayPnl, true)}
              </div>
              <div className={`mt-1 text-[11px] font-medium tabular-nums ${pctColor(summary.dayPnlPct)}`}>
                当日收益率 {formatPct(summary.dayPnlPct)}
              </div>
            </div>

            <div className="terminal-card rounded-xl p-3.5">
              <div className="text-[11px] text-slate-400">累计浮动盈亏</div>
              <div className={`mt-1 text-xl font-bold tabular-nums ${pctColor(summary.totalPnl)}`}>
                {formatMoney(summary.totalPnl, true)}
              </div>
              <div className={`mt-1 text-[11px] font-medium tabular-nums ${pctColor(summary.totalPnlPct)}`}>
                累计收益率 {formatPct(summary.totalPnlPct)}
              </div>
            </div>

            <div className="terminal-card rounded-xl p-3.5">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>总仓位占比</span>
                <span className="font-semibold text-sky-300 tabular-nums">{summary.positionRatio.toFixed(1)}%</span>
              </div>
              <div className="mt-1.5 flex items-center gap-1.5">
                <span className="text-[11px] text-slate-500">可用现金 ¥</span>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  value={cash || ''}
                  onChange={(e) => {
                    const v = Math.max(0, Number(e.target.value) || 0);
                    setCash(v);
                    localStorage.setItem(PORTFOLIO_CASH_KEY, String(v));
                  }}
                  placeholder="选填"
                  className="w-24 rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-xs text-slate-100 tabular-nums focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div className="mt-1 text-[10px] text-slate-500 tabular-nums">
                总资产估算 {formatMoney(summary.totalAssets)}
              </div>
            </div>

            <div className="terminal-card rounded-xl p-3.5">
              <div className="text-[11px] text-slate-400">行业集中度风控</div>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="truncate text-base font-bold text-slate-100">{summary.topIndustry?.name || '--'}</span>
                <span
                  className={`text-sm font-bold tabular-nums ${
                    (summary.topIndustry?.weight ?? 0) >= 50 ? 'text-[#ff4d5a]' : 'text-amber-300'
                  }`}
                >
                  {summary.topIndustry?.weight ?? 0}%
                </span>
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {(summary.topIndustry?.weight ?? 0) >= 50 ? '⚠ 单一行业过重，注意波动风险' : '行业分散度处于合理区间'}
              </div>
            </div>
          </div>

          {/* 持仓结构双图表 */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="terminal-card rounded-xl p-4 lg:col-span-6">
              <div className="flex items-center gap-2">
                <PieChart className="h-4 w-4 text-sky-400" />
                <h3 className="text-sm font-semibold text-slate-100">个股仓位占比分布</h3>
              </div>
              <div ref={pieRef} className="mt-2 h-52 w-full" />
            </div>

            <div className="terminal-card rounded-xl p-4 lg:col-span-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-400" />
                  <h3 className="text-sm font-semibold text-slate-100">行业板块集中度分布</h3>
                </div>
                <span className="text-[11px] text-slate-500">单行业 ≥50% 标红警示</span>
              </div>
              <div ref={barRef} className="mt-2 h-52 w-full" />
            </div>
          </div>

          {/* 持仓明细实战表 */}
          <div className="terminal-card rounded-xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-100">持仓明细 & 当日大盘强弱联动</h3>
              <button
                type="button"
                onClick={() => {
                  if (window.confirm('确认清空本机保存的全部持仓记录？')) {
                    onHoldingsChange([]);
                    localStorage.removeItem(PORTFOLIO_STORAGE_KEY);
                  }
                }}
                className="text-[11px] text-slate-500 hover:text-rose-400"
              >
                清空持仓
              </button>
            </div>

            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[1060px] text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-2 pr-3 font-medium">股票 / 行业</th>
                    <th className="py-2 pr-3 text-right font-medium">持仓股数</th>
                    <th className="py-2 pr-3 text-right font-medium">现价 / 成本</th>
                    <th className="py-2 pr-3 font-medium">MA20 生命线趋势</th>
                    <th className="py-2 pr-3 text-right font-medium">当日涨跌 (vs上证)</th>
                    <th className="py-2 pr-3 text-right font-medium">累计盈亏 / 回本需涨</th>
                    <th className="py-2 pr-3 text-right font-medium">市值 / 占比</th>
                    <th className="py-2 pr-3 font-medium">止损距离 / 盘面标签</th>
                    <th className="py-2 text-right font-medium">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {enriched.map((h) => {
                    const tl = trendLines[h.code];
                    const recoverNeedPct =
                      h.totalPnl < 0 && h.livePrice > 0
                        ? ((h.costPrice / h.livePrice - 1) * 100)
                        : 0;
                    const stopDistPct =
                      h.stopLoss && h.livePrice > 0
                        ? ((h.livePrice - h.stopLoss) / h.livePrice) * 100
                        : null;
                    return (
                      <tr key={h.id} className="hover:bg-slate-800/35">
                        <td className="py-2.5 pr-3">
                          <div className="flex items-center gap-1.5">
                            <a
                              href={eastmoneyStockUrl(h.code)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-semibold text-slate-100 hover:text-rose-300"
                            >
                              {h.name}
                              <ExternalLink className="h-3 w-3 opacity-50" />
                            </a>
                            <span className="font-mono text-[10px] text-slate-500">{h.code}</span>
                          </div>
                          <div className="mt-0.5 text-[10px] text-slate-400">{h.industry}</div>
                        </td>

                        <td className="py-2.5 pr-3 text-right text-slate-200">{h.shares.toLocaleString()}</td>

                        <td className="py-2.5 pr-3 text-right">
                          <div className="font-semibold text-slate-100">{h.livePrice.toFixed(3).replace(/0$/, '')}</div>
                          <div className="text-[10px] text-slate-400">成本 {h.costPrice.toFixed(3).replace(/0$/, '')}</div>
                        </td>

                        <td className="py-2.5 pr-3">
                          {tl ? (
                            <div>
                              <span
                                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                                  tl.aboveMa20
                                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                                    : 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                                }`}
                              >
                                {tl.aboveMa20 ? '● 站稳 MA20' : '● 破位空头'}
                              </span>
                              <div className="mt-0.5 text-[10px] text-slate-400">
                                MA20 {tl.ma20.toFixed(2)} ({tl.ma20BiasPct >= 0 ? '+' : ''}
                                {tl.ma20BiasPct.toFixed(1)}%)
                              </div>
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-500">均线加载中...</span>
                          )}
                        </td>

                        <td className="py-2.5 pr-3 text-right">
                          <span className={`inline-block rounded border px-1.5 py-0.5 text-[11px] font-semibold ${pctBgBadge(h.changePct)}`}>
                            {formatPct(h.changePct)}
                          </span>
                          <div className={`mt-0.5 text-[10px] ${pctColor(h.dayPnl)}`}>
                            今日 {formatMoney(h.dayPnl, true)}
                          </div>
                        </td>

                        <td className={`py-2.5 pr-3 text-right font-semibold ${pctColor(h.totalPnl)}`}>
                          <div>
                            {formatMoney(h.totalPnl, true)} ({formatPct(h.totalPnlPct)})
                          </div>
                          {recoverNeedPct > 0.5 && (
                            <div className="mt-0.5 text-[10px] font-normal text-amber-300/90">
                              回本需涨 +{recoverNeedPct.toFixed(1)}%
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 pr-3 text-right">
                          <div className="text-slate-200">{formatMoney(h.marketValue)}</div>
                          <div className={`text-[10px] font-semibold ${h.weightPct > 25 ? 'text-[#ff4d5a]' : 'text-sky-300'}`}>
                            {h.weightPct}%{h.weightPct > 25 ? ' ⚠超重' : ''}
                          </div>
                        </td>

                        <td className="max-w-[220px] py-2.5 pr-3">
                          {stopDistPct !== null ? (
                            <div
                              className={`text-[10px] font-semibold ${
                                stopDistPct <= 0 ? 'text-[#ff4d5a]' : stopDistPct <= 3 ? 'text-amber-300' : 'text-slate-300'
                              }`}
                            >
                              {stopDistPct <= 0
                                ? `🚨 已破止损位 ${h.stopLoss}！`
                                : `距止损(${h.stopLoss}) 还剩 ${stopDistPct.toFixed(1)}%`}
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setEditingItem(h)}
                              className="text-[10px] text-amber-400/80 underline decoration-dashed hover:text-amber-300"
                            >
                              未设硬止损位（点此补上）
                            </button>
                          )}
                          <div className="mt-1 flex flex-wrap gap-1">
                            {h.marketTags.map((tag) => (
                              <span
                                key={tag}
                                className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                  /涨停|主力净流入|目标位/.test(tag)
                                    ? 'bg-rose-500/20 text-rose-300'
                                    : /跌停|止损|净流出/.test(tag)
                                      ? 'bg-emerald-500/20 text-emerald-300'
                                      : 'bg-amber-500/20 text-amber-300'
                                }`}
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                          {h.thesis && (
                            <div className="mt-0.5 truncate text-[10px] text-slate-400" title={h.thesis}>
                              {h.thesis}
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setEditingItem(h)}
                              title="编辑持仓与止损位"
                              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-sky-300"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onHoldingsChange(holdings.filter((item) => item.id !== h.id))}
                              title="删除"
                              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* AI 持仓深度诊断 & 脱敏 Prompt 双模式面板 */}
          <div className="terminal-card rounded-xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-violet-500/35 bg-violet-500/15 text-violet-300">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">AI 持仓诊断 & 明日操盘预案</h3>
                  <p className="text-[11px] text-slate-400">
                    结合 {dayData?.date || '当日'} 大盘情绪周期（{dayData?.sentiment.stage || '--'}）与你的持仓结构自动脱敏分析
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={handleCopyPrompt}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-slate-200 transition hover:border-sky-500/50 hover:text-sky-300"
                >
                  {copiedPrompt ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedPrompt ? '已复制脱敏 Prompt（无金额）' : '复制脱敏 Prompt 问外部 AI'}
                </button>
                <button
                  type="button"
                  disabled={diagnosing}
                  onClick={handleRunDiagnosis}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-500 to-fuchsia-500 px-4 py-1.5 font-medium text-white shadow-sm transition hover:brightness-110 disabled:opacity-45"
                >
                  {diagnosing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  {diagnosing ? 'AI 深度诊断中...' : '一键 AI 持仓诊断'}
                </button>
              </div>
            </div>

            {diagError && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200">
                <span>{diagError}</span>
                <button
                  type="button"
                  onClick={() => setShowLlmModal(true)}
                  className="rounded border border-rose-400/50 px-2.5 py-1 text-[11px] hover:bg-rose-500/20"
                >
                  去配置本机 API Key
                </button>
              </div>
            )}

            {diagnosis ? (
              <div className="mt-4 space-y-4">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                  <div className="flex flex-col items-center justify-center rounded-xl border border-violet-500/25 bg-violet-500/10 p-4 md:col-span-3">
                    <div className="text-[11px] text-violet-300">组合健康度评分</div>
                    <div className="mt-1 text-4xl font-extrabold text-white tabular-nums">{diagnosis.overallScore}</div>
                    <div className="mt-1 text-[10px] text-slate-400">模型：{diagnosis.model}</div>
                  </div>
                  <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/55 p-4 text-xs md:col-span-9">
                    <div>
                      <span className="font-semibold text-sky-300">总体诊断：</span>
                      <span className="leading-relaxed text-slate-200">{diagnosis.summary}</span>
                    </div>
                    <div>
                      <span className="font-semibold text-amber-300">仓位与集中度建议：</span>
                      <span className="leading-relaxed text-slate-300">{diagnosis.positionAdvice}</span>
                    </div>
                    <div>
                      <span className="font-semibold text-emerald-300">明日开盘应对计划：</span>
                      <span className="leading-relaxed text-slate-300">{diagnosis.tomorrowPlan}</span>
                    </div>
                  </div>
                </div>

                {/* 逐票诊断卡片 */}
                {diagnosis.perStockAdvice.length > 0 && (
                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
                    {diagnosis.perStockAdvice.map((item, idx) => (
                      <div key={idx} className="rounded-lg border border-slate-800 bg-slate-900/50 p-3 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-100">
                            {item.name} <span className="font-mono text-[10px] text-slate-500">{item.code}</span>
                          </span>
                          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${actionBadgeStyle(item.action)}`}>
                            {item.action}
                          </span>
                        </div>
                        <p className="mt-2 leading-relaxed text-slate-300">{item.comment}</p>
                      </div>
                    ))}
                  </div>
                )}

                {diagnosis.riskWarnings.length > 0 && (
                  <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 p-3 text-xs text-amber-200/90">
                    <div className="font-semibold text-amber-300">重点风控提醒</div>
                    <ul className="mt-1 space-y-1">
                      {diagnosis.riskWarnings.map((w, i) => (
                        <li key={i}>• {w}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-dashed border-slate-800 px-4 py-6 text-center text-xs text-slate-400">
                点击右上角 <b>「一键 AI 持仓诊断」</b>（需在本机配置自己的 API Key），或直接点击 <b>「复制脱敏 Prompt」</b> 粘贴给 DeepSeek / 豆包 / ChatGPT 即可获得完整持仓风控报告。
              </div>
            )}
          </div>
        </>
      )}

      {/* 弹窗集合 */}
      {editingItem !== undefined && (
        <HoldingEditorModal
          initial={editingItem}
          onClose={() => setEditingItem(undefined)}
          onSave={handleSaveHolding}
        />
      )}
      {showCsvModal && (
        <CsvImportModal onClose={() => setShowCsvModal(false)} onImport={handleBatchImport} />
      )}
      {showShotModal && (
        <ScreenshotImportModal
          llmConfig={llmConfig}
          onOpenSettings={() => setShowLlmModal(true)}
          onClose={() => setShowShotModal(false)}
          onImport={handleBatchImport}
        />
      )}
      {showLlmModal && (
        <LlmSettingsModal
          config={llmConfig}
          onClose={() => setShowLlmModal(false)}
          onSave={handleSaveLlmConfig}
        />
      )}
    </div>
  );
}
