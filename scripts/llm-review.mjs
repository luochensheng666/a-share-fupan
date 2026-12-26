// AI 每日复盘总结模块
// 支持 DeepSeek / OpenAI / 硅基流动等所有 OpenAI 兼容 Chat Completions 接口
// 未配置 LLM_API_KEY 或接口超时时，自动降级为确定性规则引擎生成结构化复盘，保证零报错上线

/**
 * 格式化亿元金额
 */
function toYi(val) {
  if (!Number.isFinite(val)) return '0.00';
  return (val / 1e8).toFixed(2);
}

/**
 * 确定性规则引擎复盘（无 API Key 时的默认高质量输出）
 */
export function buildRuleBasedReview(data) {
  const sh = data.indices.find((i) => i.code === '000001') || data.indices[0];
  const cyb = data.indices.find((i) => i.code === '399006');
  const { breadth, sentiment, sectorThemes, topIndustries, topConcepts } = data;

  const amountYi = (breadth.totalAmount / 1e8).toFixed(0);
  const deltaYi = (Math.abs(breadth.amountDelta) / 1e8).toFixed(0);
  const volDesc =
    breadth.amountDelta > 300e8
      ? `显著放量 ${deltaYi} 亿`
      : breadth.amountDelta < -300e8
        ? `明显缩量 ${deltaYi} 亿`
        : breadth.amountDelta >= 0
          ? `小幅放量 ${deltaYi} 亿`
          : `小幅缩量 ${deltaYi} 亿`;

  const indexTone =
    (sh?.changePct ?? 0) >= 0.8
      ? '放量走强'
      : (sh?.changePct ?? 0) >= 0
        ? '红盘震荡'
        : (sh?.changePct ?? 0) <= -1.0
          ? '普跌调整'
          : '弱势整理';

  const topThemes = sectorThemes.slice(0, 3);
  const themeNames = topThemes.map((t) => `${t.name}(${t.count}板)`).join('、') || '暂无集中主线';
  const topIndNames = topIndustries.slice(0, 3).map((s) => `${s.name}(${s.changePct >= 0 ? '+' : ''}${s.changePct.toFixed(2)}%)`).join('、');
  const topConNames = topConcepts.slice(0, 3).map((s) => `${s.name}(${s.changePct >= 0 ? '+' : ''}${s.changePct.toFixed(2)}%)`).join('、');

  const highBoardStocks = data.limitUpPool
    .filter((s) => s.continuous >= Math.max(2, sentiment.maxContinuous - 1))
    .sort((a, b) => b.continuous - a.continuous)
    .slice(0, 3)
    .map((s) => `${s.name}(${s.continuous}板)`)
    .join('、');

  const headline = `${data.date} 市场${indexTone}，情绪处于「${sentiment.stage}」(${sentiment.score}分)，两市成交 ${amountYi} 亿`;

  const marketSummary = [
    `上证指数报收 ${sh?.close?.toFixed(2) ?? '--'} 点（${(sh?.changePct ?? 0) >= 0 ? '+' : ''}${sh?.changePct?.toFixed(2) ?? '0.00'}%）`,
    cyb ? `，创业板指 ${cyb.changePct >= 0 ? '+' : ''}${cyb.changePct.toFixed(2)}%` : '',
    `。沪深两市全天成交 ${amountYi} 亿元，较前一交易日${volDesc}。`,
    breadth.total > 0
      ? `全市场上涨 ${breadth.up} 家、下跌 ${breadth.down} 家（上涨占比 ${breadth.upRatio.toFixed(1)}%），赚钱效应${breadth.upRatio >= 55 ? '较好' : breadth.upRatio >= 35 ? '偏分化' : '承压'}。`
      : '请结合涨停家数与封板率综合观察市场承接力度。',
  ].join('');

  const oneWordDown = (data.limitDownPool || []).filter((s) => s.isOneWord);
  const oneWordTop = oneWordDown
    .slice(0, 3)
    .map((s) => `${s.name}(${s.continuousDown}连跌停·${s.reasonTag || '一字跌停'})`)
    .join('、');

  const sentimentAnalysis = [
    `短线情绪温度 ${sentiment.score} 分（${sentiment.stage}）：今日涨停 ${sentiment.limitUpCount} 家、跌停 ${sentiment.limitDownCount} 家（含一字跌停 ${oneWordDown.length} 家）、炸板 ${sentiment.brokenCount} 家，封板率 ${sentiment.sealRate.toFixed(1)}%。`,
    `昨日涨停今日整体溢价 ${sentiment.prevLimitUpPremium >= 0 ? '+' : ''}${sentiment.prevLimitUpPremium.toFixed(2)}%，连板晋级率 ${sentiment.promotionRate.toFixed(1)}%。`,
    `当前最高连板高度为 ${sentiment.maxContinuous} 板${highBoardStocks ? `，核心高标代表：${highBoardStocks}` : ''}。`,
    oneWordTop ? `核按钮集中在一字跌停梯队：${oneWordTop}。` : '',
    data.tailThreeMin
      ? `尾盘3分钟两市成交 ${(data.tailThreeMin.totalTailAmount / 1e8).toFixed(1)} 亿，占全天 ${data.tailThreeMin.totalRatioPct.toFixed(2)}%（${data.tailThreeMin.direction}）。`
      : '',
  ]
    .filter(Boolean)
    .join('');

  const themeAnalysis = [
    `从涨停池聚集度来看，资金重点围绕 ${themeNames} 展开博弈。`,
    topIndNames ? `行业涨幅居前：${topIndNames}。` : '',
    topConNames ? `活跃概念方向：${topConNames}。` : '',
    data.topCapitalInflow?.[0]
      ? `个股主力净流入居首为 ${data.topCapitalInflow[0].name}（+${toYi(data.topCapitalInflow[0].netInflow)} 亿）。`
      : '',
  ]
    .filter(Boolean)
    .join('');

  let tomorrowOutlook = '';
  if (sentiment.score <= 28) {
    tomorrowOutlook =
      '当前情绪已步入冰点区间，亏钱效应集中释放后往往孕育弱修复窗口。明日重点观察：① 跌停家数是否大幅收敛及核按钮是否消失；② 率先穿越分歧的主线核心首板/二板；③ 仓位宜轻，等早盘半小时量能与承接确认后再出手，切忌抄底弱势杂毛。';
  } else if (sentiment.score <= 50) {
    tomorrowOutlook =
      '市场处于震荡分化/弱修复阶段，电风扇轮动特征明显。明日核心盯盘要点：① 昨日高标断板后的负反馈是否可控；② 量能能否稳住并向核心题材聚焦；③ 策略上坚持“去弱留强、低吸核心、不追高潮后排”，聚焦涨停梯队完整的前排方向。';
  } else if (sentiment.score <= 75) {
    tomorrowOutlook =
      '短线情绪回暖并具备一定持续性，主线辨识度正在拉开。明日关注：① 连板梯队是否顺利晋级打开高度空间；② 板块中军与容量核心的趋势承接；③ 把握分歧转一致的买点，防范缩量加速后的次日兑现压力。';
  } else {
    tomorrowOutlook =
      '短线情绪处于高潮亢奋期，盈亏比逐步向分歧倾斜。明日重点防范：① 一致性过高引发的盘中急杀或尾盘抢跑；② 后排跟风股掉队风险；③ 操作上以持筹去弱留强、兑现后排为主，只保留最强核心或等待分歧后的二次回封机会。';
  }

  const riskAlerts = [];
  if (sentiment.limitDownCount >= 15) {
    riskAlerts.push(`今日跌停家数达 ${sentiment.limitDownCount} 家，局部恐慌盘尚未出清，严控追高与满仓风险。`);
  }
  if (sentiment.sealRate < 65 && sentiment.limitUpCount + sentiment.brokenCount > 0) {
    riskAlerts.push(`封板率仅 ${sentiment.sealRate.toFixed(1)}%（炸板 ${sentiment.brokenCount} 家），盘中资金分歧较大，打板容错率偏低。`);
  }
  if (sentiment.prevLimitUpPremium < -1.0) {
    riskAlerts.push(`昨日涨停今日整体溢价为 ${sentiment.prevLimitUpPremium.toFixed(2)}%，短线接力持续性偏弱，注意高位补跌风险。`);
  }
  if (breadth.amountDelta < -1500e8) {
    riskAlerts.push(`两市成交额较昨日大幅萎缩 ${deltaYi} 亿元，存量博弈下题材持续性受限，谨防冲高回落。`);
  }
  if (riskAlerts.length === 0) {
    riskAlerts.push('当前盘面未触发极端情绪预警，但仍需遵循分批建仓与止损纪律，密切关注盘中量能与核心标承接变化。');
  }

  return {
    mode: 'rule',
    model: '内置短线复盘规则引擎',
    generatedAt: new Date().toISOString(),
    headline,
    marketSummary,
    sentimentAnalysis,
    themeAnalysis,
    tomorrowOutlook,
    riskAlerts,
  };
}

