# allin2088.com 数据格式规范（供自动化 Bot 与维护者使用）

本站所有榜单、个人档案、代表作品、第三方复现证据、可复制提示词代码块、每周观察名单及首页展示期号均由仓库内 `data/` 目录下的 JSON 文件驱动。**日常更新榜单只需编辑 `data/` 或运行 `npm run import:ranking` 从 `_ranking-data/` 导入，无需改动任何前端代码。**

构建前（`npm run prebuild` / `npm run validate`）会运行严格的 Zod + 跨文件完整性校验。任意一条校验不通过，构建将直接失败并打印具体错误位置。

---

## 1. 目录结构

```text
data/
├── site.json                    # 站点元信息、状态横幅开关（草稿/示例）、联系方式、满分配置
├── people/                      # 实践者独立档案（每人一个文件，文件名即 handle 小写）
│   └── <person-id>.json         # 例：poteto.json, mattpocockuk.json, karpathy.json
├── issues/                      # 月度正榜（每月一个文件）
│   └── YYYY-MM.json             # 例：2026-12.json
└── watchlist/                   # 每周新晋观察名单（可选，暂无数据时允许为空目录）
    └── YYYY-wWW.json            # 例：2026-w50.json
```

全站路由自动推导规则：
- 首页 `/` 自动渲染 `data/issues/` 中按文件名排序最新的那一期月榜。
- 较上月排名变化由程序根据上一期月榜自动计算（创刊首期显示「首期」，有上期对比时自动计算 `▲ / ▼ / — / NEW`），**无需在 JSON 中手写 `rankChange`**。
- `/watchlist/` 在 `data/watchlist/` 为空时展示「首期观察名单整理中」说明页；一旦新增 `YYYY-wWW.json` 即自动切换为卡片列表。
- `/people/<id>/` 为 `data/people/` 中的每位实践者自动生成独立详情页与专属 1200×630 PNG OG 分享图。
- `/issues/YYYY-MM/` 与 `/archive/` 自动按全部月榜文件生成存档页与专属 OG 分享图。

---

## 2. 评分口径与强校验规则（100 分封顶制：40 / 30 / 20 / 10）

| 字段 | 范围 | 说明 |
| --- | --- | --- |
| `scores.reproducibility` | `0` – `40` | 可复现性（最高权重），最多 1 位小数 |
| `scores.r1Copyable`（可选） | `0` – `15` | R1 可直接复制的提示词/代码/仓库 |
| `scores.r2Data`（可选） | `0` – `10` | R2 真实截图与量化对比数据 |
| `scores.r3ThirdParty`（可选） | `0` – `15` | R3 公开第三方照做成功反馈 |
| `scores.impact` | `0` – `30` | 受益规模（X 实践帖收藏 Top 3 或主导仓库 GitHub Star 折算取高） |
| `scores.consistency` | `0` – `20` | 近 90 天持续实践产出 |
| `scores.oliverBonus` | `0` 或 `1` – `10` | Oliver 亲手实测加成（未实测必须严格为 `0`） |
| `scores.total` | `0` – `100` | 必须严格等于 `reproducibility + impact + consistency + oliverBonus` |

### 构建阻断规则清单
1. **严格模式（`.strict()`）**：所有 JSON 禁止未知多余字段，防止字段拼写错误静默失效。
2. **文件名与 ID 一致**：
   - `people/<id>.json` 满足 `person.id === <id>`（`/^[a-z0-9][a-z0-9_-]*$/`）。
   - `issues/YYYY-MM.json` 满足 `issue.id === YYYY-MM`。
   - `watchlist/YYYY-wWW.json` 满足 `watchlist.id === YYYY-wWW`。
3. **不编造数字原则（`null` 表示未获取）**：
   - `evidences[].bookmarks`、`evidences[].stars`、`reproductions[].bookmarks` 均为 `number | null`。抓取不到的数字必须写 `null`（前端自动显示「未获取」），不要填 `0` 冒充。
4. **R1/R2/R3 子项算术一致性**：
   - 若填写了任意一个子项，则 `r1Copyable`、`r2Data`、`r3ThirdParty` 必须全部填写，且之和严格等于 `reproducibility`。
5. **总分与实测一致性**：
   - `total === round1(reproducibility + impact + consistency + oliverBonus)`。
   - `oliverTested === false` 时 `oliverBonus` 必须为 `0`；`oliverTested === true` 时 `oliverBonus > 0` 且对应 `people/<id>.json` 必须有非空 `oliverNote`。
6. **引用与排名完整性**：
   - 月榜 `entries[].personId` 必须存在于 `data/people/` 中且不重复。
   - `rank` 必须从 `1` 开始连续递增，且相邻条目 `total` 非递增（后一名不能高于前一名）。
   - 所有日期为合法 `YYYY-MM-DD`，所有外链为合法 `http://` 或 `https://` URL。

---

