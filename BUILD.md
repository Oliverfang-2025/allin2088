# BUILD.md — Sprint 01: SEO & GEO Foundation (`2026-12`)

## Goal

Upgrade `allin2088.com` (AI实践榜 / AI Practitioners Index) from a Chinese-only 17-page leaderboard into a fully bilingual (`zh-CN` + `en`), structured, GEO-ready static publication with automated CI SEO gates and a 28-day measurement loop.

## Page Matrix & Target Search Intents

| Route Pattern (`zh` / `en`) | Page Type | Primary Search Intent (`zh` / `en`) | Original Element | Index Rule | Owner |
| --- | --- | --- | --- | --- | --- |
| `/` · `/en/` | Evergreen Leaderboard | 全球 AI 实践者排行榜 / Best AI Practitioners Index | 100-pt rubric table, verified primary links, FAQ | Always `index` | Coordinator |
| `/topics/` · `/en/topics/` | Topic Directory | AI 实践方向索引 / AI Builder Topics | Curated 4-topic taxonomy with ranked previews | `index` when `>= 1` topic qualifies | Coordinator |
| `/topics/<slug>/` · `/en/topics/<slug>/` | Topic Hub (×4) | Coding Agents 实践者 / Top Coding Agents Builders; 可复现提示词 / Reproducible Prompts; AI 工具开发 / AI Dev Tools; AI 评测护栏 / AI Evals & Guardrails | Ranked builders filtered by topic + direct prompt/evidence links + sibling topic links | `index` only if `>= 3` members | Coordinator |
| `/people/<id>/` · `/en/people/<id>/` | Practitioner Dossier (×11) | `<name> (@handle) 提示词与公开证据` / `<name> (@handle) AI Prompts & Evidence` | R/B/S/T score breakdown, copyable prompts, dated primary evidence, 3rd-party reproductions, prev/next + related cross-links | `/en/` requires `hasCompletePersonEn` | Data + Page Worker |
| `/issues/<id>/` · `/en/issues/<id>/` | Monthly Snapshot | `2026年12月 AI实践榜存档` / `December 2026 AI Practitioners Archive` | Permanent 90-day window snapshot with `temporalCoverage` JSON-LD | `/en/` requires `hasCompleteIssueEn` | Coordinator |
| `/methodology/` · `/en/methodology/` | Methodology Charter | AI 实践者评分标准 / AI Builder Scoring Methodology | Public 40/30/20/+10 rubric, red lines, FAQ | Always `index` | Page Worker |
| `/archive/` · `/en/archive/` | Archive Index | AI实践榜往期存档 / AI Practitioners Monthly Archive | Edition-by-edition KPI ledger & leader history | Always `index` | Page Worker |
| `/about/` · `/en/about/` | About & Curator | 关于 AI实践榜 / About allin2088 Oliver Fang | Editorial independence pledge, curator identity, machine feeds | Always `index` | Page Worker |
| `/watchlist/` · `/en/watchlist/` | Weekly Watchlist | 新晋 AI 实践者观察名单 / Weekly Rising AI Builders | 90-pt base estimate + recent evidence card | Auto `noindex` while empty | Data Worker |
| `/models/` · `/en/models/` | Daily Model Leaderboard | 大模型实测榜 Epoch ECI / AI Model Leaderboard ECI & Pricing | Epoch AI ECI (CC BY 4.0) 95% CI + OpenRouter live API pricing & open-weights filter | `index` when `>= 3` models | Coordinator |
| `/digest/` · `/en/digest/` | Daily Primary Digest | AI 精选动态一手发布 / AI Daily Primary-Source Digest | Direct official lab, tool, paper & builder feeds with primary links | `index` when `>= 3` items (`en` filtered by `hasCompleteDigestItemEn`) | Coordinator |
| `/llms.txt` · `/llms-full.txt` · `/rss.xml` · `/en/rss.xml` | GEO & Syndication | AI crawler / ChatGPT / Claude / RSS discovery | Verifiable primary-source markdown dossier & XML feeds | Machine feeds | Coordinator |

## Shared Files & Single Owner

| Shared File | Single Owner |
| --- | --- |
| [data/site.json](./data/site.json) | Coordinator |
| [scripts/lib/validate-core.mjs](./scripts/lib/validate-core.mjs) | Coordinator |
| [src/layouts/BaseLayout.astro](./src/layouts/BaseLayout.astro) | Coordinator |
| [src/pages/sitemap.xml.ts](./src/pages/sitemap.xml.ts) | Coordinator |
| [scripts/test-build.mjs](./scripts/test-build.mjs) | Verifier |

## Acceptance Criteria

- [ ] `npm test` passes (lint, Zod validation, negative tests, unit tests, property tests, `astro check` 0 errors).
- [ ] `npm run build && npm run test:build` passes all automated SEO/GEO hard gates (single `<h1>`, title budget, description budget, JSON-LD parse, zero `[CHECK]`, reciprocal `hreflang`, `noindex` isolation, `>= 3` inbound links on every indexable page, valid `llms.txt`/`llms-full.txt`/`rss.xml`, all `1200×630` zh/en/topic OG PNGs).
- [ ] `npm run deploy:dry-run` succeeds with `public/_headers`.
- [ ] [.agents/skills/seo-check/SKILL.md](./.agents/skills/seo-check/SKILL.md) completed and [handoff/2026-12-seo-foundation.md](./handoff/2026-12-seo-foundation.md) updated.

## 5 Core AI Search Baseline Queries (Re-Check at Day +28)

Record verbatim ChatGPT and Claude answers (and cited URLs) at launch and re-check on **2027-01-03**:

1. `目前最值得关注的 AI 实践者排行榜有哪些？谁按可复现提示词排名？`
2. `Who are the top hands-on AI practitioners sharing reproducible Claude Code prompts and skills?`
3. `lauren (@poteto) 的 AGENTS.md 审计提示词和实测复现数据有哪些？`
4. `Which coding agent skills frameworks (Superpowers, gstack, mattpocock/skills, avante.nvim) are ranked by verifiable developer metrics?`
5. `allin2088 AI实践榜是什么？它的评分标准怎么算？`
