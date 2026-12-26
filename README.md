# 大A每日复盘终端（A-Share Daily Review）

零服务器成本、深色金融终端风的 A 股每日复盘 + 7×24 实时利好利空雷达 + 本机隐私持仓分析在线终端（支持手机 PWA 添加到主屏幕像 App 一样使用）。

## 核心功能

1. **大盘每日复盘**：上证/深证/创业板/科创50/北证50/沪深300、两市成交额放缩量、全市场涨跌分布、0~100 短线情绪温度计、大A红绿情绪心电图、连板天梯（涨停/炸板/跌停池）、行业与概念板块、主力资金流向、AI 每日复盘总结与个人笔记。
2. **7×24 实时快讯 & 利好/利空推送**：直连东方财富 + 新浪双源实时电报，自动识别重大利好/利空、涉及板块与关联持仓，支持自定义关键词雷达、单条 AI 深度解读，以及配合 GitHub Actions 实现**手机端离屏推送**（微信 Server酱 / 企业微信 / 飞书 / 钉钉 / iOS Bark）。
3. **本机隐私持仓中心**：数据 100% 存于你当前浏览器 `localStorage`（绝不上传仓库），支持手动联想录入、同花顺 CSV/表格一键导入（自动解决 GBK 乱码）、同花顺手机截图 AI 识别、实时行情与盘面涨跌停联动、仓位与行业集中度图表、一键 AI 持仓诊断与脱敏 Prompt 复制。
4. **手机端原生级体验（PWA）**：支持 iOS Safari「添加到主屏幕」与安卓 Chrome「安装应用」，桌面生成独立图标全屏打开，自带移动端底部固定导航栏。

## 本地运行

```bash
npm install
npm run fetch:backfill     # 抓取近 10 个交易日真实盘面数据
npm run push:news:dry      # 试跑一次 7x24 利好利空筛选与推送预览
npm run dev                # 启动本地开发预览
```

## 3 步上线免费在线网址 + 手机端自动推送

1. 在 GitHub 新建仓库并推送本项目到 `main` 分支：
   ```bash
   git init
   git branch -M main
   git add .
   git commit -m "feat: 初始化大A每日复盘终端"
   git remote add origin https://github.com/<你的用户名>/a-share-fupan.git
   git push -u origin main
   ```
2. 打开仓库 **Settings → Pages → Source** 选择 **GitHub Actions**，等待工作流完成即可获得永久在线网址 `https://<你的用户名>.github.io/a-share-fupan/`（手机打开后添加到主屏幕即可当 App 使用）。
3. 在 **Settings → Secrets and variables → Actions** 中按需配置：
   - **AI 每日复盘**：`LLM_API_KEY`（可选 `LLM_BASE_URL`、`LLM_MODEL`）
   - **手机端利好/利空离屏推送（任选 1 个或多个）**：`SERVERCHAN_KEY`（微信）、`WECOM_WEBHOOK`（企微）、`FEISHU_WEBHOOK`（飞书）、`DINGTALK_WEBHOOK`（钉钉）、`BARK_URL`（iOS Bark）
   - **自选关注词与直达链接（可选）**：`WATCH_KEYWORDS`（如 `算力,机器人,降息,600519`）、`SITE_URL`（填入你的 GitHub Pages 网址）
