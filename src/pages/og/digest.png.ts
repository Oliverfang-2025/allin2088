import type { APIRoute } from 'astro';
import { getDataset } from '@/lib/data';
import { pngResponse, renderDefaultOg, renderDigestOg } from '@/lib/og';

export const GET: APIRoute = async () => {
  const { site, latestIssue, digest } = getDataset();
  return pngResponse(
    digest ? await renderDigestOg(site, digest, 'zh') : await renderDefaultOg(site, latestIssue, 'zh')
  );
};
