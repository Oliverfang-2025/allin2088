---
name: seo-check
description: Verify allin2088.com pages for technical SEO, bilingual hreflang integrity, GEO discoverability, and originality before shipping any SEO or content update.
---

# seo-check — Pre-Ship SEO & GEO Verification Checklist

Run this checklist on every SEO, layout, topic, or bilingual data change before approving release.

## Step 1: Run Automated Hard Gates First

```bash
npm test && npm run build && npm run test:build
```

If any check fails, stop and route the failure back through the coordinator before running manual checks.

## Step 2: 8-Point Page Verification Checklist

For every created or modified page in `dist/`:

1. **Title & Description Budget**:
   - Chinese `<title>` `<= 45` chars; English `<title>` `<= 68` chars (prefer `<= 60`).
   - Primary search keyword appears near the front; no redundant domain bloat.
   - `<meta name="description">` is 35–200 chars and summarizes concrete numbers or value.
2. **Single `<h1>` + Direct Answer Opening**:
   - Exactly one `<h1>` per page.
   - The first two sentences below `<h1>` directly answer the target search intent (no filler intro).
3. **Intent Uniqueness (No Cannibalization)**:
   - `/` & `/en/` target evergreen leaderboard intent; `/issues/YYYY-MM/` targets archival edition intent; `/topics/<slug>/` targets topic intent (`>= 3` builders); `/people/<id>/` targets person + prompts intent.
4. **Originality Moat & First-Hand Proof**:
   - Every indexable page surfaces verifiable primary URLs, capture dates, score breakdowns, and copyable prompts or third-party reproductions.
   - Note current `oliverNote` coverage warning from `test:build` and flag top untested practitioners for the next manual field-test batch.
5. **Internal Link Graph**:
   - Zero broken internal links or anchors.
   - Every indexable page has `>= 3` distinct inbound internal links from other pages.
6. **Structured Data, `hreflang`, and `noindex` Hygiene**:
   - Every indexable page emits valid JSON-LD (`JSON.parse()` succeeds, matches visible page facts and visible FAQs).
   - Reciprocal `hreflang` (`zh`, `en`, `x-default`) exists ONLY when both language versions are indexable.
   - `404.html`, empty `/watchlist/`, topics below `minPeopleForIndex`, and incomplete `/en/` entries emit `noindex, follow` and are absent from `sitemap.xml`.
7. **Factual Purity & GEO Readiness**:
   - Zero `[CHECK]` markers anywhere in built HTML.
   - Unfetched metrics render as `未获取` / `N/A` (never `0` or fabricated guesses).
   - `/llms.txt`, `/llms-full.txt`, `/rss.xml`, and `/en/rss.xml` reflect the latest dataset cleanly.
8. **Desktop & Mobile Visual Verification**:
   - Inspect representative pages (`/`, `/en/`, `/people/poteto/`, `/en/people/poteto/`, `/topics/coding-agents/`, `/en/topics/coding-agents/`) on desktop (`>= 1280px`) and mobile (`~390px`) viewports: no horizontal overflow, readable code blocks/tables, working language switcher and copy-prompt button.

## Report Format

Report each finding with exact location and owner:

```text
PASS | FAIL  <dist-path>  (owner: <coordinator|data|pages|verifier>)
Check <1-8>: <what was observed>
Fix: <concrete remediation>
```
