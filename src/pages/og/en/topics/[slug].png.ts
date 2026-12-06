import type { APIRoute, GetStaticPaths } from 'astro';
import { getDataset } from '@/lib/data';
import { pngResponse, renderTopicOg } from '@/lib/og';

export const getStaticPaths: GetStaticPaths = () =>
  getDataset().topics.map((t) => ({ params: { slug: t.slug } }));

export const GET: APIRoute = async ({ params }) => {
  const ds = getDataset();
  const topic = params.slug ? ds.topicsMap.get(params.slug) : null;
  return topic ? pngResponse(await renderTopicOg(ds.site, topic, 'en')) : new Response('Not found', { status: 404 });
};
