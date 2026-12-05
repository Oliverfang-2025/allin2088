import type { APIRoute } from 'astro';
import { getDataset } from '@/lib/data';
import { renderDefaultOg } from '@/lib/og';

export const GET: APIRoute = () => {
  const { site, latestIssue } = getDataset();
  const png = renderDefaultOg(site, latestIssue);
  return new Response(new Uint8Array(png), {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=86400',
    },
  });
};
