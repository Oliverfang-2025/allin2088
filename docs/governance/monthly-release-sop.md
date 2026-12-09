# 月度发榜标准作业程序（Monthly Release SOP）

本手册定义 `allin2088.com`（AI实践榜）每月准时发布一期 **Monthly Issue（月度榜单）** 的完整编审节奏、操作命令、质量门禁、异常处理与勘误规程。评分细则见 [scoring-rubric.md](./scoring-rubric.md)，术语表见 [GLOSSARY.md](../../GLOSSARY.md)。

## 1. 月度发布列车（Release Train，北京时间 UTC+8）

对外承诺为**每月 1 日 09:00（`Asia/Shanghai`）准时发布**。单条原始证据的抓取时间仍保留实际时区，不强行换算。

| 阶段 | 固定日期 | 关键动作 | 产出物 / 验收门禁 |
| --- | --- | --- | --- |
| 日常蓄水 | 每周 | 从 `/digest/` 实践者信源、X/GitHub 线索与社区投稿沉淀潜力构建者到 `data/watchlist/YYYY-wWW.json` | 持续扩充观察池，不临阵凑数 |
| **T-6 冻结启动** | **每月 25 日** | GitHub Actions 自动创建当月 Release Tracking Issue；冻结 90 天证据窗口（截止当日）；运行 `issue:scaffold` 与 `issue:refresh-github` | `data/issues/YYYY-MM.json`（`status: "draft"`） |
| **T-5 ~ T-3 核验与双语** | **每月 26–28 日** | 复核全员在榜者近 90 天产出（防老面孔躺平）、审计观察池转正候选人、挖掘/核验 Top 3–5 可信博主实测（`oliverNote`）、补全全部新增与更新条目的 `i18n.en` | `npm run issue:audit -- YYYY-MM --check-links --strict-en` 全绿或仅留已知说明 |
| **T-2 ~ T-1 主理人终审** | **每月 29–30 日** | 打开本地预览（`npm run preview`）或 PR Preview，核对审计报告、3D Score Space 分布、榜单升降及中英双语页；主理人明确签字将 `status` 切换为 `published` | 人工终审签字（Human-in-the-loop Gate，禁止自动化跳过） |
| **T-0 正式发榜** | **每月 1 日 09:00** | 跑通全量门禁，合并/推送至 `main`，CI 自动部署至 Cloudflare Workers 并推送 IndexNow；生成当月 X / 社媒发布摘要 | `allin2088.com` 与 `/en/` 线上核验通过 |

### 顺延兜底条款

如遇不可抗力（主理人出差、上游重大争议证据尚未核清等）导致当月 1 日无法达到证据标准：
- **宁缺毋滥、绝不降标凑数**，最晚顺延至**当月 3 日**发布；
- 须在 `data/site.json` 开启 `statusBanner`（`tone: "info"`）或在当期 `editorialNote` 透明公示延期原因与预计发布时间。

## 2. 全员滚动复核与人员扩容规则

1. **无硬凑人数 KPI**：过门槛（`R ≥ 12` 且 `R + B + S ≥ 35`）多少人就发多少人，稳步从 11 → 20 → 35 → 50 成长。
2. **全员滚动重算**：上期在榜者非终身制，每月按新的 90 天窗口重算 `S` 与近 90 天 `B`；若持续停更导致跌破门槛线，当期自然退出主榜。
3. **落榜留档不删页**：退出当期月榜的实践者，其 `data/people/<id>.json` 与 `/people/<id>/` 历史证据页永久保留，不删页、不破坏既有历史期号外链与 SEO 权重。
4. **Watchlist 转正**：观察名单中任意候选人在 25 日冻结审计时满足正式门槛线，即可正式建档进入 `data/people/<id>.json` 并纳入当期月榜。

## 3. 标准操作命令流（CLI Runbook）

以下全部命令均在仓库根目录执行：

```bash
# 1. T-6：生成新一期月榜草稿（绝不覆盖历史已发布期号，自动递增 issueNumber 与 90 天窗口）
npm run issue:scaffold -- YYYY-MM

# 2. T-6：自动刷新所有 GitHub 实践仓库的实时 Star 数与抓取日期（失败保原值不填 0）
npm run issue:refresh-github

# 3.（可选）若上游通过外部抓取包更新 X 收藏与人物 Markdown，增量导入（默认保留 draft，需显式 --publish 才发布）
npm run import:ranking

# 4. T-5 ~ T-3：生成月度审计报告（含名次升降、分值异动 >= ±10、实测覆盖率、英文缺失明细、历史防篡改检查、外链活性巡检）
npm run issue:audit -- YYYY-MM --check-links --strict-en

# 5. T-2 ~ T-1：本地预览与全量上线前硬门禁
npm test && npm run build && npm run test:build
npm run preview
```

## 4. 主理人终审签字清单（Human Sign-Off Checklist）

在把当期 `data/issues/YYYY-MM.json` 的 `status` 从 `draft` 改为 `published` 前，必须逐项确认：

- [ ] **无草稿横幅残留**：确认 `data/site.json` 中 `statusBanner.tone` 不为 `draft` / `demo`（若开启则为常规公告）。
- [ ] **分数异动复核**：对审计报告中标出的所有「单月总分变动 `≥ ±10`」及「新晋 / 落榜」条目，已复核原始链接无误。
- [ ] **精选实测核验**：当期每条新增 `oliverNote` 均满足 5 要件（`testerName` / `testerHandle` / `sourceUrl` / `testedAt` / 实测结论）且无利益冲突。
- [ ] **外链巡检通过**：`issue:audit --check-links` 报告的 404 / 失效链接已修复或如实标注，无虚假指标。
- [ ] **双语质量确认**：当期月榜及新增实践者的 `i18n.en` 已补齐（或明确接受极少数未翻条目暂走 `/en/` 自动 `noindex`）。
- [ ] **历史快照未篡改**：`issue:audit` 历史快照防篡改检查通过，未静默修改往期 `data/issues/` 的排名与得分。
- [ ] **自动化与视觉验收**：`npm test && npm run build && npm run test:build` 全绿，按 [seo-check](../../.agents/skills/seo-check/SKILL.md) 抽查中/英文首页（含 3D Score Space）、新增人物页及移动端零横向溢出。

## 5. 历史快照冻结与公开勘误规程

依据 [ADR-0002](../adr/0002-immutable-monthly-issues-and-rubric-versioning.md)：

- **禁止静默篡改**：已发布的往期 `data/issues/YYYY-MM.json` 的 `entries` 一经发布即冻结。如果提交修改了非最新一期已发布月榜的 `entries` 却未新增 `corrections[]`，`npm run issue:audit` 与 CI 校验将直接报错拦截。
- **常规更新归入下期**：发榜后收到的新复现反馈、Star 增长或新实测，统一沉淀到 `data/people/<id>.json` 并计入**下一期月榜**，不回改往期分数。
- **严重事实错误走公开勘误**：仅当确认存在搬运号误收、重大数据录入错误或链接归属错误时，可在对应往期 JSON 修正错误并**同步追加 `corrections[]`**：
  ```json
  {
    "date": "2027-01-10",
    "summary": "核实某条收藏数系二次转述帖，剔除后复算 B 分并更新当期排名说明。",
    "summaryEn": "Removed a secondary summary post from bookmark totals and recalculated the Impact score.",
    "affectedPersonIds": ["example-id"]
  }
  ```
  存档页 [IssueView.astro](../../src/components/views/IssueView.astro) 会自动在页底公开展示该期全部勘误日志。
