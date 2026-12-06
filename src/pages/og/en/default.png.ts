import type { APIRoute } from 'astro';
import { getDataset } from '@/lib/data';
import { pngResponse, renderDefaultOg } from '@/lib/og';

export const GET: APIRoute = async () => {
  const { site, latestIssue } = getDataset();
  return pngResponse(await renderDefaultOg(site, latestIssue, 'en'));
};
