import type { APIRoute } from 'astro';
import { getDataset, getModelEntry } from '@/lib/data';
import { pngResponse, renderModelDetailOg } from '@/lib/og';

export function getStaticPaths() {
  const { models } = getDataset();
  return (models?.entries ?? []).map((m) => ({ params: { id: m.id } }));
}

export const GET: APIRoute = async ({ params }) => {
  const ds = getDataset();
  const model = params.id ? getModelEntry(params.id) : null;
  if (!ds.models || !model) return new Response('Not found', { status: 404 });
  const isPareto = ds.paretoModelIds.has(model.id);
  return pngResponse(await renderModelDetailOg(ds.site, model, ds.models, isPareto, 'en'));
};
