import { useMemo, useState } from 'react';
import {
  AlertOctagon,
  ExternalLink,
  FileText,
  Flame,
  Layers,
  Search,
  ShieldAlert,
  Sparkles,
  Zap,
} from 'lucide-react';
import type { DailyReviewData, LimitUpStock } from '../types/market';
import { eastmoneyStockUrl, formatAmount, formatPct, pctColor } from '../utils/format';

interface LimitUpLadderProps {
  data: DailyReviewData;
}

type PoolTab = 'upTable' | 'ladder' | 'broken' | 'limitDown';

function downReasonColor(tag: string): string {
  if (/立案|处罚|退市|面值/.test(tag)) return 'border-emerald-400/45 bg-emerald-500/20 text-emerald-200';
  if (/冻结|拍卖|债务|诉讼|仲裁/.test(tag)) return 'border-amber-400/45 bg-amber-500/15 text-amber-200';
  if (/业绩|减持|重组/.test(tag)) return 'border-rose-400/40 bg-rose-500/15 text-rose-200';
  return 'border-slate-600/60 bg-slate-800/90 text-slate-300';
}

function upReasonColor(tag: string): string {
  if (/并购|重组|业绩|订单|突破/.test(tag)) return 'border-rose-400/45 bg-rose-500/20 text-rose-200';
  if (/主线共振|连板/.test(tag)) return 'border-amber-400/45 bg-amber-500/15 text-amber-200';
  return 'border-slate-600/60 bg-slate-800/90 text-slate-300';
}

function outlookBadge(level?: 'high' | 'medium' | 'low'): string {
  if (level === 'high') return 'border-[#ff4d5a]/50 bg-[#ff4d5a]/20 text-[#ff6b76]';
  if (level === 'medium') return 'border-amber-400/45 bg-amber-500/15 text-amber-200';
  return 'border-slate-600/60 bg-slate-800/90 text-slate-300';
}

function bottomBadge(level?: 'forbid' | 'avoid' | 'watch'): string {
  if (level === 'forbid') return 'border-rose-500/55 bg-rose-500/20 text-rose-200';
  if (level === 'avoid') return 'border-amber-500/45 bg-amber-500/15 text-amber-200';
  return 'border-sky-500/40 bg-sky-500/15 text-sky-200';
}

