import { ArrowDownRight, ArrowUpRight, BarChart3, Flame } from 'lucide-react';
import type { DailyReviewData } from '../types/market';
import { formatAmount, formatAmountShortYi, formatPct, pctBgBadge, pctColor } from '../utils/format';

interface MarketOverviewProps {
  data: DailyReviewData;
}

export function MarketOverview({ data }: MarketOverviewProps) {
  const { indices, breadth } = data;
  const upPct = breadth.total > 0 ? (breadth.up / breadth.total) * 100 : 0;
  const flatPct = breadth.total > 0 ? (breadth.flat / breadth.total) * 100 : 0;
  const downPct = breadth.total > 0 ? (breadth.down / breadth.total) * 100 : 0;

  return (
    <section className="space-y-3">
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
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/25">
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
    </section>
  );
}
