import type { APIRoute } from 'astro';
import { getDataset } from '@/lib/data';

export const GET: APIRoute = ({ site }) => {
  const ds = getDataset();
  const origin = (site?.toString() ?? ds.site.domain).replace(/\/$/, '');
  const digest = ds.digest;
  const models = ds.models;
  const allItems = digest?.items ?? [];

  const toItem = (it: (typeof allItems)[number], en = false) => ({
    id: it.id,
    title: en ? (it.i18n?.en?.title ?? it.title) : it.title,
    summary: en ? (it.i18n?.en?.summary ?? it.summary) : it.summary,
    source: en ? it.sourceNameEn : it.sourceName,
    category: it.category,
    region: it.region ?? 'global',
    access: it.access ?? 'global-only',
    cnDirectUrl: it.cnDirectUrl ?? null,
    publishedAt: it.publishedAt,
    url: it.url,
  });

  const payload = {
    schemaVersion: 1,
    siteUrl: origin,
    capturedDate: digest?.capturedDate ?? models?.capturedDate ?? ds.latestIssue.publishedAt,
    capturedAt: digest?.capturedAt ?? models?.capturedAt ?? new Date().toISOString(),
    cnItems: allItems.filter((i) => i.region === 'cn').slice(0, 6).map((i) => toItem(i, false)),
    globalItems: allItems.filter((i) => i.region !== 'cn').slice(0, 6).map((i) => toItem(i, false)),
    enItems: ds.enDigestItems.slice(0, 8).map((i) => toItem(i, true)),
    topModels: (models?.entries ?? []).slice(0, 5).map((m) => ({
      rank: m.rank,
      name: m.name,
      organization: m.organization,
      eciScore: m.eciScore,
      isOpenWeights: m.isOpenWeights,
      inputPricePerM: m.inputPricePerM,
      outputPricePerM: m.outputPricePerM,
      sourceUrl: m.sourceUrl,
      access: m.access ?? 'global-only',
      cnDirectUrl: m.cnDirectUrl ?? null,
    })),
    recentModels: (models?.recentReleases ?? []).slice(0, 5).map((r) => ({
      name: r.name,
      organization: r.organization,
      isChinaLab: r.isChinaLab,
      releaseDate: r.releaseDate,
      inputPricePerM: r.inputPricePerM,
      outputPricePerM: r.outputPricePerM,
      sourceUrl: r.sourceUrl,
      access: r.access ?? 'global-only',
      cnDirectUrl: r.cnDirectUrl ?? null,
    })),
  };

  return new Response(`${JSON.stringify(payload, null, 2)}\n`, {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
