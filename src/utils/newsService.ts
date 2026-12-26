import type { LiveNewsItem, NewsAiInterpretation, NewsChannel, NewsSentiment } from '../types/news';
import type { LocalLlmConfig } from '../types/portfolio';

export const NEWS_SETTINGS_STORAGE_KEY = 'a-share-fupan:news-settings:v1';

// 利好规则词典（词 + 权重）
const BULLISH_RULES: Array<[RegExp, string, number]> = [
  [/大幅预增|暴增|翻倍|同比增长超|净利预增|业绩超预期|扭亏为盈/, '业绩预增/超预期', 3],
  [/回购股份|拟回购|增持股份|拟增持|大股东增持|实控人增持|注销式回购/, '回购/增持', 3],
  [/降准|降息|下调利率|LPR下调|释放流动性|财政刺激|特别国债|平准基金|入市资金/, '宏观政策利好', 3],
  [/重大中标|中标.*亿|签署.*重大合同|战略合作协议|获得.*订单|订单饱满/, '重大中标/订单', 2],
  [/获批上市|获得.*注册证|临床试验获批|通过审评|取得重大突破|技术突破/, '研发/获批突破', 2],
  [/正式投产|量产下线|产能释放|满产满销|产品涨价|提价|供不应求|开工建设/, '投产/涨价催化', 2],
  [/大力扶持|印发.*行动方案|政策支持|专项补贴|以旧换新|鼓励.*发展|加速推进/, '行业政策扶持', 2],
  [/上调评级|买入评级|主力净流入|涨停|创历史新高|分红|高送转/, '资金/正面催化', 1],
];

// 利空规则词典（词 + 权重）
const BEARISH_RULES: Array<[RegExp, string, number]> = [
  [/立案调查|证监会立案|已被立案|被立案|涉嫌违法违规|涉嫌信息披露违法|留置|刑拘|失联|被查/, '立案/监管重锤', 4],
  [/退市风险|终止上市|实施\*ST|实施ST|面值退市|强制退市/, 'ST/退市风险', 4],
  [/拟减持|清仓减持|减持不超|大股东减持|控股股东减持|解禁/, '减持/解禁压力', 3],
  [/业绩预亏|大幅预降|同比下降|由盈转亏|净利下滑|净利润亏损|商誉减值|暴雷/, '业绩预亏/下滑', 3],
  [/警示函|监管函|行政处罚|问询函|关注函|通报批评|公开谴责|责令改正/, '监管警示/处罚', 2],
  [/实体清单|加征关税|贸易制裁|出口管制|禁令|反倾销调查|地缘冲突升级/, '制裁/关税冲击', 3],
  [/债务违约|实质违约|逾期未还|破产重整|股份冻结|司法拍卖|停产|停工|安全事故/, '违约/经营风险', 3],
  [/下调评级|跌停|需求疲软|产出.*下降|连续.*下降|倒闭|停摆|缺货/, '基本面承压', 2],
];

// 常见 A 股热门主线/板块映射
const SECTOR_PATTERNS: Array<[RegExp, string]> = [
  [/芯片|半导体|光刻|存储|晶圆|GPU|HBM|封测/, '半导体芯片'],
  [/算力|大模型|人工智能|AI|AIGC|智算|数据中心|CPO|光模块/, 'AI算力'],
  [/机器人|人形机器人|具身智能|灵巧手|减速器/, '人形机器人'],
  [/新能源|锂电|固态电池|光伏|风电|储能|充电桩/, '新能源/储能'],
  [/汽车|智能驾驶|自动驾驶|智驾|新能源车|整车|汽配/, '智能汽车'],
  [/低空经济|无人机|eVTOL|飞行汽车|商业航天|卫星/, '低空/商业航天'],
  [/医药|创新药|医疗|临床|生物制药|中药|集采/, '医药生物'],
  [/稀土|黄金|白银|铜|铝|锂矿|小金属|有色/, '有色/贵金属'],
  [/军工|航空|航天|国防|舰船|导弹/, '国防军工'],
  [/券商|银行|保险|金融|并购重组|证监会|央行|美联储/, '大金融/宏观'],
  [/消费|白酒|食品|零售|旅游|餐饮|免税|家电/, '大消费'],
  [/电力|核电|煤炭|石油|天然气|化工|原油/, '能源/周期'],
  [/房地产|楼市|房贷|城中村|基建|水泥|运河|港口/, '地产/基建'],
];

/**
 * 对单条快讯执行利好 / 利空与涉及板块分类
 */
