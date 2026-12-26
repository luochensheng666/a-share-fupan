import { useEffect, useState } from 'react';
import { AlertTriangle, BookOpenCheck, Check, Copy, Sparkles, Wand2 } from 'lucide-react';
import type { DailyReviewData } from '../types/market';

interface AiAndNotesPanelProps {
  data: DailyReviewData;
  note: string;
  onNoteChange: (val: string) => void;
}

const TEMPLATES = {
  shortTerm: `### 今日盘面体感
- 情绪周期判断：
- 最强主线与核心标：

### 明日计划（只做计划内交易）
- 关注标的 / 买点条件：
- 持仓处理与止损位：

### 反思与纪律
- 今日是否追高/情绪化操作：
`,
  position: `### 今日持仓盈亏复盘
- 盈利项（逻辑兑现点）：
- 亏损项（问题出在选股还是买点）：

### 明日仓位规划
- 目标仓位：%
- 防守底线：
`,
};

export function AiAndNotesPanel({ data, note, onNoteChange }: AiAndNotesPanelProps) {
  const { aiReview } = data;
  const [copied, setCopied] = useState(false);
  const [savedTip, setSavedTip] = useState(false);

  useEffect(() => {
    if (!note) return;
    setSavedTip(true);
    const t = setTimeout(() => setSavedTip(false), 1500);
    return () => clearTimeout(t);
  }, [note]);

  const copyAiSummary = async () => {
    const text = [
      `# ${data.date} 大A每日复盘`,
      `> ${aiReview.headline}`,
      '',
      `## 大盘与量能\n${aiReview.marketSummary}`,
      '',
      `## 短线情绪与梯队\n${aiReview.sentimentAnalysis}`,
      '',
      `## 主线题材与资金\n${aiReview.themeAnalysis}`,
      '',
      `## 明日推演\n${aiReview.tomorrowOutlook}`,
      '',
      `## 风险提示\n${aiReview.riskAlerts.map((r) => `- ${r}`).join('\n')}`,
    ].join('\n');

    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <section id="ai-review" className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* 左侧 7 列：AI 每日复盘总结 */}
      <div className="terminal-card rounded-xl p-5 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-500/15 text-violet-300 border border-violet-500/30">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-100">AI 每日收盘复盘报告</h2>
              <p className="text-[11px] text-slate-400">
                引擎：{aiReview.model}
                {aiReview.mode === 'rule' && '（在 GitHub Secrets 配置 LLM_API_KEY 后自动启用 DeepSeek/OpenAI 深度解读）'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={copyAiSummary}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 transition hover:border-violet-500/50 hover:text-violet-200"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? '已复制' : '复制全文'}
          </button>
        </div>

        {/* 一句话定调 */}
        <div className="mt-4 rounded-lg border border-violet-500/25 bg-violet-500/10 px-4 py-3">
          <div className="text-[11px] font-medium uppercase tracking-wider text-violet-300">今日定调</div>
          <p className="mt-1 text-sm font-semibold text-slate-100">{aiReview.headline}</p>
        </div>

        {/* 四大维度解析 */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-slate-800/80 bg-slate-900/55 p-3.5">
            <h3 className="text-xs font-semibold text-sky-300">一、大盘与量能</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{aiReview.marketSummary}</p>
          </div>
          <div className="rounded-lg border border-slate-800/80 bg-slate-900/55 p-3.5">
            <h3 className="text-xs font-semibold text-rose-300">二、情绪周期与梯队</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{aiReview.sentimentAnalysis}</p>
          </div>
          <div className="rounded-lg border border-slate-800/80 bg-slate-900/55 p-3.5">
            <h3 className="text-xs font-semibold text-amber-300">三、主线题材与资金</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{aiReview.themeAnalysis}</p>
          </div>
          <div className="rounded-lg border border-slate-800/80 bg-slate-900/55 p-3.5">
            <h3 className="text-xs font-semibold text-emerald-300">四、明日推演与应对</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{aiReview.tomorrowOutlook}</p>
          </div>
        </div>

        {/* 风险提示 */}
        {aiReview.riskAlerts.length > 0 && (
          <div className="mt-3 rounded-lg border border-amber-500/25 bg-amber-500/5 p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>风险警示</span>
            </div>
            <ul className="mt-1.5 space-y-1 text-xs text-amber-100/85">
              {aiReview.riskAlerts.map((alert, i) => (
                <li key={i} className="leading-relaxed">
                  • {alert}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* 右侧 5 列：个人复盘笔记（按交易日自动落盘到 localStorage） */}
      <div className="terminal-card flex flex-col rounded-xl p-5 lg:col-span-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpenCheck className="h-4 w-4 text-emerald-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-100">个人复盘笔记 · {data.date}</h2>
              <p className="text-[11px] text-slate-400">按日期自动保存在本机浏览器，支持随同数据导出 Markdown</p>
            </div>
          </div>

          <span className="text-[11px] text-emerald-400/90">{savedTip ? '已自动保存' : '实时保存'}</span>
        </div>

        {/* 快捷模板 */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
            <Wand2 className="h-3 w-3" />
            插入模板：
          </span>
          <button
            type="button"
            onClick={() => onNoteChange(note ? `${note}\n\n${TEMPLATES.shortTerm}` : TEMPLATES.shortTerm)}
            className="rounded-md border border-slate-700/80 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300 hover:border-sky-500/50 hover:text-sky-300"
          >
            短线打板复盘
          </button>
          <button
            type="button"
            onClick={() => onNoteChange(note ? `${note}\n\n${TEMPLATES.position}` : TEMPLATES.position)}
            className="rounded-md border border-slate-700/80 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300 hover:border-sky-500/50 hover:text-sky-300"
          >
            持仓盈亏反思
          </button>
          {note && (
            <button
              type="button"
              onClick={() => onNoteChange('')}
              className="ml-auto text-[11px] text-slate-500 hover:text-rose-400"
            >
              清空当日
            </button>
          )}
        </div>

        <textarea
          value={note}
          onChange={(e) => onNoteChange(e.target.value)}
          placeholder={`记录你对 ${data.date} 盘面的独立思考、明日重点盯盘标的、买点与止损纪律...`}
          className="mt-3 min-h-[260px] flex-1 resize-y rounded-lg border border-slate-800 bg-[#080c13] p-3.5 text-xs leading-relaxed text-slate-200 placeholder:text-slate-600 focus:border-sky-500/60 focus:outline-none"
        />

        <p className="mt-2 text-[11px] text-slate-500">
          免责声明：本网站行情与 AI 复盘内容仅供个人复盘与学习研究使用，不构成任何投资建议。股市有风险，入市需谨慎。
        </p>
      </div>
    </section>
  );
}
