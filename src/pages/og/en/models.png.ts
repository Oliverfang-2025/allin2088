import type { APIRoute } from 'astro';
import { getDataset } from '@/lib/data';
import { pngResponse, renderDefaultOg, renderModelsOg } from '@/lib/og';

export const GET: APIRoute = async () => {
  const { site, latestIssue, models } = getDataset();
  return pngResponse(
    models ? await renderModelsOg(site, models, 'en') : await renderDefaultOg(site, latestIssue, 'en')
  );
};
