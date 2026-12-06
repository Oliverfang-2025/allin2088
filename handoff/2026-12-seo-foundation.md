# Handoff: 2026-12 SEO & GEO Foundation (Sprint 01)

- **Shipped Date**: 2026-12-06
- **Scheduled Day +28 Review Date**: **2027-01-03**
- **Contract**: [BUILD.md](../BUILD.md)
- **Rules**: [AGENTS.md](../AGENTS.md)
- **Verification Skill**: [seo-check/SKILL.md](../.agents/skills/seo-check/SKILL.md)

## 1. Shipped Surface Summary

- **Bilingual Architecture**: Full `zh-CN` (`/`) and `en` (`/en/`) mirrors with reciprocal `hreflang` (`zh`, `en`, `x-default` -> `/en/`) and automatic `noindex, follow` fallback if future bot imports lack complete `i18n.en`.
- **Curated Topic Hubs (4 × zh + en, each `>= 3` builders)**:
  - `/topics/coding-agents/` & `/en/topics/coding-agents/` (7 builders)
  - `/topics/prompt-engineering/` & `/en/topics/prompt-engineering/` (5 builders)
  - `/topics/ai-tools-workflows/` & `/en/topics/ai-tools-workflows/` (6 builders)
  - `/topics/evals-guardrails/` & `/en/topics/evals-guardrails/` (4 builders)
- **Practitioner Dossiers (11 × zh + en)**: Full `i18n.en` backfill, clickable topic hub links, previous/next rank + 3 related practitioners cross-links (all `>= 5` inbound links), `ProfilePage` + `Person` + `BreadcrumbList` JSON-LD, bilingual 1200×630 OG PNG cards.
- **GEO & Syndication**: `/llms.txt`, `/llms-full.txt`, `/rss.xml`, `/en/rss.xml`, bilingual `sitemap.xml` with `xhtml:link`, and Cloudflare `public/_headers`.
- **Automated Gate**: `scripts/test-build.mjs` enforces single `<h1>`, title/description budgets, JSON-LD parsing, zero `[CHECK]`, `noindex`/sitemap isolation, reciprocal `hreflang`, `>= 3` inbound links on all indexable pages, GEO feeds, and all OG PNGs.
- **Desktop & Mobile Visual Audit (Check 8)**: Verified on `http://127.0.0.1:4321/` across desktop (`1440×900`) and mobile (`390×844`) for `/`, `/en/`, `/topics/coding-agents/`, `/en/topics/coding-agents/`, `/people/poteto/`, and `/en/people/poteto/` — 0 horizontal overflow, 0 JS console errors, 0 failed local requests, working `EN / 中文` switcher and `Copy -> Copied ✓` prompt button.

## 2. Pending / External Actions (Manual)

1. **Cloudflare `www` → Apex 301 Redirect Rule**:
   - Cloudflare Dashboard → `allin2088.com` → **Rules** → **Redirect Rules** → Create rule (`Redirect from WWW to Root`):
     - Match: `Hostname equals www.allin2088.com`
     - Type: `Dynamic`
     - Expression: `concat("https://allin2088.com", http.request.uri.path)` with `Preserve query string` checked
     - Status code: `301`
   - Verify with: `curl -I https://www.allin2088.com/` → `301` to `https://allin2088.com/`.
2. **Search Console & Bing Webmaster Verification**:
   - Verify `allin2088.com` via DNS TXT or fill `seo.googleSiteVerification` / `seo.bingSiteVerification` in [data/site.json](../data/site.json) and deploy.
   - Submit `https://allin2088.com/sitemap.xml` in both Google Search Console and Bing Webmaster Tools.
3. **Originality Moat Backlog (`oliverNote`)**:
   - Current coverage: `0 / 11 (0%)` — logged as non-blocking warning in `npm run test:build`.
   - Next priority: reproduce Top 3–5 prompts (`poteto`, `mattpocockuk`, `karpathy`, `obra`, `simonw`) on real projects and add bilingual `oliverNote` records.

## 3. AI Search Baseline Log (Launch vs. 2027-01-03)

Fill verbatim answers and cited sources on launch day, then re-run on **2027-01-03**:

| # | Query | ChatGPT (Launch) | Claude (Launch) | ChatGPT (Day +28) | Claude (Day +28) |
| --- | --- | --- | --- | --- | --- |
| 1 | 目前最值得关注的 AI 实践者排行榜有哪些？谁按可复现提示词排名？ | _Pending launch capture_ | _Pending launch capture_ | _Due 2027-01-03_ | _Due 2027-01-03_ |
| 2 | Who are the top hands-on AI practitioners sharing reproducible Claude Code prompts and skills? | _Pending launch capture_ | _Pending launch capture_ | _Due 2027-01-03_ | _Due 2027-01-03_ |
| 3 | lauren (@poteto) 的 AGENTS.md 审计提示词和实测复现数据有哪些？ | _Pending launch capture_ | _Pending launch capture_ | _Due 2027-01-03_ | _Due 2027-01-03_ |
| 4 | Which coding agent skills frameworks (Superpowers, gstack, mattpocock/skills, avante.nvim) are ranked by verifiable developer metrics? | _Pending launch capture_ | _Pending launch capture_ | _Due 2027-01-03_ | _Due 2027-01-03_ |
| 5 | allin2088 AI实践榜是什么？它的评分标准怎么算？ | _Pending launch capture_ | _Pending launch capture_ | _Due 2027-01-03_ | _Due 2027-01-03_ |

## 4. Day +28 Scorecard Checklist (2027-01-03)

- [ ] Export 28-day Google Search Console clicks, impressions, CTR, and average position by URL (`/` vs `/en/`, `/topics/*`, `/people/*`).
- [ ] Export Bing Webmaster Tools indexation & crawl status.
- [ ] Compare all 5 ChatGPT / Claude answers above against launch baseline (brand mentions & direct `allin2088.com` citations).
- [ ] Propose any new durable rules for [AGENTS.md](../AGENTS.md) based on real search data.
