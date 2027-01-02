# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

`AGENTS.md` (imported above) holds the standing rules. This file adds only what the code doesn't make obvious.

## Gotchas

- **Pushing to `main` deploys production.** On every push, `.github/workflows/ci.yml` runs the gate, `wrangler deploy`, and `seo:indexnow`. `sync-daily.yml` commits `data/models.json` / `data/digest.json` daily. Never push without explicit human confirmation.
- `npm run test:build` checks `dist/`, so run `npm run build` first. When a gate fails, fix the page or data. Do not loosen the gate.
- OG PNG rendering needs CJK fonts. `src/lib/og.ts` looks in `src/assets/fonts/`, then Windows `msyh.ttc`, then the Linux Noto/WQY paths that CI installs.
- Internal links must end with `/` (`trailingSlash: 'always'`).
- In data, the Curated Field-Test (see `GLOSSARY.md`) is still stored as `oliverNote` / `oliverTested`.

## Conventions

- Data-shape changes start in `scripts/lib/validate-core.mjs`, the only schema source. Pages read data only through `getDataset()` / `getPersonProfile()` in `src/lib/data.ts`.
- Shared logic goes in `scripts/lib/*-core.mjs`, which the Node test scripts test directly. Expose it through a typed `src/lib/*.ts` wrapper. `worker/index.ts` imports core modules the same way.
- zh routes (`src/pages/`) and en routes (`src/pages/en/`) are thin. Put UI changes in the shared `src/components/views/*View.astro`, which takes a `locale` prop.
- English indexability (`noindex`, sitemap, `hreflang`) comes from the `hasComplete*En` predicates. Never hard-code it per page.
- `subscribe/` is a separate Worker with its own package and tests; root `npm test` does not cover it. `vault/` is private and gitignored. Never move its contents into the public repo.
- Use the canonical terms in `GLOSSARY.md`.