export function classifyNews(text: string): {
  sentiment: NewsSentiment;
  sentimentScore: number;
  hitKeywords: string[];
  impactSectors: string[];
} {
  let bull = 0;
  let bear = 0;
  const hitKeywords: string[] = [];

  for (const [re, label, weight] of BULLISH_RULES) {
    if (re.test(text)) {
      bull += weight;
      if (!hitKeywords.includes(label)) hitKeywords.push(label);
    }
  }
  for (const [re, label, weight] of BEARISH_RULES) {
    if (re.test(text)) {
      bear += weight;
      if (!hitKeywords.includes(label)) hitKeywords.push(label);
    }
  }

  const impactSectors: string[] = [];
  for (const [re, name] of SECTOR_PATTERNS) {
    if (re.test(text)) impactSectors.push(name);
  }

  const diff = bull - bear;
  let sentiment: NewsSentiment = 'neutral';
  if (diff >= 2 || (bull >= 2 && bear === 0)) {
    sentiment = 'bullish';
  } else if (diff <= -2 || (bear >= 2 && bull === 0)) {
    sentiment = 'bearish';
  } else if (bull > bear && bull >= 1) {
    sentiment = 'bullish';
  } else if (bear > bull && bear >= 1) {
    sentiment = 'bearish';
  }

  return {
    sentiment,
    sentimentScore: diff,
    hitKeywords: hitKeywords.slice(0, 4),
    impactSectors: impactSectors.slice(0, 3),
  };
}

