# allin2088.com · AI实践榜 (AI Practitioners Index)

线上主站：[https://allin2088.com/](https://allin2088.com/) ｜ [每日 AI 实战动态](https://allin2088.com/digest/) ｜ [大模型实测榜](https://allin2088.com/models/) ｜ [English Edition](https://allin2088.com/en/)

全球 AI 实战者中英双语月度静态排行榜（Astro + Cloudflare Workers Static Assets）。中文主站位于 `/`（支持「国内外全部 / 仅国内直连」双访问模式），英文镜像位于 `/en/`，全量榜单与主题配置位于 `data/`，唯一 Schema 真源位于 [validate-core.mjs](./scripts/lib/validate-core.mjs)。

```bash
npm run schema          # 查看 data/ 六类 JSON 的实时 Zod 约束
npm run import:ranking  # 从 _ranking-data/ 增量导入（自动保留已有 i18n.en、oliverNote 与 site.topics/seo）
npm run sync:daily      # 同步一手官方 AI 精选动态（data/digest.json）与 Epoch ECI + OpenRouter 模型榜（data/models.json）
npm test                # lint + 数据校验 + 负向测试 + 单元测试 + 属性测试 + Astro 类型检查
npm run build && npm run test:build   # 静态构建 + 全站 SEO/GEO/hreflang/入链/OG PNG 硬门禁
npm run seo:indexnow -- --dry-run     # 预览 IndexNow 主动推送载荷（正式推送去掉 --dry-run）
npm run deploy:dry-run  # 本地模拟验证 Cloudflare Workers 静态产物与 _headers
```

## 双语数据与每日自动同步闭环

- **双语字段与自动保护**：人物、证据、复现、提示词、月榜与周观察均支持可选 `i18n.en`；若未来增量导入的新条目暂缺完整英文，对应 `/en/` 页面自动渲染 `noindex, follow` 且不进入 `sitemap.xml` 与 `hreflang`，避免中英混排降权。
- **每日一手同步（GitHub Actions）**：[.github/workflows/sync-daily.yml](./.github/workflows/sync-daily.yml) 每日北京时间 08:30 自动执行 `npm run sync:daily`，直连 11 个一手官方与实践者 RSS/API 生成 `/digest/`，并结合 Epoch AI（CC BY 4.0）综合能力指数与 OpenRouter 公开定价生成 `/models/`；可选配置 `OPENAI_API_KEY` 或 `GEMINI_API_KEY` 自动开启双语中文精编摘要。
- **策划主题与站长验证**：在 [data/site.json](./data/site.json) 中维护 `topics`（每主题需 `>= 3` 位实践者方可收录）与可选 `seo.googleSiteVerification` / `seo.bingSiteVerification` / `seo.baiduSiteVerification` / `seo.indexNowKey`。
- **机器可读索引与主动推送**：构建自动产出 `/sitemap.xml`（含双向 `xhtml:link hreflang` 与动态首页 `<lastmod>`）、`/<indexNowKey>.txt`、`/llms.txt`、`/llms-full.txt`、`/rss.xml`、`/en/rss.xml` 与中英双语 `1200×630` OG PNG 卡片；部署后自动通过 `npm run seo:indexnow` 向 IndexNow 推送更新。
- **工程规章与复盘**：常驻 SEO 铁律见 [AGENTS.md](./AGENTS.md)，当期施工契约见 [BUILD.md](./BUILD.md)，上线核验清单见 [seo-check Skill](./.agents/skills/seo-check/SKILL.md)，首轮交接与 28 天复盘见 [handoff/2026-12-seo-foundation.md](./handoff/2026-12-seo-foundation.md)。

部署密钥要求（仓库外部配置）：GitHub Actions 需配置 Secret `CLOUDFLARE_API_TOKEN`（`Edit Cloudflare Workers` + `Zone -> DNS -> Edit`，限定 `allin2088.com`）与 `CLOUDFLARE_ACCOUNT_ID`。
