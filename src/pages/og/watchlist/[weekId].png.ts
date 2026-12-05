import type { APIRoute, GetStaticPaths } from 'astro';
import { getDataset } from '@/lib/data';
import { renderWatchlistOg } from '@/lib/og';

export const getStaticPaths: GetStaticPaths = () => {
  const { watchlists } = getDataset();
  return watchlists.map((w) => ({
    params: { weekId: w.id },
  }));
};

export const GET: APIRoute = ({ params }) => {
  const { watchlists } = getDataset();
  const watchlist = watchlists.find((w) => w.id === params.weekId);
  if (!watchlist) {
    return new Response('Not found', { status: 404 });
  }
  const png = renderWatchlistOg(watchlist);
  return new Response(new Uint8Array(png), {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=86400',
    },
  });
};
