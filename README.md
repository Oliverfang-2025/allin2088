# allin2088.com · AI实践榜（AI Practitioners Index）

全球 AI 实践者月度权威排行榜静态出版物。只排亲手实战、公开可复现证据、收藏受益规模高、近 90 天持续产出的人；由站长 Oliver Fang（[@ofang2088](https://x.com/ofang2088) / [of2088.top](https://www.of2088.top)）主理。

## 技术与架构特点

- **纯静态高速站点**：基于 Astro 7（`output: 'static'`）构建，零后端数据库，部署至 Cloudflare Workers Static Assets 全球边缘节点。
- **数据驱动，更新不改代码**：全部榜单、个人档案、代表作品、第三方复现证据、可复制 Prompt 代码块及周观察名单完全由 `data/` JSON 驱动，同时内置 `npm run import:ranking` 支持一键同步上游 `_ranking-data/` 导出包。
- **构建期硬校验**：每次 `npm run build` 自动先执行 `npm run validate`（Zod + 跨文件完整性校验），覆盖 **40 / 30 / 20 / 10** 评分上限、R1+R2+R3 子项校验、算术一致性、非法链接、缺失字段、未实测给加分、引用不存在人物与排名倒挂。
- **社交分享卡片自动生成**：构建时通过 `@resvg/resvg-js` 为每期月榜、每位实践者自动生成 `1200×630` PNG Open Graph / Twitter Card 预览图，分享到 X 时自带清晰数据卡片。
- **双端适配**：桌面端采用研究年鉴式等宽数字表格（支持前端筛选、搜索、分项排序），手机端自动切换为无横向溢出的结构化档案卡片。

## 页面结构

| 路由 | 页面 | 说明 |
| --- | --- | --- |
| `/` | 首页 / 本月榜单 | 自动展示最新一期月榜，含筛选/搜索/排序、已知限制脚注与方法论引导 |
| `/people/<id>/` | 个人详情页 | R1/R2/R3 拆解与算分依据、可一键复制 Prompt 代码块、代表作品证据、第三方复现表、Oliver 实测笔记、SVG 排名走势 |
| `/methodology/` | 方法论页 | 区分「Oliver 已确认 9 条核心规则」与「40/30/20/10 草案分档」、标杆画像与已知限制 |
| `/watchlist/` | 新晋观察名单 | 周观察名单（`data/watchlist/` 为空时展示观察池说明页，放入周报 JSON 即自动切换卡片列表） |
| `/archive/` | 往期存档 | 全部历期月榜列表，点击进入 `/issues/<YYYY-MM>/` 完整榜单 |
| `/about/` | 关于页 | 项目初衷、Oliver 介绍、外链与公开联系方式 |

---

## 本地开发

环境要求：Node.js `>= 22.18`（本项目验证于 Node 22.22 + npm 10）。

```bash
# 1. 安装依赖
npm install

# 2. 从 _ranking-data/ 一键导入最新公开数据包到 data/（可选）
npm run import:ranking

# 3. 仅校验 data/ 数据完整性
npm run validate

# 4. 运行 8 项负向防错校验测试（验证错误数据必定被拦截）
npm run test:validation

# 5. 启动本地开发服务器（默认 http://localhost:4321）
npm run dev

# 6. TypeScript / Astro 类型检查
npm run check

# 7. 正式静态构建（会自动先跑 npm run validate，产物输出至 dist/）
npm run build

# 8. 本地预览正式构建产物（http://127.0.0.1:4321）
npm run preview
```

---

## 数据格式与发布新一期（只改数据、不改代码）

完整字段定义与校验规则详见：[docs/DATA-FORMAT.md](./docs/DATA-FORMAT.md)。

### 方式 A：通过上游 `_ranking-data/` 数据包一键更新（推荐）

当采集台账脚本更新了 `_ranking-data/ranking.json` 与 `_ranking-data/profiles/*.md` 后：

```bash
npm run import:ranking   # 默认增量合并：保留历史月榜、周观察与已有 Oliver 实测笔记
npm run build
```

如果上游 `ranking.json` 的 `status` 已由 `"draft"` 变为 `"published"`，导入脚本会自动关闭顶部草稿横幅（将 `data/site.json` 的 `statusBanner.enabled` 置为 `false`）；如需彻底清空重建，可运行 `node scripts/import-ranking-data.mjs --clean`。

### 方式 B：手动新增月榜或周观察名单

1. **发布新一期月榜**：
   - 新增或更新 `data/people/<id>.json`。
   - 新建 `data/issues/YYYY-MM.json`（`issueNumber` 加 1，按 `total` 降序排好 `rank: 1..N`；分数遵循 `可复现(0–40) + 受益规模(0–30) + 持续性(0–20) + Oliver实测(0–10) = total`；无需手算较上月变化）。
   - 执行 `npm run validate && npm run build`。
2. **发布新一期周观察名单**：
   - 新建 `data/watchlist/YYYY-wWW.json`（参考 `docs/DATA-FORMAT.md`）。
   - 执行 `npm run validate && npm run build`，`/watchlist/` 自动展示最新一周。
3. **关闭顶部状态横幅（草稿转定稿）**：
   - 编辑 `data/site.json`，将 `statusBanner.enabled` 改为 `false`（如有需要同步更新 `curator.email` 并把 `emailIsPlaceholder` 改为 `false`），同时将当期 `data/issues/YYYY-MM.json` 的 `status` 改为 `"published"`，重新构建即可。

---

## 部署到 Cloudflare Workers（Static Assets）

项目已内置 `wrangler.jsonc`，将 `dist/` 作为 Cloudflare Workers 静态资源发布（支持自定义 `404.html`）。

### 1. 本地干跑验证打包配置（不会改动线上）

```bash
npm run build
npm run deploy:dry-run
```

### 2. 登录 Cloudflare 并首次部署

```bash
npx wrangler login
npx wrangler deploy
```

> **Linux CI 渲染中文 OG 图片提示**：构建 OG 图片时 `@resvg/resvg-js` 会优先读取 `src/assets/fonts/` 下的 TTF/OTF 字体，再回退系统字体。若在极简 Linux 容器内构建，建议安装 `fonts-noto-cjk` 或放置 `src/assets/fonts/NotoSansSC-Bold.ttf`。

### 3. 绑定自定义域名 `allin2088.com`

`wrangler.jsonc` 已默认配置 `allin2088.com` 与 `www.allin2088.com` 的 `custom_domain: true` 路由，执行 `npx wrangler deploy` 时 Cloudflare 会自动创建受管 DNS 记录并签发免费 HTTPS 证书。

### 4. GitHub Actions 自动质检与部署

仓库内置 `.github/workflows/ci.yml`：
- **Pull Request**：自动安装 `fonts-noto-cjk` 并依次执行 `npm run validate`、`npm run test:validation`、`npm run check`、`npm run build` 与 OG 产物检查，**仅质检不部署**。
- **推送到 `main`（或手动触发 `workflow_dispatch`）**：全量校验和静态构建通过后，自动执行 `npx wrangler deploy` 发布到 `allin2088.com`。
- **仓库配置要求**：在 GitHub 仓库 `Settings -> Secrets and variables -> Actions` 中配置 Secret `CLOUDFLARE_API_TOKEN`（基于 Cloudflare `Edit Cloudflare Workers` 模板并附加 `Zone -> DNS -> Edit`，限定至 `allin2088.com`），以及 Variable（或 Secret）`CLOUDFLARE_ACCOUNT_ID`。
