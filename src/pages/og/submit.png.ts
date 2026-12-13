import type { APIRoute } from 'astro';
import { getDataset } from '@/lib/data';
import { pngResponse, renderSubmitOg } from '@/lib/og';

export const GET: APIRoute = async () => {
  const ds = getDataset();
  return pngResponse(await renderSubmitOg(ds.site, 'zh'));
};
