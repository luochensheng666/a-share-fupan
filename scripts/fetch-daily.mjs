// 每日大A复盘数据抓取脚本（东方财富公开行情接口 + 历史回补 + 情绪评分 + AI复盘）
// 用法：
//   node scripts/fetch-daily.mjs               # 抓取最新交易日完整复盘（含 AI 总结）
//   node scripts/fetch-daily.mjs --backfill=10 # 回补最近 10 个交易日数据 + 最新日完整快照

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRuleBasedReview, generateAiReview } from './llm-review.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'public', 'data');

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Referer: 'https://quote.eastmoney.com/',
  Accept: 'application/json, text/plain, */*',
  Connection: 'close',
};

const CORE_INDICES = [
  { secid: '1.000001', tx: 'sh000001', code: '000001', name: '上证指数' },
  { secid: '0.399001', tx: 'sz399001', code: '399001', name: '深证成指' },
  { secid: '0.399006', tx: 'sz399006', code: '399006', name: '创业板指' },
  { secid: '1.000688', tx: 'sh000688', code: '000688', name: '科创50' },
  { secid: '0.899050', tx: 'bj899050', code: '899050', name: '北证50' },
  { secid: '1.000300', tx: 'sh000300', code: '000300', name: '沪深300' },
];

// 自动加载本地 .env 文件（仅在未预设对应环境变量时生效）
async function loadDotEnv() {
  const envPath = path.join(ROOT_DIR, '.env');
  try {
    const raw = await fs.readFile(envPath, 'utf-8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const idx = trimmed.indexOf('=');
      if (idx === -1) continue;
      const key = trimmed.slice(0, idx).trim();
      const val = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
      if (key && !(key in process.env)) {
        process.env[key] = val;
      }
    }
  } catch {
    // .env 不存在属于正常情况
  }
}

async function fetchJson(url, retries = 3) {
  let lastErr;
  for (let i = 0; i < retries; i++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      const res = await fetch(url, { headers: HEADERS, signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      if (!text) return null;
      return JSON.parse(text);
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 600 * (i + 1)));
    }
  }
  console.warn(`[抓取失败] ${url} -> ${lastErr?.message}`);
  return null;
}

function formatSealTime(raw) {
  if (!raw && raw !== 0) return '--:--:--';
  const s = String(raw).padStart(6, '0');
  return `${s.slice(0, 2)}:${s.slice(2, 4)}:${s.slice(4, 6)}`;
}

