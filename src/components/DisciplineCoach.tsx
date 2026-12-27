import { useEffect, useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts';
import {
  AlertOctagon,
  BookMarked,
  Calculator,
  CheckCircle2,
  Download,
  Loader2,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  MISTAKE_TAGS,
  type MistakeRecord,
  type PositionTrafficLight,
  type StockTrendLine,
} from '../types/discipline';
import {
  fetchSingleStockTrendLine,
  loadMistakes,
  saveMistakes,
} from '../utils/disciplineService';
import {
  fetchLiveQuotes,
  searchStockSuggestions,
  type StockSuggestion,
} from '../utils/portfolioService';

interface DisciplineCoachProps {
  trafficLight: PositionTrafficLight;
  estimatedTotalAssets: number;
  currentPositionRatioPct: number;
  todayDate: string;
}

const CHECKLIST_ITEMS = [
  { id: 'market', label: '大盘水温允许出手（当前非红灯退潮，或仅极轻仓试错）' },
  { id: 'trend', label: '目标个股站稳 20 日生命线（MA20）上方，绝不逆势接下跌飞刀' },
  { id: 'size', label: '买入后单票仓位 ≤ 25%，且总仓位不超出今日红绿灯上限' },
  { id: 'stop', label: '已在右侧定好硬止损价并算清最大亏损额，跌破坚决不扛单' },
  { id: 'rr', label: '目标盈亏比 ≥ 2 : 1，且逻辑清晰（非盘中看分时急拉冲动追高）' },
];

export function DisciplineCoach({
  trafficLight,
  estimatedTotalAssets,
  currentPositionRatioPct,
  todayDate,
}: DisciplineCoachProps) {
  /* ==================== 1. 买前查股与冷静清单 ==================== */
  const [stockQuery, setStockQuery] = useState('');
  const [suggestions, setSuggestions] = useState<StockSuggestion[]>([]);
  const [checkingStock, setCheckingStock] = useState(false);
  const [checkedStock, setCheckedStock] = useState<{
    code: string;
    name: string;
    price: number;
    changePct: number;
    trend: StockTrendLine | null;
  } | null>(null);
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const q = stockQuery.trim();
    if (!q || (checkedStock && q.startsWith(checkedStock.code))) {
      setSuggestions([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      const list = await searchStockSuggestions(q);
      setSuggestions(list);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [stockQuery, checkedStock]);

  /* ==================== 2. 以损定仓与盈亏比计算器 ==================== */
  const [totalCapital, setTotalCapital] = useState<string>(
    estimatedTotalAssets > 0 ? String(Math.round(estimatedTotalAssets)) : '150000'
  );
  const [maxRiskPct, setMaxRiskPct] = useState<number>(1.5); // 单笔最大亏损占总资金 %
  const [buyPrice, setBuyPrice] = useState<string>('');
  const [stopPrice, setStopPrice] = useState<string>('');
  const [targetPrice, setTargetPrice] = useState<string>('');

  useEffect(() => {
    if (estimatedTotalAssets > 0) {
      setTotalCapital(String(Math.round(estimatedTotalAssets)));
    }
  }, [estimatedTotalAssets]);

  const handleSelectStockToCheck = async (s: StockSuggestion) => {
    setStockQuery(`${s.code} ${s.name}`);
    setSuggestions([]);
    setCheckingStock(true);
    try {
      const quotes = await fetchLiveQuotes([s.code]);
      const q = quotes[s.code];
      const price = q?.price || 0;
      const trend = await fetchSingleStockTrendLine(s.code, price);
      setCheckedStock({
        code: s.code,
        name: q?.name || s.name,
        price,
        changePct: q?.changePct ?? 0,
        trend,
      });
      if (price > 0) {
        setBuyPrice(price.toFixed(2));
        // 默认以 MA20（若在现价下方 2%~10% 之间）或现价 -5% 作为参考硬止损位
        const suggestedStop =
          trend && trend.aboveMa20 && trend.ma20 < price * 0.985 && trend.ma20 > price * 0.9
            ? trend.ma20
            : price * 0.95;
        setStopPrice(suggestedStop.toFixed(2));
        setTargetPrice((price * 1.12).toFixed(2));
      }
      setCheckedMap((prev) => ({
        ...prev,
        trend: Boolean(trend?.aboveMa20),
        market: trafficLight.level !== 'red',
      }));
    } finally {
      setCheckingStock(false);
    }
  };

  const calc = useMemo(() => {
    const cap = Math.max(0, Number(totalCapital) || 0);
    const buy = Number(buyPrice) || 0;
    const stop = Number(stopPrice) || 0;
    const target = Number(targetPrice) || 0;

    if (cap <= 0 || buy <= 0 || stop <= 0 || stop >= buy) {
      return null;
    }

    const riskPerShare = buy - stop;
    const stopLossPct = (riskPerShare / buy) * 100;
    const maxLossBudget = cap * (maxRiskPct / 100);

    // 约束 1：按最大允许亏损倒推股数
    const sharesByRisk = Math.floor(maxLossBudget / riskPerShare / 100) * 100;
    // 约束 2：按单票仓位上限（25%）封顶
    const maxSingleCap = cap * (trafficLight.maxSinglePosPct / 100);
    const sharesBySingleCap = Math.floor(maxSingleCap / buy / 100) * 100;

    const recommendedShares = Math.max(0, Math.min(sharesByRisk, sharesBySingleCap));
    const cappedBySingleRule = sharesBySingleCap < sharesByRisk;
    const investAmount = recommendedShares * buy;
    const posPct = cap > 0 ? (investAmount / cap) * 100 : 0;
    const actualRiskAmount = recommendedShares * riskPerShare;
    const rewardPerShare = target > buy ? target - buy : 0;
    const rrRatio = rewardPerShare > 0 ? rewardPerShare / riskPerShare : 0;

    return {
      stopLossPct,
      maxLossBudget,
      recommendedShares,
      cappedBySingleRule,
      investAmount,
      posPct,
      actualRiskAmount,
      rrRatio,
    };
  }, [totalCapital, maxRiskPct, buyPrice, stopPrice, targetPrice, trafficLight.maxSinglePosPct]);

  const checkedCount = CHECKLIST_ITEMS.filter((i) => checkedMap[i.id]).length;
  const allPassed = checkedCount === CHECKLIST_ITEMS.length && trafficLight.level !== 'red';

  /* ==================== 3. 亏损错题本 & 死因统计 ==================== */
  const [mistakes, setMistakes] = useState<MistakeRecord[]>(() => loadMistakes());
  const [mDate, setMDate] = useState(todayDate || new Date().toISOString().slice(0, 10));
  const [mName, setMName] = useState('');
  const [mCode, setMCode] = useState('');
  const [mPnl, setMPnl] = useState('');
  const [mReasons, setMReasons] = useState<string[]>([]);
  const [mLesson, setMLesson] = useState('');
  const [chartMetric, setChartMetric] = useState<'amount' | 'count'>('amount');

  const chartRef = useRef<HTMLDivElement>(null);

  const toggleReason = (tag: string) => {
    setMReasons((prev) => (prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag]));
  };

  const handleAddMistake = (e: React.FormEvent) => {
    e.preventDefault();
    const pnlNum = Number(mPnl);
    if (!mName.trim() || !Number.isFinite(pnlNum) || pnlNum === 0 || mReasons.length === 0) {
      return;
    }
    // 亏损错题默认统一存为负数便于汇总统计（如果用户输入正数如 3500，也自动视为亏损 -3500）
    const lossVal = pnlNum > 0 ? -pnlNum : pnlNum;
    const rec: MistakeRecord = {
      id: `m-${Date.now()}`,
      date: mDate || new Date().toISOString().slice(0, 10),
      code: mCode.trim(),
      name: mName.trim(),
      pnlAmount: lossVal,
      reasons: mReasons,
      lesson: mLesson.trim() || '严格执行止损与仓位上限纪律',
      createdAt: new Date().toISOString(),
    };
    const next = [rec, ...mistakes];
    setMistakes(next);
    saveMistakes(next);
    setMName('');
    setMCode('');
    setMPnl('');
    setMReasons([]);
    setMLesson('');
  };

  const handleDeleteMistake = (id: string) => {
    const next = mistakes.filter((m) => m.id !== id);
    setMistakes(next);
    saveMistakes(next);
  };

  const mistakeStats = useMemo(() => {
    const totalLoss = mistakes.reduce((s, m) => s + Math.abs(m.pnlAmount), 0);
    const byReason = new Map<string, { tag: string; amount: number; count: number }>();
    for (const m of mistakes) {
      const shareAmount = Math.abs(m.pnlAmount) / Math.max(1, m.reasons.length);
      for (const r of m.reasons) {
        const prev = byReason.get(r) || { tag: r, amount: 0, count: 0 };
        prev.amount += shareAmount;
        prev.count += 1;
        byReason.set(r, prev);
      }
    }
    const ranked = Array.from(byReason.values()).sort((a, b) =>
      chartMetric === 'amount' ? b.amount - a.amount : b.count - a.count
    );
    return { totalLoss, ranked };
  }, [mistakes, chartMetric]);

  useEffect(() => {
    if (!chartRef.current || mistakeStats.ranked.length === 0) return;
    const chart = echarts.init(chartRef.current);
    const items = mistakeStats.ranked.slice(0, 8).reverse();
    chart.setOption({
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: '#0f172a',
        borderColor: '#334155',
        textStyle: { color: '#e2e8f0', fontSize: 12 },
        formatter: (params: unknown) => {
          const list = params as Array<{ dataIndex: number }>;
          const item = items[list?.[0]?.dataIndex ?? 0];
          if (!item) return '';
          return `<b>${item.tag}</b><br/>关联亏损：¥${Math.round(item.amount).toLocaleString()}<br/>触发次数：${item.count} 次`;
        },
      },
      grid: { left: 138, right: 54, top: 10, bottom: 18 },
      xAxis: {
        type: 'value',
        axisLabel: { color: '#64748b', fontSize: 10 },
        splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } },
      },
      yAxis: {
        type: 'category',
        data: items.map((i) => i.tag),
        axisLine: { lineStyle: { color: '#334155' } },
        axisLabel: { color: '#cbd5e1', fontSize: 11 },
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 16,
          itemStyle: {
            borderRadius: [0, 4, 4, 0],
            color: chartMetric === 'amount' ? '#ff4d5a' : '#f59e0b',
          },
          label: {
            show: true,
            position: 'right',
            color: '#e2e8f0',
            fontSize: 10,
            formatter: (p: { value: number }) =>
              chartMetric === 'amount' ? `¥${Math.round(p.value).toLocaleString()}` : `${p.value}次`,
          },
          data: items.map((i) => (chartMetric === 'amount' ? Math.round(i.amount) : i.count)),
        },
      ],
    });
    const onResize = () => chart.resize();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      chart.dispose();
    };
  }, [mistakeStats.ranked, chartMetric]);

  const handleExportMistakes = () => {
    const lines = [
      '# 我的 A 股亏损错题本',
      '',
      `- 累计复盘错题：${mistakes.length} 笔`,
      `- 关联亏损总额：¥${Math.round(mistakeStats.totalLoss).toLocaleString()}`,
      '',
      '## 一、头号亏钱死因排行',
      ...mistakeStats.ranked.map(
        (r, i) => `${i + 1}. **${r.tag}**：触发 ${r.count} 次，分摊亏损 ¥${Math.round(r.amount).toLocaleString()}`
      ),
      '',
      '## 二、逐笔交易教训',
      ...mistakes.map(
        (m) =>
          `- **${m.date} ${m.name}${m.code ? `(${m.code})` : ''}** | 亏损 ¥${Math.abs(m.pnlAmount).toLocaleString()} | 死因：${m.reasons.join('、')} | 改进：${m.lesson}`
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `A股亏损错题本-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* 顶部大盘仓位红绿灯 & 当前实盘对照条 */}
      <div
        className={`terminal-card flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3.5 ${
          trafficLight.level === 'red'
            ? 'border-rose-500/45 bg-rose-500/10'
            : trafficLight.level === 'yellow'
              ? 'border-amber-500/40 bg-amber-500/10'
              : 'border-emerald-500/40 bg-emerald-500/10'
        }`}
      >
        <div className="flex items-start gap-2.5">
          <ShieldAlert
            className={`mt-0.5 h-5 w-5 shrink-0 ${
              trafficLight.level === 'red'
                ? 'text-rose-400'
                : trafficLight.level === 'yellow'
                  ? 'text-amber-400'
                  : 'text-emerald-400'
            }`}
          />
          <div>
            <div className="text-sm font-bold text-slate-100">
              今日新手交易纪律红绿灯：{trafficLight.title}（建议总仓位 ≤ {trafficLight.maxTotalPosPct}% · 单票 ≤ {trafficLight.maxSinglePosPct}%）
            </div>
            <p className="mt-0.5 text-xs text-slate-300">{trafficLight.actionSummary}</p>
          </div>
        </div>

        {currentPositionRatioPct > 0 && (
          <div className="rounded-lg border border-slate-700/80 bg-slate-950/70 px-3 py-1.5 text-right text-xs tabular-nums">
            <div className="text-[10px] text-slate-400">你的当前估算总仓位</div>
            <div
              className={`font-bold ${
                currentPositionRatioPct > trafficLight.maxTotalPosPct ? 'text-[#ff4d5a]' : 'text-emerald-300'
              }`}
            >
              {currentPositionRatioPct.toFixed(1)}%
              {currentPositionRatioPct > trafficLight.maxTotalPosPct
                ? `（超上限 +${(currentPositionRatioPct - trafficLight.maxTotalPosPct).toFixed(1)}%）`
                : '（合规）'}
            </div>
          </div>
        )}
      </div>

      {/* 上半部分：买前 10 秒冷静清单 + 以损定仓计算器 */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 左 6 列：买前 10 秒冷静清单 */}
        <section className="terminal-card rounded-xl p-4 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-sky-400" />
              <h2 className="text-sm font-semibold text-slate-100">买前 10 秒冷静检查清单（先勾选，再点下单）</h2>
            </div>
            <button
              type="button"
              onClick={() => setCheckedMap({})}
              className="text-[11px] text-slate-500 hover:text-slate-300"
            >
              重置勾选
            </button>
          </div>

          {/* 快捷搜股自动验 MA20 生命线 */}
          <div className="relative mt-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={stockQuery}
                onChange={(e) => {
                  setStockQuery(e.target.value);
                  if (!e.target.value.trim()) setCheckedStock(null);
                }}
                placeholder="输入你想买的股票名或代码，自动查现价 & 20日生命线..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
              {checkingStock && (
                <Loader2 className="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-sky-400" />
              )}
            </div>

            {suggestions.length > 0 && (
              <div className="absolute left-0 right-0 z-20 mt-1 max-h-48 overflow-y-auto rounded-lg border border-slate-700 bg-[#0d1422] text-xs shadow-xl">
                {suggestions.map((s) => (
                  <button
                    key={s.code}
                    type="button"
                    onClick={() => handleSelectStockToCheck(s)}
                    className="flex w-full items-center justify-between px-3 py-2 text-left hover:bg-slate-800"
                  >
                    <span className="font-medium text-slate-100">
                      {s.name} <span className="ml-1 font-mono text-slate-400">{s.code}</span>
                    </span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">{s.market}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {checkedStock && (
            <div
              className={`mt-2.5 rounded-lg border p-2.5 text-xs ${
                checkedStock.trend?.aboveMa20
                  ? 'border-emerald-500/35 bg-emerald-500/10'
                  : 'border-rose-500/40 bg-rose-500/10'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 tabular-nums">
                <span className="font-semibold text-slate-100">
                  {checkedStock.name} ({checkedStock.code}) · 现价 {checkedStock.price.toFixed(2)}
                </span>
                {checkedStock.trend ? (
                  <span
                    className={`font-bold ${
                      checkedStock.trend.aboveMa20 ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {checkedStock.trend.aboveMa20 ? '🟢 站稳 MA20 多头趋势' : '🔴 跌破 MA20 空头下降趋势（慎接飞刀！）'}
                  </span>
                ) : (
                  <span className="text-slate-400">暂无 20 日均线数据</span>
                )}
              </div>
              {checkedStock.trend && (
                <div className="mt-1 text-[11px] text-slate-300 tabular-nums">
                  MA5: {checkedStock.trend.ma5.toFixed(2)} · MA20: {checkedStock.trend.ma20.toFixed(2)}（偏离{' '}
                  {checkedStock.trend.ma20BiasPct >= 0 ? '+' : ''}
                  {checkedStock.trend.ma20BiasPct.toFixed(1)}%）
                  {checkedStock.trend.protectLine ? ` · 止盈保护线参考 ${checkedStock.trend.protectLine.toFixed(2)}` : ''}
                </div>
              )}
              {checkedStock.trend?.pdfSignals && checkedStock.trend.pdfSignals.length > 0 && (
                <div className="mt-2 space-y-1 border-t border-slate-700/60 pt-2">
                  <div className="text-[10px] font-semibold text-slate-400">PDF 量价自动扫描结论：</div>
                  {checkedStock.trend.pdfSignals.map((sig, i) => (
                    <div key={i} className="flex items-start gap-1.5 text-[11px]">
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.2 text-[10px] font-bold ${
                          sig.type === 'danger'
                            ? 'bg-rose-500/25 text-rose-200'
                            : sig.type === 'warn'
                              ? 'bg-amber-500/20 text-amber-200'
                              : 'bg-emerald-500/20 text-emerald-200'
                        }`}
                      >
                        {sig.label}
                      </span>
                      <span className="leading-snug text-slate-300">{sig.detail}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 5 项纪律勾选列表 */}
          <div className="mt-3 space-y-2">
            {CHECKLIST_ITEMS.map((item, idx) => {
              const checked = Boolean(checkedMap[item.id]);
              return (
                <label
                  key={item.id}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-xs transition ${
                    checked
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-100'
                      : 'border-slate-800 bg-slate-900/55 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => setCheckedMap((prev) => ({ ...prev, [item.id]: !prev[item.id] }))}
                    className="mt-0.5 h-4 w-4 accent-emerald-500"
                  />
                  <span>
                    <b className="mr-1 text-slate-400">{idx + 1}.</b>
                    {item.label}
                  </span>
                </label>
              );
            })}
          </div>

          {/* 放行 / 拦截状态条 */}
          <div
            className={`mt-3.5 flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
              allPassed
                ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
                : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
            }`}
          >
            {allPassed ? (
              <>
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                <span>5 项纪律全部通过！可按右侧计算出的安全股数分批执行，并挂好条件止损单。</span>
              </>
            ) : (
              <>
                <AlertOctagon className="h-4 w-4 shrink-0 text-rose-400" />
                <span>
                  {trafficLight.level === 'red'
                    ? '今日大盘亮红灯（严控防守），强制建议管住手暂不开新仓！'
                    : `仅满足 ${checkedCount} / ${CHECKLIST_ITEMS.length} 项纪律：建议先把手移开买入键，冷静 10 分钟！`}
                </span>
              </>
            )}
          </div>
        </section>

        {/* 右 6 列：以损定仓 & 盈亏比计算器 */}
        <section className="terminal-card rounded-xl p-4 lg:col-span-6">
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-slate-100">以损定仓 & 盈亏比计算器（先算最坏亏多少，再决定买多少股）</h2>
          </div>

          <div className="mt-3 space-y-3 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-slate-400">账户总资金（元）</label>
                <input
                  type="number"
                  min={1000}
                  step={1000}
                  value={totalCapital}
                  onChange={(e) => setTotalCapital(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 tabular-nums focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-slate-400">单笔最大能承受亏损（新手建议 ≤1.5%）</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {[1, 1.5, 2].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setMaxRiskPct(pct)}
                      className={`rounded-lg border py-2 font-semibold tabular-nums transition ${
                        maxRiskPct === pct
                          ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                          : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="mb-1 block text-slate-400">计划买入价 *</label>
                <input
                  type="number"
                  step="0.01"
                  value={buyPrice}
                  onChange={(e) => setBuyPrice(e.target.value)}
                  placeholder="如 15.20"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-slate-100 tabular-nums focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-slate-400">
                  <span>硬止损价 *</span>
                  {Number(buyPrice) > 0 && (
                    <button
                      type="button"
                      onClick={() => setStopPrice((Number(buyPrice) * 0.95).toFixed(2))}
                      className="text-[10px] text-amber-400 hover:underline"
                    >
                      设-5%
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  step="0.01"
                  value={stopPrice}
                  onChange={(e) => setStopPrice(e.target.value)}
                  placeholder="如 14.40"
                  className="w-full rounded-lg border border-rose-500/40 bg-slate-950 px-2.5 py-2 text-rose-200 tabular-nums focus:border-rose-500 focus:outline-none"
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-slate-400">
                  <span>目标止盈价</span>
                  {Number(buyPrice) > 0 && (
                    <button
                      type="button"
                      onClick={() => setTargetPrice((Number(buyPrice) * 1.12).toFixed(2))}
                      className="text-[10px] text-emerald-400 hover:underline"
                    >
                      设+12%
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  step="0.01"
                  value={targetPrice}
                  onChange={(e) => setTargetPrice(e.target.value)}
                  placeholder="如 17.00"
                  className="w-full rounded-lg border border-emerald-500/40 bg-slate-950 px-2.5 py-2 text-emerald-200 tabular-nums focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            {/* 计算结果面板 */}
            {calc ? (
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 tabular-nums">
                  <div>
                    <div className="text-[10px] text-slate-400">最多只能买（100股整）</div>
                    <div className="mt-0.5 text-xl font-extrabold text-amber-300">
                      {calc.recommendedShares.toLocaleString()} <span className="text-xs font-normal">股</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">建议投入 / 仓位</div>
                    <div className="mt-0.5 text-base font-bold text-slate-100">
                      ¥{Math.round(calc.investAmount).toLocaleString()}
                    </div>
                    <div className="text-[10px] text-sky-300">占总资金 {calc.posPct.toFixed(1)}%</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">触发止损预计亏</div>
                    <div className="mt-0.5 text-base font-bold text-[#16c784]">
                      -¥{Math.round(calc.actualRiskAmount).toLocaleString()}
                    </div>
                    <div className="text-[10px] text-slate-400">止损幅度 -{calc.stopLossPct.toFixed(1)}%</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">盈亏比（≥2 才划算）</div>
                    <div
                      className={`mt-0.5 text-base font-bold ${
                        calc.rrRatio >= 2
                          ? 'text-emerald-300'
                          : calc.rrRatio > 0
                            ? 'text-rose-300'
                            : 'text-slate-400'
                      }`}
                    >
                      {calc.rrRatio > 0 ? `${calc.rrRatio.toFixed(2)} : 1` : '--'}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {calc.rrRatio >= 2 ? '赔率合格 ✅' : calc.rrRatio > 0 ? '赔率偏低 🛑' : '请填目标价'}
                    </div>
                  </div>
                </div>

                <div className="mt-2.5 border-t border-slate-800 pt-2 text-[11px] text-slate-400">
                  {calc.cappedBySingleRule
                    ? `提示：已自动按今日单票上限（≤${trafficLight.maxSinglePosPct}%）帮你封顶限仓，防止单只股票买太重。`
                    : `提示：单笔最大风险预算 ¥${Math.round(calc.maxLossBudget).toLocaleString()}，严格跌破 ${stopPrice} 离场即可把伤害锁死在账户 ${maxRiskPct}% 以内。`}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-800 px-4 py-7 text-center text-xs text-slate-500">
                输入「计划买入价」和低于买入价的「硬止损价」，系统自动按 A 股 100 股整数倍帮你算出绝对安全的买入上限。
              </div>
            )}
          </div>
        </section>
      </div>

      {/* 下半部分：亏损错题本 & 头号亏钱死因统计图 */}
      <section className="terminal-card rounded-xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <BookMarked className="h-4 w-4 text-rose-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-100">亏损错题本 & 头号死因统计（把 10 万学费变成护城河）</h2>
              <p className="text-[11px] text-slate-400">
                纯本机隐私保存 · 每次亏钱花 10 秒勾出真正死因，用统计图表倒逼自己改掉重复犯的坏习惯
              </p>
            </div>
          </div>

          {mistakes.length > 0 && (
            <button
              type="button"
              onClick={handleExportMistakes}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:border-sky-500/50 hover:text-sky-300"
            >
              <Download className="h-3.5 w-3.5" />
              导出错题集 MD
            </button>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* 左 5 列：10 秒记一笔错题表单 */}
          <form onSubmit={handleAddMistake} className="space-y-3 text-xs lg:col-span-5">
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-slate-400">日期</label>
                <input
                  type="date"
                  value={mDate}
                  onChange={(e) => setMDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-slate-100 focus:border-rose-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-400">股票名称 *</label>
                <input
                  type="text"
                  value={mName}
                  onChange={(e) => setMName(e.target.value)}
                  placeholder="如 阳光电源"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100 focus:border-rose-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-400">亏损金额(元) *</label>
                <input
                  type="number"
                  step="1"
                  value={mPnl}
                  onChange={(e) => setMPnl(e.target.value)}
                  placeholder="如 3500"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-emerald-300 tabular-nums focus:border-rose-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-slate-400">真实死因标签（可多选，诚实面对自己）*</label>
              <div className="flex flex-wrap gap-1.5">
                {MISTAKE_TAGS.map((tag) => {
                  const active = mReasons.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleReason(tag)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] transition ${
                        active
                          ? 'border-rose-500/60 bg-rose-500/20 font-medium text-rose-200'
                          : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-slate-400">下次如何避免（一句话铁律）</label>
              <input
                type="text"
                value={mLesson}
                onChange={(e) => setMLesson(e.target.value)}
                placeholder="例如：跌破 20 日线绝不加仓；单只股票永远不超过 25% 仓位"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 focus:border-rose-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={!mName.trim() || !mPnl || mReasons.length === 0}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-rose-500 py-2 font-semibold text-white transition hover:bg-rose-400 disabled:opacity-40"
            >
              <Plus className="h-4 w-4" />
              记入我的错题本
            </button>
          </form>

          {/* 右 7 列：头号亏钱死因 ECharts 图 + 错题列表 */}
          <div className="space-y-3 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-slate-300 tabular-nums">
                已复盘 <b className="text-white">{mistakes.length}</b> 笔错题 · 关联亏损合计{' '}
                <b className="text-[#16c784]">-¥{Math.round(mistakeStats.totalLoss).toLocaleString()}</b>
              </div>

              {mistakes.length > 0 && (
                <div className="flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setChartMetric('amount')}
                    className={`rounded px-2 py-0.5 ${
                      chartMetric === 'amount' ? 'bg-rose-500/20 text-rose-300' : 'text-slate-400'
                    }`}
                  >
                    按亏损金额
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartMetric('count')}
                    className={`rounded px-2 py-0.5 ${
                      chartMetric === 'count' ? 'bg-amber-500/20 text-amber-300' : 'text-slate-400'
                    }`}
                  >
                    按犯错次数
                  </button>
                </div>
              )}
            </div>

            {mistakes.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-800 px-4 py-10 text-center text-xs text-slate-500">
                还没有记录错题。建议先把印象最深的 2~3 笔大亏记录在左侧，图表会立刻帮你揪出你的“头号亏钱死因”。
              </div>
            ) : (
              <>
                <div ref={chartRef} className="h-48 w-full" />

                <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                  {mistakes.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-start justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-900/50 p-2.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 tabular-nums">
                          <span className="font-mono text-[11px] text-slate-500">{m.date}</span>
                          <span className="font-semibold text-slate-100">{m.name}</span>
                          <span className="font-bold text-[#16c784]">
                            -¥{Math.abs(m.pnlAmount).toLocaleString()}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {m.reasons.map((r) => (
                            <span
                              key={r}
                              className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] text-rose-300"
                            >
                              {r}
                            </span>
                          ))}
                        </div>
                        <p className="mt-1 text-[11px] text-slate-300">铁律：{m.lesson}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteMistake(m.id)}
                        title="删除记录"
                        className="shrink-0 rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      {/* 浓缩自《佳佳财经 PDF》量价避坑铁律 & 6 种主力出货分时速查卡 */}
      <section className="terminal-card rounded-xl p-4">
        <details className="group" open>
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-slate-100">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-400" />
              <span>量价排雷铁律 & 主力出货分时速查卡（浓缩自你的交易资料，防盘中接盘）</span>
            </div>
            <span className="text-[11px] font-normal text-slate-400 group-open:hidden">点击展开</span>
            <span className="hidden text-[11px] font-normal text-slate-400 group-open:inline">点击收起</span>
          </summary>

          <div className="mt-3.5 grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
            <div className="rounded-lg border border-rose-500/25 bg-rose-500/5 p-3">
              <div className="font-semibold text-rose-300">一、量价避坑 6 条铁律（见到立刻收手）</div>
              <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-slate-300">
                <li>• <b>下跌趋势第一次高量 = 诱多</b>：空头票突然放巨量拉升，绝不第一根抄底。</li>
                <li>• <b>尾盘放量拉升 = 风险</b>：14:30~15:00 偷袭拉高常为次日低开出货埋伏。</li>
                <li>• <b>高量 3 天内收长上影 = 风险</b>：上方套牢与获利盘砸出，破高量底果断减仓。</li>
                <li>• <b>缩量反弹 = 只看不追</b>：无量反抽难成反转，极易二次杀跌。</li>
                <li>• <b>连红 ≥4 天见真阴线 = 止盈警报</b>：跌破最近阳线低点（保护线）不抱幻想。</li>
                <li>• <b>技术信号互相矛盾 = 优先观望</b>：看不懂的钱宁可不赚，保本第一。</li>
              </ul>
            </div>

            <div className="rounded-lg border border-sky-500/25 bg-sky-500/5 p-3">
              <div className="font-semibold text-sky-300">二、安全低吸与分类防守准则</div>
              <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-slate-300">
                <li>• <b>自然首板回调低吸</b>：选非一字自然首板（换手 ≥3%、市值 ≤300 亿），不追高，等缩量回调 3~5 天回踩首板 1/2 位且不破首板低点再看。</li>
                <li>• <b>均线金叉不追高</b>：刚连涨多日出金叉易洗盘，等缩量回踩 5 日/20 日线企稳再动手。</li>
                <li>• <b>短线票 vs 机构趋势票分治</b>：纯短线票以 <b>MA5 / 阳线低点</b> 做保护线；机构趋势票看 <b>MA20 / MA60</b>，跌破底线一律认错离场（3~5% 止损）。</li>
              </ul>
            </div>

            <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 p-3">
              <div className="font-semibold text-amber-300">三、盘中 6 种主力出货分时警报</div>
              <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-slate-300">
                <li>• <b>高开低走出货</b>：大幅高开但全天压在均价线下震荡走低，切忌中途补仓。</li>
                <li>• <b>高位拉高诱多</b>：拉升无量、回调放量，分时不断跌破均价线。</li>
                <li>• <b>震荡出货</b>：高点逐波降低，每次反抽均价线都是离场窗口。</li>
                <li>• <b>跳水式出货</b>：盘中放量直线砸穿均价线，反弹无力。</li>
                <li>• <b>尾盘拉高出货</b>：全天弱势仅靠尾盘偷拉护盘，次日谨防直接低开核杀。</li>
                <li>• <b>阴跌式出货</b>：全天贴着均价线下方温水煮青蛙式放量阴跌。</li>
              </ul>
            </div>
          </div>
        </details>
      </section>
    </div>
  );
}
