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
  const selfUrl = `${origin}/digest/rss.xml`;
  const digest = ds.digest;
  const items = digest?.items ?? [];

  const xmlItems = items.map((item) => {
    const regionLabel = item.region === 'cn' ? '国内 AI' : '海外一手';
    const title = `[${regionLabel}] ${item.title}`;
    const desc = `${item.summary}（来源：${item.sourceName} · 同步自 allin2088.com 每日精选）`;
    return (
      `    <item>\n` +
      `      <title>${escapeXml(title)}</title>\n` +
      `      <link>${escapeXml(item.url)}</link>\n` +
      `      <guid isPermaLink="false">${escapeXml(`allin2088-digest-${item.id}`)}</guid>\n` +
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
    `    <title>${escapeXml(`${ds.site.siteName} · 每日 AI 精选动态`)}</title>\n` +
    `    <link>${escapeXml(`${origin}/digest/`)}</link>\n` +
    `    <description>${escapeXml('每日同步国内与海外一手 AI 官方发布、开源模型与工程实践精选。')}</description>\n` +
    `    <language>zh-CN</language>\n` +
    `    <lastBuildDate>${toRfc822(digest?.capturedDate ?? ds.latestIssue.publishedAt)}</lastBuildDate>\n` +
    `    <atom:link href="${escapeXml(selfUrl)}" rel="self" type="application/rss+xml" />\n` +
    `${xmlItems.join('\n')}\n` +
    `  </channel>\n` +
    `</rss>\n`;

  return new Response(xml, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  });
};