function formatDateTime(tsMs: number): string {
  const d = new Date(tsMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function extractAStockCodes(stockList: string[] | undefined, text: string): string[] {
  const codes = new Set<string>();
  for (const raw of stockList || []) {
    const m = String(raw).match(/^[01]\.(\d{6})$/) || String(raw).match(/^(\d{6})\.(SS|SZ|SH|BJ)$/i);
    if (m) codes.add(m[1]);
  }
  const matches = text.matchAll(/[（(]([0368]\d{5})[）)]/g);
  for (const m of matches) {
    codes.add(m[1]);
  }
  return Array.from(codes);
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 9000): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

interface EastmoneyFastNewsResponse {
  data?: {
    fastNewsList?: Array<{
      code?: string;
      title?: string;
      summary?: string;
      showTime?: string;
      titleColor?: number;
      stockList?: string[];
    }>;
  };
}

/**
 * 源 1：东方财富 7x24 快讯（原生支持 CORS Access-Control-Allow-Origin: *，直接标准 fetch 兼容 iOS Safari PWA）
 */
async function fetchEastmoneyChannel(fastColumn: string, channel: NewsChannel, pageSize = 35): Promise<LiveNewsItem[]> {
  const url = `https://np-weblist.eastmoney.com/comm/web/getFastNewsList?client=web&biz=web_724&fastColumn=${fastColumn}&sortEnd=&pageSize=${pageSize}&req_trace=${Date.now()}`;
  const json = await fetchJsonWithTimeout<EastmoneyFastNewsResponse>(url);
  const rows = json?.data?.fastNewsList || [];

  return rows.map((row) => {
    const title = String(row.title || '').trim();
    const summary = String(row.summary || '').trim();
    const fullText = `${title} ${summary}`;
    const cls = classifyNews(fullText);
    const showTime = String(row.showTime || '');
    const ts = Date.parse(showTime.replace(/-/g, '/')) || Date.now();
    const codeId = String(row.code || `${ts}-${title.slice(0, 8)}`);

    return {
      id: `em-${codeId}`,
      source: '东方财富',
      channel,
      showTime,
      timestamp: ts,
      title: title || summary.slice(0, 46),
      summary: summary || title,
      isImportant: Number(row.titleColor) > 0,
      sentiment: cls.sentiment,
      sentimentScore: cls.sentimentScore,
      hitKeywords: cls.hitKeywords,
      impactSectors: cls.impactSectors,
      relatedCodes: extractAStockCodes(row.stockList, fullText),
      url: row.code ? `https://finance.eastmoney.com/a/${row.code}.html` : undefined,
    };
  });
}

interface WscnLiveResponse {
  data?: {
    items?: Array<{
      id?: number;
      title?: string;
      content_text?: string;
      display_time?: number;
      score?: number;
      uri?: string;
      symbols?: Array<{ key?: string }>;
    }>;
  };
}

/**
 * 源 2：华尔街见闻 7x24 A股 & 全球实时快讯（原生支持浏览器 CORS fetch，速度极快）
 */
async function fetchWscnChannel(channelSlug: string, channel: NewsChannel, limit = 30): Promise<LiveNewsItem[]> {
  const url = `https://api-one-wscn.awtmt.com/apiv1/content/lives?channel=${channelSlug}&client=pc&limit=${limit}&first_page=true&accept=live,vip-live`;
  const json = await fetchJsonWithTimeout<WscnLiveResponse>(url);
  const rows = json?.data?.items || [];

  return rows.map((row) => {
    const summary = String(row.content_text || '').trim();
    const title = String(row.title || '').trim() || summary.slice(0, 48);
    const fullText = `${title} ${summary}`;
    const cls = classifyNews(fullText);
    const ts = (Number(row.display_time) || Math.floor(Date.now() / 1000)) * 1000;
    const symbolKeys = (row.symbols || []).map((s) => String(s.key || ''));

    return {
      id: `wscn-${row.id}`,
      source: '华尔街见闻',
      channel,
      showTime: formatDateTime(ts),
      timestamp: ts,
      title,
      summary: summary || title,
      isImportant: Number(row.score) >= 2,
      sentiment: cls.sentiment,
      sentimentScore: cls.sentimentScore,
      hitKeywords: cls.hitKeywords,
      impactSectors: cls.impactSectors,
      relatedCodes: extractAStockCodes(symbolKeys, fullText),
      url: row.uri || undefined,
    };
  });
}

/**
 * 聚合拉取东方财富 + 华尔街见闻双源原生 CORS 7x24 实时快讯（不再使用易被 iOS Safari 拦截的 JSONP）
 */
export async function fetchAllLiveNews(): Promise<LiveNewsItem[]> {
  const settled = await Promise.allSettled([
    fetchEastmoneyChannel('102', 'all', 35),
    fetchEastmoneyChannel('103', 'company', 25),
    fetchEastmoneyChannel('104', 'industry', 20),
    fetchWscnChannel('a-stock-channel', 'astock', 25),
    fetchWscnChannel('global-channel', 'all', 20),
  ]);

  const merged: LiveNewsItem[] = [];
  const errors: string[] = [];
  for (const r of settled) {
    if (r.status === 'fulfilled') {
      merged.push(...r.value);
    } else {
      errors.push(r.reason instanceof Error ? r.reason.message : String(r.reason));
    }
  }

  // 若全部实时源因网络问题暂时不可达，抛错告知前端而不是静默展示空列表
  if (merged.length === 0) {
    throw new Error(`实时快讯源暂不可达（${errors[0] || '请检查网络连接'}），请点击「立即刷新」重试`);
  }

  // 按标题前缀智能去重（保留关联股票更全、或带重磅标记的条）
  const dedup = new Map<string, LiveNewsItem>();
  for (const item of merged) {
    const normKey = item.title.replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, '').slice(0, 18) || item.id;
    const prev = dedup.get(normKey);
    if (!prev) {
      dedup.set(normKey, item);
    } else {
      const mergedCodes = Array.from(new Set([...prev.relatedCodes, ...item.relatedCodes]));
      const pick = item.isImportant && !prev.isImportant ? item : prev;
      dedup.set(normKey, { ...pick, relatedCodes: mergedCodes });
    }
  }

  return Array.from(dedup.values()).sort((a, b) => b.timestamp - a.timestamp).slice(0, 100);
}

/**
 * 使用浏览器原生 WebAudio 播放轻柔的双音提示声
 */
export function playAlertBeep(isBearish = false) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isBearish ? 440 : 660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(isBearish ? 330 : 880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch {
    // 浏览器未交互拦截音频时静默忽略
  }
}

/**
 * 调用本机配置的 LLM 对单条重要快讯进行深度利好/利空解读
 */
export async function interpretNewsWithAi(
  news: LiveNewsItem,
  config: LocalLlmConfig
): Promise<NewsAiInterpretation> {
  const apiKey = (config.apiKey || '').trim();
  const baseUrl = (config.baseUrl || '').trim().replace(/\/+$/, '');
  const model = (config.chatModel || '').trim();

  if (!apiKey || !baseUrl || !model) {
    throw new Error('请先在「我的持仓 → AI 接口设置」中配置你的本机 API Key，即可一键 AI 解读重磅新闻。');
  }

  const resp = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: `你是资深A股题材与事件驱动分析师。请对用户发来的财经快讯判断其对A股的利好/利空性质、影响板块及交易注意要点。
严格返回合法JSON对象：
{
  "verdict": "只能从 重大利好 / 偏多利好 / 中性观察 / 偏空利空 / 重大利空 中五选一",
  "impactSectors": ["1-3个最直接受影响的A股行业或概念板块"],
  "analysis": "80-120字核心逻辑拆解（区分超预期还是已兑现）",
  "tradingTip": "50-80字盘面观察与防踩坑提示（非荐股）"
}`,
        },
        {
          role: 'user',
          content: `时间：${news.showTime}\n标题：${news.title}\n正文：${news.summary}`,
        },
      ],
    }),
  });

  if (!resp.ok) {
    throw new Error(`AI 解读调用失败 (HTTP ${resp.status})`);
  }

  const json = await resp.json();
  const content = json.choices?.[0]?.message?.content?.trim() || '';
  const cleaned = content.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
  const parsed = JSON.parse(cleaned);

  return {
    newsId: news.id,
    generatedAt: new Date().toISOString(),
    verdict: parsed.verdict || '中性观察',
    impactSectors: Array.isArray(parsed.impactSectors) ? parsed.impactSectors.map(String) : news.impactSectors,
    analysis: String(parsed.analysis || ''),
    tradingTip: String(parsed.tradingTip || ''),
  };
}
