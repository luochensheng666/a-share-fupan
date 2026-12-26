/**
 * A 股红涨绿跌配色辅助（适配深色金融终端风）
 */
export function pctColor(val: number): string {
  if (val > 0) return 'text-[#ff4d5a]';
  if (val < 0) return 'text-[#16c784]';
  return 'text-slate-400';
}

export function pctBgBadge(val: number): string {
  if (val > 0) return 'bg-[#ff4d5a]/15 text-[#ff5c68] border-[#ff4d5a]/30';
  if (val < 0) return 'bg-[#16c784]/15 text-[#22d393] border-[#16c784]/30';
  return 'bg-slate-800/80 text-slate-300 border-slate-700';
}

export function formatPct(val: number, showSign = true): string {
  if (!Number.isFinite(val)) return '--';
  const sign = showSign && val > 0 ? '+' : '';
  return `${sign}${val.toFixed(2)}%`;
}

export function formatAmount(val: number, showSign = false): string {
  if (!Number.isFinite(val)) return '--';
  const sign = showSign && val > 0 ? '+' : val < 0 ? '-' : '';
  const abs = Math.abs(val);
  if (abs >= 1e12) return `${sign}${(abs / 1e12).toFixed(2)}万亿`;
  if (abs >= 1e8) return `${sign}${(abs / 1e8).toFixed(2)}亿`;
  if (abs >= 1e4) return `${sign}${(abs / 1e4).toFixed(0)}万`;
  return `${sign}${abs.toFixed(0)}`;
}

export function formatAmountShortYi(val: number, showSign = false): string {
  if (!Number.isFinite(val)) return '--';
  const sign = showSign && val > 0 ? '+' : val < 0 ? '-' : '';
  return `${sign}${(Math.abs(val) / 1e8).toFixed(0)}亿`;
}

export function stageBadgeStyle(color: string): string {
  switch (color) {
    case 'emerald':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35';
    case 'teal':
      return 'bg-teal-500/15 text-teal-300 border-teal-500/35';
    case 'amber':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/35';
    case 'orange':
      return 'bg-orange-500/15 text-orange-300 border-orange-500/35';
    case 'rose':
      return 'bg-rose-500/15 text-rose-300 border-rose-500/35';
    case 'red':
      return 'bg-red-500/20 text-red-300 border-red-500/40';
    default:
      return 'bg-slate-700/40 text-slate-300 border-slate-600/50';
  }
}

export function eastmoneyStockUrl(code: string): string {
  const prefix = code.startsWith('6') ? 'sh' : code.startsWith('8') || code.startsWith('4') || code.startsWith('9') ? 'bj' : 'sz';
  return `https://quote.eastmoney.com/${prefix}${code}.html`;
}
