import type { APIRoute, GetStaticPaths } from 'astro';
import { getDataset } from '@/lib/data';
import { pngResponse, renderWatchlistOg } from '@/lib/og';

export const getStaticPaths: GetStaticPaths = () =>
  getDataset().watchlists.map((w) => ({ params: { weekId: w.id } }));

export const GET: APIRoute = async ({ params }) => {
  const wl = getDataset().watchlists.find((w) => w.id === params.weekId);
  return wl ? pngResponse(await renderWatchlistOg(wl, 'en')) : new Response('Not found', { status: 404 });
};
