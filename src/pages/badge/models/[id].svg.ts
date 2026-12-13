import type { APIRoute } from 'astro';
import { getDataset, getModelEntry } from '@/lib/data';
import { buildModelBadgeSvg, svgBadgeResponse } from '@/lib/badge';

export function getStaticPaths() {
  return (getDataset().models?.entries ?? []).map((m) => ({ params: { id: m.id } }));
}

export const GET: APIRoute = ({ params }) => {
  const ds = getDataset();
  const model = params.id ? getModelEntry(params.id) : null;
  if (!model) return new Response('Not found', { status: 404 });
  const svg = buildModelBadgeSvg({
    name: model.name,
    rank: model.rank,
    eciScore: model.eciScore,
    inputPricePerM: model.inputPricePerM,
    outputPricePerM: model.outputPricePerM,
    isPareto: ds.paretoModelIds.has(model.id),
  });
  return svgBadgeResponse(svg);
};
