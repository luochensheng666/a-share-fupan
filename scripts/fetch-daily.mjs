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
};

const CORE_INDICES = [
  { secid: '1.000001', code: '000001', name: '上证指数' },
  { secid: '0.399001', code: '399001', name: '深证成指' },
  { secid: '0.399006', code: '399006', name: '创业板指' },
  { secid: '1.000688', code: '000688', name: '科创50' },
  { secid: '0.899050', code: '899050', name: '北证50' },
  { secid: '1.000300', code: '000300', name: '沪深300' },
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
 * 拉取某个指数/板块最近 N 天日K线，返回 Map<YYYY-MM-DD, { close, amount, changePct, change }>
 */
async function fetchDailyKlines(secid, limit = 25) {
  const url = `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${secid}&fields1=f1,f2,f3&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60&klt=101&fqt=0&end=20500101&lmt=${limit}`;
  const json = await fetchJson(url);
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
  return map;
}

/**
 * 拉取最新交易日实时快照（主要指数 + 涨跌家数 + 昨日涨停/连板指数）
 */
async function fetchLatestRealtimeQuotes() {
  const secids = [...CORE_INDICES.map((i) => i.secid), '90.BK0815', '90.BK0816'].join(',');
  const url = `https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2&fields=f2,f3,f4,f5,f6,f12,f14,f104,f105,f106&secids=${secids}`;
  const json = await fetchJson(url);
  const map = new Map();
  for (const item of json?.data?.diff || []) {
    map.set(String(item.f12), item);
  }
  return map;
}

/**
 * 拉取涨停池 / 炸板池 / 跌停池（支持指定历史日期 YYYYMMDD）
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

  const limitDownPool = (dtJson?.data?.pool || []).map((item) => ({
    code: String(item.c || ''),
    name: String(item.n || ''),
    price: Number((num(item.p) / 1000).toFixed(2)),
    changePct: Number(num(item.zdp).toFixed(2)),
    turnoverRate: Number(num(item.hs).toFixed(2)),
    amount: num(item.amount),
    sealAmount: num(item.fund),
    continuousDown: Math.max(1, num(item.days, 1)),
    openTimes: num(item.oc),
    industry: String(item.hybk || '其他'),
  }));

  return { limitUpPool, brokenPool, limitDownPool };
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

  // 1. 拉取核心指数与昨日涨停/连板指数近 25 个交易日历史 K 线
  const klineEntries = await Promise.all([
    ...CORE_INDICES.map(async (idx) => [idx.code, await fetchDailyKlines(idx.secid, 25)]),
    (async () => ['BK0815', await fetchDailyKlines('90.BK0815', 25)])(),
    (async () => ['BK0816', await fetchDailyKlines('90.BK0816', 25)])(),
  ]);
  const klineMap = new Map(klineEntries);

  const shDates = Array.from(klineMap.get('000001')?.keys() || []).sort();
  if (shDates.length === 0) {
    throw new Error('无法获取上证指数交易日历，请检查网络连接');
  }

  const latestTradeDate = shDates[shDates.length - 1];
  const targetDates = shDates.slice(-backfillDays);
  console.log(`[复盘抓取] 最新交易日: ${latestTradeDate}，本次目标日期: ${targetDates.join(', ')}`);

  // 2. 拉取最新交易日的实时指数涨跌家数与板块/资金流快照
  const [realtimeQuotes, sectorFlows] = await Promise.all([
    fetchLatestRealtimeQuotes(),
    fetchSectorAndFlows(),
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

    const dayPayload = {
      date,
      updatedAt: new Date().toISOString(),
      isHistoricalOnly: !isLatest && !(existing?.topIndustries?.length > 0),
      indices,
      breadth,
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
      brokenCount: item.sentiment?.brokenCount ?? 0,
      sealRate: item.sentiment?.sealRate ?? 0,
      maxContinuous: item.sentiment?.maxContinuous ?? 0,
      prevLimitUpPremium: item.sentiment?.prevLimitUpPremium ?? 0,
      upCount: item.breadth?.up ?? 0,
      downCount: item.breadth?.down ?? 0,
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