export function LimitUpLadder({ data }: LimitUpLadderProps) {
  const [tab, setTab] = useState<PoolTab>('upTable');
  const [keyword, setKeyword] = useState('');
  const [upQuickFilter, setUpQuickFilter] = useState<string>('全部');
  const [downReasonFilter, setDownReasonFilter] = useState<string>('全部');

  const topIndustries = useMemo(() => {
    return data.sectorThemes.slice(0, 8).map((t) => t.name);
  }, [data.sectorThemes]);

  // 前端防御性按 code 严格去重，确保任何情况下都不会出现重复股票或 React duplicate-key 残留
  const uniqueLimitUpPool = useMemo(() => {
    const map = new Map<string, LimitUpStock>();
    for (const s of data.limitUpPool) {
      if (s.code && !map.has(s.code)) map.set(s.code, s);
    }
    return Array.from(map.values());
  }, [data.limitUpPool]);

  const uniqueBrokenPool = useMemo(() => {
    const seen = new Set<string>();
    return data.brokenPool.filter((s) => {
      if (!s.code || seen.has(s.code)) return false;
      seen.add(s.code);
      return true;
    });
  }, [data.brokenPool]);

  const uniqueLimitDownPool = useMemo(() => {
    const seen = new Set<string>();
    return data.limitDownPool.filter((s) => {
      if (!s.code || seen.has(s.code)) return false;
      seen.add(s.code);
      return true;
    });
  }, [data.limitDownPool]);

  const upStats = useMemo(() => {
    const highCount = uniqueLimitUpPool.filter((s) => s.outlookLevel === 'high').length;
    const lowBuyCount = uniqueLimitUpPool.filter((s) => s.lowBuyCandidate).length;
    const maxBoard = uniqueLimitUpPool.reduce((m, s) => Math.max(m, s.continuous), 0);
    const totalSeal = uniqueLimitUpPool.reduce((sum, s) => sum + s.sealAmount, 0);
    return { highCount, lowBuyCount, maxBoard, totalSeal };
  }, [uniqueLimitUpPool]);

  const matchSearch = (text: string) => {
    const q = keyword.trim().toLowerCase();
    return !q || text.toLowerCase().includes(q);
  };

  const filteredLimitUp = useMemo(() => {
    return uniqueLimitUpPool.filter((s) => {
      if (upQuickFilter === '延续概率偏高' && s.outlookLevel !== 'high') return false;
      if (upQuickFilter === 'PDF首板回调池' && !s.lowBuyCandidate) return false;
      if (
        upQuickFilter !== '全部' &&
        upQuickFilter !== '延续概率偏高' &&
        upQuickFilter !== 'PDF首板回调池' &&
        s.industry !== upQuickFilter
      ) {
        return false;
      }
      return matchSearch(
        `${s.name} ${s.code} ${s.industry} ${s.reasonTag || ''} ${s.reasonDetail || ''} ${s.outlookComment || ''}`
      );
    });
  }, [uniqueLimitUpPool, upQuickFilter, keyword]);

  const filteredBroken = useMemo(
    () => uniqueBrokenPool.filter((s) => matchSearch(`${s.name} ${s.code} ${s.industry}`)),
    [uniqueBrokenPool, keyword]
  );

  const filteredLimitDown = useMemo(
    () =>
      uniqueLimitDownPool.filter((s) =>
        matchSearch(`${s.name} ${s.code} ${s.industry} ${s.reasonTag || ''} ${s.reasonDetail || ''} ${s.bottomComment || ''}`)
      ),
    [uniqueLimitDownPool, keyword]
  );

  // 独立的一字跌停核心池
  const oneWordDownPool = useMemo(() => {
    return uniqueLimitDownPool
      .filter((s) => s.isOneWord)
      .slice()
      .sort((a, b) => b.continuousDown - a.continuousDown || b.sealAmount - a.sealAmount);
  }, [uniqueLimitDownPool]);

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

  // 按连板高度分组（用于天梯卡片视图）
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
      {/* ==================== 1. 每日一字跌停监控（含“能否抄底”风控见解） ==================== */}
      <section className="terminal-card rounded-xl border-emerald-500/30 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/35 bg-emerald-500/15 text-[#16c784]">
              <AlertOctagon className="h-4 w-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-slate-100">每日一字跌停监控（核按钮风控 & 能否抄底研判）</h2>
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
                实时监控全天一字封死跌停股、连续跌停天数、官方公告归因及风控抄底评估（严防接飞刀与下跌诱多）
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

        {/* 一字跌停详细表（新增「能否抄底」风控见解列） */}
        {visibleOneWordDown.length === 0 ? (
          <div className="mt-3 rounded-lg border border-dashed border-slate-800 py-6 text-center text-xs text-slate-400">
            当日无一字跌停核按钮，市场极端负反馈暂未扩散。
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-2 pr-3 font-medium">股票 / 行业</th>
                  <th className="py-2 pr-3 font-medium">连续跌停天数</th>
                  <th className="py-2 pr-3 text-right font-medium">现价 / 跌幅</th>
                  <th className="py-2 pr-3 text-right font-medium">跌停封单 / 换手</th>
                  <th className="py-2 pr-3 font-medium">核心跌停原因（官方公告）</th>
                  <th className="py-2 pr-3 font-medium">能否抄底（风控独立见解）</th>
                  <th className="py-2 text-right font-medium">溯源</th>
                </tr>
              </thead>
              <tbody key={`yizi-${data.date}`} className="divide-y divide-slate-800/60">
                {visibleOneWordDown.map((s) => (
                  <tr key={`yizi-${data.date}-${s.code}`} className="hover:bg-emerald-950/20">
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

                    <td className="max-w-[270px] py-2.5 pr-3">
                      <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${downReasonColor(s.reasonTag || '')}`}>
                        {s.reasonTag || '一字核按钮'}
                      </span>
                      {s.reasonDetail && (
                        <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-slate-300/90" title={s.reasonDetail}>
                          {s.reasonDetail}
                        </p>
                      )}
                    </td>

                    <td className="max-w-[280px] py-2.5 pr-3">
                      <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${bottomBadge(s.bottomLevel)}`}>
                        {s.bottomLevel === 'forbid' ? '🚫 ' : s.bottomLevel === 'avoid' ? '🛑 ' : '⚠️ '}
                        {s.bottomTag || '暂勿抄底'}
                      </span>
                      {s.bottomComment && (
                        <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-slate-300/90" title={s.bottomComment}>
                          {s.bottomComment}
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
                          公告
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

      {/* ==================== 2. 每日涨停监控（与一字跌停一致的表格式 + “能否延续”独立研判） ==================== */}
      <section className="terminal-card rounded-xl border-rose-500/30 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-rose-500/35 bg-rose-500/15 text-[#ff4d5a]">
              <Flame className="h-4 w-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-slate-100">每日涨停监控（延续性研判 & PDF 首板回调池）</h2>
                <span className="rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[11px] font-bold text-[#ff6b76] tabular-nums">
                  共 {uniqueLimitUpPool.length} 家
                </span>
                {upStats.maxBoard >= 2 && (
                  <span className="rounded-full border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200 tabular-nums">
                    最高 {upStats.maxBoard} 连板 · 高延续 {upStats.highCount} 家
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400">
                结合首封时间、炸板次数、封单强度、板块助攻、大盘红绿灯与 PDF 首板回调策略给出客观延续性研判（非荐股）
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-slate-800 bg-slate-900/90 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setTab('upTable')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  tab === 'upTable' ? 'bg-rose-500/20 text-rose-300' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                涨停研判表 ({uniqueLimitUpPool.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('ladder')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
                  tab === 'ladder' ? 'bg-rose-500/20 text-rose-300' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Layers className="h-3 w-3" />
                天梯卡片
              </button>
              <button
                type="button"
                onClick={() => setTab('broken')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
                  tab === 'broken' ? 'bg-amber-500/20 text-amber-300' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Zap className="h-3 w-3" />
                炸板 ({uniqueBrokenPool.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('limitDown')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
                  tab === 'limitDown' ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <ShieldAlert className="h-3 w-3" />
                全部跌停 ({uniqueLimitDownPool.length})
              </button>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜代码 / 名称 / 题材 / 见解"
                className="w-48 rounded-lg border border-slate-700/80 bg-slate-900/90 py-1 pl-8 pr-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500/60 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* 快捷策略 & 题材筛选胶囊 */}
        {(tab === 'upTable' || tab === 'ladder') && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setUpQuickFilter('全部')}
              className={`rounded-full border px-2.5 py-0.5 text-[11px] transition ${
                upQuickFilter === '全部'
                  ? 'border-rose-500/60 bg-rose-500/20 font-medium text-rose-200'
                  : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
              }`}
            >
              全部涨停 ({uniqueLimitUpPool.length})
            </button>
            <button
              type="button"
              onClick={() => setUpQuickFilter('延续概率偏高')}
              className={`rounded-full border px-2.5 py-0.5 text-[11px] transition ${
                upQuickFilter === '延续概率偏高'
                  ? 'border-[#ff4d5a]/60 bg-[#ff4d5a]/25 font-medium text-rose-100'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-300 hover:border-rose-400'
              }`}
            >
              🔥 延续概率偏高 ({upStats.highCount})
            </button>
            <button
              type="button"
              onClick={() => setUpQuickFilter('PDF首板回调池')}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] transition ${
                upQuickFilter === 'PDF首板回调池'
                  ? 'border-sky-400/60 bg-sky-500/25 font-medium text-sky-100'
                  : 'border-sky-500/30 bg-sky-500/10 text-sky-300 hover:border-sky-400'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              PDF首板回调低吸池 ({upStats.lowBuyCount})
            </button>
            {topIndustries.map((ind) => {
              const cnt = data.sectorThemes.find((t) => t.name === ind)?.count || 0;
              return (
                <button
                  key={ind}
                  type="button"
                  onClick={() => setUpQuickFilter(ind)}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] transition ${
                    upQuickFilter === ind
                      ? 'border-rose-500/60 bg-rose-500/20 font-medium text-rose-200'
                      : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {ind} <span className="ml-0.5 opacity-70">{cnt}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* 视图 1（默认）：涨停板实战监控表（对齐一字跌停监控视觉与信息密度） */}
        {tab === 'upTable' && (
          <div className="mt-3 overflow-x-auto">
            {filteredLimitUp.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">当前筛选条件下暂无涨停个股</div>
            ) : (
              <table className="w-full min-w-[980px] text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-2 pr-3 font-medium">股票 / 行业 / 首封</th>
                    <th className="py-2 pr-3 font-medium">连板高度</th>
                    <th className="py-2 pr-3 text-right font-medium">现价 / 涨幅</th>
                    <th className="py-2 pr-3 text-right font-medium">封单 / 换手 / 炸板</th>
                    <th className="py-2 pr-3 font-medium">核心涨停原因（催化/主线）</th>
                    <th className="py-2 pr-3 font-medium">能否延续（客观独立见解）</th>
                    <th className="py-2 text-right font-medium">溯源</th>
                  </tr>
                </thead>
                <tbody key={`up-${data.date}-${upQuickFilter}`} className="divide-y divide-slate-800/60">
                  {filteredLimitUp.map((s) => (
                    <tr key={`up-${data.date}-${s.code}`} className="hover:bg-rose-950/15">
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-1.5">
                          <a
                            href={eastmoneyStockUrl(s.code)}
                            target="_blank"
                            rel="noreferrer"
                            className="font-semibold text-slate-100 hover:text-rose-300"
                          >
                            {s.name}
                          </a>
                          <span className="font-mono text-[10px] text-slate-500">{s.code}</span>
                        </div>
                        <div className="mt-0.5 text-[10px] text-slate-400">
                          {s.industry} · 首封 {s.firstSealTime.slice(0, 5)}
                          {s.isOneWord ? ' · 一字' : ''}
                        </div>
                      </td>

                      <td className="py-2.5 pr-3">
                        <span
                          className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold ${
                            s.continuous >= 4
                              ? 'bg-gradient-to-r from-[#ff4d5a] to-orange-500 text-white shadow-sm shadow-rose-500/30'
                              : s.continuous >= 2
                                ? 'border border-rose-500/45 bg-rose-500/20 text-rose-200'
                                : 'border border-slate-700 bg-slate-800 text-slate-300'
                          }`}
                        >
                          {s.continuous === 1 ? '首板' : `${s.continuous} 连板`}
                        </span>
                        {s.boardStat && s.continuous >= 2 && (
                          <div className="mt-0.5 text-[10px] text-slate-500">{s.boardStat}</div>
                        )}
                      </td>

                      <td className="py-2.5 pr-3 text-right">
                        <div className="font-semibold text-slate-100">{s.price.toFixed(2)}</div>
                        <div className="text-[10px] font-semibold text-[#ff4d5a]">{formatPct(s.changePct)}</div>
                      </td>

                      <td className="py-2.5 pr-3 text-right">
                        <div className="font-semibold text-amber-300">{formatAmount(s.sealAmount)}</div>
                        <div className="text-[10px] text-slate-400">
                          换手 {s.turnoverRate.toFixed(1)}% · {s.openTimes > 0 ? `炸${s.openTimes}次` : '0炸板'}
                        </div>
                      </td>

                      <td className="max-w-[260px] py-2.5 pr-3">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${upReasonColor(s.reasonTag || '')}`}>
                            {s.reasonTag || `${s.industry}涨停`}
                          </span>
                          {s.lowBuyCandidate && (
                            <span className="rounded border border-sky-400/40 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
                              回调低吸池
                            </span>
                          )}
                        </div>
                        {s.reasonDetail && (
                          <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-slate-300/90" title={s.reasonDetail}>
                            {s.reasonDetail}
                          </p>
                        )}
                      </td>

                      <td className="max-w-[290px] py-2.5 pr-3">
                        <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${outlookBadge(s.outlookLevel)}`}>
                          {s.outlookLevel === 'high' ? '🔥 ' : s.outlookLevel === 'medium' ? '⚖️ ' : '⚠️ '}
                          {s.outlookTag || '分歧待验'}
                        </span>
                        {s.outlookComment && (
                          <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-slate-300/90" title={s.outlookComment}>
                            {s.outlookComment}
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
                            公告
                          </a>
                        ) : (
                          <a
                            href={eastmoneyStockUrl(s.code)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-900 px-2 py-1 text-[10px] text-slate-400 hover:text-rose-300"
                          >
                            <ExternalLink className="h-3 w-3" />
                            行情
                          </a>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* 视图 2：连板天梯卡片（保留按高度分组预览） */}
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
                          ? 'bg-gradient-to-r from-[#ff4d5a] to-orange-500 text-white'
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
                          <span className={`rounded border px-1 py-0.2 text-[9px] font-semibold ${outlookBadge(s.outlookLevel)}`}>
                            {s.outlookTag || '待验'}
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between text-[11px] tabular-nums">
                          <span className="rounded bg-slate-800/90 px-1.5 py-0.5 text-slate-300">{s.industry}</span>
                          <span className="font-semibold text-[#ff4d5a]">{formatPct(s.changePct)}</span>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400 tabular-nums">
                          <span>首封 {s.firstSealTime.slice(0, 5)}</span>
                          <span>封单 {formatAmount(s.sealAmount)}</span>
                          <span>{s.openTimes > 0 ? `炸${s.openTimes}次` : '0炸板'}</span>
                        </div>
                      </a>
                    ))}
                  </div>
                </div>
              ))
            )}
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
                <tbody key={`zb-${data.date}`} className="divide-y divide-slate-800/60">
                {filteredBroken.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-500">
                      暂无炸板数据
                    </td>
                  </tr>
                ) : (
                  filteredBroken.map((s) => (
                    <tr key={`zb-${data.date}-${s.code}`} className="hover:bg-slate-800/35">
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

        {/* 视图 4：全部跌停池（含一字标记、连跌天数、原因与能否抄底见解） */}
        {tab === 'limitDown' && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[920px] text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-2 pr-3 font-medium">股票</th>
                  <th className="py-2 pr-3 font-medium">形态 / 连跌</th>
                  <th className="py-2 pr-3 text-right font-medium">现价 / 跌幅</th>
                  <th className="py-2 pr-3 text-right font-medium">封单 / 换手</th>
                  <th className="py-2 pr-3 font-medium">跌停原因</th>
                  <th className="py-2 font-medium">能否抄底见解</th>
                </tr>
              </thead>
              <tbody key={`dt-${data.date}`} className="divide-y divide-slate-800/60">
                {filteredLimitDown.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      暂无跌停数据
                    </td>
                  </tr>
                ) : (
                  filteredLimitDown.map((s) => (
                    <tr key={`dt-${data.date}-${s.code}`} className="hover:bg-slate-800/35">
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
                        <div className="text-[10px] text-slate-500">{s.industry}</div>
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
                      <td className="py-2 pr-3 text-right">
                        <div className="text-slate-200">{s.price.toFixed(2)}</div>
                        <div className="text-[10px] font-semibold text-[#16c784]">{formatPct(s.changePct)}</div>
                      </td>
                      <td className="py-2 pr-3 text-right">
                        <div className="text-emerald-300">{formatAmount(s.sealAmount)}</div>
                        <div className="text-[10px] text-slate-400">换手 {s.turnoverRate.toFixed(1)}%</div>
                      </td>
                      <td className="max-w-[260px] py-2 pr-3">
                        <span className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${downReasonColor(s.reasonTag || '')}`}>
                          {s.reasonTag || `${s.industry}补跌`}
                        </span>
                        {s.reasonDetail && (
                          <div className="mt-0.5 truncate text-[10px] text-slate-400" title={s.reasonDetail}>
                            {s.reasonDetail}
                          </div>
                        )}
                      </td>
                      <td className="max-w-[280px] py-2">
                        <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${bottomBadge(s.bottomLevel)}`}>
                          {s.bottomTag || '暂勿抄底'}
                        </span>
                        {s.bottomComment && (
                          <div className="mt-0.5 line-clamp-2 text-[10px] text-slate-300" title={s.bottomComment}>
                            {s.bottomComment}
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
