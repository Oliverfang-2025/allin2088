import type { APIRoute } from 'astro';
import { getDataset } from '@/lib/data';
import { pngResponse, renderModelCompareOg } from '@/lib/og';

export const GET: APIRoute = async () => {
  const ds = getDataset();
  if (!ds.models) return new Response('Not found', { status: 404 });
  return pngResponse(await renderModelCompareOg(ds.site, ds.models, 'zh'));
};
