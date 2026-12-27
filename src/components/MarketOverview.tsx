import { ArrowDownRight, ArrowUpRight, BarChart3, Clock3, Flame, ShieldAlert } from 'lucide-react';
import type { PositionTrafficLight } from '../types/discipline';
import type { DailyReviewData, TrendPoint } from '../types/market';
import { formatAmount, formatAmountShortYi, formatPct, pctBgBadge, pctColor } from '../utils/format';

interface MarketOverviewProps {
  data: DailyReviewData;
  trends?: TrendPoint[];
  trafficLight?: PositionTrafficLight;
  onOpenDiscipline?: () => void;
}

export function MarketOverview({ data, trends = [], trafficLight, onOpenDiscipline }: MarketOverviewProps) {
  const { indices, breadth, tailThreeMin } = data;
  const upPct = breadth.total > 0 ? (breadth.up / breadth.total) * 100 : 0;
  const flatPct = breadth.total > 0 ? (breadth.flat / breadth.total) * 100 : 0;
  const downPct = breadth.total > 0 ? (breadth.down / breadth.total) * 100 : 0;

  const recentTailTrends = trends.filter((t) => typeof t.tailThreeMinRatioPct === 'number').slice(-5);
  const maxTailRatio = Math.max(1.8, ...recentTailTrends.map((t) => t.tailThreeMinRatioPct || 0));

  return (
    <section className="space-y-3">
      {/* 今日大盘水温 -> 新手仓位红绿灯护栏 */}
      {trafficLight && (
        <div
          className={`terminal-card flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 ${
            trafficLight.level === 'red'
              ? 'border-rose-500/45 bg-gradient-to-r from-rose-500/12 via-slate-900/95 to-slate-900/90'
              : trafficLight.level === 'yellow'
                ? 'border-amber-500/40 bg-gradient-to-r from-amber-500/10 via-slate-900/95 to-slate-900/90'
                : 'border-emerald-500/40 bg-gradient-to-r from-emerald-500/10 via-slate-900/95 to-slate-900/90'
          }`}
        >
          <div className="flex min-w-0 flex-1 items-start gap-3">
            {/* 呼吸交通信号灯 */}
            <div className="mt-0.5 flex shrink-0 items-center gap-1 rounded-full border border-slate-700/80 bg-slate-950/90 px-2 py-1.5">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  trafficLight.level === 'red' ? 'animate-pulse bg-[#ff4d5a] shadow-[0_0_8px_#ff4d5a]' : 'bg-slate-800'
                }`}
              />
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  trafficLight.level === 'yellow' ? 'animate-pulse bg-amber-400 shadow-[0_0_8px_#fbbf24]' : 'bg-slate-800'
                }`}
              />
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  trafficLight.level === 'green' ? 'animate-pulse bg-[#16c784] shadow-[0_0_8px_#16c784]' : 'bg-slate-800'
                }`}
              />
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`text-xs font-bold sm:text-sm ${
                    trafficLight.level === 'red'
                      ? 'text-rose-300'
                      : trafficLight.level === 'yellow'
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                  }`}
                >
                  大盘仓位信号：{trafficLight.title}
                </span>
                <span className="rounded-md border border-slate-700 bg-slate-900/90 px-2 py-0.5 text-[11px] font-bold text-slate-100 tabular-nums">
                  建议总仓位 ≤ {trafficLight.maxTotalPosPct}% · 单票 ≤ {trafficLight.maxSinglePosPct}%
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">{trafficLight.actionSummary}</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {trafficLight.reasons.map((r) => (
                  <span key={r} className="rounded bg-slate-800/80 px-1.5 py-0.5 text-[10px] text-slate-400">
                    {r}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {onOpenDiscipline && (
            <button
              type="button"
              onClick={onOpenDiscipline}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-amber-300 transition hover:border-amber-500/50 hover:bg-slate-800"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              买前冷静清单 / 定仓
            </button>
          )}
        </div>
      )}

      {/* 6 大核心指数卡片 */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {indices.map((idx) => {
          const isUp = idx.changePct >= 0;
          return (
            <div
              key={idx.code}
              className="terminal-card terminal-card-hover relative overflow-hidden rounded-xl p-3.5"
            >
              <div
                className={`pointer-events-none absolute inset-x-0 top-0 h-[2px] ${
                  idx.changePct > 0
                    ? 'bg-gradient-to-r from-transparent via-[#ff4d5a]/80 to-transparent'
                    : idx.changePct < 0
                      ? 'bg-gradient-to-r from-transparent via-[#16c784]/80 to-transparent'
                      : 'bg-slate-700'
                }`}
              />
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-300">{idx.name}</span>
                <span className="font-mono text-[10px] text-slate-500">{idx.code}</span>
              </div>

              <div className={`mt-1.5 text-xl font-bold tracking-tight tabular-nums ${pctColor(idx.changePct)}`}>
                {idx.close.toFixed(2)}
              </div>

              <div className="mt-1 flex items-center justify-between text-xs tabular-nums">
                <span
                  className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[11px] font-semibold ${pctBgBadge(idx.changePct)}`}
                >
                  {isUp ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
                  {formatPct(idx.changePct)}
                </span>
                <span className="text-[11px] text-slate-400">
                  {idx.change > 0 ? '+' : ''}
                  {idx.change.toFixed(2)}
                </span>
              </div>

              <div className="mt-2 flex items-center justify-between border-t border-slate-800/80 pt-1.5 text-[11px] text-slate-400 tabular-nums">
                <span>成交额</span>
                <span className="font-medium text-slate-300">{formatAmount(idx.amount)}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* 两市成交额放缩量 + 全市场涨跌分布条 */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* 量能面板 */}
        <div className="terminal-card flex flex-wrap items-center justify-between gap-4 rounded-xl px-4 py-3 lg:col-span-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-amber-500/25 bg-amber-500/10 text-amber-400">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[11px] text-slate-400">沪深两市成交额</div>
              <div className="flex items-baseline gap-2">
                <span className="text-xl font-bold text-slate-100 tabular-nums">
                  {formatAmount(breadth.totalAmount)}
                </span>
                {breadth.allAmount > breadth.totalAmount && (
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    含北交所 {formatAmount(breadth.allAmount)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="text-right">
            <div className="text-[11px] text-slate-400">较上一交易日</div>
            <div className={`mt-0.5 text-sm font-semibold tabular-nums ${pctColor(breadth.amountDelta)}`}>
              {breadth.amountDelta >= 0 ? '放量 ' : '缩量 '}
              {formatAmountShortYi(Math.abs(breadth.amountDelta))}
              <span className="ml-1 text-xs opacity-85">({formatPct(breadth.amountDeltaPct)})</span>
            </div>
          </div>
        </div>

        {/* 涨跌家数分布 */}
        <div className="terminal-card flex flex-col justify-center rounded-xl px-4 py-3 lg:col-span-7">
          {breadth.total > 0 ? (
            <>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 font-medium text-slate-200">
                  <Flame className="h-3.5 w-3.5 text-rose-400" />
                  <span>全市场涨跌分布（沪深北 {breadth.total} 家）</span>
                </div>
                <div className="flex items-center gap-4 tabular-nums">
                  <span className="font-semibold text-[#ff4d5a]">
                    上涨 {breadth.up} <span className="text-[11px] opacity-80">({breadth.upRatio.toFixed(1)}%)</span>
                  </span>
                  <span className="text-slate-400">平盘 {breadth.flat}</span>
                  <span className="font-semibold text-[#16c784]">下跌 {breadth.down}</span>
                </div>
              </div>
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-800/90">
                <div
                  style={{ width: `${upPct}%` }}
                  className="bg-gradient-to-r from-[#ff4d5a] to-[#ff6b76] transition-all duration-500"
                  title={`上涨 ${breadth.up} 家`}
                />
                <div
                  style={{ width: `${flatPct}%` }}
                  className="bg-slate-500/70 transition-all duration-500"
                  title={`平盘 ${breadth.flat} 家`}
                />
                <div
                  style={{ width: `${downPct}%` }}
                  className="bg-gradient-to-r from-[#12b375] to-[#16c784] transition-all duration-500"
                  title={`下跌 ${breadth.down} 家`}
                />
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>当前为历史回补日快照（无盘中实时全市场涨跌家数），请结合下方涨停/跌停/炸板与封板率评估市场宽度。</span>
            </div>
          )}
        </div>
      </div>

      {/* 尾盘 3 分钟（14:57~15:00 收盘集合竞价）成交占全天比例监控 */}
      {tailThreeMin && (
        <div className="terminal-card rounded-xl px-4 py-3.5">
          <div className="grid grid-cols-1 items-center gap-4 lg:grid-cols-12">
            {/* 左：两市尾盘 3 分钟总占比与方向 */}
            <div className="flex items-center justify-between gap-3 lg:col-span-4 lg:border-r lg:border-slate-800/80 lg:pr-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-sky-500/30 bg-sky-500/10 text-sky-400">
                  <Clock3 className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                    <span>尾盘3分钟占全天成交比</span>
                    <span
                      className={`rounded border px-1.5 py-0.2 text-[10px] font-semibold ${
                        tailThreeMin.signal === '显著异动'
                          ? 'border-rose-500/45 bg-rose-500/20 text-rose-300'
                          : tailThreeMin.signal === '小幅活跃'
                            ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                            : 'border-slate-700 bg-slate-800 text-slate-300'
                      }`}
                    >
                      {tailThreeMin.signal}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-baseline gap-2 tabular-nums">
                    <span className="text-2xl font-extrabold text-sky-300">
                      {tailThreeMin.totalRatioPct.toFixed(2)}%
                    </span>
                    <span className="text-xs text-slate-300">
                      {formatAmount(tailThreeMin.totalTailAmount)}
                    </span>
                    {tailThreeMin.deltaRatioPct !== 0 && (
                      <span className={`text-[11px] font-medium ${pctColor(tailThreeMin.deltaRatioPct)}`}>
                        较昨 {tailThreeMin.deltaRatioPct > 0 ? '+' : ''}
                        {tailThreeMin.deltaRatioPct.toFixed(2)}%
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <span
                className={`shrink-0 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                  tailThreeMin.direction === '抢筹拉升'
                    ? 'border-[#ff4d5a]/40 bg-[#ff4d5a]/15 text-[#ff5c68]'
                    : tailThreeMin.direction === '砸盘压尾'
                      ? 'border-[#16c784]/40 bg-[#16c784]/15 text-[#22d393]'
                      : 'border-slate-700 bg-slate-800/80 text-slate-300'
                }`}
              >
                {tailThreeMin.direction}
              </span>
            </div>

            {/* 中：4 大核心指数尾盘 3 分钟明细 */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:col-span-5">
              {tailThreeMin.indices.map((item) => (
                <div
                  key={item.code}
                  className="rounded-lg border border-slate-800/90 bg-slate-900/65 px-2.5 py-1.5 tabular-nums"
                >
                  <div className="flex items-center justify-between text-[10px] text-slate-400">
                    <span>{item.name}</span>
                    <span className={pctColor(item.tailMovePct)}>
                      {item.tailMovePct > 0 ? '+' : ''}
                      {item.tailMovePct.toFixed(2)}%
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-baseline justify-between">
                    <span className="text-sm font-bold text-slate-100">{item.ratioPct.toFixed(2)}%</span>
                    <span className="text-[10px] text-slate-400">{formatAmount(item.tailAmount)}</span>
                  </div>
                </div>
              ))}
            </div>

            {/* 右：近 5 日尾盘 3 分钟占比迷你柱状对比 */}
            <div className="lg:col-span-3 lg:border-l lg:border-slate-800/80 lg:pl-4">
              <div className="mb-1.5 flex items-center justify-between text-[10px] text-slate-400">
                <span>近 5 日尾盘3分钟占比趋势</span>
                <span>14:57~15:00</span>
              </div>
              {recentTailTrends.length > 0 ? (
                <div className="flex h-12 items-end gap-2">
                  {recentTailTrends.map((t) => {
                    const ratio = t.tailThreeMinRatioPct || 0;
                    const heightPct = Math.max(18, Math.min(100, Math.round((ratio / maxTailRatio) * 100)));
                    const active = t.date === data.date;
                    return (
                      <div key={t.date} className="flex flex-1 flex-col items-center gap-0.5 tabular-nums">
                        <span className={`text-[9px] font-semibold ${active ? 'text-sky-300' : 'text-slate-400'}`}>
                          {ratio.toFixed(2)}%
                        </span>
                        <div className="flex h-6 w-full items-end rounded bg-slate-800/70 p-0.5">
                          <div
                            style={{ height: `${heightPct}%` }}
                            className={`w-full rounded-sm ${
                              active
                                ? 'bg-gradient-to-t from-sky-500 to-cyan-300'
                                : ratio >= 2.0
                                  ? 'bg-rose-500/70'
                                  : 'bg-slate-600/80'
                            }`}
                          />
                        </div>
                        <span className="text-[9px] text-slate-500">{t.date.slice(5)}</span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="text-[11px] text-slate-500">持续归档中...</div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
