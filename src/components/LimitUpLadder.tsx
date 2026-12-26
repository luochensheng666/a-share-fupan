import { useMemo, useState } from 'react';
import { ExternalLink, Layers, Search, ShieldAlert, Zap } from 'lucide-react';
import type { DailyReviewData, LimitUpStock } from '../types/market';
import { eastmoneyStockUrl, formatAmount, formatPct, pctColor } from '../utils/format';

interface LimitUpLadderProps {
  data: DailyReviewData;
}

type PoolTab = 'ladder' | 'limitUp' | 'broken' | 'limitDown';

export function LimitUpLadder({ data }: LimitUpLadderProps) {
  const [tab, setTab] = useState<PoolTab>('ladder');
  const [keyword, setKeyword] = useState('');
  const [selectedIndustry, setSelectedIndustry] = useState<string>('全部');

  const topIndustries = useMemo(() => {
    return ['全部', ...data.sectorThemes.slice(0, 10).map((t) => t.name)];
  }, [data.sectorThemes]);

  const matchFilter = (name: string, code: string, industry: string) => {
    const q = keyword.trim().toLowerCase();
    const okIndustry = selectedIndustry === '全部' || industry === selectedIndustry;
    const okQuery = !q || name.toLowerCase().includes(q) || code.includes(q) || industry.toLowerCase().includes(q);
    return okIndustry && okQuery;
  };

  const filteredLimitUp = useMemo(
    () => data.limitUpPool.filter((s) => matchFilter(s.name, s.code, s.industry)),
    [data.limitUpPool, keyword, selectedIndustry]
  );

  const filteredBroken = useMemo(
    () => data.brokenPool.filter((s) => matchFilter(s.name, s.code, s.industry)),
    [data.brokenPool, keyword, selectedIndustry]
  );

  const filteredLimitDown = useMemo(
    () => data.limitDownPool.filter((s) => matchFilter(s.name, s.code, s.industry)),
    [data.limitDownPool, keyword, selectedIndustry]
  );

  // 按连板高度分组（倒序）
  const ladderGroups = useMemo(() => {
    const groups = new Map<number, LimitUpStock[]>();
    for (const s of filteredLimitUp) {
      const key = s.continuous;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(s);
    }
    return Array.from(groups.entries())
      .sort((a, b) => b[0] - a[0])
      .map(([level, list]) => ({
        level,
        stocks: list.sort((a, b) => a.firstSealTime.localeCompare(b.firstSealTime)),
      }));
  }, [filteredLimitUp]);

  return (
    <section className="terminal-card rounded-xl p-4">
      {/* 顶部标题与 Tab */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-rose-400" />
          <h2 className="text-sm font-semibold text-slate-100">连板天梯 & 涨跌停复盘池</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-slate-800 bg-slate-900/90 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setTab('ladder')}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                tab === 'ladder' ? 'bg-rose-500/20 text-rose-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              连板天梯 ({data.limitUpPool.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('limitUp')}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                tab === 'limitUp' ? 'bg-rose-500/20 text-rose-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              涨停明细 ({data.limitUpPool.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('broken')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
                tab === 'broken' ? 'bg-amber-500/20 text-amber-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Zap className="h-3 w-3" />
              炸板池 ({data.brokenPool.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('limitDown')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
                tab === 'limitDown' ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ShieldAlert className="h-3 w-3" />
              跌停池 ({data.limitDownPool.length})
            </button>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜代码 / 名称 / 题材"
              className="w-44 rounded-lg border border-slate-700/80 bg-slate-900/90 py-1 pl-8 pr-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500/60 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* 题材快捷筛选栏 */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {topIndustries.map((ind) => {
          const active = selectedIndustry === ind;
          const themeInfo = data.sectorThemes.find((t) => t.name === ind);
          return (
            <button
              key={ind}
              type="button"
              onClick={() => setSelectedIndustry(ind)}
              className={`rounded-full border px-2.5 py-0.5 text-[11px] transition ${
                active
                  ? 'border-rose-500/60 bg-rose-500/20 font-medium text-rose-200'
                  : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-700 hover:text-slate-200'
              }`}
            >
              {ind}
              {themeInfo ? <span className="ml-1 opacity-70">{themeInfo.count}</span> : null}
            </button>
          );
        })}
      </div>

      {/* 视图 1：连板天梯卡片 */}
      {tab === 'ladder' && (
        <div className="mt-4 space-y-3">
          {ladderGroups.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">当前筛选条件下暂无涨停个股</div>
          ) : (
            ladderGroups.map(({ level, stocks }) => (
              <div
                key={level}
                className="flex flex-col gap-2.5 rounded-lg border border-slate-800/80 bg-slate-900/45 p-3 sm:flex-row sm:items-start"
              >
                {/* 左侧高度徽章 */}
                <div className="flex shrink-0 items-center gap-2 sm:w-24 sm:flex-col sm:items-start sm:gap-1">
                  <span
                    className={`inline-flex items-center justify-center rounded-md px-2.5 py-1 text-xs font-bold tabular-nums ${
                      level >= 4
                        ? 'bg-gradient-to-r from-[#ff4d5a] to-orange-500 text-white shadow-sm shadow-rose-500/30'
                        : level >= 2
                          ? 'border border-rose-500/40 bg-rose-500/20 text-rose-300'
                          : 'border border-slate-700 bg-slate-800/90 text-slate-300'
                    }`}
                  >
                    {level === 1 ? '首板' : `${level} 连板`}
                  </span>
                  <span className="text-[11px] text-slate-500 tabular-nums">{stocks.length} 家</span>
                </div>

                {/* 右侧股票网格 */}
                <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {stocks.map((s) => (
                    <a
                      key={s.code}
                      href={eastmoneyStockUrl(s.code)}
                      target="_blank"
                      rel="noreferrer"
                      className="group rounded-lg border border-slate-800/90 bg-[#0d1320] p-2.5 transition hover:border-rose-500/45 hover:bg-slate-900"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1.5 truncate">
                          <span className="font-semibold text-slate-100 group-hover:text-rose-300">{s.name}</span>
                          <span className="font-mono text-[10px] text-slate-500">{s.code}</span>
                        </div>
                        <ExternalLink className="h-3 w-3 shrink-0 text-slate-600 opacity-0 transition group-hover:opacity-100" />
                      </div>

                      <div className="mt-1.5 flex items-center justify-between text-[11px] tabular-nums">
                        <span className="rounded bg-slate-800/90 px-1.5 py-0.5 text-slate-300">{s.industry}</span>
                        <span className="font-semibold text-[#ff4d5a]">{formatPct(s.changePct)}</span>
                      </div>

                      <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400 tabular-nums">
                        <span>首封 {s.firstSealTime.slice(0, 5)}</span>
                        <span>封单 {formatAmount(s.sealAmount)}</span>
                        <span>{s.openTimes > 0 ? `炸${s.openTimes}次` : '一字/回封稳'}</span>
                      </div>
                    </a>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 视图 2：涨停明细表 */}
      {tab === 'limitUp' && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                <th className="py-2 pr-3 font-medium">股票</th>
                <th className="py-2 pr-3 font-medium">连板 / 形态</th>
                <th className="py-2 pr-3 font-medium">题材行业</th>
                <th className="py-2 pr-3 text-right font-medium">现价</th>
                <th className="py-2 pr-3 text-right font-medium">涨幅</th>
                <th className="py-2 pr-3 text-right font-medium">封单额</th>
                <th className="py-2 pr-3 text-right font-medium">成交额</th>
                <th className="py-2 pr-3 text-right font-medium">换手率</th>
                <th className="py-2 pr-3 text-right font-medium">首封 / 末封</th>
                <th className="py-2 text-right font-medium">炸板</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredLimitUp.map((s) => (
                <tr key={s.code} className="hover:bg-slate-800/35">
                  <td className="py-2 pr-3">
                    <a
                      href={eastmoneyStockUrl(s.code)}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-slate-100 hover:text-rose-300"
                    >
                      {s.name}
                    </a>
                    <span className="ml-1.5 font-mono text-[10px] text-slate-500">{s.code}</span>
                  </td>
                  <td className="py-2 pr-3">
                    <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-rose-300">
                      {s.boardStat}
                    </span>
                  </td>
                  <td className="py-2 pr-3 text-slate-300">{s.industry}</td>
                  <td className="py-2 pr-3 text-right text-slate-200">{s.price.toFixed(2)}</td>
                  <td className="py-2 pr-3 text-right font-semibold text-[#ff4d5a]">{formatPct(s.changePct)}</td>
                  <td className="py-2 pr-3 text-right text-amber-300">{formatAmount(s.sealAmount)}</td>
                  <td className="py-2 pr-3 text-right text-slate-300">{formatAmount(s.amount)}</td>
                  <td className="py-2 pr-3 text-right text-slate-300">{s.turnoverRate.toFixed(1)}%</td>
                  <td className="py-2 pr-3 text-right text-slate-400">
                    {s.firstSealTime.slice(0, 5)} / {s.lastSealTime.slice(0, 5)}
                  </td>
                  <td className="py-2 text-right text-slate-400">{s.openTimes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 视图 3：炸板池 */}
      {tab === 'broken' && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                <th className="py-2 pr-3 font-medium">股票</th>
                <th className="py-2 pr-3 font-medium">行业</th>
                <th className="py-2 pr-3 text-right font-medium">现价</th>
                <th className="py-2 pr-3 text-right font-medium">收盘涨幅</th>
                <th className="py-2 pr-3 text-right font-medium">振幅</th>
                <th className="py-2 pr-3 text-right font-medium">成交额</th>
                <th className="py-2 pr-3 text-right font-medium">换手率</th>
                <th className="py-2 pr-3 text-right font-medium">首次触板</th>
                <th className="py-2 text-right font-medium">炸板次数</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredBroken.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    暂无炸板数据
                  </td>
                </tr>
              ) : (
                filteredBroken.map((s) => (
                  <tr key={s.code} className="hover:bg-slate-800/35">
                    <td className="py-2 pr-3">
                      <a
                        href={eastmoneyStockUrl(s.code)}
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-slate-100 hover:text-amber-300"
                      >
                        {s.name}
                      </a>
                      <span className="ml-1.5 font-mono text-[10px] text-slate-500">{s.code}</span>
                    </td>
                    <td className="py-2 pr-3 text-slate-300">{s.industry}</td>
                    <td className="py-2 pr-3 text-right text-slate-200">{s.price.toFixed(2)}</td>
                    <td className={`py-2 pr-3 text-right font-semibold ${pctColor(s.changePct)}`}>
                      {formatPct(s.changePct)}
                    </td>
                    <td className="py-2 pr-3 text-right text-slate-300">{s.amplitude.toFixed(1)}%</td>
                    <td className="py-2 pr-3 text-right text-slate-300">{formatAmount(s.amount)}</td>
                    <td className="py-2 pr-3 text-right text-slate-300">{s.turnoverRate.toFixed(1)}%</td>
                    <td className="py-2 pr-3 text-right text-slate-400">{s.firstSealTime.slice(0, 5)}</td>
                    <td className="py-2 text-right font-semibold text-amber-300">{s.openTimes}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* 视图 4：跌停池 */}
      {tab === 'limitDown' && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                <th className="py-2 pr-3 font-medium">股票</th>
                <th className="py-2 pr-3 font-medium">行业</th>
                <th className="py-2 pr-3 text-right font-medium">现价</th>
                <th className="py-2 pr-3 text-right font-medium">跌幅</th>
                <th className="py-2 pr-3 text-right font-medium">跌停封单</th>
                <th className="py-2 pr-3 text-right font-medium">成交额</th>
                <th className="py-2 pr-3 text-right font-medium">换手率</th>
                <th className="py-2 pr-3 text-right font-medium">连跌天数</th>
                <th className="py-2 text-right font-medium">撬板次数</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredLimitDown.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    暂无跌停数据
                  </td>
                </tr>
              ) : (
                filteredLimitDown.map((s) => (
                  <tr key={s.code} className="hover:bg-slate-800/35">
                    <td className="py-2 pr-3">
                      <a
                        href={eastmoneyStockUrl(s.code)}
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-slate-100 hover:text-emerald-300"
                      >
                        {s.name}
                      </a>
                      <span className="ml-1.5 font-mono text-[10px] text-slate-500">{s.code}</span>
                    </td>
                    <td className="py-2 pr-3 text-slate-300">{s.industry}</td>
                    <td className="py-2 pr-3 text-right text-slate-200">{s.price.toFixed(2)}</td>
                    <td className="py-2 pr-3 text-right font-semibold text-[#16c784]">{formatPct(s.changePct)}</td>
                    <td className="py-2 pr-3 text-right text-emerald-300">{formatAmount(s.sealAmount)}</td>
                    <td className="py-2 pr-3 text-right text-slate-300">{formatAmount(s.amount)}</td>
                    <td className="py-2 pr-3 text-right text-slate-300">{s.turnoverRate.toFixed(1)}%</td>
                    <td className="py-2 pr-3 text-right font-semibold text-emerald-300">{s.continuousDown}天</td>
                    <td className="py-2 text-right text-slate-400">{s.openTimes}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
