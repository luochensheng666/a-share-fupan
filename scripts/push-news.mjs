// 每日大A 7x24 实时利好/利空手机推送脚本
// 支持渠道（配置任意一个或多个环境变量/GitHub Secrets 即自动生效）：
//   1. SERVERCHAN_KEY   - 微信「Server酱」SendKey（直达微信）
//   2. WECOM_WEBHOOK    - 企业微信群机器人 Webhook
//   3. FEISHU_WEBHOOK   - 飞书群机器人 Webhook
//   4. DINGTALK_WEBHOOK - 钉钉群机器人 Webhook
//   5. BARK_URL         - iOS Bark 推送地址（如 https://api.day.app/你的Key）
// 可选配置：
//   WATCH_KEYWORDS      - 逗号分隔的自选监控词（如 算力,机器人,降息,600519）
//   SITE_URL            - 你的在线复盘网址（推送卡片附带直达链接）
// 用法：
//   node scripts/push-news.mjs --dry-run   # 仅抓取分类并打印推送预览，不实际发送
//   node scripts/push-news.mjs             # 抓取并推送尚未推送过的重磅/利好/利空消息

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const STATE_FILE = path.join(ROOT_DIR, 'public', 'data', 'news-pushed.json');
const HEADERS = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' };

const BULLISH_RULES = [
  [/大幅预增|暴增|翻倍|同比增长超|净利预增|业绩超预期|扭亏为盈/, '业绩预增', 3],
  [/回购股份|拟回购|增持股份|拟增持|大股东增持|实控人增持|注销式回购/, '回购/增持', 3],
  [/降准|降息|下调利率|LPR下调|释放流动性|财政刺激|特别国债|平准基金/, '宏观利好', 3],
  [/重大中标|中标.*亿|签署.*重大合同|战略合作协议|获得.*订单|订单饱满/, '重大订单', 2],
  [/获批上市|获得.*注册证|临床试验获批|通过审评|取得重大突破|技术突破/, '研发突破', 2],
  [/正式投产|量产下线|产能释放|满产满销|产品涨价|提价|供不应求/, '投产/涨价', 2],
  [/大力扶持|印发.*行动方案|政策支持|专项补贴|以旧换新|鼓励.*发展/, '政策扶持', 2],
];

const BEARISH_RULES = [
  [/立案调查|证监会立案|已被立案|被立案|涉嫌违法违规|留置|刑拘|失联|被查/, '立案重锤', 4],
  [/退市风险|终止上市|实施\*ST|实施ST|面值退市|强制退市/, '退市风险', 4],
  [/拟减持|清仓减持|减持不超|大股东减持|控股股东减持|解禁/, '减持压力', 3],
  [/业绩预亏|大幅预降|同比下降|由盈转亏|净利下滑|净利润亏损|商誉减值|暴雷/, '业绩预亏', 3],
  [/警示函|监管函|行政处罚|问询函|通报批评|公开谴责|责令改正/, '监管警示', 2],
  [/实体清单|加征关税|贸易制裁|出口管制|禁令|反倾销调查/, '制裁/关税', 3],
  [/债务违约|实质违约|破产重整|股份冻结|司法拍卖|停产|停工|安全事故/, '违约/停产', 3],
  [/下调评级|跌停|需求疲软|产出.*下降|连续.*下降|倒闭|停摆/, '基本面承压', 2],
];

async function loadDotEnv() {
  try {
    const raw = await fs.readFile(path.join(ROOT_DIR, '.env'), 'utf-8');
    for (const line of raw.split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const idx = t.indexOf('=');
      if (idx === -1) continue;
      const k = t.slice(0, idx).trim();
      const v = t.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
      if (k && !(k in process.env)) process.env[k] = v;
    }
  } catch {
    // 忽略
  }
}

