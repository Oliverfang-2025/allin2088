import type { APIRoute } from 'astro';
import { getDataset } from '@/lib/data';
import { localizedPath } from '@/lib/i18n';
import { resolvePersonLastmod } from '@/lib/seo';

interface SitemapPair {
  zhPath: string;
  lastmod: string;
  zhIndexable: boolean;
  enIndexable: boolean;
}

export const GET: APIRoute = ({ site }) => {
  const ds = getDataset();
  const origin = site?.toString() ?? ds.site.domain;
  const pub = ds.latestIssue.publishedAt;
  const personLastmodMap = new Map(ds.people.map((p) => [p.id, resolvePersonLastmod(p, pub)]));
  const issueLastmod = (issue: (typeof ds.issues)[number]) =>
    [issue.publishedAt, ...(issue.corrections ?? []).map((c) => c.date)]
      .filter((d): d is string => Boolean(d))
      .sort()
      .at(-1) ?? issue.publishedAt;
  const topicLastmod = (topic: (typeof ds.topics)[number]) =>
    [pub, ...topic.members.map((m) => personLastmodMap.get(m.person.id) ?? pub)]
      .filter((d): d is string => Boolean(d))
      .sort()
      .at(-1) ?? pub;
  const topicsIndexLastmod =
    [pub, ...ds.topics.filter((t) => t.isIndexable).map(topicLastmod)]
      .filter((d): d is string => Boolean(d))
      .sort()
      .at(-1) ?? pub;
  const siteLastmod =
    [pub, ds.digest?.capturedDate, ds.models?.capturedDate, ...personLastmodMap.values()]
      .filter((d): d is string => Boolean(d))
      .sort()
      .at(-1) ?? pub;
  const latestEnReady = Boolean(ds.enReadiness.issues.get(ds.latestIssue.id));
  const hasZhTopics = ds.topics.some((t) => t.isIndexable);
  const hasEnTopics = ds.topics.some((t) => t.enIndexable);

  const pairs: SitemapPair[] = [
    { zhPath: '/', lastmod: siteLastmod, zhIndexable: true, enIndexable: latestEnReady },
    { zhPath: '/topics/', lastmod: topicsIndexLastmod, zhIndexable: hasZhTopics, enIndexable: hasEnTopics },
    { zhPath: '/archive/', lastmod: pub, zhIndexable: true, enIndexable: true },
    { zhPath: '/methodology/', lastmod: pub, zhIndexable: true, enIndexable: true },
    { zhPath: '/submit/', lastmod: siteLastmod, zhIndexable: true, enIndexable: true },
    { zhPath: '/about/', lastmod: pub, zhIndexable: true, enIndexable: true },
  ];

  if (ds.models) {
    const modelsIndexable = ds.models.entries.length >= 3;
    pairs.push({
      zhPath: '/models/',
      lastmod: ds.models.capturedDate,
      zhIndexable: modelsIndexable,
      enIndexable: ds.enReadiness.models,
    });
    pairs.push({
      zhPath: '/models/compare/',
      lastmod: ds.models.capturedDate,
      zhIndexable: modelsIndexable,
      enIndexable: ds.enReadiness.models,
    });
    for (const m of ds.models.entries) {
      pairs.push({
        zhPath: `/models/${m.id}/`,
        lastmod: ds.models.capturedDate,
        zhIndexable: modelsIndexable,
        enIndexable: ds.enReadiness.models,
      });
    }
  }

  const enPromptCount = ds.promptLibrary.filter((item) => item.enReady).length;
  pairs.push({
    zhPath: '/prompts/',
    lastmod: siteLastmod,
    zhIndexable: ds.promptLibrary.length >= 3,
    enIndexable: enPromptCount >= 3,
  });

  if (ds.digest) {
    pairs.push({
      zhPath: '/digest/',
      lastmod: ds.digest.capturedDate,
      zhIndexable: ds.digest.items.length >= 3,
      enIndexable: ds.enReadiness.digest,
    });
  }

  if (ds.latestWatchlist) {
    pairs.push({
      zhPath: '/watchlist/',
      lastmod: ds.latestWatchlist.publishedAt,
      zhIndexable: true,
      enIndexable: Boolean(ds.enReadiness.watchlists.get(ds.latestWatchlist.id)),
    });
  }

  for (const topic of ds.topics) {
    pairs.push({
      zhPath: `/topics/${topic.slug}/`,
      lastmod: topicLastmod(topic),
      zhIndexable: topic.isIndexable,
      enIndexable: topic.enIndexable,
    });
  }

  for (const issue of ds.issues) {
    pairs.push({
      zhPath: `/issues/${issue.id}/`,
      lastmod: issueLastmod(issue),
      zhIndexable: true,
      enIndexable: Boolean(ds.enReadiness.issues.get(issue.id)),
    });
  }

  for (const wl of ds.watchlists) {
    pairs.push({
      zhPath: `/watchlist/${wl.id}/`,
      lastmod: wl.publishedAt,
      zhIndexable: true,
      enIndexable: Boolean(ds.enReadiness.watchlists.get(wl.id)),
    });
  }

  for (const person of ds.people) {
    pairs.push({
      zhPath: `/people/${person.id}/`,
      lastmod: personLastmodMap.get(person.id) ?? pub,
      zhIndexable: true,
      enIndexable: Boolean(ds.enReadiness.people.get(person.id)),
    });
  }

  const entries: string[] = [];
  for (const pair of pairs) {
    const zhUrl = new URL(localizedPath(pair.zhPath, 'zh'), origin).toString();
    const enUrl = new URL(localizedPath(pair.zhPath, 'en'), origin).toString();
    const xhtmlLinks =
      pair.zhIndexable && pair.enIndexable
        ? `\n    <xhtml:link rel="alternate" hreflang="zh" href="${zhUrl}" />\n    <xhtml:link rel="alternate" hreflang="en" href="${enUrl}" />\n    <xhtml:link rel="alternate" hreflang="x-default" href="${enUrl}" />`
        : '';

    if (pair.zhIndexable) {
      entries.push(`  <url>\n    <loc>${zhUrl}</loc>\n    <lastmod>${pair.lastmod}</lastmod>${xhtmlLinks}\n  </url>`);
    }
    if (pair.enIndexable) {
      entries.push(`  <url>\n    <loc>${enUrl}</loc>\n    <lastmod>${pair.lastmod}</lastmod>${xhtmlLinks}\n  </url>`);
    }
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entries.join('\n')}\n</urlset>\n`;
  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
