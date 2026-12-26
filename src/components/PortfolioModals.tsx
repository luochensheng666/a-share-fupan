import { useEffect, useState } from 'react';
import {
  Camera,
  Check,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { HoldingItem, LocalLlmConfig, ParsedHoldingCandidate } from '../types/portfolio';
import {
  hydrateMissingCodes,
  parseThsCsvOrText,
  readTextFileSmartEncoding,
  recognizeHoldingsFromImage,
  searchStockSuggestions,
  type StockSuggestion,
} from '../utils/portfolioService';

/* ==================== 1. 手动新增 / 编辑持仓弹窗 ==================== */
interface HoldingEditorModalProps {
  initial?: HoldingItem | null;
  onClose: () => void;
  onSave: (item: Omit<HoldingItem, 'id' | 'updatedAt'>, editId?: string) => void;
}

export function HoldingEditorModal({ initial, onClose, onSave }: HoldingEditorModalProps) {
  const [query, setQuery] = useState(initial ? `${initial.code} ${initial.name}` : '');
  const [code, setCode] = useState(initial?.code || '');
  const [name, setName] = useState(initial?.name || '');
  const [shares, setShares] = useState(initial ? String(initial.shares) : '');
  const [costPrice, setCostPrice] = useState(initial ? String(initial.costPrice) : '');
  const [stopLoss, setStopLoss] = useState(initial?.stopLoss ? String(initial.stopLoss) : '');
  const [targetPrice, setTargetPrice] = useState(initial?.targetPrice ? String(initial.targetPrice) : '');
  const [thesis, setThesis] = useState(initial?.thesis || '');
  const [suggestions, setSuggestions] = useState<StockSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const q = query.trim();
    if (!q || (code && q.startsWith(code))) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      const list = await searchStockSuggestions(q);
      setSuggestions(list);
      setSearching(false);
    }, 260);
    return () => clearTimeout(timer);
  }, [query, code]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim() || query.replace(/\D/g, '').slice(0, 6);
    const numShares = Math.round(Number(shares));
    const numCost = Number(costPrice);

    if (!/^\d{6}$/.test(cleanCode)) {
      setError('请选择股票或输入正确的 6 位 A 股/ETF 代码');
      return;
    }
    if (!Number.isFinite(numShares) || numShares <= 0) {
      setError('持仓股数必须是大于 0 的整数');
      return;
    }
    if (!Number.isFinite(numCost) || numCost <= 0) {
      setError('成本价必须是大于 0 的数字');
      return;
    }

    onSave(
      {
        code: cleanCode,
        name: name.trim() || cleanCode,
        shares: numShares,
        costPrice: Number(numCost.toFixed(3)),
        stopLoss: stopLoss ? Number(stopLoss) : undefined,
        targetPrice: targetPrice ? Number(targetPrice) : undefined,
        thesis: thesis.trim() || undefined,
      },
      initial?.id
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="terminal-card w-full max-w-lg rounded-2xl p-5">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <h3 className="text-sm font-semibold text-slate-100">{initial ? '编辑持仓记录' : '添加持仓股票'}</h3>
          <button type="button" onClick={onClose} className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5 text-xs">
          {/* 股票联想搜索 */}
          <div className="relative">
            <label className="mb-1 block text-slate-300">股票代码或简称（支持中文/拼音搜索）</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (/^\d{6}$/.test(e.target.value.trim())) {
                    setCode(e.target.value.trim());
                  } else {
                    setCode('');
                  }
                }}
                placeholder="例如：贵州茅台 / 600519 / 广东鸿图"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-slate-100 focus:border-sky-500 focus:outline-none"
              />
              {searching && <Loader2 className="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-slate-400" />}
            </div>

            {suggestions.length > 0 && (
              <div className="absolute left-0 right-0 z-20 mt-1 max-h-48 overflow-y-auto rounded-lg border border-slate-700 bg-[#0d1422] shadow-xl">
                {suggestions.map((s) => (
                  <button
                    key={s.code}
                    type="button"
                    onClick={() => {
                      setCode(s.code);
                      setName(s.name);
                      setQuery(`${s.code} ${s.name}`);
                      setSuggestions([]);
                    }}
                    className="flex w-full items-center justify-between px-3 py-2 text-left hover:bg-slate-800"
                  >
                    <span className="font-medium text-slate-100">
                      {s.name} <span className="ml-1 font-mono text-slate-400">{s.code}</span>
                    </span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">{s.market}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-slate-300">持仓股数（股）*</label>
              <input
                type="number"
                min={1}
                step={100}
                value={shares}
                onChange={(e) => setShares(e.target.value)}
                placeholder="如 1000"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 tabular-nums focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-300">持仓成本价（元）*</label>
              <input
                type="number"
                min={0.001}
                step={0.001}
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                placeholder="如 10.25"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 tabular-nums focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-slate-400">止损防守位（选填）</label>
              <input
                type="number"
                min={0}
                step={0.01}
                value={stopLoss}
                onChange={(e) => setStopLoss(e.target.value)}
                placeholder="跌破则标红提醒"
                className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-slate-100 tabular-nums focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-400">目标止盈位（选填）</label>
              <input
                type="number"
                min={0}
                step={0.01}
                value={targetPrice}
                onChange={(e) => setTargetPrice(e.target.value)}
                placeholder="达到则标绿提醒"
                className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-slate-100 tabular-nums focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-slate-400">买入逻辑 / 复盘备忘（选填，AI 诊断会重点参考）</label>
            <input
              type="text"
              value={thesis}
              onChange={(e) => setThesis(e.target.value)}
              placeholder="例如：主线题材回踩5日线低吸 / 业绩超预期中线持有"
              className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-slate-100 focus:border-sky-500 focus:outline-none"
            />
          </div>

          {error && <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-rose-300">{error}</div>}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="rounded-lg border border-slate-700 px-3.5 py-1.5 text-slate-300 hover:bg-slate-800">
              取消
            </button>
            <button type="submit" className="inline-flex items-center gap-1 rounded-lg bg-rose-500 px-4 py-1.5 font-medium text-white hover:bg-rose-400">
              <Check className="h-3.5 w-3.5" />
              保存到本机
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ==================== 2. 同花顺 CSV / 粘贴表格导入弹窗 ==================== */
interface CsvImportModalProps {
  onClose: () => void;
  onImport: (items: ParsedHoldingCandidate[], mode: 'replace' | 'merge') => void;
}

export function CsvImportModal({ onClose, onImport }: CsvImportModalProps) {
  const [rawText, setRawText] = useState('');
  const [candidates, setCandidates] = useState<ParsedHoldingCandidate[]>([]);
  const [mode, setMode] = useState<'replace' | 'merge'>('replace');
  const [parsing, setParsing] = useState(false);

  const runParse = async (text: string) => {
    setParsing(true);
    const parsed = parseThsCsvOrText(text);
    const hydrated = await hydrateMissingCodes(parsed);
    setCandidates(hydrated);
    setParsing(false);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await readTextFileSmartEncoding(file);
    setRawText(text);
    await runParse(text);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="terminal-card flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl p-5">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-sky-400" />
            <h3 className="text-sm font-semibold text-slate-100">同花顺 CSV / 表格一键导入</h3>
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 text-slate-400 hover:bg-slate-800">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 space-y-3 overflow-y-auto text-xs">
          <div className="rounded-lg border border-sky-500/25 bg-sky-500/10 p-3 text-slate-300">
            <p className="font-medium text-sky-300">同花顺 PC 端导出方法（3 秒完成）：</p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
              在同花顺交易界面打开「资金股票 / 持仓」→ 右键表格选择 <b>“保存数据到文件 (Excel/TXT/CSV)”</b> 或直接全选复制（Ctrl+C），再上传文件或粘贴到下方。自动兼容同花顺 Windows GBK 编码，不乱码。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-slate-200 hover:border-sky-500/50 hover:text-sky-300">
              <Upload className="h-3.5 w-3.5" />
              选择 CSV / TXT 文件
              <input type="file" accept=".csv,.txt,.tsv" onChange={handleFileChange} className="hidden" />
            </label>
            <button
              type="button"
              onClick={() => runParse(rawText)}
              disabled={!rawText.trim() || parsing}
              className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 font-medium text-sky-300 hover:bg-sky-500/25 disabled:opacity-40"
            >
              {parsing ? '解析补全代码中...' : '解析下方粘贴内容'}
            </button>
          </div>

          <textarea
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            rows={5}
            placeholder={`直接粘贴同花顺或 Excel 持仓行，例如：\n证券代码\t证券名称\t股票余额\t成本价\n600519\t贵州茅台\t100\t1510.50\n002101\t广东鸿图\t1500\t9.85`}
            className="w-full rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-slate-200 placeholder:text-slate-600 focus:border-sky-500 focus:outline-none"
          />

          {/* 预览解析结果 */}
          {candidates.length > 0 && (
            <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-medium text-emerald-300">成功识别 {candidates.length} 只持仓：</span>
                <div className="flex items-center gap-3">
                  <label className="flex cursor-pointer items-center gap-1 text-slate-300">
                    <input type="radio" checked={mode === 'replace'} onChange={() => setMode('replace')} />
                    覆盖现有持仓
                  </label>
                  <label className="flex cursor-pointer items-center gap-1 text-slate-300">
                    <input type="radio" checked={mode === 'merge'} onChange={() => setMode('merge')} />
                    按代码合并更新
                  </label>
                </div>
              </div>
              <div className="max-h-44 overflow-y-auto">
                <table className="w-full text-left text-[11px] tabular-nums">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-1">代码</th>
                      <th className="py-1">名称</th>
                      <th className="py-1 text-right">股数</th>
                      <th className="py-1 text-right">成本价</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {candidates.map((c, idx) => (
                      <tr key={idx}>
                        <td className="py-1 font-mono text-slate-300">{c.code || '待补全'}</td>
                        <td className="py-1 text-slate-100">{c.name}</td>
                        <td className="py-1 text-right text-slate-200">{c.shares}</td>
                        <td className="py-1 text-right text-amber-300">{c.costPrice}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="mt-4 flex justify-end gap-2 border-t border-slate-800 pt-3 text-xs">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-700 px-3.5 py-1.5 text-slate-300 hover:bg-slate-800">
            取消
          </button>
          <button
            type="button"
            disabled={candidates.length === 0}
            onClick={() => onImport(candidates, mode)}
            className="rounded-lg bg-sky-500 px-4 py-1.5 font-medium text-slate-950 hover:bg-sky-400 disabled:opacity-40"
          >
            确认导入 ({candidates.length} 只)
          </button>
        </div>
      </div>
    </div>
  );
}

/* ==================== 3. 同花顺手机截图 AI 识别导入弹窗 ==================== */
interface ScreenshotImportModalProps {
  llmConfig: LocalLlmConfig;
  onOpenSettings: () => void;
  onClose: () => void;
  onImport: (items: ParsedHoldingCandidate[], mode: 'replace' | 'merge') => void;
}

export function ScreenshotImportModal({
  llmConfig,
  onOpenSettings,
  onClose,
  onImport,
}: ScreenshotImportModalProps) {
  const [imageDataUrl, setImageDataUrl] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [candidates, setCandidates] = useState<ParsedHoldingCandidate[]>([]);
  const [mode, setMode] = useState<'replace' | 'merge'>('replace');

  const loadFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('请上传 PNG / JPG / WEBP 图片文件');
      return;
    }
    setError('');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageDataUrl(reader.result);
        setCandidates([]);
      }
    };
    reader.readAsDataURL(file);
  };

  // 支持弹窗内直接 Ctrl+V 粘贴截图
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) loadFile(file);
          break;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const handleRecognize = async () => {
    if (!imageDataUrl) return;
    setLoading(true);
    setError('');
    try {
      const result = await recognizeHoldingsFromImage(imageDataUrl, llmConfig);
      if (result.length === 0) {
        setError('未在截图中识别出有效持仓行，请确保截图包含股票名称、持仓股数与成本价。');
      } else {
        setCandidates(result);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '截图识别失败');
    } finally {
      setLoading(false);
    }
  };

  const updateRow = (idx: number, field: keyof ParsedHoldingCandidate, val: string) => {
    setCandidates((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        if (field === 'shares') return { ...row, shares: Math.round(Number(val) || 0) };
        if (field === 'costPrice') return { ...row, costPrice: Number(val) || 0 };
        return { ...row, [field]: val };
      })
    );
  };

  const hasVisionKey = Boolean((llmConfig.visionApiKey || llmConfig.apiKey || '').trim());

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="terminal-card flex max-h-[92vh] w-full max-w-3xl flex-col rounded-2xl p-5">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Camera className="h-4 w-4 text-violet-400" />
            <h3 className="text-sm font-semibold text-slate-100">同花顺手机持仓截图 AI 自动识别</h3>
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 text-slate-400 hover:bg-slate-800">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 space-y-3 overflow-y-auto text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-violet-500/25 bg-violet-500/10 p-3">
            <div className="text-[11px] text-slate-300">
              图片仅从你的浏览器直发给你配置的视觉模型（<b className="text-violet-300">{llmConfig.visionModel || llmConfig.chatModel}</b>），不会经过任何中转服务器。即使手机截图没有股票代码，识别后也会自动补全 6 位代码。
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="shrink-0 rounded-md border border-violet-400/40 bg-violet-500/20 px-2.5 py-1 text-[11px] font-medium text-violet-200 hover:bg-violet-500/30"
            >
              {hasVisionKey ? '修改视觉模型配置' : '先去配置 API Key'}
            </button>
          </div>

          {/* 上传 / 粘贴区 */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="md:col-span-5">
              <label className="flex min-h-[190px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-700 bg-slate-950/70 p-4 text-center transition hover:border-violet-500/60">
                {imageDataUrl ? (
                  <img src={imageDataUrl} alt="同花顺持仓截图预览" className="max-h-52 rounded-lg object-contain" />
                ) : (
                  <>
                    <Camera className="h-8 w-8 text-slate-500" />
                    <span className="mt-2 font-medium text-slate-300">点击选择截图，或直接按 Ctrl+V 粘贴</span>
                    <span className="mt-1 text-[11px] text-slate-500">建议截取同花顺持仓列表区（含名称、持仓股数、成本价）</span>
                  </>
                )}
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => e.target.files?.[0] && loadFile(e.target.files[0])}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                disabled={!imageDataUrl || loading}
                onClick={handleRecognize}
                className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg bg-violet-500 py-2 font-medium text-white transition hover:bg-violet-400 disabled:opacity-40"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {loading ? '正在 AI 识别并自动补全代码...' : '开始 AI 识别持仓'}
              </button>
            </div>

            {/* 右侧识别结果核对区 */}
            <div className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/50 p-3 md:col-span-7">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-medium text-slate-200">识别结果核对（可直接微调）</span>
                <button
                  type="button"
                  onClick={() => setCandidates((prev) => [...prev, { code: '', name: '', shares: 100, costPrice: 10 }])}
                  className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300"
                >
                  <Plus className="h-3 w-3" />
                  手加一行
                </button>
              </div>

              {error && (
                <div className="mb-2 rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-[11px] text-rose-300">
                  {error}
                </div>
              )}

              {candidates.length === 0 ? (
                <div className="flex flex-1 items-center justify-center py-10 text-center text-[11px] text-slate-500">
                  上传或粘贴同花顺持仓截图后，点击左侧「开始 AI 识别持仓」
                </div>
              ) : (
                <div className="max-h-56 space-y-2 overflow-y-auto">
                  {candidates.map((row, idx) => (
                    <div key={idx} className="grid grid-cols-12 items-center gap-1.5">
                      <input
                        value={row.code}
                        onChange={(e) => updateRow(idx, 'code', e.target.value)}
                        placeholder="6位代码"
                        className="col-span-3 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-slate-200"
                      />
                      <input
                        value={row.name}
                        onChange={(e) => updateRow(idx, 'name', e.target.value)}
                        placeholder="名称"
                        className="col-span-3 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-200"
                      />
                      <input
                        type="number"
                        value={row.shares}
                        onChange={(e) => updateRow(idx, 'shares', e.target.value)}
                        placeholder="股数"
                        className="col-span-2 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-right text-[11px] text-slate-200 tabular-nums"
                      />
                      <input
                        type="number"
                        step="0.001"
                        value={row.costPrice}
                        onChange={(e) => updateRow(idx, 'costPrice', e.target.value)}
                        placeholder="成本价"
                        className="col-span-3 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-right text-[11px] text-amber-300 tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => setCandidates((prev) => prev.filter((_, i) => i !== idx))}
                        className="col-span-1 flex justify-center text-slate-500 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {candidates.length > 0 && (
                <div className="mt-3 flex items-center justify-between border-t border-slate-800 pt-2 text-[11px]">
                  <div className="flex items-center gap-3 text-slate-300">
                    <label className="flex cursor-pointer items-center gap-1">
                      <input type="radio" checked={mode === 'replace'} onChange={() => setMode('replace')} />
                      覆盖现有持仓
                    </label>
                    <label className="flex cursor-pointer items-center gap-1">
                      <input type="radio" checked={mode === 'merge'} onChange={() => setMode('merge')} />
                      按代码合并
                    </label>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="mt-4 flex justify-end gap-2 border-t border-slate-800 pt-3 text-xs">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-700 px-3.5 py-1.5 text-slate-300 hover:bg-slate-800">
            关闭
          </button>
          <button
            type="button"
            disabled={candidates.filter((c) => /^\d{6}$/.test(c.code) && c.shares > 0 && c.costPrice > 0).length === 0}
            onClick={() => onImport(candidates.filter((c) => /^\d{6}$/.test(c.code) && c.shares > 0 && c.costPrice > 0), mode)}
            className="rounded-lg bg-violet-500 px-4 py-1.5 font-medium text-white hover:bg-violet-400 disabled:opacity-40"
          >
            确认写入本机持仓
          </button>
        </div>
      </div>
    </div>
  );
}

/* ==================== 4. 本机 AI 接口设置弹窗 ==================== */
interface LlmSettingsModalProps {
  config: LocalLlmConfig;
  onClose: () => void;
  onSave: (cfg: LocalLlmConfig) => void;
}

const PRESETS = [
  { label: 'DeepSeek (持仓文字诊断)', baseUrl: 'https://api.deepseek.com/v1', chatModel: 'deepseek-chat' },
  { label: '通义千问 DashScope (文本+视觉全能)', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', chatModel: 'qwen-plus', visionModel: 'qwen-vl-plus' },
  { label: '智谱 BigModel (含免费视觉 glm-4v-flash)', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', chatModel: 'glm-4-flash', visionModel: 'glm-4v-flash' },
  { label: '硅基流动 SiliconFlow', baseUrl: 'https://api.siliconflow.cn/v1', chatModel: 'deepseek-ai/DeepSeek-V3', visionModel: 'Qwen/Qwen2.5-VL-72B-Instruct' },
];

export function LlmSettingsModal({ config, onClose, onSave }: LlmSettingsModalProps) {
  const [form, setForm] = useState<LocalLlmConfig>(config);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="terminal-card max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl p-5 text-xs">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-amber-400" />
            <h3 className="text-sm font-semibold text-slate-100">本机 AI 接口配置（仅保存在浏览器本地）</h3>
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 text-slate-400 hover:bg-slate-800">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 space-y-3.5">
          <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 p-2.5 text-[11px] text-emerald-200/90">
            安全说明：你的 API Key 只保存在当前浏览器的 localStorage，绝不会上传到 GitHub 或任何第三方服务端。若不想填 Key，也可直接使用「一键复制脱敏 Prompt」粘贴到外部 AI。
          </div>

          {/* 常用预设快捷填充 */}
          <div>
            <div className="mb-1.5 text-[11px] text-slate-400">快速填充服务商地址与模型：</div>
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      baseUrl: p.baseUrl,
                      chatModel: p.chatModel,
                      ...(p.visionModel ? { visionModel: p.visionModel, visionBaseUrl: p.baseUrl } : {}),
                    }))
                  }
                  className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300 hover:border-amber-500/50 hover:text-amber-300"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-900/40 p-3">
            <div className="font-semibold text-sky-300">一、持仓文字诊断模型（支持所有 OpenAI 兼容接口）</div>
            <div>
              <label className="mb-1 block text-slate-400">API Key</label>
              <input
                type="password"
                value={form.apiKey}
                onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
                placeholder="sk-..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-slate-400">Base URL</label>
                <input
                  value={form.baseUrl}
                  onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-[11px] text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-400">对话模型名</label>
                <input
                  value={form.chatModel}
                  onChange={(e) => setForm({ ...form, chatModel: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-[11px] text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-900/40 p-3">
            <div className="font-semibold text-violet-300">
              二、同花顺截图识别视觉模型（若上方已用通义/智谱/硅基流动，Key 和 URL 可留空复用）
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-slate-400">视觉模型名</label>
                <input
                  value={form.visionModel}
                  onChange={(e) => setForm({ ...form, visionModel: e.target.value })}
                  placeholder="如 qwen-vl-plus / glm-4v-flash"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-[11px] text-slate-100 focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-400">独立视觉 API Key（选填）</label>
                <input
                  type="password"
                  value={form.visionApiKey || ''}
                  onChange={(e) => setForm({ ...form, visionApiKey: e.target.value })}
                  placeholder="留空则复用上方 API Key"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-[11px] text-slate-100 focus:border-violet-500 focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-slate-400">独立视觉 Base URL（选填，留空复用上方）</label>
              <input
                value={form.visionBaseUrl || ''}
                onChange={(e) => setForm({ ...form, visionBaseUrl: e.target.value })}
                placeholder="如 https://dashscope.aliyuncs.com/compatible-mode/v1"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-[11px] text-slate-100 focus:border-violet-500 focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="mt-4 flex justify-end gap-2 border-t border-slate-800 pt-3">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-700 px-3.5 py-1.5 text-slate-300 hover:bg-slate-800">
            取消
          </button>
          <button
            type="button"
            onClick={() => onSave(form)}
            className="rounded-lg bg-amber-500 px-4 py-1.5 font-medium text-slate-950 hover:bg-amber-400"
          >
            保存到本机浏览器
          </button>
        </div>
      </div>
    </div>
  );
}
