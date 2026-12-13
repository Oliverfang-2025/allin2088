import type { APIRoute } from 'astro';
import { getDataset, getPersonProfile } from '@/lib/data';
import { buildPersonBadgeSvg, svgBadgeResponse } from '@/lib/badge';

export function getStaticPaths() {
  return getDataset().people.map((p) => ({ params: { id: p.id } }));
}

export const GET: APIRoute = ({ params }) => {
  const profile = params.id ? getPersonProfile(params.id) : null;
  if (!profile) return new Response('Not found', { status: 404 });
  const hasFieldTest = Boolean(
    profile.latestEntry?.hasFieldTest || (profile.person.oliverNote?.testerName && profile.person.oliverNote?.sourceUrl)
  );
  const svg = buildPersonBadgeSvg({
    name: profile.person.name,
    rank: profile.latestEntry?.rank ?? null,
    total: profile.latestEntry?.scores.total ?? null,
    hasFieldTest,
    locale: 'zh',
  });
  return svgBadgeResponse(svg);
};
