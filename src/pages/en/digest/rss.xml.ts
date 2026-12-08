import type { APIRoute } from 'astro';
import { getDataset } from '@/lib/data';
import { escapeXml } from '@/lib/format';

function toRfc822(dateStr: string): string {
  const dt = new Date(`${dateStr}T00:30:00Z`);
  return Number.isNaN(dt.getTime()) ? new Date().toUTCString() : dt.toUTCString();
}

export const GET: APIRoute = ({ site }) => {
  const ds = getDataset();
  const origin = (site?.toString() ?? ds.site.domain).replace(/\/$/, '');
  const selfUrl = `${origin}/en/digest/rss.xml`;
  const digest = ds.digest;
  const items = ds.enDigestItems;

  const xmlItems = items.map((item) => {
    const title = item.i18n?.en?.title ?? item.title;
    const summary = item.i18n?.en?.summary ?? item.summary;
    const prefix = item.region === 'cn' ? '[China Lab] ' : '';
    const desc = `${summary} (Source: ${item.sourceNameEn} via allin2088.com)`;
    return (
      `    <item>\n` +
      `      <title>${escapeXml(`${prefix}${title}`)}</title>\n` +
      `      <link>${escapeXml(item.url)}</link>\n` +
      `      <guid isPermaLink="false">${escapeXml(`allin2088-en-digest-${item.id}`)}</guid>\n` +
      `      <category>${escapeXml(item.category)}</category>\n` +
      `      <pubDate>${toRfc822(item.publishedAt)}</pubDate>\n` +
      `      <description>${escapeXml(desc)}</description>\n` +
      `    </item>`
    );
  });

  const xml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n` +
    `  <channel>\n` +
    `    <title>${escapeXml(`${ds.site.siteEnglishName} · Daily AI Digest`)}</title>\n` +
    `    <link>${escapeXml(`${origin}/en/digest/`)}</link>\n` +
    `    <description>${escapeXml('Daily primary-source AI updates from frontier labs, China open-weights labs, engineering blogs, and ranked builders.')}</description>\n` +
    `    <language>en</language>\n` +
    `    <lastBuildDate>${toRfc822(digest?.capturedDate ?? ds.latestIssue.publishedAt)}</lastBuildDate>\n` +
    `    <atom:link href="${escapeXml(selfUrl)}" rel="self" type="application/rss+xml" />\n` +
    `${xmlItems.join('\n')}\n` +
    `  </channel>\n` +
    `</rss>\n`;

  return new Response(xml, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  });
};