function classify(text) {
  let bull = 0;
  let bear = 0;
  const tags = [];
  for (const [re, label, w] of BULLISH_RULES) {
    if (re.test(text)) {
      bull += w;
      tags.push(label);
    }
  }
  for (const [re, label, w] of BEARISH_RULES) {
    if (re.test(text)) {
      bear += w;
      tags.push(label);
    }
  }
  const diff = bull - bear;
  const sentiment = diff >= 2 ? 'bullish' : diff <= -2 ? 'bearish' : 'neutral';
  return { sentiment, score: diff, tags: Array.from(new Set(tags)).slice(0, 3) };
}

async function fetchJson(url) {
  try {
    const res = await fetch(url, { headers: HEADERS });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function fetchFastNews() {
  const cols = ['102', '103', '104'];
  const all = [];
  for (const col of cols) {
    const url = `https://np-weblist.eastmoney.com/comm/web/getFastNewsList?client=web&biz=web_724&fastColumn=${col}&sortEnd=&pageSize=30&req_trace=${Date.now()}`;
    const json = await fetchJson(url);
    for (const row of json?.data?.fastNewsList || []) {
      const title = String(row.title || '').trim();
      const summary = String(row.summary || '').trim();
      const fullText = `${title} ${summary}`;
      const cls = classify(fullText);
      all.push({
        id: String(row.code || ''),
        showTime: String(row.showTime || ''),
        title: title || summary.slice(0, 48),
        summary: summary || title,
        isImportant: Number(row.titleColor) > 0,
        sentiment: cls.sentiment,
        score: cls.score,
        tags: cls.tags,
      });
    }
  }

  // 去重
  const map = new Map();
  for (const item of all) {
    if (!item.id) continue;
    if (!map.has(item.id) || (item.isImportant && !map.get(item.id).isImportant)) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values()).sort((a, b) => b.showTime.localeCompare(a.showTime));
}

async function loadPushedIds() {
  try {
    const raw = await fs.readFile(STATE_FILE, 'utf-8');
    const json = JSON.parse(raw);
    return new Set(Array.isArray(json.pushedIds) ? json.pushedIds : []);
  } catch {
    return new Set();
  }
}

async function savePushedIds(idSet) {
  const arr = Array.from(idSet).slice(-400);
  await fs.mkdir(path.dirname(STATE_FILE), { recursive: true });
  await fs.writeFile(
    STATE_FILE,
    JSON.stringify({ updatedAt: new Date().toISOString(), pushedIds: arr }, null, 2),
    'utf-8'
  );
}

function buildDigestMessage(items, siteUrl) {
  const bull = items.filter((i) => i.sentiment === 'bullish');
  const bear = items.filter((i) => i.sentiment === 'bearish');
  const other = items.filter((i) => i.sentiment === 'neutral');

  const title = `大A快讯提醒：利好${bull.length}条 / 利空${bear.length}条${other.length ? ` / 重磅${other.length}条` : ''}`;
  const lines = [`**${title}**`, ''];

  const renderSection = (heading, list) => {
    if (list.length === 0) return;
    lines.push(`### ${heading}`);
    for (const item of list.slice(0, 6)) {
      const tagStr = item.tags.length ? ` [${item.tags.join('/')}]` : '';
      const watchStr = item.hitWatch ? ` ⭐命中[${item.hitWatch}]` : '';
      lines.push(`- **${item.showTime.slice(11, 16)}** ${item.title}${tagStr}${watchStr}`);
    }
    lines.push('');
  };

  renderSection('🔴 重大利好催化', bull);
  renderSection('🟢 重大利空预警', bear);
  renderSection('🔥 官方重磅 / 自选监控命中', other);

  if (siteUrl) {
    lines.push(`👉 [打开手机版大A复盘终端查看详情](${siteUrl})`);
  }

  return { title, markdown: lines.join('\n') };
}

async function sendChannels(title, markdown, siteUrl) {
  const tasks = [];

  // 1. 微信 Server酱
  const scKey = (process.env.SERVERCHAN_KEY || '').trim();
  if (scKey) {
    tasks.push(
      fetch(`https://sctapi.ftqq.com/${scKey}.send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ title, desp: markdown }),
      }).then((r) => console.log(`[推送] Server酱响应: HTTP ${r.status}`))
    );
  }

  // 2. 企业微信群机器人
  const wecom = (process.env.WECOM_WEBHOOK || '').trim();
  if (wecom) {
    tasks.push(
      fetch(wecom, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ msgtype: 'markdown', markdown: { content: markdown } }),
      }).then((r) => console.log(`[推送] 企业微信响应: HTTP ${r.status}`))
    );
  }

  // 3. 飞书群机器人
  const feishu = (process.env.FEISHU_WEBHOOK || '').trim();
  if (feishu) {
    tasks.push(
      fetch(feishu, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          msg_type: 'post',
          content: {
            post: {
              zh_cn: {
                title,
                content: [[{ tag: 'text', text: markdown.replace(/\*\*/g, '').replace(/###\s*/g, '') }]],
              },
            },
          },
        }),
      }).then((r) => console.log(`[推送] 飞书响应: HTTP ${r.status}`))
    );
  }

  // 4. 钉钉群机器人
  const ding = (process.env.DINGTALK_WEBHOOK || '').trim();
  if (ding) {
    tasks.push(
      fetch(ding, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ msgtype: 'markdown', markdown: { title, text: markdown } }),
      }).then((r) => console.log(`[推送] 钉钉响应: HTTP ${r.status}`))
    );
  }

  // 5. iOS Bark
  const bark = (process.env.BARK_URL || '').trim().replace(/\/+$/, '');
  if (bark) {
    const plain = markdown.replace(/[#*\[\]()]/g, '').slice(0, 600);
    tasks.push(
      fetch(bark, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          body: plain,
          group: '大A快讯',
          ...(siteUrl ? { url: siteUrl } : {}),
        }),
      }).then((r) => console.log(`[推送] Bark响应: HTTP ${r.status}`))
    );
  }

  if (tasks.length === 0) {
    console.log('[推送] 未配置任何手机端推送 Secret（SERVERCHAN_KEY / WECOM_WEBHOOK / FEISHU_WEBHOOK / DINGTALK_WEBHOOK / BARK_URL），跳过远端发送。');
    return false;
  }

  await Promise.allSettled(tasks);
  return true;
}

async function main() {
  await loadDotEnv();
  const dryRun = process.argv.includes('--dry-run');
  const watchKeywords = (process.env.WATCH_KEYWORDS || '')
    .split(/[,，\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const siteUrl = (process.env.SITE_URL || '').trim();

  const newsList = await fetchFastNews();
  const pushedIds = await loadPushedIds();

  // 仅推送：尚未推送过，且满足（利好 / 利空 / 官方红标 / 命中自选关键词）的高价值消息
  const selected = newsList
    .filter((item) => !pushedIds.has(item.id))
    .map((item) => {
      const hitWatch = watchKeywords.find((w) => item.title.includes(w) || item.summary.includes(w)) || '';
      return { ...item, hitWatch };
    })
    .filter((item) => item.sentiment !== 'neutral' || item.isImportant || Boolean(item.hitWatch))
    .slice(0, 15);

  console.log(`[快讯推送] 抓取 ${newsList.length} 条，新筛选出高价值利好/利空/重磅消息 ${selected.length} 条。`);

  if (selected.length === 0) {
    console.log('[快讯推送] 暂无新的重磅/利好/利空消息，本次不打扰。');
    return;
  }

  const { title, markdown } = buildDigestMessage(selected, siteUrl);

  if (dryRun) {
    console.log('\n--- 推送预览 (--dry-run) ---\n' + markdown + '\n---------------------------\n');
    return;
  }

  const sent = await sendChannels(title, markdown, siteUrl);
  if (sent) {
    for (const item of selected) pushedIds.add(item.id);
    await savePushedIds(pushedIds);
    console.log(`[快讯推送] 已记录 ${selected.length} 条已推送 ID 防止重复打扰。`);
  }
}

main().catch((err) => {
  console.error('[快讯推送] 执行异常:', err);
  process.exit(1);
});
