import type { APIRoute } from 'astro';
import { getDataset } from '@/lib/data';
import { escapeXml, formatScore } from '@/lib/format';
import { pickEntryCopy, pickIssueCopy, pickPersonCopy, pickSiteTagline } from '@/lib/i18n';

function toRfc822(dateStr: string): string {
  const dt = new Date(`${dateStr}T00:00:00Z`);
  return Number.isNaN(dt.getTime()) ? new Date().toUTCString() : dt.toUTCString();
}

export const GET: APIRoute = ({ site }) => {
  const ds = getDataset();
  const origin = (site?.toString() ?? ds.site.domain).replace(/\/$/, '');
  const selfUrl = `${origin}/en/rss.xml`;
  const latest = ds.latestIssue;
  const latestCopy = pickIssueCopy(latest, 'en');

  const items: string[] = [];

  for (const issue of ds.issuesDesc) {
    if (!ds.enReadiness.issues.get(issue.id)) continue;
    const iCopy = pickIssueCopy(issue, 'en');
    const link = `${origin}/en/issues/${issue.id}/`;
    const desc = `${iCopy.title}: ${issue.stats.totalPeople} verified practitioners, ${issue.stats.totalEvidences} public evidence items, and ${issue.stats.totalReproductions} independent reproductions. ${iCopy.editorialNote}`;
    items.push(
      `    <item>\n` +
      `      <title>${escapeXml(`${ds.site.siteEnglishName} · ${iCopy.title}`)}</title>\n` +
      `      <link>${escapeXml(link)}</link>\n` +
      `      <guid isPermaLink="true">${escapeXml(link)}</guid>\n` +
      `      <pubDate>${toRfc822(issue.publishedAt)}</pubDate>\n` +
      `      <description>${escapeXml(desc)}</description>\n` +
      `    </item>`
    );
  }

  for (const entry of latest.entries) {
    if (!ds.enReadiness.people.get(entry.personId)) continue;
    const pCopy = pickPersonCopy(entry.person, 'en');
    const eCopy = pickEntryCopy(entry, 'en');
    const link = `${origin}/en/people/${entry.personId}/`;
    const desc = `Rank #${entry.rank} in ${latestCopy.title} (${formatScore(entry.scores.total)}/100): ${eCopy.oneLineReason}`;
    items.push(
      `    <item>\n` +
      `      <title>${escapeXml(`#${entry.rank} ${pCopy.name} (${entry.person.handle}) — ${latestCopy.title}`)}</title>\n` +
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
    `    <title>${escapeXml(`${ds.site.siteEnglishName} · allin2088.com`)}</title>\n` +
    `    <link>${escapeXml(`${origin}/en/`)}</link>\n` +
    `    <description>${escapeXml(pickSiteTagline(ds.site, 'en'))}</description>\n` +
    `    <language>en</language>\n` +
    `    <lastBuildDate>${toRfc822(latest.publishedAt)}</lastBuildDate>\n` +
    `    <atom:link href="${escapeXml(selfUrl)}" rel="self" type="application/rss+xml" />\n` +
    `${items.join('\n')}\n` +
    `  </channel>\n` +
    `</rss>\n`;

  return new Response(xml, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  });
};
