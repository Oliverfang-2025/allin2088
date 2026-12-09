import type { APIRoute, GetStaticPaths } from 'astro';
import { getDataset } from '@/lib/data';

export const getStaticPaths: GetStaticPaths = () => {
  const { site } = getDataset();
  const key = site.seo?.indexNowKey?.trim();
  return key ? [{ params: { indexNowKey: key } }] : [];
};

export const GET: APIRoute = ({ params }) => {
  return new Response(String(params.indexNowKey ?? ''), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
