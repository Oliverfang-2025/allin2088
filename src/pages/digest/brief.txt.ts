import type { APIRoute } from 'astro';
import { getDataset } from '@/lib/data';

function fmtUsd(v: number | null): string {
  if (v === null) return '未获取';
  if (v === 0) return '$0';
  return v >= 1 ? `$${v.toFixed(2).replace(/\.00$/, '')}` : `$${v.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')}`;
}

export const GET: APIRoute = ({ site }) => {
  const ds = getDataset();
  const origin = (site?.toString() ?? ds.site.domain).replace(/\/$/, '');
  const digest = ds.digest;
  const models = ds.models;
  const dateStr = digest?.capturedDate ?? models?.capturedDate ?? ds.latestIssue.publishedAt;
  const allItems = digest?.items ?? [];
  const cnItems = allItems.filter((i) => i.region === 'cn').slice(0, 5);
  const glItems = allItems.filter((i) => i.region !== 'cn').slice(0, 5);
  const topModels = (models?.entries ?? []).slice(0, 3);
  const radarModels = (models?.recentReleases ?? []).slice(0, 3);

  const lines: string[] = [
    `【AI实践榜 · 每日精选】${dateStr}`,
    '',
  ];

  if (cnItems.length > 0) {
    lines.push('▎国内 AI 动态');
    cnItems.forEach((it, idx) => {
      lines.push(`${idx + 1}. ${it.title}（${it.sourceName}）`);
      lines.push(`   ${it.url}`);
    });
    lines.push('');
  }

  if (glItems.length > 0) {
    lines.push('▎海外一手发布');
    glItems.forEach((it, idx) => {
      lines.push(`${idx + 1}. ${it.title}（${it.sourceName}）`);
      lines.push(`   ${it.url}`);
    });
    lines.push('');
  }

  if (topModels.length > 0) {
    lines.push('▎大模型实测榜 Top 3（Epoch ECI）');
    topModels.forEach((m) => {
      const price = m.inputPricePerM !== null && m.outputPricePerM !== null
        ? ` · ${fmtUsd(m.inputPricePerM)}/${fmtUsd(m.outputPricePerM)} per 1M`
        : '';
      lines.push(`#${m.rank} ${m.name}（${m.organization}）ECI ${m.eciScore.toFixed(1)}${price}`);
    });
    if (radarModels.length > 0) {
      lines.push(
        `近期新模型雷达：${radarModels.map((r) => `${r.name}（${r.releaseDate}）`).join(' / ')}`
      );
    }
    lines.push('');
  }

  lines.push(`完整版与往期归档：${origin}/digest/`);
  lines.push(`大模型榜单与价格：${origin}/models/`);
  lines.push(`免费订阅每日推送：${origin}/subscribe/`);
  lines.push('');

  return new Response(lines.join('\n'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
