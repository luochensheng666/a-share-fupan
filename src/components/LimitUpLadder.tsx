import { useMemo, useState } from 'react';
import { AlertOctagon, ExternalLink, FileText, Layers, Search, ShieldAlert, Zap } from 'lucide-react';
import type { DailyReviewData, LimitUpStock } from '../types/market';
import { eastmoneyStockUrl, formatAmount, formatPct, pctColor } from '../utils/format';

interface LimitUpLadderProps {
  data: DailyReviewData;
}

type PoolTab = 'ladder' | 'limitUp' | 'broken' | 'limitDown';

function reasonTagColor(tag: string): string {
  if (/立案|处罚|退市|面值/.test(tag)) return 'border-emerald-400/45 bg-emerald-500/20 text-emerald-200';
  if (/冻结|拍卖|债务|诉讼|仲裁/.test(tag)) return 'border-amber-400/45 bg-amber-500/15 text-amber-200';
  if (/业绩|减持|重组/.test(tag)) return 'border-rose-400/40 bg-rose-500/15 text-rose-200';
  return 'border-slate-600/60 bg-slate-800/90 text-slate-300';
}

export function LimitUpLadder({ data }: LimitUpLadderProps) {
  const [tab, setTab] = useState<PoolTab>('ladder');
  const [keyword, setKeyword] = useState('');
  const [selectedIndustry, setSelectedIndustry] = useState<string>('全部');
  const [downReasonFilter, setDownReasonFilter] = useState<string>('全部');

  const topIndustries = useMemo(() => {
    return ['全部', ...data.sectorThemes.slice(0, 10).map((t) => t.name)];
  }, [data.sectorThemes]);

  const matchFilter = (name: string, code: string, industry: string, extra = '') => {
    const q = keyword.trim().toLowerCase();
    const okIndustry = selectedIndustry === '全部' || industry === selectedIndustry;
    const okQuery =
      !q ||
      name.toLowerCase().includes(q) ||
      code.includes(q) ||
      industry.toLowerCase().includes(q) ||
      extra.toLowerCase().includes(q);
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
    () =>
      data.limitDownPool.filter((s) =>
        matchFilter(s.name, s.code, s.industry, `${s.reasonTag || ''} ${s.reasonDetail || ''}`)
      ),
    [data.limitDownPool, keyword, selectedIndustry]
  );

  // 独立的一字跌停核心池（按连续跌停天数降序 -> 跌停封单额降序）
  const oneWordDownPool = useMemo(() => {
    return data.limitDownPool
      .filter((s) => s.isOneWord)
      .slice()
      .sort((a, b) => b.continuousDown - a.continuousDown || b.sealAmount - a.sealAmount);
  }, [data.limitDownPool]);

  const downReasonStats = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of oneWordDownPool) {
      const k = s.reasonTag || '情绪踩踏/待核实';
      map.set(k, (map.get(k) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [oneWordDownPool]);

  const visibleOneWordDown = useMemo(() => {
    if (downReasonFilter === '全部') return oneWordDownPool;
    return oneWordDownPool.filter((s) => (s.reasonTag || '情绪踩踏/待核实') === downReasonFilter);
  }, [oneWordDownPool, downReasonFilter]);

  const oneWordStats = useMemo(() => {
    const maxDays = oneWordDownPool.reduce((m, s) => Math.max(m, s.continuousDown), 0);
    const totalSeal = oneWordDownPool.reduce((sum, s) => sum + s.sealAmount, 0);
    const multiDayCount = oneWordDownPool.filter((s) => s.continuousDown >= 2).length;
    return { maxDays, totalSeal, multiDayCount };
  }, [oneWordDownPool]);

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
    <div className="space-y-4">
      {/* ==================== 1. 每日一字跌停监控（核按钮风控专板） ==================== */}
      <section className="terminal-card rounded-xl border-emerald-500/30 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/35 bg-emerald-500/15 text-[#16c784]">
              <AlertOctagon className="h-4 w-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-slate-100">每日一字跌停监控（核按钮风控榜）</h2>
                <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-[#22d393] tabular-nums">
                  共 {oneWordDownPool.length} 家
                </span>
                {oneWordStats.maxDays >= 2 && (
                  <span className="rounded-full border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200 tabular-nums">
                    最高 {oneWordStats.maxDays} 连跌停 · 连跌 {oneWordStats.multiDayCount} 家
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400">
                实时监控全天一字封死跌停股、连续跌停天数与官方公告归因（判断负反馈是否出清的核心风向标）
              </p>
            </div>
          </div>

          {oneWordDownPool.length > 0 && (
            <div className="text-right text-xs tabular-nums">
              <div className="text-[10px] text-slate-400">一字跌停合计封单</div>
              <div className="font-bold text-[#16c784]">{formatAmount(oneWordStats.totalSeal)}</div>
            </div>
          )}
        </div>

        {/* 原因分类快捷筛选胶囊 */}
        {downReasonStats.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setDownReasonFilter('全部')}
              className={`rounded-full border px-2.5 py-0.5 text-[11px] transition ${
                downReasonFilter === '全部'
                  ? 'border-emerald-400/60 bg-emerald-500/20 font-medium text-emerald-200'
                  : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
              }`}
            >
              全部原因 ({oneWordDownPool.length})
            </button>
            {downReasonStats.map(([reason, cnt]) => (
              <button
                key={reason}
                type="button"
                onClick={() => setDownReasonFilter(reason)}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] transition ${
                  downReasonFilter === reason
                    ? 'border-emerald-400/60 bg-emerald-500/20 font-medium text-emerald-200'
                    : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
                }`}
              >
                {reason} <span className="ml-0.5 opacity-75">{cnt}</span>
              </button>
            ))}
          </div>
        )}

        {/* 一字跌停详细列表 */}
        {visibleOneWordDown.length === 0 ? (
          <div className="mt-3 rounded-lg border border-dashed border-slate-800 py-6 text-center text-xs text-slate-400">
            当日无一字跌停核按钮，市场极端负反馈暂未扩散。
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-2 pr-3 font-medium">股票 / 行业</th>
                  <th className="py-2 pr-3 font-medium">连续跌停天数</th>
                  <th className="py-2 pr-3 text-right font-medium">现价 / 跌幅</th>
                  <th className="py-2 pr-3 text-right font-medium">跌停封单 / 换手</th>
                  <th className="py-2 pr-3 font-medium">核心跌停原因（官方公告归因）</th>
                  <th className="py-2 text-right font-medium">公告溯源</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {visibleOneWordDown.map((s) => (
                  <tr key={s.code} className="hover:bg-emerald-950/20">
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-1.5">
                        <a
                          href={eastmoneyStockUrl(s.code)}
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-slate-100 hover:text-emerald-300"
                        >
                          {s.name}
                        </a>
                        <span className="font-mono text-[10px] text-slate-500">{s.code}</span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-400">
                        {s.industry} · 封死 {s.lastSealTime?.slice(0, 5) || '09:25'}
                      </div>
                    </td>

                    <td className="py-2.5 pr-3">
                      <span
                        className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold ${
                          s.continuousDown >= 4
                            ? 'bg-[#16c784] text-slate-950 shadow-sm shadow-emerald-500/30'
                            : s.continuousDown >= 2
                              ? 'border border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                              : 'border border-slate-700 bg-slate-800 text-slate-300'
                        }`}
                      >
                        {s.continuousDown === 1 ? '首日一字' : `${s.continuousDown} 连跌停`}
                      </span>
                    </td>

                    <td className="py-2.5 pr-3 text-right">
                      <div className="font-semibold text-slate-100">{s.price.toFixed(2)}</div>
                      <div className="text-[10px] font-semibold text-[#16c784]">{formatPct(s.changePct)}</div>
                    </td>

                    <td className="py-2.5 pr-3 text-right">
                      <div className="font-semibold text-emerald-300">{formatAmount(s.sealAmount)}</div>
                      <div className="text-[10px] text-slate-400">换手 {s.turnoverRate.toFixed(2)}%</div>
                    </td>

                    <td className="max-w-[380px] py-2.5 pr-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${reasonTagColor(s.reasonTag || '')}`}
                        >
                          {s.reasonTag || '一字核按钮'}
                        </span>
                      </div>
                      {s.reasonDetail && (
                        <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-slate-300/90" title={s.reasonDetail}>
                          {s.reasonDetail}
                        </p>
                      )}
                    </td>

                    <td className="py-2.5 text-right">
                      {s.announcementUrl ? (
                        <a
                          href={s.announcementUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] text-sky-300 hover:border-sky-500/50 hover:text-sky-200"
                        >
                          <FileText className="h-3 w-3" />
                          公告原文
                        </a>
                      ) : (
                        <span className="text-[10px] text-slate-600">--</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ==================== 2. 连板天梯 & 完整涨跌停复盘池 ==================== */}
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
                全部跌停 ({data.limitDownPool.length})
              </button>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜代码 / 名称 / 题材 / 原因"
                className="w-48 rounded-lg border border-slate-700/80 bg-slate-900/90 py-1 pl-8 pr-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500/60 focus:outline-none"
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

        {/* 视图 4：全部跌停池（含一字标记、连跌天数与原因） */}
        {tab === 'limitDown' && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-2 pr-3 font-medium">股票</th>
                  <th className="py-2 pr-3 font-medium">形态 / 连跌</th>
                  <th className="py-2 pr-3 font-medium">行业</th>
                  <th className="py-2 pr-3 text-right font-medium">现价 / 跌幅</th>
                  <th className="py-2 pr-3 text-right font-medium">跌停封单</th>
                  <th className="py-2 pr-3 text-right font-medium">换手 / 撬板</th>
                  <th className="py-2 font-medium">跌停原因</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredLimitDown.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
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
                      <td className="py-2 pr-3">
                        <div className="flex items-center gap-1">
                          {s.isOneWord && (
                            <span className="rounded bg-[#16c784]/25 px-1.5 py-0.5 text-[10px] font-bold text-[#22d393]">
                              一字
                            </span>
                          )}
                          <span className="font-semibold text-emerald-300">{s.continuousDown}天</span>
                        </div>
                      </td>
                      <td className="py-2 pr-3 text-slate-300">{s.industry}</td>
                      <td className="py-2 pr-3 text-right">
                        <span className="text-slate-200">{s.price.toFixed(2)}</span>
                        <span className="ml-1.5 font-semibold text-[#16c784]">{formatPct(s.changePct)}</span>
                      </td>
                      <td className="py-2 pr-3 text-right text-emerald-300">{formatAmount(s.sealAmount)}</td>
                      <td className="py-2 pr-3 text-right text-slate-400">
                        {s.turnoverRate.toFixed(1)}% / {s.openTimes}次
                      </td>
                      <td className="max-w-[300px] py-2">
                        <span className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${reasonTagColor(s.reasonTag || '')}`}>
                          {s.reasonTag || `${s.industry}补跌`}
                        </span>
                        {s.reasonDetail && (
                          <div className="mt-0.5 truncate text-[10px] text-slate-400" title={s.reasonDetail}>
                            {s.reasonDetail}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
