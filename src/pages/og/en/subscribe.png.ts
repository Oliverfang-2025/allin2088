import type { APIRoute } from 'astro';
import { getDataset } from '@/lib/data';
import { pngResponse, renderSubscribeOg } from '@/lib/og';

export const GET: APIRoute = async () => {
  const { site } = getDataset();
  return pngResponse(await renderSubscribeOg(site, 'en'));
};
