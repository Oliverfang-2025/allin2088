# allin2088.com · AI实践榜

全球 AI 实践者月度静态排行榜（Astro + Cloudflare Workers）。榜单数据位于 `data/`，唯一 schema 真源位于 `scripts/lib/validate-core.mjs`。

```bash
npm run schema          # 查看 data/ 四类 JSON 的实时 Zod 约束
npm run import:ranking  # 从 _ranking-data/ 增量导入（加 --clean 清空重建）
npm test                # lint + 数据校验 + 负向测试 + 单元测试 + Astro 类型检查
npm run build && npm run test:build
```

部署密钥要求（仓库外部配置）：GitHub Actions 需配置 Secret `CLOUDFLARE_API_TOKEN`（`Edit Cloudflare Workers` + `Zone -> DNS -> Edit`，限定 `allin2088.com`）与 `CLOUDFLARE_ACCOUNT_ID`。