function num(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * 腾讯财经日K线兜底（GitHub Actions 海外机房对东方财富 push2his 限流时自动切换）
 */
async function fetchTencentDailyKlines(txSymbol, limit = 25) {
  const url = `https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=${txSymbol},day,,,${limit},qfq`;
  const json = await fetchJson(url, 2);
  const rows = json?.data?.[txSymbol]?.day || json?.data?.[txSymbol]?.qfqday || [];
  const map = new Map();
  let prevClose = 0;
  for (const r of rows) {
    const date = String(r[0]);
    const close = num(r[2]);
    const change = prevClose > 0 ? Number((close - prevClose).toFixed(2)) : 0;
    const changePct = prevClose > 0 ? Number(((change / prevClose) * 100).toFixed(2)) : 0;
    map.set(date, { date, close, amount: 0, changePct, change });
    prevClose = close;
  }
  return map;
}

/**
 * 腾讯财经实时指数快照兜底（返回收盘、涨跌幅与精准成交额）
 */
async function fetchTencentRealtimeQuotes() {
  const symbols = CORE_INDICES.map((i) => i.tx).join(',');
  const map = new Map();
  try {
    const res = await fetch(`https://qt.gtimg.cn/q=${symbols}`, { headers: { 'User-Agent': HEADERS['User-Agent'] } });
    if (!res.ok) return map;
    const text = new TextDecoder('gbk').decode(await res.arrayBuffer());
    for (const line of text.trim().split('\n')) {
      const idx = line.indexOf('=');
      if (idx === -1) continue;
      const val = line.slice(idx + 2, line.lastIndexOf('"'));
      const p = val.split('~');
      const code = String(p[2] || '');
      if (!code) continue;
      map.set(code, {
        f12: code,
        f14: p[1],
        f2: num(p[3]),
        f4: num(p[31]),
        f3: num(p[32]),
        f6: num(p[37]) * 1e4, // 腾讯成交额单位为万元 -> 元
      });
    }
  } catch (err) {
    console.warn('[腾讯兜底失败]', err?.message);
  }
  return map;
}

/**
 * 拉取某个指数/板块最近 N 天日K线，东方财富失败时自动切换腾讯兜底
 */
async function fetchDailyKlines(secid, limit = 25, txSymbol = '') {
  const url = `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${secid}&fields1=f1,f2,f3&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60&klt=101&fqt=0&end=20500101&lmt=${limit}`;
  const json = await fetchJson(url, 2);
  const map = new Map();
  for (const row of json?.data?.klines || []) {
    // 格式: 日期,开盘,收盘,最高,最低,成交量,成交额,振幅,涨跌幅,涨跌额
    const parts = row.split(',');
    const date = parts[0];
    map.set(date, {
      date,
      close: num(parts[2]),
      amount: num(parts[6]),
      changePct: num(parts[8]),
      change: num(parts[9]),
    });
  }
  if (map.size === 0 && txSymbol) {
    console.log(`[多源兜底] 东方财富 K 线不可达，切换腾讯财经拉取 ${txSymbol}`);
    return fetchTencentDailyKlines(txSymbol, limit);
  }
  return map;
}

/**
 * 拉取最新交易日实时快照（优先东方财富，不可用时自动切换腾讯兜底）
 */
async function fetchLatestRealtimeQuotes() {
  const secids = [...CORE_INDICES.map((i) => i.secid), '90.BK0815', '90.BK0816'].join(',');
  const url = `https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2&fields=f2,f3,f4,f5,f6,f12,f14,f104,f105,f106&secids=${secids}`;
  const json = await fetchJson(url, 2);
  const map = new Map();
  for (const item of json?.data?.diff || []) {
    map.set(String(item.f12), item);
  }
  if (map.size === 0) {
    console.log('[多源兜底] 东方财富实时快照不可达，切换腾讯财经指数行情');
    return fetchTencentRealtimeQuotes();
  }
  return map;
}

/**
 * 按股票代码严格去重（修复东方财富 getTopicZTPool/ZBPool/DTPool 历史日期偶发吐出重复行的问题）
 */
function dedupByCode(list) {
  const map = new Map();
  for (const item of list) {
    if (!item.code) continue;
    const prev = map.get(item.code);
    if (!prev || (item.sealAmount || 0) > (prev.sealAmount || 0)) {
      map.set(item.code, item);
    }
  }
  return Array.from(map.values());
}

/**
 * 拉取涨停池 / 炸板池 / 跌停池（支持指定历史日期 YYYYMMDD，并严格按 code 去重）
 */
async function fetchLimitPools(dateCompact) {
  const base = 'https://push2ex.eastmoney.com';
  const common = `ut=7eea3edcaed734bea9cbfc24409ed989&dpt=wz.ztzt&Pageindex=0&pagesize=300&date=${dateCompact}`;

  const [ztJson, zbJson, dtJson] = await Promise.all([
    fetchJson(`${base}/getTopicZTPool?${common}&sort=lbc:desc`),
    fetchJson(`${base}/getTopicZBPool?${common}&sort=fbt:asc`),
    fetchJson(`${base}/getTopicDTPool?${common}&sort=fund:desc`),
  ]);

  const limitUpPool = (ztJson?.data?.pool || []).map((item) => ({
    code: String(item.c || ''),
    name: String(item.n || ''),
    price: Number((num(item.p) / 1000).toFixed(2)),
    changePct: Number(num(item.zdp).toFixed(2)),
    turnoverRate: Number(num(item.hs).toFixed(2)),
    amount: num(item.amount),
    floatMarketCap: num(item.ltsz),
    sealAmount: num(item.fund),
    firstSealTime: formatSealTime(item.fbt),
    lastSealTime: formatSealTime(item.lbt),
    openTimes: num(item.zbc),
    continuous: Math.max(1, num(item.lbc, 1)),
    boardStat: item.zttj?.days ? `${item.zttj.days}天${item.zttj.ct}板` : `${Math.max(1, num(item.lbc, 1))}板`,
    industry: String(item.hybk || '其他'),
  }));

  const brokenPool = (zbJson?.data?.pool || []).map((item) => ({
    code: String(item.c || ''),
    name: String(item.n || ''),
    price: Number((num(item.p) / 1000).toFixed(2)),
    changePct: Number(num(item.zdp).toFixed(2)),
    turnoverRate: Number(num(item.hs).toFixed(2)),
    amount: num(item.amount),
    firstSealTime: formatSealTime(item.fbt),
    openTimes: num(item.zbc),
    amplitude: Number(num(item.zf).toFixed(2)),
    industry: String(item.hybk || '其他'),
  }));

  const limitDownPool = (dtJson?.data?.pool || []).map((item) => {
    const lbtNum = num(item.lbt, 150000);
    const oc = num(item.oc);
    const hs = num(item.hs);
    // 集合竞价即封死跌停且全天0次开板，或极低换手全天无开板
    const isOneWord = (lbtNum > 0 && lbtNum <= 93005 && oc === 0) || (oc === 0 && hs < 0.3);
    return {
      code: String(item.c || ''),
      name: String(item.n || ''),
      price: Number((num(item.p) / 1000).toFixed(2)),
      changePct: Number(num(item.zdp).toFixed(2)),
      turnoverRate: Number(hs.toFixed(2)),
      amount: num(item.amount),
      sealAmount: num(item.fund),
      continuousDown: Math.max(1, num(item.days, 1)),
      openTimes: oc,
      industry: String(item.hybk || '其他'),
      isOneWord,
      lastSealTime: formatSealTime(lbtNum),
      reasonTag: '',
      reasonDetail: '',
      announcementUrl: '',
    };
  });

  return {
    limitUpPool: dedupByCode(limitUpPool),
    brokenPool: dedupByCode(brokenPool),
    limitDownPool: dedupByCode(limitDownPool),
  };
}

/**
 * 结合最新日实时振幅(f7===0) 二次精准校验一字跌停，并从东方财富官方公告接口自动归因跌停原因
 */
const DOWN_REASON_RULES = [
  [/行政处罚|立案调查|证监会立案|涉嫌违法违规|行政监管措施|监管函|警示函|留置|刑拘|失联/, '立案/监管处罚'],
  [/低于面值|低于1元|终止上市|退市风险|强制退市|实施退市风险警示|实施\*ST|实施ST/, '面值/退市风险'],
  [/募集资金.*冻结|专户被冻结|银行账户.*冻结|停产|停工|安全事故/, '账户冻结/经营异常'],
  [/司法拍卖|轮候冻结|股份.*冻结|债务违约|逾期债务|债务事项|破产重整|重整/, '股权冻结/司法拍卖'],
  [/诉讼事项|重大诉讼|仲裁进展|重大仲裁|对外担保.*逾期|违规担保/, '诉讼/仲裁/担保风险'],
  [/业绩预亏|由盈转亏|大幅预降|净利润亏损|商誉减值|终止.*重组|终止.*收购|拟减持|清仓减持/, '业绩/重组/减持利空'],
];

async function fetchStockAnnouncements(code) {
  const url = `https://np-anotice-stock.eastmoney.com/api/security/ann?sr=-1&page_size=6&page_index=1&ann_type=A&stock_list=${code}`;
  const json = await fetchJson(url, 2);
  return (json?.data?.list || []).map((a) => ({
    date: String(a.notice_date || '').slice(0, 10),
    title: String(a.title || '').trim(),
    artCode: String(a.art_code || ''),
  }));
}

function inferLimitDownReason(stock, announcements) {
  // 1. 优先匹配近 20 天内的核心利空官方公告
  for (const [re, tag] of DOWN_REASON_RULES) {
    const hit = announcements.find((a) => re.test(a.title));
    if (hit) {
      const cleanTitle = hit.title.replace(/^[^:：]+[:：]/, '').trim();
      return {
        reasonTag: tag,
        reasonDetail: `${hit.date} 公告：${cleanTitle}`,
        announcementUrl: hit.artCode ? `https://data.eastmoney.com/notices/detail/${stock.code}/${hit.artCode}.html` : '',
      };
    }
  }

  // 2. 股价处于 1 元面值退市红线附近（A股非ST/ST面值退市规则）
  if (stock.price > 0 && stock.price <= 1.05) {
    const latest = announcements[0];
    return {
      reasonTag: '面值退市承压',
      reasonDetail: `股价 ${stock.price.toFixed(2)} 元已逼近/低于 1 元面值退市红线${latest ? `；最新公告：${latest.title.replace(/^[^:：]+[:：]/, '')}` : ''}`,
      announcementUrl: latest?.artCode ? `https://data.eastmoney.com/notices/detail/${stock.code}/${latest.artCode}.html` : '',
    };
  }

  // 3. ST / *ST 风险股
  if (/^\*?ST/i.test(stock.name)) {
    const latest = announcements[0];
    return {
      reasonTag: 'ST风险承压',
      reasonDetail: latest ? `${latest.date} 公告：${latest.title.replace(/^[^:：]+[:：]/, '')}` : 'ST 板块风险出清/资金回避',
      announcementUrl: latest?.artCode ? `https://data.eastmoney.com/notices/detail/${stock.code}/${latest.artCode}.html` : '',
    };
  }

  // 4. 异动公告或纯情绪/板块核按钮补跌
  const abnormal = announcements.find((a) => /异常波动|风险提示|核查/.test(a.title));
  if (abnormal) {
    return {
      reasonTag: stock.continuousDown >= 2 ? '连跌异动/高位核按钮' : '异动补跌/情绪退潮',
      reasonDetail: `${abnormal.date} 公告：${abnormal.title.replace(/^[^:：]+[:：]/, '')}`,
      announcementUrl: abnormal.artCode ? `https://data.eastmoney.com/notices/detail/${stock.code}/${abnormal.artCode}.html` : '',
    };
  }

  const fallback = announcements[0];
  return {
    reasonTag: stock.isOneWord ? '一字核按钮/资金踩踏' : `${stock.industry}板块补跌`,
    reasonDetail: fallback
      ? `所属${stock.industry}；近期公告(${fallback.date})：${fallback.title.replace(/^[^:：]+[:：]/, '')}`
      : `所属${stock.industry}，受市场短线情绪退潮及资金踩踏影响封死跌停`,
    announcementUrl: fallback?.artCode ? `https://data.eastmoney.com/notices/detail/${stock.code}/${fallback.artCode}.html` : '',
  };
}

async function enrichLimitDownReasons(limitDownPool, isLatest) {
  if (!limitDownPool.length) return limitDownPool;

  // 最新交易日通过 ulist 批量核对振幅 f7===0，精准补充识别尾盘偶有微小撮合但全天一字无振幅的个股
  if (isLatest) {
    const secids = limitDownPool
      .slice(0, 80)
      .map((s) => `${s.code.startsWith('6') ? 1 : 0}.${s.code}`)
      .join(',');
    const q = await fetchJson(
      `https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2&fields=f2,f7,f12,f15,f16,f17&secids=${secids}`,
      2
    );
    const quoteMap = new Map((q?.data?.diff || []).map((x) => [String(x.f12), x]));
    for (const s of limitDownPool) {
      const rt = quoteMap.get(s.code);
      if (rt && (num(rt.f7, -1) === 0 || (num(rt.f15) > 0 && num(rt.f15) === num(rt.f16) && num(rt.f17) === num(rt.f2)))) {
        s.isOneWord = true;
      }
    }
  }

  // 排序：一字跌停优先 -> 连续跌停天数降序 -> 跌停封单额降序
  limitDownPool.sort(
    (a, b) => Number(b.isOneWord) - Number(a.isOneWord) || b.continuousDown - a.continuousDown || b.sealAmount - a.sealAmount
  );

  // 为所有一字跌停股及连续跌停 >= 2 天的标的拉取官方公告进行精准原因归因（最多 25 只，防止请求过长）
  const targets = limitDownPool.filter((s) => s.isOneWord || s.continuousDown >= 2).slice(0, 25);
  for (const s of targets) {
    const anns = await fetchStockAnnouncements(s.code);
    const inferred = inferLimitDownReason(s, anns);
    s.reasonTag = inferred.reasonTag;
    s.reasonDetail = inferred.reasonDetail;
    s.announcementUrl = inferred.announcementUrl;
    await new Promise((r) => setTimeout(r, 60));
  }

  // 其余普通首板跌停给简洁行业/面值基础归因
  for (const s of limitDownPool) {
    if (!s.reasonTag) {
      const inferred = inferLimitDownReason(s, []);
      s.reasonTag = inferred.reasonTag;
      s.reasonDetail = inferred.reasonDetail;
    }
    // 统一生成「能否抄底」风控独立见解
    const bottomView = evaluateLimitDownBottom(s);
    s.bottomLevel = bottomView.bottomLevel;
    s.bottomTag = bottomView.bottomTag;
    s.bottomComment = bottomView.bottomComment;
  }

  return limitDownPool;
}

/**
 * 跌停股「能否抄底」独立风控研判（结合 PDF「下跌趋势第一次高量=诱多」与基本面排雷）
 */
function evaluateLimitDownBottom(stock) {
  const tag = stock.reasonTag || '';
  // 1. 基本面硬伤 / 退市 / 立案处罚 -> 绝对红牌禁止抄底
  if (/面值|退市|立案|处罚|ST风险|账户冻结/.test(tag) || stock.price <= 1.05 || /^\*?ST/i.test(stock.name)) {
    return {
      bottomLevel: 'forbid',
      bottomTag: '严禁抄底',
      bottomComment: `存在${tag || '退市/监管'}硬伤，属于无底洞型风险股，无论连跌几天都严禁伸手抄底！`,
    };
  }

  // 2. 一字死封无量 / 巨额封单压顶 / 司法拍卖冻结 -> 筹码未出清严禁接飞刀
  if (stock.isOneWord && (stock.turnoverRate < 2.0 || stock.sealAmount >= 5000e4)) {
    const sealYi = (stock.sealAmount / 1e8).toFixed(2);
    return {
      bottomLevel: 'avoid',
      bottomTag: '严禁接飞刀',
      bottomComment: `全天一字无量封死（换手仅 ${stock.turnoverRate.toFixed(2)}%，卖盘封单 ${sealYi} 亿），筹码完全锁死未出清，绝不可提前猜底。`,
    };
  }

  if (/股权冻结|司法拍卖|诉讼|仲裁|业绩|减持/.test(tag)) {
    return {
      bottomLevel: 'avoid',
      bottomTag: '暂勿抄底',
      bottomComment: `受${tag}利空压制且封死跌停，需等利空充分消化、放量止跌并重回 5 日线上方后再谈观察。`,
    };
  }

  // 3. 纯情绪补跌 / 板块拖累 -> 提醒 PDF「下跌趋势首次高量=诱多」，等企稳再看
  return {
    bottomLevel: 'watch',
    bottomTag: '防诱多·暂观望',
    bottomComment:
      stock.continuousDown >= 2
        ? `连续 ${stock.continuousDown} 天跌停属情绪退潮核按钮；谨记「下跌趋势首次放量=诱多」，需等放量翘板且次日不再创新低再观察。`
        : `受${stock.industry}板块补跌拖累跌停，切忌次日低开盲目抢反弹，先观察竞价承接与 20 日生命线支撑。`,
  };
}

const UP_REASON_RULES = [
  [/重组|并购|收购|股权转让|控制权变更|借壳/, '并购重组催化'],
  [/业绩预增|扭亏为盈|净利.*增长|大幅预增/, '业绩预增催化'],
  [/中标|重大合同|战略合作|签署.*协议|大额订单/, '重大订单/合作'],
  [/回购|增持/, '回购/增持利好'],
  [/获批|注册证|新药|临床|突破|投产/, '研发/投产突破'],
];

/**
 * 为涨停股补充官方公告归因 + 7维度「能否延续」客观研判（融合 PDF 首板回调低吸与尾盘放量风险铁律）
 */
async function enrichLimitUpAnalysis(limitUpPool, sectorThemes, sentiment, isLatest) {
  if (!limitUpPool.length) return limitUpPool;
  const themeCountMap = new Map((sectorThemes || []).map((t) => [t.name, t.count]));

  // 按连板高度 -> 首封时间排序
  limitUpPool.sort(
    (a, b) => b.continuous - a.continuous || a.firstSealTime.localeCompare(b.firstSealTime) || b.sealAmount - a.sealAmount
  );

  // 最新交易日为全部连板股及前排首板（最多 18 只）查一次官方近期公告，提炼真实催化原因
  const annTargets = isLatest ? limitUpPool.filter((s) => s.continuous >= 2).concat(limitUpPool.filter((s) => s.continuous === 1).slice(0, 10)).slice(0, 18) : [];
  const annCache = new Map();
  for (const s of annTargets) {
    const anns = await fetchStockAnnouncements(s.code);
    annCache.set(s.code, anns);
    await new Promise((r) => setTimeout(r, 50));
  }

  for (const s of limitUpPool) {
    const firstHHMM = Number(s.firstSealTime.replace(/:/g, '').slice(0, 4)) || 1500;
    const isOneWord = firstHHMM <= 926 && s.openTimes === 0 && s.turnoverRate < 5;
    s.isOneWord = isOneWord;

    const sectorCnt = themeCountMap.get(s.industry) || 1;
    const sealRatioPct = s.floatMarketCap > 0 ? (s.sealAmount / s.floatMarketCap) * 100 : 0;

    // 1. 涨停归因（公告催化优先，其次主线板块共振，其次形态归因）
    const anns = annCache.get(s.code) || [];
    let matchedAnn = null;
    let annTag = '';
    for (const [re, label] of UP_REASON_RULES) {
      const hit = anns.find((a) => re.test(a.title));
      if (hit) {
        matchedAnn = hit;
        annTag = label;
        break;
      }
    }

    if (matchedAnn) {
      s.reasonTag = annTag;
      s.reasonDetail = `${matchedAnn.date} 公告：${matchedAnn.title.replace(/^[^:：]+[:：]/, '').trim()}`;
      s.announcementUrl = matchedAnn.artCode
        ? `https://data.eastmoney.com/notices/detail/${s.code}/${matchedAnn.artCode}.html`
        : '';
    } else if (sectorCnt >= 3) {
      const latestAnn = anns[0];
      s.reasonTag = `主线共振(${s.industry}${sectorCnt}板)`;
      s.reasonDetail = `${s.industry}板块当日共 ${sectorCnt} 只涨停形成主线合力${s.continuous >= 2 ? `，该股为板块 ${s.continuous} 连板核心领涨` : ''}${latestAnn ? `；近期公告(${latestAnn.date})：${latestAnn.title.replace(/^[^:：]+[:：]/, '')}` : ''}`;
      s.announcementUrl = latestAnn?.artCode
        ? `https://data.eastmoney.com/notices/detail/${s.code}/${latestAnn.artCode}.html`
        : '';
    } else if (s.continuous >= 2) {
      const abn = anns.find((a) => /异常波动|风险提示/.test(a.title)) || anns[0];
      s.reasonTag = `${s.continuous}连板情绪抱团`;
      s.reasonDetail = `${s.industry}方向连板高标（${s.boardStat}）${abn ? `；近期公告(${abn.date})：${abn.title.replace(/^[^:：]+[:：]/, '')}` : '，资金聚焦连板接力'}`;
      s.announcementUrl = abn?.artCode ? `https://data.eastmoney.com/notices/detail/${s.code}/${abn.artCode}.html` : '';
    } else {
      const latestAnn = anns[0];
      s.reasonTag = sectorCnt === 2 ? `${s.industry}联动首板` : `${s.industry}个股首板`;
      s.reasonDetail = latestAnn
        ? `所属${s.industry}；近期公告(${latestAnn.date})：${latestAnn.title.replace(/^[^:：]+[:：]/, '')}`
        : `所属${s.industry}，首封 ${s.firstSealTime.slice(0, 5)}，换手 ${s.turnoverRate.toFixed(1)}%`;
      s.announcementUrl = latestAnn?.artCode
        ? `https://data.eastmoney.com/notices/detail/${s.code}/${latestAnn.artCode}.html`
        : '';
    }

    // 2. 判定是否命中 PDF「注册制自然首板回调低吸池」硬条件（非一字自然首板 + 换手>=3% + 流通市值<=300亿 + 炸板<=2）
    const lowBuyCandidate =
      s.continuous === 1 &&
      !isOneWord &&
      s.turnoverRate >= 3 &&
      s.floatMarketCap > 0 &&
      s.floatMarketCap <= 300e8 &&
      s.openTimes <= 2;
    s.lowBuyCandidate = lowBuyCandidate;

    // 3. 7 维度综合研判「能否延续」
    let score = 0;
    const notes = [];

    if (firstHHMM <= 935) {
      score += 2;
      notes.push('早盘快速封板筹码意愿强');
    } else if (firstHHMM <= 1030) {
      score += 1;
    } else if (firstHHMM >= 1400) {
      score -= 2;
      notes.push('尾盘偷袭封板（触发尾盘放量风险提示）');
    }

    if (s.openTimes === 0) {
      score += 1;
    } else if (s.openTimes >= 3) {
      score -= 2;
      notes.push(`盘中反复炸板 ${s.openTimes} 次分歧剧烈`);
    } else {
      score -= 1;
      notes.push(`盘中炸板 ${s.openTimes} 次有分歧`);
    }

    if (sealRatioPct >= 2.5) {
      score += 2;
      notes.push(`封单占流通盘 ${sealRatioPct.toFixed(1)}% 扎实`);
    } else if (sealRatioPct >= 0.8) {
      score += 1;
    } else {
      score -= 1;
      notes.push('封单偏薄');
    }

    if (sectorCnt >= 3) {
      score += 2;
      notes.push(`主线板块 ${sectorCnt} 家助攻`);
    } else if (sectorCnt === 1 && s.continuous === 1) {
      score -= 1;
      notes.push('板块独苗无助攻');
    }

    if (s.turnoverRate > 28) {
      score -= 1;
      notes.push(`换手高达 ${s.turnoverRate.toFixed(1)}% 防透支`);
    } else if (s.turnoverRate >= 3 && s.turnoverRate <= 16) {
      score += 1;
    }

    // 情绪退潮期整体下调接力预期，保护新手不盲目追高
    const marketWeak = sentiment.score <= 32;
    if (marketWeak) score -= 1;

    if (score >= 4) {
      s.outlookLevel = 'high';
      s.outlookTag = '延续概率偏高';
      s.outlookComment = `${notes.slice(0, 2).join('，')}，次日具高溢价/晋级预期${marketWeak ? '；但大盘红灯退潮期严禁盲目扫板追高，仅看竞价承接' : '，观察分歧换手转一致机会'}。`;
    } else if (score >= 1) {
      s.outlookLevel = 'medium';
      s.outlookTag = lowBuyCandidate ? '分歧待验·可看回调' : '分歧待验';
      s.outlookComment = `${notes.slice(0, 2).join('，') || '筹码存在一定分歧'}。${
        lowBuyCandidate
          ? '符合 PDF 自然首板池（市值<300亿、换手≥3%）：不追高，可观察后续 3~5 日缩量回调不破首板低点的低吸机会。'
          : '次日面临晋级分歧，严禁盘中脉冲追高，以 5 日线/首板低点做保护线。'
      }`;
    } else {
      s.outlookLevel = 'low';
      s.outlookTag = '延续偏弱·防兑现';
      s.outlookComment = `${notes.slice(0, 2).join('，') || '封板质量偏弱'}，次日防低开或冲高回落兑现${lowBuyCandidate ? '；若后续缩量回踩不破首板底再看，切忌次日追高' : '，新手切忌情绪化接力'}。`;
    }
  }

  return limitUpPool;
}

/**
 * 拉取最新交易日行业板块、概念板块及个股主力资金流向
 */
async function fetchSectorAndFlows() {
  const base = 'https://push2.eastmoney.com/api/qt/clist/get?pn=1&np=1&fltt=2&invt=2';
  const sectorFields = 'f12,f14,f3,f62,f104,f105,f128,f140,f136';
  const stockFields = 'f12,f14,f2,f3,f62,f184,f6,f100';
  const allAFilter = 'm:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23,m:0+t:81+s:2048';

  const [indTop, indBottom, conTop, flowIn, flowOut] = await Promise.all([
    fetchJson(`${base}&pz=15&po=1&fid=f3&fs=m:90+t:2+f:!50&fields=${sectorFields}`),
    fetchJson(`${base}&pz=10&po=0&fid=f3&fs=m:90+t:2+f:!50&fields=${sectorFields}`),
    fetchJson(`${base}&pz=25&po=1&fid=f3&fs=m:90+t:3+f:!50&fields=${sectorFields}`),
    fetchJson(`${base}&pz=12&po=1&fid=f62&fs=${allAFilter}&fields=${stockFields}`),
    fetchJson(`${base}&pz=12&po=0&fid=f62&fs=${allAFilter}&fields=${stockFields}`),
  ]);

  const mapSector = (list) =>
    (list || [])
      .filter((x) => x.f14 && x.f3 !== '-')
      .map((x) => ({
        code: String(x.f12 || ''),
        name: String(x.f14 || ''),
        changePct: Number(num(x.f3).toFixed(2)),
        netInflow: num(x.f62),
        upCount: num(x.f104),
        downCount: num(x.f105),
        leaderName: String(x.f128 || ''),
        leaderCode: String(x.f140 || ''),
        leaderChangePct: Number(num(x.f136).toFixed(2)),
      }));

  const mapFlow = (list) =>
    (list || [])
      .filter((x) => x.f14 && x.f62 !== '-')
      .map((x) => ({
        code: String(x.f12 || ''),
        name: String(x.f14 || ''),
        price: Number(num(x.f2).toFixed(2)),
        changePct: Number(num(x.f3).toFixed(2)),
        netInflow: num(x.f62),
        netInflowRatio: Number(num(x.f184).toFixed(2)),
        amount: num(x.f6),
        industry: String(x.f100 || '其他'),
      }));

  // 过滤掉诸如“昨日涨停”“昨日连板”等统计型概念，聚焦真正的主线题材
  const filteredConcepts = mapSector(conTop?.data?.diff)
    .filter((c) => !/昨日|连板|涨停|首板|百元|高价|茅指数|标准普尔|MSCI|富时|融资融券|深股通|沪股通/.test(c.name))
    .slice(0, 12);

  return {
    topIndustries: mapSector(indTop?.data?.diff).slice(0, 12),
    bottomIndustries: mapSector(indBottom?.data?.diff).slice(0, 8),
    topConcepts: filteredConcepts,
    topCapitalInflow: mapFlow(flowIn?.data?.diff).slice(0, 10),
    topCapitalOutflow: mapFlow(flowOut?.data?.diff).slice(0, 10),
  };
}

/**
 * 拉取 4 大核心指数近 5 日分钟级分时，精准统计每日尾盘 3 分钟（14:57~15:00 收盘集合竞价）成交额及占全天比例
 * 返回 Map<YYYY-MM-DD, TailThreeMinStats>
 */
async function fetchTailThreeMinStats() {
  const targets = [
    { secid: '1.000001', code: '000001', name: '上证指数' },
    { secid: '0.399001', code: '399001', name: '深证成指' },
    { secid: '0.399006', code: '399006', name: '创业板指' },
    { secid: '1.000300', code: '000300', name: '沪深300' },
  ];

  // date -> Map<code, item>
  const perDate = new Map();

  for (const t of targets) {
    const url = `https://push2his.eastmoney.com/api/qt/stock/trends2/get?fields1=f1,f2,f3,f4,f5,f6,f7,f8&fields2=f51,f52,f53,f54,f55,f56,f57,f58&ndays=5&secid=${t.secid}`;
    const json = await fetchJson(url, 2);
    const rows = json?.data?.trends || [];

    const byDate = new Map();
    for (const row of rows) {
      const p = row.split(',');
      const dt = p[0] || '';
      const date = dt.slice(0, 10);
      const time = dt.slice(11, 16);
      const close = num(p[2]);
      const amount = num(p[6]);
      if (!date) continue;
      if (!byDate.has(date)) byDate.set(date, { total: 0, tail: 0, p1457: 0, p1500: 0 });
      const g = byDate.get(date);
      g.total += amount;
      if (time === '14:57') g.p1457 = close;
      if (time === '14:58' || time === '14:59' || time === '15:00') g.tail += amount;
      if (time === '15:00') g.p1500 = close;
    }

    for (const [date, g] of byDate.entries()) {
      if (g.total <= 0) continue;
      if (!perDate.has(date)) perDate.set(date, []);
      perDate.get(date).push({
        code: t.code,
        name: t.name,
        tailAmount: Math.round(g.tail),
        totalAmount: Math.round(g.total),
        ratioPct: Number(((g.tail / g.total) * 100).toFixed(2)),
        tailMovePct: g.p1457 > 0 ? Number((((g.p1500 - g.p1457) / g.p1457) * 100).toFixed(3)) : 0,
      });
    }
    await new Promise((r) => setTimeout(r, 100));
  }

  const dates = Array.from(perDate.keys()).sort();
  const result = new Map();
  let prevRatio = null;

  for (const date of dates) {
    const items = perDate.get(date) || [];
    const sh = items.find((i) => i.code === '000001');
    const sz = items.find((i) => i.code === '399001');
    if (!sh || !sz) continue;

    const totalTailAmount = sh.tailAmount + sz.tailAmount;
    const totalDayAmount = sh.totalAmount + sz.totalAmount;
    const totalRatioPct = totalDayAmount > 0 ? Number(((totalTailAmount / totalDayAmount) * 100).toFixed(2)) : 0;
    const deltaRatioPct = prevRatio !== null ? Number((totalRatioPct - prevRatio).toFixed(2)) : 0;

    const avgMove = (sh.tailMovePct + sz.tailMovePct) / 2;
    const direction = avgMove >= 0.03 ? '抢筹拉升' : avgMove <= -0.03 ? '砸盘压尾' : '平稳收官';
    const signal = totalRatioPct >= 2.2 ? '显著异动' : totalRatioPct >= 1.5 ? '小幅活跃' : '常规水平';

    result.set(date, {
      totalTailAmount,
      totalDayAmount,
      totalRatioPct,
      deltaRatioPct,
      direction,
      signal,
      indices: items,
    });
    prevRatio = totalRatioPct;
  }

  return result;
}

/**
 * 聚合涨停池的题材/行业分布
 */
function aggregateSectorThemes(limitUpPool) {
  const map = new Map();
  for (const stock of limitUpPool) {
    const key = stock.industry || '其他';
    if (!map.has(key)) {
      map.set(key, { name: key, count: 0, maxContinuous: 0, stocks: [] });
    }
    const entry = map.get(key);
    entry.count += 1;
    entry.maxContinuous = Math.max(entry.maxContinuous, stock.continuous);
    entry.stocks.push(stock);
  }
  return Array.from(map.values())
    .sort((a, b) => b.count - a.count || b.maxContinuous - a.maxContinuous)
    .map((g) => ({
      name: g.name,
      count: g.count,
      maxContinuous: g.maxContinuous,
      leaders: g.stocks
        .sort((a, b) => b.continuous - a.continuous || b.sealAmount - a.sealAmount)
        .slice(0, 3)
        .map((s) => `${s.name}(${s.continuous}板)`),
    }));
}

/**
 * 计算 A 股短线情绪温度（0~100分）与周期定位
 */
function computeSentiment({
  limitUpPool,
  brokenPool,
  limitDownPool,
  prevLimitUpCount,
  prevLimitUpPremium,
  prevContinuousPremium,
  upRatio,
}) {
  const limitUpCount = limitUpPool.length;
  const brokenCount = brokenPool.length;
  const limitDownCount = limitDownPool.length;
  const oneWordLimitDownCount = limitDownPool.filter((s) => s.isOneWord).length;
  const sealRate =
    limitUpCount + brokenCount > 0 ? Number(((limitUpCount / (limitUpCount + brokenCount)) * 100).toFixed(1)) : 0;

  const maxContinuous = limitUpPool.reduce((m, s) => Math.max(m, s.continuous), 0);
  const continuousCount = limitUpPool.filter((s) => s.continuous >= 2).length;
  const promotionRate =
    prevLimitUpCount > 0 ? Number(((continuousCount / prevLimitUpCount) * 100).toFixed(1)) : 0;

  // 综合加权情绪温度模型（0~100）：
  // 1. 涨停数量贡献 (0~25)：以 80 家涨停为满分基准
  const sLimitUp = Math.min(25, (limitUpCount / 80) * 25);
  // 2. 跌停扣分/加分 (0~20)：0 跌停满分，40+ 跌停 0 分
  const sLimitDown = Math.max(0, 20 - (limitDownCount / 40) * 20);
  // 3. 封板率贡献 (0~15)：50% 起步，85% 满分
  const sSeal = Math.max(0, Math.min(15, ((sealRate - 45) / 40) * 15));
  // 4. 昨日涨停今日溢价贡献 (0~20)：-3% 为 0 分，+4% 为满分
  const sPremium = Math.max(0, Math.min(20, ((prevLimitUpPremium + 3) / 7) * 20));
  // 5. 连板高度与市场宽度贡献 (0~20)
  const sHeight = Math.min(10, (maxContinuous / 7) * 10);
  const sBreadth = upRatio > 0 ? Math.min(10, (upRatio / 75) * 10) : Math.min(10, (promotionRate / 35) * 10);

  const score = Math.round(Math.max(0, Math.min(100, sLimitUp + sLimitDown + sSeal + sPremium + sHeight + sBreadth)));

  let stage = '震荡分化';
  let stageColor = 'amber';
  if (score <= 22) {
    stage = '冰点';
    stageColor = 'emerald';
  } else if (score <= 36) {
    stage = prevLimitUpPremium < -1.2 ? '高位退潮' : '弱修复';
    stageColor = prevLimitUpPremium < -1.2 ? 'slate' : 'teal';
  } else if (score <= 52) {
    stage = '震荡分化';
    stageColor = 'amber';
  } else if (score <= 68) {
    stage = '情绪回暖';
    stageColor = 'orange';
  } else if (score <= 82) {
    stage = '主升发酵';
    stageColor = 'rose';
  } else {
    stage = '情绪高潮';
    stageColor = 'red';
  }

  return {
    score,
    stage,
    stageColor,
    limitUpCount,
    limitDownCount,
    oneWordLimitDownCount,
    brokenCount,
    sealRate,
    maxContinuous,
    continuousCount,
    prevLimitUpCount,
    promotionRate,
    prevLimitUpPremium: Number(prevLimitUpPremium.toFixed(2)),
    prevContinuousPremium: Number(prevContinuousPremium.toFixed(2)),
  };
}

async function readExistingJson(filePath) {
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function main() {
  await loadDotEnv();
  await fs.mkdir(DATA_DIR, { recursive: true });

  const backfillArg = process.argv.find((a) => a.startsWith('--backfill='));
  const backfillDays = backfillArg ? Math.max(1, Math.min(20, Number(backfillArg.split('=')[1]) || 10)) : 1;

  console.log(`[复盘抓取] 启动任务，计划抓取最近 ${backfillDays} 个交易日...`);

  // 1. 顺序节流拉取核心指数与昨日涨停/连板指数近 25 个交易日历史 K 线（降低海外机房触发限流风险）
  const klineMap = new Map();
  for (const idx of CORE_INDICES) {
    klineMap.set(idx.code, await fetchDailyKlines(idx.secid, 25, idx.tx));
    await new Promise((r) => setTimeout(r, 120));
  }
  klineMap.set('BK0815', await fetchDailyKlines('90.BK0815', 25));
  klineMap.set('BK0816', await fetchDailyKlines('90.BK0816', 25));

  const shDates = Array.from(klineMap.get('000001')?.keys() || []).sort();
  if (shDates.length === 0) {
    const existingIdx = await readExistingJson(path.join(DATA_DIR, 'index.json'));
    if (existingIdx?.latestDate) {
      console.warn(`[复盘抓取] 本次上游行情接口全部不可达，保留已有最新归档（${existingIdx.latestDate}），不影响站点构建发布。`);
      return;
    }
    throw new Error('无法获取上证指数交易日历，请检查网络连接');
  }

  const latestTradeDate = shDates[shDates.length - 1];
  const targetDates = shDates.slice(-backfillDays);
  console.log(`[复盘抓取] 最新交易日: ${latestTradeDate}，本次目标日期: ${targetDates.join(', ')}`);

  // 2. 拉取最新交易日的实时指数涨跌家数、板块/资金流快照及近 5 日尾盘 3 分钟占比
  const [realtimeQuotes, sectorFlows, tailThreeMinMap] = await Promise.all([
    fetchLatestRealtimeQuotes(),
    fetchSectorAndFlows(),
    fetchTailThreeMinStats(),
  ]);

  // 预先抓一份再前一日的涨停家数，用于计算最早目标日的连板晋级率
  const earliestIdx = shDates.indexOf(targetDates[0]);
  let prevDayLimitUpCount = 0;
  if (earliestIdx > 0) {
    const prevDateCompact = shDates[earliestIdx - 1].replace(/-/g, '');
    const prevPools = await fetchLimitPools(prevDateCompact);
    prevDayLimitUpCount = prevPools.limitUpPool.length;
  }

  // 3. 逐日组装复盘快照
  for (const date of targetDates) {
    const isLatest = date === latestTradeDate;
    const dateCompact = date.replace(/-/g, '');
    const dateIdx = shDates.indexOf(date);
    const prevDate = dateIdx > 0 ? shDates[dateIdx - 1] : null;

    const existing = await readExistingJson(path.join(DATA_DIR, `${date}.json`));
    const pools = await fetchLimitPools(dateCompact);

    // 若本次抓数处于海外机房降级且仓库中该日期已有更完整的历史数据（含涨停池/板块），避免用空数据覆盖
    const poolsEmpty = pools.limitUpPool.length === 0 && pools.brokenPool.length === 0 && pools.limitDownPool.length === 0;
    if (existing && poolsEmpty && (existing.limitUpPool?.length > 0 || existing.topIndustries?.length > 0)) {
      console.log(`  ↷ ${date}: 保留仓库已有完整快照（涨停 ${existing.limitUpPool?.length ?? 0} 家），跳过降级覆盖`);
      prevDayLimitUpCount = existing.limitUpPool?.length || prevDayLimitUpCount;
      continue;
    }

    // 精准判定一字跌停并抓取官方公告自动归因跌停原因
    await enrichLimitDownReasons(pools.limitDownPool, isLatest);

    // 组装核心指数
    const indices = CORE_INDICES.map((meta) => {
      const hist = klineMap.get(meta.code)?.get(date);
      const rt = isLatest ? realtimeQuotes.get(meta.code) : null;
      return {
        code: meta.code,
        name: meta.name,
        close: Number((rt ? num(rt.f2) : hist?.close ?? 0).toFixed(2)),
        change: Number((rt ? num(rt.f4) : hist?.change ?? 0).toFixed(2)),
        changePct: Number((rt ? num(rt.f3) : hist?.changePct ?? 0).toFixed(2)),
        amount: rt ? num(rt.f6) : hist?.amount ?? 0,
        upCount: rt ? num(rt.f104) : existing?.indices?.find((i) => i.code === meta.code)?.upCount,
        downCount: rt ? num(rt.f105) : existing?.indices?.find((i) => i.code === meta.code)?.downCount,
        flatCount: rt ? num(rt.f106) : existing?.indices?.find((i) => i.code === meta.code)?.flatCount,
      };
    });

    // 沪深两市成交额与较昨日放缩量
    const shToday = indices.find((i) => i.code === '000001')?.amount ?? 0;
    const szToday = indices.find((i) => i.code === '399001')?.amount ?? 0;
    const bjToday = indices.find((i) => i.code === '899050')?.amount ?? 0;
    const totalAmount = shToday + szToday;
    const allAmount = totalAmount + bjToday;

    const shPrev = prevDate ? klineMap.get('000001')?.get(prevDate)?.amount ?? 0 : 0;
    const szPrev = prevDate ? klineMap.get('399001')?.get(prevDate)?.amount ?? 0 : 0;
    const prevTotalAmount = shPrev + szPrev;
    const amountDelta = prevTotalAmount > 0 ? totalAmount - prevTotalAmount : 0;
    const amountDeltaPct = prevTotalAmount > 0 ? Number(((amountDelta / prevTotalAmount) * 100).toFixed(2)) : 0;

    // 涨跌家数（沪+深+北）
    let up = 0;
    let down = 0;
    let flat = 0;
    if (isLatest) {
      for (const code of ['000001', '399001', '899050']) {
        const rt = realtimeQuotes.get(code);
        if (rt) {
          up += num(rt.f104);
          down += num(rt.f105);
          flat += num(rt.f106);
        }
      }
    } else if (existing?.breadth?.total > 0) {
      up = existing.breadth.up;
      down = existing.breadth.down;
      flat = existing.breadth.flat;
    }
    const totalStocks = up + down + flat;
    const upRatio = totalStocks > 0 ? Number(((up / totalStocks) * 100).toFixed(1)) : 0;

    const breadth = {
      up,
      down,
      flat,
      total: totalStocks,
      upRatio,
      totalAmount,
      allAmount,
      amountDelta,
      amountDeltaPct,
    };

    const bk815 = isLatest
      ? num(realtimeQuotes.get('BK0815')?.f3, klineMap.get('BK0815')?.get(date)?.changePct ?? 0)
      : klineMap.get('BK0815')?.get(date)?.changePct ?? 0;
    const bk816 = isLatest
      ? num(realtimeQuotes.get('BK0816')?.f3, klineMap.get('BK0816')?.get(date)?.changePct ?? 0)
      : klineMap.get('BK0816')?.get(date)?.changePct ?? 0;

    const sentiment = computeSentiment({
      limitUpPool: pools.limitUpPool,
      brokenPool: pools.brokenPool,
      limitDownPool: pools.limitDownPool,
      prevLimitUpCount: prevDayLimitUpCount,
      prevLimitUpPremium: bk815,
      prevContinuousPremium: bk816,
      upRatio,
    });

    const sectorThemes = aggregateSectorThemes(pools.limitUpPool);

    // 补全涨停股的公告/题材归因及 7 维度「能否延续」客观研判
    await enrichLimitUpAnalysis(pools.limitUpPool, sectorThemes, sentiment, isLatest);

    const dayPayload = {
      date,
      updatedAt: new Date().toISOString(),
      isHistoricalOnly: !isLatest && !(existing?.topIndustries?.length > 0),
      indices,
      breadth,
      tailThreeMin: tailThreeMinMap.get(date) || existing?.tailThreeMin || undefined,
      sentiment,
      limitUpPool: pools.limitUpPool,
      brokenPool: pools.brokenPool,
      limitDownPool: pools.limitDownPool,
      sectorThemes,
      topIndustries: isLatest ? sectorFlows.topIndustries : existing?.topIndustries || [],
      bottomIndustries: isLatest ? sectorFlows.bottomIndustries : existing?.bottomIndustries || [],
      topConcepts: isLatest ? sectorFlows.topConcepts : existing?.topConcepts || [],
      topCapitalInflow: isLatest ? sectorFlows.topCapitalInflow : existing?.topCapitalInflow || [],
      topCapitalOutflow: isLatest ? sectorFlows.topCapitalOutflow : existing?.topCapitalOutflow || [],
      aiReview: null,
    };

    // 仅最新交易日调用 LLM（省 Token）；历史回补日如已有 LLM 复盘则保留，否则使用规则引擎生成
    if (isLatest) {
      dayPayload.aiReview = await generateAiReview(dayPayload);
    } else if (existing?.aiReview?.mode === 'llm') {
      dayPayload.aiReview = existing.aiReview;
    } else {
      dayPayload.aiReview = buildRuleBasedReview(dayPayload);
    }

    await fs.writeFile(path.join(DATA_DIR, `${date}.json`), JSON.stringify(dayPayload, null, 2), 'utf-8');
    console.log(
      `  ✓ ${date}: 上证 ${indices[0].changePct >= 0 ? '+' : ''}${indices[0].changePct}% | 成交 ${(totalAmount / 1e8).toFixed(0)}亿 | 涨停 ${sentiment.limitUpCount} 跌停 ${sentiment.limitDownCount} | 情绪 ${sentiment.score}(${sentiment.stage}) | 复盘[${dayPayload.aiReview.mode}]`
    );

    prevDayLimitUpCount = pools.limitUpPool.length;
  }

  // 4. 扫描 public/data/ 下所有日期文件，重建 index.json（支持历史心电图与趋势图）
  const files = await fs.readdir(DATA_DIR);
  const dateFiles = files
    .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .map((f) => f.replace('.json', ''))
    .sort();

  const trends = [];
  for (const d of dateFiles.slice(-60)) {
    const item = await readExistingJson(path.join(DATA_DIR, `${d}.json`));
    if (!item) continue;
    const sh = item.indices?.find((i) => i.code === '000001');
    trends.push({
      date: d,
      shClose: sh?.close ?? 0,
      shChangePct: sh?.changePct ?? 0,
      totalAmountYi: Number(((item.breadth?.totalAmount ?? 0) / 1e8).toFixed(1)),
      sentimentScore: item.sentiment?.score ?? 50,
      sentimentStage: item.sentiment?.stage ?? '震荡分化',
      limitUpCount: item.sentiment?.limitUpCount ?? 0,
      limitDownCount: item.sentiment?.limitDownCount ?? 0,
      oneWordLimitDownCount: item.sentiment?.oneWordLimitDownCount ?? (item.limitDownPool || []).filter((s) => s.isOneWord).length,
      brokenCount: item.sentiment?.brokenCount ?? 0,
      sealRate: item.sentiment?.sealRate ?? 0,
      maxContinuous: item.sentiment?.maxContinuous ?? 0,
      prevLimitUpPremium: item.sentiment?.prevLimitUpPremium ?? 0,
      upCount: item.breadth?.up ?? 0,
      downCount: item.breadth?.down ?? 0,
      tailThreeMinRatioPct: item.tailThreeMin?.totalRatioPct,
    });
  }

  const indexPayload = {
    latestDate: dateFiles[dateFiles.length - 1] || latestTradeDate,
    updatedAt: new Date().toISOString(),
    availableDates: [...dateFiles].reverse(), // 最新日期排最前，方便下拉选择
    trends,
  };

  await fs.writeFile(path.join(DATA_DIR, 'index.json'), JSON.stringify(indexPayload, null, 2), 'utf-8');
  console.log(`[复盘抓取] 完成！已更新 index.json，共收录 ${dateFiles.length} 个交易日复盘。`);
}

main().catch((err) => {
  console.error('[复盘抓取] 执行异常:', err);
  process.exit(1);
});
