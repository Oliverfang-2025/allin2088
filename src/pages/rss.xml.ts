import type { APIRoute } from 'astro';
import { getDataset } from '@/lib/data';
import { escapeXml, formatScore } from '@/lib/format';

function toRfc822(dateStr: string): string {
  const dt = new Date(`${dateStr}T00:00:00Z`);
  return Number.isNaN(dt.getTime()) ? new Date().toUTCString() : dt.toUTCString();
}

export const GET: APIRoute = ({ site }) => {
  const ds = getDataset();
  const origin = (site?.toString() ?? ds.site.domain).replace(/\/$/, '');
  const selfUrl = `${origin}/rss.xml`;
  const latest = ds.latestIssue;

  const items: string[] = [];

  for (const issue of ds.issuesDesc) {
    const link = `${origin}/issues/${issue.id}/`;
    const desc = `${issue.title}：共收录 ${issue.stats.totalPeople} 位实践者、代表作品证据 ${issue.stats.totalEvidences} 条、第三方复现 ${issue.stats.totalReproductions} 条。${issue.editorialNote}`;
    items.push(
      `    <item>\n` +
      `      <title>${escapeXml(`${ds.site.siteName} · ${issue.title}`)}</title>\n` +
      `      <link>${escapeXml(link)}</link>\n` +
      `      <guid isPermaLink="true">${escapeXml(link)}</guid>\n` +
      `      <pubDate>${toRfc822(issue.publishedAt)}</pubDate>\n` +
      `      <description>${escapeXml(desc)}</description>\n` +
      `    </item>`
    );
  }

  for (const entry of latest.entries) {
    const link = `${origin}/people/${entry.personId}/`;
    const desc = `${latest.title} 第 ${entry.rank} 名（总分 ${formatScore(entry.scores.total)}/100）：${entry.oneLineReason}`;
    items.push(
      `    <item>\n` +
      `      <title>${escapeXml(`#${entry.rank} ${entry.person.name} (${entry.person.handle}) — ${latest.title}`)}</title>\n` +
      `      <link>${escapeXml(link)}</link>\n` +
      `      <guid isPermaLink="true">${escapeXml(`${link}#${latest.id}`)}</guid>\n` +
      `      <pubDate>${toRfc822(entry.person.metricsCapturedAt ?? latest.publishedAt)}</pubDate>\n` +
      `      <description>${escapeXml(desc)}</description>\n` +
      `    </item>`
    );
  }

  const xml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n` +
    `  <channel>\n` +
    `    <title>${escapeXml(`${ds.site.siteName} · allin2088.com`)}</title>\n` +
    `    <link>${escapeXml(`${origin}/`)}</link>\n` +
    `    <description>${escapeXml(ds.site.tagline)}</description>\n` +
    `    <language>zh-CN</language>\n` +
    `    <lastBuildDate>${toRfc822(latest.publishedAt)}</lastBuildDate>\n` +
    `    <atom:link href="${escapeXml(selfUrl)}" rel="self" type="application/rss+xml" />\n` +
    `${items.join('\n')}\n` +
    `  </channel>\n` +
    `</rss>\n`;

  return new Response(xml, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  });
};
