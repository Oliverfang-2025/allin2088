import type { APIRoute } from 'astro';
import { getDataset } from '@/lib/data';

export const GET: APIRoute = ({ site }) => {
  const ds = getDataset();
  const origin = site?.toString() ?? ds.site.domain;

  const urls: { loc: string; lastmod: string }[] = [
    { loc: '/', lastmod: ds.latestIssue.publishedAt },
    { loc: '/watchlist/', lastmod: ds.latestWatchlist?.publishedAt ?? ds.latestIssue.publishedAt },
    { loc: '/archive/', lastmod: ds.latestIssue.publishedAt },
    { loc: '/methodology/', lastmod: ds.latestIssue.publishedAt },
    { loc: '/about/', lastmod: ds.latestIssue.publishedAt },
  ];

  for (const issue of ds.issues) {
    urls.push({ loc: `/issues/${issue.id}/`, lastmod: issue.publishedAt });
  }
  for (const wl of ds.watchlists) {
    urls.push({ loc: `/watchlist/${wl.id}/`, lastmod: wl.publishedAt });
  }
  for (const person of ds.people) {
    urls.push({ loc: `/people/${person.id}/`, lastmod: ds.latestIssue.publishedAt });
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${new URL(u.loc, origin).toString()}</loc>
    <lastmod>${u.lastmod}</lastmod>
  </url>`
  )
  .join('\n')}
</urlset>`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
    },
  });
};
