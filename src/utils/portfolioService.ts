import type { DailyReviewData } from '../types/market';
import type {
  EnrichedHolding,
  HoldingItem,
  LiveQuote,
  LocalLlmConfig,
  ParsedHoldingCandidate,
  PortfolioDiagnosis,
} from '../types/portfolio';

export const PORTFOLIO_STORAGE_KEY = 'a-share-fupan:portfolio:v1';
export const PORTFOLIO_CASH_KEY = 'a-share-fupan:cash:v1';
export const LLM_CONFIG_STORAGE_KEY = 'a-share-fupan:local-llm-config:v1';
export const PORTFOLIO_DIAGNOSIS_KEY = 'a-share-fupan:portfolio-diagnosis:v1';

export const DEFAULT_LLM_CONFIG: LocalLlmConfig = {
  apiKey: '',
  baseUrl: 'https://api.deepseek.com/v1',
  chatModel: 'deepseek-chat',
  visionModel: 'qwen-vl-plus',
  visionApiKey: '',
  visionBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
};

/**
 * 推导东方财富 secid（沪市/科创/沪ETF 为 1.xxx，深市/创业/北交/深ETF 为 0.xxx）
 */
export function toEastmoneySecid(code: string): string {
  const c = code.trim();
  if (c.startsWith('6') || c.startsWith('5') || c.startsWith('900')) {
    return `1.${c}`;
  }
  return `0.${c}`;
}

/**
 * 通过东方财富支持 CORS 的公开行情接口批量拉取持仓股最新报价与所属行业
 */
export async function fetchLiveQuotes(codes: string[]): Promise<Record<string, LiveQuote>> {
  const unique = Array.from(new Set(codes.map((c) => c.trim()).filter((c) => /^\d{6}$/.test(c))));
  if (unique.length === 0) return {};

  const secids = unique.map(toEastmoneySecid).join(',');
  const url = `https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2&invt=2&fields=f2,f3,f4,f6,f8,f12,f14,f18,f100&secids=${secids}`;

  const res = await fetch(url);
  if (!res.ok) throw new Error(`行情接口请求失败 (HTTP ${res.status})`);
  const json = await res.json();

  const map: Record<string, LiveQuote> = {};
  for (const row of json?.data?.diff || []) {
    const code = String(row.f12 || '');
    if (!code) continue;
    const price = Number(row.f2);
    const prevClose = Number(row.f18);
    map[code] = {
      code,
      name: String(row.f14 || ''),
      price: Number.isFinite(price) && price > 0 ? price : Number.isFinite(prevClose) ? prevClose : 0,
      prevClose: Number.isFinite(prevClose) ? prevClose : 0,
      change: Number.isFinite(Number(row.f4)) ? Number(row.f4) : 0,
      changePct: Number.isFinite(Number(row.f3)) ? Number(row.f3) : 0,
      turnoverRate: Number.isFinite(Number(row.f8)) ? Number(row.f8) : 0,
      amount: Number.isFinite(Number(row.f6)) ? Number(row.f6) : 0,
      industry: String(row.f100 || '其他'),
    };
  }
  return map;
}

export interface StockSuggestion {
  code: string;
  name: string;
  market: string;
}

/**
 * 通过 JSONP 调用东方财富联想接口（绕开浏览器 CORS，支持股票名称/拼音/代码反查）
 */
export function searchStockSuggestions(keyword: string): Promise<StockSuggestion[]> {
  const q = keyword.trim();
  if (!q) return Promise.resolve([]);

  return new Promise((resolve) => {
    const cbName = `__emSug_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const script = document.createElement('script');
    const timeout = window.setTimeout(() => {
      cleanup();
      resolve([]);
    }, 5000);

    const cleanup = () => {
      window.clearTimeout(timeout);
      delete (window as unknown as Record<string, unknown>)[cbName];
      script.remove();
    };

    (window as unknown as Record<string, unknown>)[cbName] = (payload: {
      QuotationCodeTable?: { Data?: Array<{ Code?: string; Name?: string; SecurityTypeName?: string; Classify?: string }> };
    }) => {
      cleanup();
      const rows = payload?.QuotationCodeTable?.Data || [];
      const list: StockSuggestion[] = rows
        .filter((r) => r.Code && /^\d{6}$/.test(r.Code) && (r.Classify === 'AStock' || r.Classify === 'Fund' || /沪A|深A|北A|基金|ETF/.test(r.SecurityTypeName || '')))
        .slice(0, 8)
        .map((r) => ({
          code: String(r.Code),
          name: String(r.Name || ''),
          market: String(r.SecurityTypeName || 'A股'),
        }));
      resolve(list);
    };

    script.src = `https://searchapi.eastmoney.com/api/suggest/get?cb=${cbName}&input=${encodeURIComponent(q)}&type=14&token=D43BF722C8E33BDC906FB84D85E326E8&count=8`;
    script.onerror = () => {
      cleanup();
      resolve([]);
    };
    document.head.appendChild(script);
  });
}

