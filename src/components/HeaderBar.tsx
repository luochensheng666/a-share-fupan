import {
  Activity,
  Briefcase,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  LayoutDashboard,
  Radio,
  ShieldCheck,
} from 'lucide-react';
import type { PositionTrafficLight } from '../types/discipline';
import type { DailyReviewData } from '../types/market';
import { stageBadgeStyle } from '../utils/format';

export type ActivePage = 'market' | 'news' | 'portfolio' | 'discipline';

interface HeaderBarProps {
  activePage: ActivePage;
  onChangePage: (page: ActivePage) => void;
  holdingCount: number;
  newsPolarCount: number;
  trafficLight?: PositionTrafficLight;
  availableDates: string[];
  selectedDate: string;
  onSelectDate: (date: string) => void;
  data: DailyReviewData | null;
  onExportMarkdown: () => void;
}

export function HeaderBar({
  activePage,
  onChangePage,
  holdingCount,
  newsPolarCount,
  trafficLight,
  availableDates,
  selectedDate,
  onSelectDate,
  data,
  onExportMarkdown,
}: HeaderBarProps) {
  const currentIdx = availableDates.indexOf(selectedDate);
  const hasPrev = currentIdx >= 0 && currentIdx < availableDates.length - 1;
  const hasNext = currentIdx > 0;

  const lightDot =
    trafficLight?.level === 'red'
      ? 'bg-[#ff4d5a]'
      : trafficLight?.level === 'yellow'
        ? 'bg-amber-400'
        : 'bg-[#16c784]';

  return (
    <>
      <header
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
        className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#090d14]/95 backdrop-blur-md"
      >
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 sm:gap-3 sm:px-6">
          {/* 左侧品牌标题 */}
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-rose-500/35 bg-gradient-to-br from-rose-500/20 to-amber-500/10 text-rose-400 shadow-inner sm:h-9 sm:w-9">
              <Activity className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold tracking-tight text-slate-100 sm:text-lg">大A每日复盘终端</h1>
                {data && (
                  <span
                    className={`hidden items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium xl:inline-flex ${stageBadgeStyle(data.sentiment.stageColor)}`}
                  >
                    {data.sentiment.stage} · {data.sentiment.score}分
                  </span>
                )}
              </div>
              <p className="hidden text-[11px] text-slate-400 sm:block">
                大盘情绪 / 7×24 快讯 / 持仓生命线 / 防亏纪律护栏
              </p>
            </div>
          </div>

          {/* 中间主视图切换 Tab（桌面和平板显示；手机端在底部固定 4-Tab App 导航栏） */}
          <nav className="hidden items-center rounded-xl border border-slate-800 bg-slate-900/90 p-1 text-xs md:flex">
            <button
              type="button"
              onClick={() => onChangePage('market')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                activePage === 'market' ? 'bg-slate-800 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <LayoutDashboard className="h-3.5 w-3.5 text-rose-400" />
              大盘复盘
            </button>
            <button
              type="button"
              onClick={() => onChangePage('news')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                activePage === 'news' ? 'bg-slate-800 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Radio className="h-3.5 w-3.5 text-amber-400" />
              实时快讯
              {newsPolarCount > 0 && (
                <span className="rounded-full bg-rose-500/20 px-1.5 py-0.2 text-[10px] font-bold text-rose-300 tabular-nums">
                  {newsPolarCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => onChangePage('portfolio')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                activePage === 'portfolio' ? 'bg-slate-800 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Briefcase className="h-3.5 w-3.5 text-sky-400" />
              我的持仓
              {holdingCount > 0 && (
                <span className="rounded-full bg-sky-500/20 px-1.5 py-0.2 text-[10px] font-bold text-sky-300 tabular-nums">
                  {holdingCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => onChangePage('discipline')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                activePage === 'discipline' ? 'bg-slate-800 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              防亏护栏
              {trafficLight && <span className={`h-2 w-2 rounded-full ${lightDot}`} />}
            </button>
          </nav>

          {/* 右侧日期切换与导出按钮 */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <div className="flex items-center rounded-lg border border-slate-700/70 bg-slate-900/90 p-0.5">
              <button
                type="button"
                disabled={!hasPrev}
                onClick={() => hasPrev && onSelectDate(availableDates[currentIdx + 1])}
                title="上一交易日"
                className="rounded-md p-1 text-slate-300 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-35 sm:p-1.5"
              >
                <ChevronLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </button>

              <div className="relative flex items-center gap-1 px-1.5 sm:px-2">
                <Calendar className="hidden h-3.5 w-3.5 text-slate-400 sm:block" />
                <select
                  aria-label="选择复盘交易日"
                  value={selectedDate}
                  onChange={(e) => onSelectDate(e.target.value)}
                  className="cursor-pointer bg-transparent text-xs font-semibold text-slate-100 tabular-nums focus:outline-none sm:text-sm"
                >
                  {availableDates.map((d, idx) => (
                    <option key={d} value={d} className="bg-slate-900 text-slate-100">
                      {d} {idx === 0 ? '(最新)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                disabled={!hasNext}
                onClick={() => hasNext && onSelectDate(availableDates[currentIdx - 1])}
                title="下一交易日"
                className="rounded-md p-1 text-slate-300 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-35 sm:p-1.5"
              >
                <ChevronRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </button>
            </div>

            {data && (
              <button
                type="button"
                onClick={onExportMarkdown}
                title="导出当日复盘 Markdown"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-sky-500/50 hover:bg-slate-800 hover:text-sky-300"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">导出 MD</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* 移动端底部原生感 4-Tab 固定导航栏 */}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-slate-800/90 bg-[#0b1019]/95 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden">
        <button
          type="button"
          onClick={() => onChangePage('market')}
          className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium ${
            activePage === 'market' ? 'text-rose-400' : 'text-slate-400'
          }`}
        >
          <LayoutDashboard className="h-4 w-4" />
          <span>大盘复盘</span>
        </button>

        <button
          type="button"
          onClick={() => onChangePage('news')}
          className={`relative flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium ${
            activePage === 'news' ? 'text-amber-400' : 'text-slate-400'
          }`}
        >
          <Radio className="h-4 w-4" />
          <span>实时快讯</span>
          {newsPolarCount > 0 && (
            <span className="absolute right-[18%] top-1 rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white tabular-nums">
              {newsPolarCount > 99 ? '99+' : newsPolarCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onChangePage('portfolio')}
          className={`relative flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium ${
            activePage === 'portfolio' ? 'text-sky-400' : 'text-slate-400'
          }`}
        >
          <Briefcase className="h-4 w-4" />
          <span>我的持仓</span>
          {holdingCount > 0 && (
            <span className="absolute right-[18%] top-1 rounded-full bg-sky-500 px-1 text-[9px] font-bold text-slate-950 tabular-nums">
              {holdingCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onChangePage('discipline')}
          className={`relative flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium ${
            activePage === 'discipline' ? 'text-emerald-400' : 'text-slate-400'
          }`}
        >
          <ShieldCheck className="h-4 w-4" />
          <span>防亏护栏</span>
          {trafficLight && <span className={`absolute right-[24%] top-1.5 h-2 w-2 rounded-full ${lightDot}`} />}
        </button>
      </nav>
    </>
  );
}