## 3. 各文件 Schema 摘要

### 3.1 `data/site.json`

```json
{
  "siteName": "AI实践榜",
  "siteEnglishName": "AI Practitioners Index",
  "domain": "https://allin2088.com",
  "tagline": "全球 AI 实践者月度权威索引：只排亲手实战、别人照做能成、公开证据可核验的人。",
  "curator": {
    "name": "Oliver Fang",
    "xHandle": "@ofang2088",
    "xUrl": "https://x.com/ofang2088",
    "websiteUrl": "https://www.of2088.top",
    "email": "hello@allin2088.com",
    "emailIsPlaceholder": true
  },
  "statusBanner": {
    "enabled": true,
    "tone": "draft",
    "badge": "首发草稿 · DRAFT",
    "message": "状态说明文案"
  },
  "scoring": {
    "maxTotal": 100,
    "maxReproducibility": 40,
    "maxImpact": 30,
    "maxConsistency": 20,
    "maxOliverBonus": 10,
    "reproBreakdown": {
      "r1Copyable": 15,
      "r2Data": 10,
      "r3ThirdParty": 15
    }
  }
}
```

定稿正式发布时：将 `statusBanner.enabled` 设为 `false`，将 `issues/YYYY-MM.json` 的 `status` 设为 `"published"` 即可。

### 3.2 `data/people/<id>.json`

核心字段：
- `id`, `name`, `handle`, `platform` (`"X" | "GitHub" | "YouTube" | "Blog" | "Other"`), `isDemo`, `isBenchmark?`, `bio`, `focusAreas` (`1–6` 个), `links` (`>= 1` 条)
- `copyablePrompt?`: `{ title, url }` 或 `null`
- `promptSnippets?`: `[{ title, sourceUrl, code }]`（页面自动渲染等宽代码块 + 一键复制按钮）
- `evidences`: 至少 1 条，`{ id: "EV-01", title, url, kind?, platform, publishedAt, publishedAtZone?, bookmarks: number | null, stars?: number | null, metricsNote?: string | null, metricsCapturedAt?, metricsCapturedAtZone?, summary?, reproArtifacts?, communitySuccessNote? }`
- `reproductions?`: `[{ title, url, publishedAt, publishedAtZone?, bookmarks: number | null, metricsCapturedAt?, metricsCapturedAtZone? }]`
- `oliverNote`: `null` 或 `{ testedAt, projectContext, targetEvidenceId?, verdict, notes }`

### 3.3 `data/issues/YYYY-MM.json`

核心字段：
- `id` (`YYYY-MM`), `issueNumber` (正整数), `title`, `status` (`"draft" | "published"`), `statusNote?`, `listNote?`, `generatedAt?`, `publishedAt`, `periodStart`, `periodEnd`, `editorialNote`, `limitations?`, `isDemo`
- `entries[]`: `{ rank, personId, oneLineReason, oliverTested, scores: { r1Copyable?, r2Data?, r3ThirdParty?, reproducibility, impact, consistency, oliverBonus, total }, scoreNotes?: { benefitNote?, consistencyNote? } }`

### 3.4 `data/watchlist/YYYY-wWW.json`

与月榜同理，预估基础分遵循 `reproducibility (0–40) + impact (0–30) + consistency (0–20) = total (0–90)`，`recentEvidence.bookmarks` 允许为 `null`。

---

## 4. Bot 自动化更新标准流程

### 方式一：从采集台账导出的 `_ranking-data/` 一键导入（推荐）

如果上游采集脚本已生成 `_ranking-data/ranking.json` 和 `_ranking-data/profiles/*.md`：

```bash
npm run import:ranking
npm run validate
npm run build
```

导入脚本默认采用**增量合并模式**（如需彻底清空重建可传 `--clean`），会自动完成：
1. 保留历史月份存档（`data/issues/` 中其他期号不受影响）；写入当期 `data/issues/YYYY-MM.json` 时，若期号已存在则沿用原 `issueNumber`，若为新月份则自动递增 `+1`；
2. 保留历史实践者档案与已填写的 `oliverNote`（若上游提供了新的 `oliverTestNote` 则同步更新），合并写入本次候选人到 `data/people/<handle>.json`（含 `evidences`、`reproductions` 与 `profiles/*.md` 中的可复制 Prompt 代码块）；
3. 保留 `data/watchlist/` 既有周报与 `data/site.json` 既有站长联系信息，并按 `status` 自动同步顶部草稿横幅开关；
4. 自动执行全量严格校验。

### 方式二：直接编辑 `data/` JSON 发布新一期月榜或周观察名单

1. 新增/更新 `data/people/<id>.json` 与 `data/issues/YYYY-MM.json`（或 `data/watchlist/YYYY-wWW.json`）。
2. 运行 `npm run validate && npm run build`，确认输出 `[DATA VALIDATION PASSED]` 且退出码为 `0`。