/**
 * 自动兼容 UTF-8 与 GBK 编码读取同花顺导出的 CSV/TXT 文件
 */
export async function readTextFileSmartEncoding(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const utf8Text = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
  // 同花顺 Windows PC 端导出的 CSV 通常是 GBK/GB18030，用 UTF-8 解会出现大量替换符 
  const badChars = (utf8Text.match(/\uFFFD/g) || []).length;
  if (badChars >= 2) {
    try {
      return new TextDecoder('gbk').decode(buffer);
    } catch {
      return utf8Text;
    }
  }
  return utf8Text;
}

/**
 * 解析同花顺 / 主流券商导出的 CSV、TSV 或直接粘贴的表格文本
 */
export function parseThsCsvOrText(rawText: string): ParsedHoldingCandidate[] {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  // 拆分单行（支持 Tab、逗号、多空格）
  const splitLine = (line: string): string[] => {
    if (line.includes('\t')) {
      return line.split('\t').map((s) => s.replace(/^["'=\s]+|["'\s]+$/g, ''));
    }
    if (line.includes(',')) {
      return line.split(',').map((s) => s.replace(/^["'=\s]+|["'\s]+$/g, ''));
    }
    return line.split(/\s{2,}|\s+/).map((s) => s.trim());
  };

  // 尝试探测表头列索引
  let codeCol = -1;
  let nameCol = -1;
  let sharesCol = -1;
  let costCol = -1;
  let startRow = 0;

  for (let i = 0; i < Math.min(5, lines.length); i++) {
    const cols = splitLine(lines[i]);
    const joined = cols.join('|');
    if (/代码|证券名称|股票名称|股票余额|持仓|成本价/.test(joined)) {
      cols.forEach((c, idx) => {
        if (codeCol === -1 && /证券代码|股票代码|^代码$/.test(c)) codeCol = idx;
        if (nameCol === -1 && /证券名称|股票名称|^名称$|简称/.test(c)) nameCol = idx;
        if (sharesCol === -1 && /股票余额|实际数量|持仓数量|当前持仓|股份余额|数量|持仓/.test(c)) sharesCol = idx;
        if (costCol === -1 && /成本价|摊薄成本|买入均价|保本价|成本/.test(c)) costCol = idx;
      });
      startRow = i + 1;
      break;
    }
  }

  const parseNum = (s: string | undefined): number => {
    if (!s) return NaN;
    const cleaned = s.replace(/[,¥￥股元%\s]/g, '');
    return Number(cleaned);
  };

  const results: ParsedHoldingCandidate[] = [];

  for (let i = startRow; i < lines.length; i++) {
    const cols = splitLine(lines[i]);
    if (cols.length < 3) continue;

    let code = '';
    let name = '';
    let shares = NaN;
    let costPrice = NaN;

    if (sharesCol !== -1 && costCol !== -1) {
      code = codeCol !== -1 ? (cols[codeCol] || '').replace(/\D/g, '').slice(-6) : '';
      name = nameCol !== -1 ? cols[nameCol] || '' : '';
      shares = parseNum(cols[sharesCol]);
      costPrice = parseNum(cols[costCol]);
    } else {
      // 无标准表头时的启发式识别：找 6 位代码 + 中文名 + 整数股数 + 小数成本价
      const codeToken = cols.find((c) => /^\d{6}$/.test(c.replace(/\D/g, '')) && c.replace(/\D/g, '').length === 6);
      if (codeToken) code = codeToken.replace(/\D/g, '');
      const nameToken = cols.find((c) => /[\u4e00-\u9fa5]/.test(c) && !/合计|总计|人民币/.test(c));
      if (nameToken) name = nameToken;

      const nums = cols
        .filter((c) => c !== codeToken && c !== nameToken)
        .map(parseNum)
        .filter((n) => Number.isFinite(n) && n > 0);

      if (nums.length >= 2) {
        // 通常是 股数（>=100 且多为 100 的倍数）与 成本价
        const shareIdx = nums.findIndex((n) => n >= 100 && Number.isInteger(n));
        if (shareIdx !== -1) {
          shares = nums[shareIdx];
          costPrice = nums.find((_, idx) => idx !== shareIdx) ?? NaN;
        } else {
          shares = nums[0];
          costPrice = nums[1];
        }
      }
    }

    if (/合计|总计/.test(name)) continue;
    if ((!code && !name) || !Number.isFinite(shares) || shares <= 0 || !Number.isFinite(costPrice) || costPrice <= 0) {
      continue;
    }

    results.push({
      code,
      name,
      shares: Math.round(shares),
      costPrice: Number(costPrice.toFixed(3)),
      rawLine: lines[i],
    });
  }

  return results;
}

/**
 * 为缺失 6 位代码的候选持仓（尤其是同花顺手机截图识别出的名称）自动补全精准代码
 */
export async function hydrateMissingCodes(
  candidates: ParsedHoldingCandidate[]
): Promise<ParsedHoldingCandidate[]> {
  const out: ParsedHoldingCandidate[] = [];
  for (const item of candidates) {
    if (/^\d{6}$/.test(item.code)) {
      out.push(item);
      continue;
    }
    if (item.name) {
      const suggestions = await searchStockSuggestions(item.name);
      const exact = suggestions.find((s) => s.name === item.name) || suggestions[0];
      if (exact) {
        out.push({ ...item, code: exact.code, name: exact.name });
        continue;
      }
    }
    out.push(item);
  }
  return out;
}

/**
 * 将本地持仓 + 实时行情 + 当日复盘数据合并计算完整透视指标
 */
export function enrichHoldings(
  holdings: HoldingItem[],
  quotes: Record<string, LiveQuote>,
  dayData: DailyReviewData | null
): EnrichedHolding[] {
  const shChangePct = dayData?.indices?.find((i) => i.code === '000001')?.changePct ?? 0;

  const limitUpMap = new Map((dayData?.limitUpPool || []).map((s) => [s.code, s]));
  const brokenSet = new Set((dayData?.brokenPool || []).map((s) => s.code));
  const limitDownSet = new Set((dayData?.limitDownPool || []).map((s) => s.code));
  const inflowSet = new Set((dayData?.topCapitalInflow || []).map((s) => s.code));
  const outflowSet = new Set((dayData?.topCapitalOutflow || []).map((s) => s.code));

  const temp = holdings.map((h) => {
    const q = quotes[h.code];
    const livePrice = q?.price || h.costPrice;
    const prevClose = q?.prevClose || livePrice;
    const changePct = q?.changePct ?? 0;
    const marketValue = livePrice * h.shares;
    const costAmount = h.costPrice * h.shares;
    const totalPnl = marketValue - costAmount;
    const totalPnlPct = costAmount > 0 ? (totalPnl / costAmount) * 100 : 0;
    const dayPnl = q ? (livePrice - prevClose) * h.shares : 0;

    const tags: string[] = [];
    const zt = limitUpMap.get(h.code);
    if (zt) tags.push(zt.continuous >= 2 ? `涨停 ${zt.continuous}板` : '今日涨停');
    if (brokenSet.has(h.code)) tags.push('今日炸板');
    if (limitDownSet.has(h.code)) tags.push('今日跌停');
    if (inflowSet.has(h.code)) tags.push('主力净流入榜');
    if (outflowSet.has(h.code)) tags.push('主力净流出榜');
    if (h.stopLoss && livePrice <= h.stopLoss) tags.push('触及止损位');
    if (h.targetPrice && livePrice >= h.targetPrice) tags.push('达到目标位');

    return {
      ...h,
      name: q?.name || h.name,
      livePrice,
      prevClose,
      changePct,
      industry: q?.industry || '未分类',
      marketValue,
      costAmount,
      totalPnl,
      totalPnlPct,
      dayPnl,
      weightPct: 0,
      alphaVsSh: Number((changePct - shChangePct).toFixed(2)),
      marketTags: tags,
    };
  });

  const totalMv = temp.reduce((sum, x) => sum + x.marketValue, 0);
  return temp
    .map((x) => ({
      ...x,
      weightPct: totalMv > 0 ? Number(((x.marketValue / totalMv) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.marketValue - a.marketValue);
}

/**
 * 调用本地配置的多模态模型识别同花顺手机/PC持仓截图
 */
export async function recognizeHoldingsFromImage(
  base64DataUrl: string,
  config: LocalLlmConfig
): Promise<ParsedHoldingCandidate[]> {
  const apiKey = (config.visionApiKey || config.apiKey || '').trim();
  const baseUrl = (config.visionBaseUrl || config.baseUrl || '').trim().replace(/\/+$/, '');
  const model = (config.visionModel || config.chatModel || '').trim();

  if (!apiKey || !baseUrl || !model) {
    throw new Error('请先在「本机 AI 接口设置」中配置支持图片识别的模型与 API Key（如通义千问 qwen-vl-plus / 智谱 glm-4v-flash / OpenAI gpt-4o-mini）。');
  }

  const prompt = `你是一个精准的中文股票持仓截图 OCR 助手。请识别这张同花顺/券商持仓截图中的所有持仓股票。
注意：同花顺手机端常见排版是每行包含「股票名称 + 市值」「盈亏金额 + 盈亏率」「持仓数量 / 可用数量」「现价 / 成本价」。
请严格输出合法的 JSON 对象（不要用 markdown 代码块包裹）：
{
  "holdings": [
    {
      "code": "6位股票代码，截图上没有就留空字符串",
      "name": "股票简称（如 贵州茅台）",
      "shares": 1000,
      "costPrice": 12.35
    }
  ]
}
只提取真实的股票/ETF持仓行，忽略总资产、总市值、清仓股和表头。shares 必须是正整数，costPrice 必须是正数。`;

  const resp = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: base64DataUrl } },
          ],
        },
      ],
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`视觉识别接口调用失败 (HTTP ${resp.status}): ${errText.slice(0, 180)}`);
  }

  const json = await resp.json();
  const content = json.choices?.[0]?.message?.content?.trim() || '';
  const cleaned = content.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) {
    throw new Error('模型未返回有效 JSON 格式，请检查当前模型是否支持图片输入。');
  }

  const parsed = JSON.parse(match[0]);
  const rawList = Array.isArray(parsed.holdings) ? parsed.holdings : [];
  const candidates: ParsedHoldingCandidate[] = rawList
    .map((x: Record<string, unknown>) => ({
      code: String(x.code || '').replace(/\D/g, '').slice(-6),
      name: String(x.name || '').trim(),
      shares: Math.round(Number(x.shares) || 0),
      costPrice: Number(Number(x.costPrice || 0).toFixed(3)),
    }))
    .filter((x: ParsedHoldingCandidate) => (x.name || x.code) && x.shares > 0 && x.costPrice > 0);

  return hydrateMissingCodes(candidates);
}

/**
 * 生成脱敏的持仓复盘 Prompt（隐藏真实金额与股数，仅提供占比与盈亏率，保护资产隐私）
 */
export function buildDesensitizedPrompt(
  enriched: EnrichedHolding[],
  cashAmount: number,
  dayData: DailyReviewData | null
): string {
  const totalMv = enriched.reduce((s, h) => s + h.marketValue, 0);
  const totalAssets = totalMv + Math.max(0, cashAmount);
  const positionRatio = totalAssets > 0 ? ((totalMv / totalAssets) * 100).toFixed(1) : '100.0';

  const totalCost = enriched.reduce((s, h) => s + h.costAmount, 0);
  const totalPnlPct = totalCost > 0 ? (((totalMv - totalCost) / totalCost) * 100).toFixed(2) : '0.00';

  // 行业集中度汇总
  const industryMap = new Map<string, number>();
  for (const h of enriched) {
    industryMap.set(h.industry, (industryMap.get(h.industry) || 0) + h.weightPct);
  }
  const industrySummary = Array.from(industryMap.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([ind, w]) => `${ind} ${w.toFixed(1)}%`)
    .join('、');

  const sh = dayData?.indices?.find((i) => i.code === '000001');
  const marketBlock = dayData
    ? `- 复盘日期：${dayData.date}
- 上证指数：${sh?.close?.toFixed(2)} (${(sh?.changePct ?? 0) >= 0 ? '+' : ''}${sh?.changePct?.toFixed(2)}%)
- 沪深两市成交额：${(dayData.breadth.totalAmount / 1e8).toFixed(0)}亿（较昨日 ${dayData.breadth.amountDelta >= 0 ? '放量' : '缩量'} ${(Math.abs(dayData.breadth.amountDelta) / 1e8).toFixed(0)}亿）
- 短线情绪周期：${dayData.sentiment.score}分（${dayData.sentiment.stage}），涨停 ${dayData.sentiment.limitUpCount} 家 / 跌停 ${dayData.sentiment.limitDownCount} 家 / 封板率 ${dayData.sentiment.sealRate}% / 昨涨停溢价 ${dayData.sentiment.prevLimitUpPremium}%`
    : '- 暂无大盘复盘快照';

  const stockLines = enriched
    .map((h, idx) => {
      const stopStr = h.stopLoss ? ` | 预设止损:${h.stopLoss}` : '';
      const targetStr = h.targetPrice ? ` | 预设目标:${h.targetPrice}` : '';
      const tagStr = h.marketTags.length ? ` | 盘面标签:[${h.marketTags.join(',')}]` : '';
      const thesisStr = h.thesis ? ` | 买入逻辑:${h.thesis}` : '';
      return `${idx + 1}. ${h.name}(${h.code}) | 行业:${h.industry} | 占持仓比:${h.weightPct}% | 成本:${h.costPrice} 现价:${h.livePrice} | 累计盈亏:${h.totalPnlPct >= 0 ? '+' : ''}${h.totalPnlPct.toFixed(2)}% | 当日:${h.changePct >= 0 ? '+' : ''}${h.changePct.toFixed(2)}%(相对大盘${h.alphaVsSh >= 0 ? '+' : ''}${h.alphaVsSh}%)${stopStr}${targetStr}${tagStr}${thesisStr}`;
    })
    .join('\n');

  return `你是一名严谨的A股实战交易与风控教练。以下是我的脱敏持仓结构与当日大A盘面数据（已隐藏具体资金金额，仅保留仓位占比与盈亏比例），请帮我做深度持仓诊断与明日应对计划：

【一、当日大盘环境】
${marketBlock}

【二、我的组合结构（脱敏）】
- 估算总仓位：${positionRatio}%（持股 ${enriched.length} 只）
- 持仓整体浮盈亏率：${Number(totalPnlPct) >= 0 ? '+' : ''}${totalPnlPct}%
- 行业分布集中度：${industrySummary || '无'}

【三、持仓明细】
${stockLines}

请输出：
1. 组合健康度评分与整体仓位评价（是否过重/行业是否过于集中/是否契合当前情绪周期）；
2. 逐只个股诊断（给出倾向动作：继续持有 / 逢高减仓 / 观察防守 / 重点止损 / 逢低补仓，并说明具体理由与关键观察价位）；
3. 明日开盘后的分情景应对纪律与风控提醒（非荐股，侧重交易纪律与仓位管理）。`;
}

/**
 * 在浏览器端直连用户自己的 LLM 生成结构化持仓诊断
 */
export async function runLocalAiDiagnosis(
  enriched: EnrichedHolding[],
  cashAmount: number,
  dayData: DailyReviewData | null,
  config: LocalLlmConfig
): Promise<PortfolioDiagnosis> {
  const apiKey = (config.apiKey || '').trim();
  const baseUrl = (config.baseUrl || '').trim().replace(/\/+$/, '');
  const model = (config.chatModel || '').trim();

  if (!apiKey || !baseUrl || !model) {
    throw new Error('请先在「本机 AI 接口设置」中填写你的 API Key 与模型名称，或使用「复制脱敏 Prompt」粘贴给常用 AI。');
  }

  const userPrompt = buildDesensitizedPrompt(enriched, cashAmount, dayData);
  const systemPrompt = `你是一名资深A股实战策略与风控教练。请基于用户的脱敏持仓结构与当日A股情绪周期进行客观诊断，严禁编造数据。
请直接输出合法的 JSON 对象（不要用 markdown 代码块包裹），结构必须严格如下：
{
  "overallScore": 72,
  "summary": "100字以内，总结当前持仓组合的整体强弱、与大盘情绪的匹配度",
  "positionAdvice": "100字以内，点评当前总仓位、个股分散度与行业集中度风险",
  "riskWarnings": ["2-3条最核心的组合风险提示"],
  "perStockAdvice": [
    {
      "code": "6位代码",
      "name": "股票名",
      "action": "只能从 继续持有 / 逢高减仓 / 观察防守 / 重点止损 / 逢低补仓 中五选一",
      "comment": "60-100字具体诊断与关键观察点"
    }
  ],
  "tomorrowPlan": "120-160字，明日早盘与盘中的具体应对预案与纪律"
}`;

  const resp = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.35,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`AI 诊断请求失败 (HTTP ${resp.status}): ${errText.slice(0, 180)}`);
  }

  const json = await resp.json();
  const content = json.choices?.[0]?.message?.content?.trim() || '';
  const cleaned = content.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
  const parsed = JSON.parse(cleaned);

  return {
    generatedAt: new Date().toISOString(),
    model,
    overallScore: Math.max(0, Math.min(100, Math.round(Number(parsed.overallScore) || 60))),
    summary: String(parsed.summary || ''),
    positionAdvice: String(parsed.positionAdvice || ''),
    riskWarnings: Array.isArray(parsed.riskWarnings) ? parsed.riskWarnings.map(String) : [],
    perStockAdvice: Array.isArray(parsed.perStockAdvice) ? parsed.perStockAdvice : [],
    tomorrowPlan: String(parsed.tomorrowPlan || ''),
  };
}
