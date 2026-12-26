import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Radio } from 'lucide-react';
import type { LiveNewsItem } from '../types/news';
import type { HoldingItem } from '../types/portfolio';

interface BreakingNewsTickerProps {
  news: LiveNewsItem[];
  holdings: HoldingItem[];
  onOpenNewsPage: () => void;
}

export function BreakingNewsTicker({ news, holdings, onOpenNewsPage }: BreakingNewsTickerProps) {
  const [idx, setIdx] = useState(0);
  const [paused, setPaused] = useState(false);

  const holdingCodes = useMemo(() => new Set(holdings.map((h) => h.code)), [holdings]);
  const holdingNames = useMemo(() => holdings.map((h) => h.name).filter(Boolean), [holdings]);

  // 优先展示：命中持仓 / 利好 / 利空 / 官方重磅；若数量少则补齐最新快讯
  const highlights = useMemo(() => {
    const scored = news.filter(
      (item) =>
        item.isImportant ||
        item.sentiment !== 'neutral' ||
        item.relatedCodes.some((c) => holdingCodes.has(c)) ||
        holdingNames.some((n) => item.summary.includes(n))
    );
    const list = scored.length >= 3 ? scored.slice(0, 12) : news.slice(0, 10);
    return list;
  }, [news, holdingCodes, holdingNames]);

  useEffect(() => {
    if (paused || highlights.length <= 1) return;
    const timer = window.setInterval(() => {
      setIdx((prev) => (prev + 1) % highlights.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [paused, highlights.length]);

  if (highlights.length === 0) return null;

  const current = highlights[idx % highlights.length];
  const hitsHolding =
    current.relatedCodes.some((c) => holdingCodes.has(c)) ||
    holdingNames.some((n) => current.summary.includes(n));

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="terminal-card flex flex-wrap items-center justify-between gap-2.5 rounded-xl border-slate-700/70 px-3.5 py-2 text-xs"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-rose-500/35 bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-300">
          <Radio className="h-3 w-3 animate-pulse" />
          7x24 快讯
        </span>

        {/* 情绪/持仓徽章 */}
        <div className="flex shrink-0 items-center gap-1">
          {hitsHolding && (
            <span className="rounded bg-amber-500/25 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
              命中持仓
            </span>
          )}
          {current.sentiment === 'bullish' && (
            <span className="rounded bg-[#ff4d5a]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#ff5c68]">
              利好
            </span>
          )}
          {current.sentiment === 'bearish' && (
            <span className="rounded bg-[#16c784]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#22d393]">
              利空
            </span>
          )}
          {current.isImportant && (
            <span className="rounded bg-rose-500/30 px-1.5 py-0.5 text-[10px] font-bold text-rose-200">
              重磅
            </span>
          )}
        </div>

        <span className="shrink-0 font-mono text-[11px] text-slate-500 tabular-nums">
          {current.showTime.slice(11, 16)}
        </span>

        <button
          type="button"
          onClick={onOpenNewsPage}
          className="min-w-0 flex-1 truncate text-left font-medium text-slate-200 transition hover:text-white"
          title={current.summary}
        >
          {current.title}
        </button>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <span className="hidden text-[10px] text-slate-500 tabular-nums sm:inline">
          {(idx % highlights.length) + 1}/{highlights.length}
        </span>
        <button
          type="button"
          onClick={() => setIdx((prev) => (prev - 1 + highlights.length) % highlights.length)}
          title="上一条"
          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setIdx((prev) => (prev + 1) % highlights.length)}
          title="下一条"
          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onOpenNewsPage}
          className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-sky-300 transition hover:border-sky-500/50 hover:bg-slate-800"
        >
          全部实时快讯
          <ArrowRight className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}
