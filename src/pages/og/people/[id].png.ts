import type { APIRoute, GetStaticPaths } from 'astro';
import { getDataset, getPersonProfile } from '@/lib/data';
import { renderPersonOg } from '@/lib/og';

export const getStaticPaths: GetStaticPaths = () => {
  const { people } = getDataset();
  return people.map((p) => ({
    params: { id: p.id },
  }));
};

export const GET: APIRoute = ({ params }) => {
  const profile = params.id ? getPersonProfile(params.id) : null;
  if (!profile) {
    return new Response('Not found', { status: 404 });
  }
  const png = renderPersonOg(profile);
  return new Response(new Uint8Array(png), {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=86400',
    },
  });
};
