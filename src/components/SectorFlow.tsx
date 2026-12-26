import { useState } from 'react';
import { Banknote, Compass, Flame } from 'lucide-react';
import type { DailyReviewData, SectorItem } from '../types/market';
import { eastmoneyStockUrl, formatAmount, formatPct, pctColor } from '../utils/format';

interface SectorFlowProps {
  data: DailyReviewData;
}

export function SectorFlow({ data }: SectorFlowProps) {
  const [sectorTab, setSectorTab] = useState<'industryUp' | 'conceptUp' | 'industryDown'>('industryUp');
  const [flowTab, setFlowTab] = useState<'inflow' | 'outflow'>('inflow');

  const maxThemeCount = Math.max(1, ...data.sectorThemes.map((t) => t.count));

  const currentSectors: SectorItem[] =
    sectorTab === 'industryUp'
      ? data.topIndustries
      : sectorTab === 'conceptUp'
        ? data.topConcepts
        : data.bottomIndustries;

  const currentFlows = flowTab === 'inflow' ? data.topCapitalInflow : data.topCapitalOutflow;

  return (
    <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* 左侧 4 列：涨停主线题材聚集度 */}
      <div className="terminal-card rounded-xl p-4 lg:col-span-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-orange-400" />
            <h2 className="text-sm font-semibold text-slate-100">涨停主线题材聚集</h2>
          </div>
          <span className="text-[11px] text-slate-500">按涨停家数排序</span>
        </div>

        <div className="mt-3 space-y-2.5">
          {data.sectorThemes.slice(0, 9).map((theme, idx) => {
            const widthPct = Math.max(12, Math.round((theme.count / maxThemeCount) * 100));
            return (
              <div key={theme.name} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`inline-flex h-4 w-4 items-center justify-center rounded text-[10px] font-bold ${
                        idx < 3 ? 'bg-rose-500/25 text-rose-300' : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <span className="font-medium text-slate-200">{theme.name}</span>
                  </div>
                  <div className="flex items-center gap-2 tabular-nums">
                    <span className="text-[10px] text-amber-300/90">最高 {theme.maxContinuous}板</span>
                    <span className="font-semibold text-[#ff4d5a]">{theme.count} 家</span>
                  </div>
                </div>

                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800/80">
                  <div
                    style={{ width: `${widthPct}%` }}
                    className="h-full rounded-full bg-gradient-to-r from-rose-500/80 to-amber-400/80"
                  />
                </div>

                <div className="truncate text-[11px] text-slate-400">
                  领涨：{theme.leaders.join('、')}
                </div>
              </div>
            );
          })}
          {data.sectorThemes.length === 0 && (
            <div className="py-10 text-center text-xs text-slate-500">当日暂无涨停题材聚合</div>
          )}
        </div>
      </div>

      {/* 中间 4 列：行业 / 概念板块强弱榜 */}
      <div className="terminal-card rounded-xl p-4 lg:col-span-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-sky-400" />
            <h2 className="text-sm font-semibold text-slate-100">板块强弱榜</h2>
          </div>

          <div className="flex rounded-lg border border-slate-800 bg-slate-900/90 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setSectorTab('industryUp')}
              className={`rounded px-2 py-0.5 font-medium transition ${
                sectorTab === 'industryUp' ? 'bg-rose-500/20 text-rose-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              行业领涨
            </button>
            <button
              type="button"
              onClick={() => setSectorTab('conceptUp')}
              className={`rounded px-2 py-0.5 font-medium transition ${
                sectorTab === 'conceptUp' ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              热门概念
            </button>
            <button
              type="button"
              onClick={() => setSectorTab('industryDown')}
              className={`rounded px-2 py-0.5 font-medium transition ${
                sectorTab === 'industryDown' ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              行业领跌
            </button>
          </div>
        </div>

        <div className="mt-3 space-y-1.5">
          {currentSectors.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-800 px-3 py-10 text-center text-xs text-slate-500">
              该历史回补日暂无盘后板块快照，最新交易日及后续自动更新日期将完整留档。
            </div>
          ) : (
            currentSectors.slice(0, 10).map((sec) => (
              <div
                key={sec.code}
                className="flex items-center justify-between rounded-lg border border-slate-800/70 bg-slate-900/50 px-3 py-2 text-xs hover:border-slate-700"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium text-slate-100">{sec.name}</span>
                    <span className="text-[10px] text-slate-500 tabular-nums">
                      涨{sec.upCount}/跌{sec.downCount}
                    </span>
                  </div>
                  {sec.leaderName && (
                    <div className="mt-0.5 text-[10px] text-slate-400">
                      领涨股：{sec.leaderName}{' '}
                      <span className={`tabular-nums ${pctColor(sec.leaderChangePct)}`}>
                        {formatPct(sec.leaderChangePct)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="shrink-0 text-right tabular-nums">
                  <div className={`font-semibold ${pctColor(sec.changePct)}`}>{formatPct(sec.changePct)}</div>
                  <div className={`text-[10px] ${pctColor(sec.netInflow)}`}>
                    主力 {formatAmount(sec.netInflow, true)}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* 右侧 4 列：个股主力资金流向 Top10 */}
      <div className="terminal-card rounded-xl p-4 lg:col-span-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Banknote className="h-4 w-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-slate-100">主力资金流向</h2>
          </div>

          <div className="flex rounded-lg border border-slate-800 bg-slate-900/90 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setFlowTab('inflow')}
              className={`rounded px-2 py-0.5 font-medium transition ${
                flowTab === 'inflow' ? 'bg-rose-500/20 text-rose-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              净流入 Top
            </button>
            <button
              type="button"
              onClick={() => setFlowTab('outflow')}
              className={`rounded px-2 py-0.5 font-medium transition ${
                flowTab === 'outflow' ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              净流出 Top
            </button>
          </div>
        </div>

        <div className="mt-3 space-y-1.5">
          {currentFlows.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-800 px-3 py-10 text-center text-xs text-slate-500">
              该历史回补日暂无主力资金快照，切换至最新交易日可查看完整资金榜。
            </div>
          ) : (
            currentFlows.slice(0, 10).map((st, idx) => (
              <a
                key={st.code}
                href={eastmoneyStockUrl(st.code)}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between rounded-lg border border-slate-800/70 bg-slate-900/50 px-3 py-2 text-xs transition hover:border-slate-700 hover:bg-slate-900"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="w-4 text-center font-mono text-[11px] text-slate-500">{idx + 1}</span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-medium text-slate-100">{st.name}</span>
                      <span className="font-mono text-[10px] text-slate-500">{st.code}</span>
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {st.industry} · 成交 {formatAmount(st.amount)}
                    </div>
                  </div>
                </div>

                <div className="shrink-0 text-right tabular-nums">
                  <div className={`font-semibold ${pctColor(st.netInflow)}`}>{formatAmount(st.netInflow, true)}</div>
                  <div className={`text-[10px] ${pctColor(st.changePct)}`}>
                    {formatPct(st.changePct)} · 净占比 {st.netInflowRatio.toFixed(1)}%
                  </div>
                </div>
              </a>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
