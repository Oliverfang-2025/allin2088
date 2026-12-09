# allin2088.com (AI实践榜) — SEO & Engineering Rules

Static bilingual (`zh-CN` at `/`, `en` at `/en/`) Astro 7 publication on Cloudflare Workers Static Assets.
All ranking content is driven by `data/*.json` and validated by [validate-core.mjs](./scripts/lib/validate-core.mjs).

## Standing SEO & GEO Rules

1. **Real search data first**: Ground keyword, page, and refresh decisions in Google Search Console, Bing Webmaster Tools exports, or live SERP (and optional ChatSEO MCP if configured). Never fabricate search volumes or rankings.
2. **One search intent = one canonical page**:
   - `/` & `/en/`: evergreen current AI Practitioners Index leaderboard + FAQ.
   - `/issues/YYYY-MM/` & `/en/issues/YYYY-MM/`: permanent monthly edition archive.
   - `/people/<id>/` & `/en/people/<id>/`: practitioner evidence dossier & copyable prompts.
   - `/topics/<slug>/` & `/en/topics/<slug>/`: curated topic hub (indexable only when `>= 3` practitioners match).
   - `/models/` & `/en/models/`: daily AI model leaderboard (Epoch AI ECI CC BY 4.0 + OpenRouter live API pricing).
   - `/digest/` & `/en/digest/`: daily primary-source AI digest (direct lab, engineering, paper, and practitioner feeds).
3. **Zero fabricated claims**: Never invent metrics, quotes, or curated creator field-test (`oliverNote`) entries. Every attributed field test must cite a real creator and verifiable source URL. Unfetched metrics must be `null`. Any unverified placeholder must use `[CHECK]` (hard-blocked by `npm run test:build`).
4. **Originality moat**: Every indexable page must carry verifiable primary links, capture dates, score breakdowns, and reproducible prompts or third-party reproductions. Prioritize curating and verifying real public field tests from trusted X and web creators (`oliverNote` with `testerName`, `testerHandle`, `sourceUrl`) for top practitioners.
5. **Strict bilingual isolation**: Never publish mixed-language `/en/` pages to search indexes. Entries missing complete `i18n.en` automatically render `noindex, follow` and stay out of `sitemap.xml` and `hreflang`.
6. **Single owner for shared files (multi-agent / `/swarm`)**: Coordinator exclusively edits `data/site.json`, `BUILD.md`, `src/pages/sitemap.xml.ts`, and internal link structure; workers edit only assigned files.
7. **Shipping gate**: Work is done only when `npm test && npm run build && npm run test:build` passes AND [.agents/skills/seo-check/SKILL.md](./.agents/skills/seo-check/SKILL.md) checks pass. Never push or deploy without explicit human confirmation.

## Core Commands

- `npm test` — repo lint, data validation, negative tests, unit tests, property tests, `astro check`
- `npm run build && npm run test:build` — static build + automated SEO/GEO/hreflang/inbound-link/OG PNG gates
- `npm run import:ranking` — incremental data import (preserves `i18n.en`, `oliverNote`, `topics`, and `seo`)
- `npm run sync:daily` — daily primary-source sync for `data/models.json` and `data/digest.json`
- `npm run deploy:dry-run` — verify Cloudflare Workers Static Assets bundle
