import type { APIRoute, GetStaticPaths } from 'astro';
import { getDataset, getPersonProfile } from '@/lib/data';
import { pngResponse, renderPersonOg } from '@/lib/og';

export const getStaticPaths: GetStaticPaths = () =>
  getDataset().people.map((p) => ({ params: { id: p.id } }));

export const GET: APIRoute = async ({ params }) => {
  const profile = params.id ? getPersonProfile(params.id) : null;
  return profile ? pngResponse(await renderPersonOg(profile, 'en')) : new Response('Not found', { status: 404 });
};