/**
 * 调用 OpenAI 兼容 LLM 生成深度复盘报告
 */
export async function generateAiReview(data) {
  const apiKey = (process.env.LLM_API_KEY || '').trim();
  const baseUrl = (process.env.LLM_BASE_URL || 'https://api.deepseek.com/v1').replace(/\/+$/, '');
  const model = (process.env.LLM_MODEL || 'deepseek-chat').trim();

  if (!apiKey) {
    return buildRuleBasedReview(data);
  }

  // 提炼精简且准确的盘面数据包，防止 Token 浪费与数据幻觉
  const compactPayload = {
    date: data.date,
    indices: data.indices.map((i) => ({
      name: i.name,
      close: i.close,
      changePct: i.changePct,
      amountYi: Number((i.amount / 1e8).toFixed(1)),
    })),
    breadth: {
      up: data.breadth.up,
      down: data.breadth.down,
      flat: data.breadth.flat,
      upRatio: data.breadth.upRatio,
      totalAmountYi: Number((data.breadth.totalAmount / 1e8).toFixed(1)),
      amountDeltaYi: Number((data.breadth.amountDelta / 1e8).toFixed(1)),
    },
    sentiment: data.sentiment,
    tailThreeMin: data.tailThreeMin
      ? {
          totalTailAmountYi: Number((data.tailThreeMin.totalTailAmount / 1e8).toFixed(2)),
          totalRatioPct: data.tailThreeMin.totalRatioPct,
          direction: data.tailThreeMin.direction,
          signal: data.tailThreeMin.signal,
        }
      : undefined,
    oneWordLimitDown: (data.limitDownPool || [])
      .filter((s) => s.isOneWord)
      .slice(0, 10)
      .map((s) => ({
        name: s.name,
        code: s.code,
        continuousDown: s.continuousDown,
        reasonTag: s.reasonTag,
        sealAmountWan: Math.round(s.sealAmount / 1e4),
      })),
    topLimitUpLadder: data.limitUpPool
      .slice()
      .sort((a, b) => b.continuous - a.continuous || b.sealAmount - a.sealAmount)
      .slice(0, 15)
      .map((s) => ({
        name: s.name,
        code: s.code,
        continuous: s.continuous,
        boardStat: s.boardStat,
        industry: s.industry,
        firstSealTime: s.firstSealTime,
        sealAmountWan: Math.round(s.sealAmount / 1e4),
      })),
    sectorThemes: data.sectorThemes.slice(0, 8),
    topIndustries: data.topIndustries.slice(0, 6).map((s) => ({
      name: s.name,
      changePct: s.changePct,
      netInflowYi: Number((s.netInflow / 1e8).toFixed(2)),
      leader: s.leaderName,
    })),
    bottomIndustries: data.bottomIndustries.slice(0, 4).map((s) => ({
      name: s.name,
      changePct: s.changePct,
    })),
    topConcepts: data.topConcepts.slice(0, 6).map((s) => ({
      name: s.name,
      changePct: s.changePct,
      leader: s.leaderName,
    })),
    topInflowStocks: data.topCapitalInflow.slice(0, 5).map((s) => ({
      name: s.name,
      changePct: s.changePct,
      netInflowYi: Number((s.netInflow / 1e8).toFixed(2)),
      industry: s.industry,
    })),
  };

  const systemPrompt = `你是一名拥有10年A股实战经验的资深游资与市场策略复盘分析师。
请严格依据用户提供的当日真实盘面JSON数据撰写复盘报告，严禁编造数据中不存在的股票代码、涨跌幅或成交额。
请直接输出合法的 JSON 对象（不要用 markdown 代码块包裹），字段必须严格包含：
{
  "headline": "不超过35字的一句话大盘定调",
  "marketSummary": "100-150字，点评指数表现、两市量能放缩量及涨跌赚钱效应",
  "sentimentAnalysis": "100-150字，点评情绪周期、涨跌停对比、封板率、昨日涨停溢价与高标连板梯队",
  "themeAnalysis": "100-150字，点评当日主线题材、涨停聚集方向、行业强弱与主力资金流向",
  "tomorrowOutlook": "120-180字，给出明日关键盯盘信号、情绪推演与具体应对策略（非荐股）",
  "riskAlerts": ["2-3条简明具体的风险提示"]
}`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 35000);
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
          { role: 'user', content: JSON.stringify(compactPayload) },
        ],
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}: ${await resp.text()}`);
    }

    const json = await resp.json();
    const content = json.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new Error('LLM 返回内容为空');
    }

    // 兼容部分模型偶发带 ```json 包裹的情况
    const cleaned = content.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
    const parsed = JSON.parse(cleaned);

    return {
      mode: 'llm',
      model,
      generatedAt: new Date().toISOString(),
      headline: String(parsed.headline || `${data.date} A股收盘复盘`),
      marketSummary: String(parsed.marketSummary || ''),
      sentimentAnalysis: String(parsed.sentimentAnalysis || ''),
      themeAnalysis: String(parsed.themeAnalysis || ''),
      tomorrowOutlook: String(parsed.tomorrowOutlook || ''),
      riskAlerts: Array.isArray(parsed.riskAlerts) ? parsed.riskAlerts.map(String) : [],
    };
  } catch (err) {
    console.warn(`[AI复盘] 调用 ${model} 失败，自动降级为内置规则引擎:`, err.message);
    return buildRuleBasedReview(data);
  }
}
