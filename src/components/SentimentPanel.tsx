import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import { Gauge, TrendingUp } from 'lucide-react';
import type { DailyReviewData, TrendPoint } from '../types/market';
import { formatPct, pctColor, stageBadgeStyle } from '../utils/format';

interface SentimentPanelProps {
  data: DailyReviewData;
  trends: TrendPoint[];
  onSelectDate: (date: string) => void;
}

export function SentimentPanel({ data, trends, onSelectDate }: SentimentPanelProps) {
  const gaugeRef = useRef<HTMLDivElement>(null);
  const trendRef = useRef<HTMLDivElement>(null);
  const { sentiment } = data;

  // 情绪温度计仪表盘
  useEffect(() => {
    if (!gaugeRef.current) return;
    const chart = echarts.init(gaugeRef.current);

    chart.setOption({
      series: [
        {
          type: 'gauge',
          startAngle: 205,
          endAngle: -25,
          min: 0,
          max: 100,
          radius: '92%',
          center: ['50%', '62%'],
          axisLine: {
            lineStyle: {
              width: 11,
              color: [
                [0.25, '#16c784'],
                [0.5, '#f59e0b'],
                [0.75, '#f97316'],
                [1, '#ff4d5a'],
              ],
            },
          },
          pointer: {
            length: '62%',
            width: 4,
            itemStyle: { color: '#e2e8f0' },
          },
          axisTick: { show: false },
          splitLine: {
            length: 8,
            distance: -12,
            lineStyle: { color: '#0b0f17', width: 2 },
          },
          axisLabel: {
            color: '#64748b',
            fontSize: 10,
            distance: 18,
            formatter: (v: number) => (v === 0 ? '冰点' : v === 50 ? '均衡' : v === 100 ? '高潮' : ''),
          },
          detail: {
            valueAnimation: true,
            offsetCenter: [0, '24%'],
            fontSize: 28,
            fontWeight: 700,
            color: '#f8fafc',
            formatter: '{value}',
          },
          data: [{ value: sentiment.score }],
        },
      ],
    });

    const onResize = () => chart.resize();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      chart.dispose();
    };
  }, [sentiment.score]);

  // 近期情绪温度 + 成交额双轴趋势图
  useEffect(() => {
    if (!trendRef.current || trends.length === 0) return;
    const chart = echarts.init(trendRef.current);

    const dates = trends.map((t) => t.date.slice(5));
    const fullDates = trends.map((t) => t.date);

    chart.setOption({
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#0f172a',
        borderColor: '#334155',
        textStyle: { color: '#e2e8f0', fontSize: 12 },
        formatter: (params: unknown) => {
          const list = params as Array<{ dataIndex: number }>;
          const idx = list?.[0]?.dataIndex ?? 0;
          const t = trends[idx];
          if (!t) return '';
          return `
            <div style="min-width:160px">
              <div style="font-weight:700;margin-bottom:4px;color:#f8fafc">${t.date} · ${t.sentimentStage}</div>
              <div>情绪温度：<b style="color:#fb7185">${t.sentimentScore} 分</b></div>
              <div>两市成交：<b>${t.totalAmountYi.toFixed(0)} 亿</b></div>
              <div>涨停 / 跌停：<span style="color:#ff4d5a">${t.limitUpCount}</span> / <span style="color:#16c784">${t.limitDownCount}</span></div>
              <div>封板率：${t.sealRate}% · 高度 ${t.maxContinuous}板</div>
              <div>昨涨停溢价：<span style="color:${t.prevLimitUpPremium >= 0 ? '#ff4d5a' : '#16c784'}">${t.prevLimitUpPremium >= 0 ? '+' : ''}${t.prevLimitUpPremium}%</span></div>
            </div>
          `;
        },
      },
      legend: {
        top: 0,
        right: 12,
        textStyle: { color: '#94a3b8', fontSize: 11 },
        itemWidth: 12,
        itemHeight: 8,
      },
      grid: { left: 42, right: 50, top: 40, bottom: 24 },
      xAxis: {
        type: 'category',
        data: dates,
        axisLine: { lineStyle: { color: '#334155' } },
        axisLabel: { color: '#94a3b8', fontSize: 11 },
      },
      yAxis: [
        {
          type: 'value',
          name: '情绪分',
          min: 0,
          max: 100,
          nameTextStyle: { color: '#64748b', fontSize: 10 },
          splitLine: { lineStyle: { color: '#1e293b', type: 'dashed' } },
          axisLabel: { color: '#94a3b8', fontSize: 11 },
        },
        {
          type: 'value',
          name: '成交(亿)',
          nameTextStyle: { color: '#64748b', fontSize: 10 },
          splitLine: { show: false },
          axisLabel: { color: '#64748b', fontSize: 10 },
        },
      ],
      series: [
        {
          name: '两市成交额(亿)',
          type: 'bar',
          yAxisIndex: 1,
          barMaxWidth: 18,
          itemStyle: {
            borderRadius: [4, 4, 0, 0],
            color: (p: { dataIndex: number }) =>
              fullDates[p.dataIndex] === data.date ? 'rgba(56, 189, 248, 0.55)' : 'rgba(51, 65, 85, 0.55)',
          },
          data: trends.map((t) => t.totalAmountYi),
        },
        {
          name: '情绪温度',
          type: 'line',
          yAxisIndex: 0,
          smooth: 0.3,
          symbol: 'circle',
          symbolSize: (val: number, params: { dataIndex: number }) =>
            fullDates[params.dataIndex] === data.date ? 10 : val >= 0 ? 6 : 6,
          lineStyle: { width: 2.5, color: '#ff4d5a' },
          itemStyle: {
            color: (p: { dataIndex: number }) =>
              fullDates[p.dataIndex] === data.date ? '#38bdf8' : '#ff4d5a',
            borderColor: '#090d14',
            borderWidth: 2,
          },
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: 'rgba(255, 77, 90, 0.25)' },
              { offset: 1, color: 'rgba(255, 77, 90, 0.01)' },
            ]),
          },
          data: trends.map((t) => t.sentimentScore),
        },
      ],
    });

    chart.on('click', (params: { dataIndex?: number }) => {
      if (typeof params.dataIndex === 'number' && fullDates[params.dataIndex]) {
        onSelectDate(fullDates[params.dataIndex]);
      }
    });

    const onResize = () => chart.resize();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      chart.dispose();
    };
  }, [trends, data.date, onSelectDate]);

  const oneWordDownCount =
    sentiment.oneWordLimitDownCount ?? data.limitDownPool.filter((s) => s.isOneWord).length;

  const metrics = [
    { label: '涨停家数', value: `${sentiment.limitUpCount}`, sub: `连板 ${sentiment.continuousCount} 家`, color: 'text-[#ff4d5a]' },
    {
      label: '跌停家数',
      value: `${sentiment.limitDownCount}`,
      sub: oneWordDownCount > 0 ? `含一字跌停 ${oneWordDownCount} 家` : sentiment.limitDownCount >= 20 ? '恐慌扩散' : '风险可控',
      color: 'text-[#16c784]',
    },
    { label: '炸板 / 封板率', value: `${sentiment.sealRate.toFixed(1)}%`, sub: `炸板 ${sentiment.brokenCount} 家`, color: sentiment.sealRate >= 70 ? 'text-amber-300' : 'text-slate-200' },
    { label: '连板高度', value: `${sentiment.maxContinuous} 板`, sub: `晋级率 ${sentiment.promotionRate.toFixed(1)}%`, color: 'text-rose-300' },
    { label: '昨涨停溢价', value: formatPct(sentiment.prevLimitUpPremium), sub: 'BK0815 今日表现', color: pctColor(sentiment.prevLimitUpPremium) },
    { label: '昨连板溢价', value: formatPct(sentiment.prevContinuousPremium), sub: 'BK0816 接力情绪', color: pctColor(sentiment.prevContinuousPremium) },
  ];

  return (
    <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* 左侧：情绪温度计 + 6 项短线核心指标 */}
      <div className="terminal-card rounded-xl p-4 lg:col-span-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Gauge className="h-4 w-4 text-rose-400" />
            <h2 className="text-sm font-semibold text-slate-100">短线情绪温度计</h2>
          </div>
          <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${stageBadgeStyle(sentiment.stageColor)}`}>
            {sentiment.stage}
          </span>
        </div>

        <div className="mt-1 grid grid-cols-1 items-center gap-2 sm:grid-cols-12">
          <div ref={gaugeRef} className="h-44 w-full sm:col-span-5" />
          <div className="grid grid-cols-2 gap-2 sm:col-span-7">
            {metrics.map((m) => (
              <div
                key={m.label}
                className="rounded-lg border border-slate-800/90 bg-slate-900/70 px-3 py-2"
              >
                <div className="text-[11px] text-slate-400">{m.label}</div>
                <div className={`mt-0.5 text-base font-bold tabular-nums ${m.color}`}>{m.value}</div>
                <div className="text-[10px] text-slate-500">{m.sub}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 右侧：近 N 日情绪周期曲线 + 大A红绿心电图条 */}
      <div className="terminal-card flex flex-col justify-between rounded-xl p-4 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-sky-400" />
            <h2 className="text-sm font-semibold text-slate-100">情绪周期 & 量能趋势（点击节点切换历史日）</h2>
          </div>
          <span className="text-[11px] text-slate-500">近 {trends.length} 个交易日</span>
        </div>

        <div ref={trendRef} className="mt-1 h-44 w-full" />

        {/* 借鉴 a-share-daily 的“市场心电图”快速切换条 */}
        <div className="mt-2 border-t border-slate-800/80 pt-2.5">
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
            <span>大A情绪心电图（红热绿冷 · 点击直达当日复盘）</span>
            <span className="tabular-nums text-slate-500">当前：{data.date}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {trends.map((t) => {
              const active = t.date === data.date;
              const blockColor =
                t.sentimentScore >= 70
                  ? 'bg-[#ff4d5a]/85 text-white'
                  : t.sentimentScore >= 55
                    ? 'bg-orange-500/70 text-white'
                    : t.sentimentScore >= 40
                      ? 'bg-amber-500/50 text-amber-100'
                      : t.sentimentScore >= 25
                        ? 'bg-teal-500/50 text-teal-100'
                        : 'bg-[#16c784]/75 text-slate-950';
              return (
                <button
                  key={t.date}
                  type="button"
                  onClick={() => onSelectDate(t.date)}
                  title={`${t.date} | 情绪 ${t.sentimentScore}分(${t.sentimentStage}) | 涨停 ${t.limitUpCount} 跌停 ${t.limitDownCount}`}
                  className={`flex flex-col items-center rounded-md px-2 py-1 text-[10px] font-medium tabular-nums transition ${blockColor} ${
                    active ? 'ring-2 ring-sky-400 ring-offset-1 ring-offset-[#090d14]' : 'opacity-80 hover:opacity-100'
                  }`}
                >
                  <span>{t.date.slice(5)}</span>
                  <span className="font-bold">{t.sentimentScore}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
