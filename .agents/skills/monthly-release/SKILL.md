---
name: monthly-release
description: Execute the monthly AI Practitioners Index release train for allin2088.com (T-6 freeze, scaffold, GitHub Star refresh, audit report, bilingual check, human sign-off, and publish gates). Use whenever preparing, auditing, or publishing a new monthly issue (YYYY-MM).
---

# monthly-release — 月度发榜标准执行工作流

准备、审计或发布 `allin2088.com` 新一期月度榜单（`YYYY-MM`）时，严格按本流程执行。本 Skill 的规范真源为 [scoring-rubric.md](../../../docs/governance/scoring-rubric.md) 与 [monthly-release-sop.md](../../../docs/governance/monthly-release-sop.md)。

## 硬性原则（绝不可违背）

1. **禁止跳过人工终审**：任何 Agent 不得在未经主理人 Oliver 明确确认的情况下，将 `data/issues/YYYY-MM.json` 的 `status` 从 `draft` 改为 `published`，也不得擅自 `git push` 或 `wrangler deploy`。
2. **零虚构数据**：未抓到的收藏数/Star 数必须写 `null`，绝不用 `0` 或估值冒充；不得伪造第三方复现或精选实测（`oliverNote`）。
3. **冻结历史快照**：严禁静默修改往期已发布 `data/issues/*.json` 的 `entries`；如确需勘误严重事实错误，必须经主理人确认并显式追加 `corrections[]`。
4. **严格遵守 Rubric v1.0**：所有上榜者必须满足 `R >= 12`、`R + B + S >= 35`、同分按 `R -> T -> B -> S -> reproductions` 排序、近 90 天窗口内有公开证据；`< 14 天` 短窗口样本外推时 `S` 封顶 `15` 分。

## 执行步骤

### Step 1：冻结建档与自动刷新（T-6）

1. 生成当期草稿（将 `YYYY-MM` 替换为目标期号，如 `2027-01`）：
   ```bash
   npm run issue:scaffold -- YYYY-MM
   ```
2. 刷新全部开源实践仓库的实时 GitHub Star 与抓取日期：
   ```bash
   npm run issue:refresh-github
   ```
3. 如果存在上游抓取包 `_ranking-data/ranking.json`，运行增量导入（默认保留上游 `draft` 状态，自动保留既有 `i18n.en`、`oliverNote` 与 `topics`）：
   ```bash
   npm run import:ranking
   ```

### Step 2：数据核验、实测补齐与双语补全（T-5 ~ T-3）

1. 复核全员近 90 天实践产出，淘汰跌破门槛线者（仅从本期 `entries` 移除，**不得删除 `data/people/<id>.json`**）。
2. 检查最新 `data/watchlist/`，将达到 `R >= 12` 且 `R + B + S >= 35` 的候选人建档转正。
3. 核验新增的精选博主公开实测（`oliverNote`），确保 5 要件齐全（`testerName`、`testerHandle`、`sourceUrl`、`testedAt`、场景与结论）且无利益冲突，按 `+10`（含前后量化对比或可核验产物）/ `+5`（完整步骤与截图无量化）定档。
4. 补全当期 `data/issues/YYYY-MM.json` 与所有新增/改动人物的 `i18n.en` 字段，保证中英双语严格隔离。
5. 确保 `rubricVersion: "1.0"` 已写入当期月榜 JSON。

### Step 3：生成月度审计报告（T-2）

运行月度审计脚本（含外链巡检与双语检查）：

```bash
npm run issue:audit -- YYYY-MM --check-links
```

向主理人展示完整审计摘要，重点高亮：
- 本期总人数、新晋名单、落榜名单、Top 5 名次变化；
- 所有单月分值异动 `≥ ±10` 的条目及原帖依据；
- 精选实测覆盖率与新增实测出处；
- 缺失 `i18n.en` 的条目明细（如有）；
- 外链 HTTP 活性异常项与历史快照防篡改检查结果。

### Step 4：主理人终审与全量上线门禁（T-1 ~ T-0）

1. 展示变更摘要与本地预览（`npm run preview`），等待主理人明确批复「确认发布」。
2. 收到批复后，将当期 `data/issues/YYYY-MM.json` 的 `status` 切换为 `"published"`（并按需更新 `publishedAt`），执行全量上线硬门禁：
   ```bash
   npm run issue:audit -- YYYY-MM --strict-en
   npm test && npm run build && npm run test:build
   npm run deploy:dry-run
   ```
3. 按 [seo-check](../seo-check/SKILL.md) 完成 8 项核验与中/英文多视口浏览器抽查。
4. 再次展示最终 `git diff --stat` 与推送命令，经主理人确认后 `git push origin main` 触发 CI 自动发布与 IndexNow 推送。
