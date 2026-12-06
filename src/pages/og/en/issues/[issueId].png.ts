import type { APIRoute, GetStaticPaths } from 'astro';
import { getDataset } from '@/lib/data';
import { pngResponse, renderIssueOg } from '@/lib/og';

export const getStaticPaths: GetStaticPaths = () =>
  getDataset().issues.map((i) => ({ params: { issueId: i.id } }));

export const GET: APIRoute = async ({ params }) => {
  const ds = getDataset();
  const issue = ds.issues.find((i) => i.id === params.issueId);
  return issue ? pngResponse(await renderIssueOg(ds.site, issue, 'en')) : new Response('Not found', { status: 404 });
};
