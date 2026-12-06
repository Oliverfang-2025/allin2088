import type { APIRoute, GetStaticPaths } from 'astro';
import { getDataset } from '@/lib/data';
import { pngResponse, renderIssueOg } from '@/lib/og';

export const getStaticPaths: GetStaticPaths = () =>
  getDataset().issues.map((issue) => ({ params: { issueId: issue.id } }));

export const GET: APIRoute = async ({ params }) => {
  const { site, issues } = getDataset();
  const issue = issues.find((i) => i.id === params.issueId);
  return issue ? pngResponse(await renderIssueOg(site, issue)) : new Response('Not found', { status: 404 });
};
