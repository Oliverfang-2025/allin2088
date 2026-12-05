import type { APIRoute, GetStaticPaths } from 'astro';
import { getDataset } from '@/lib/data';
import { renderIssueOg } from '@/lib/og';

export const getStaticPaths: GetStaticPaths = () => {
  const { issues } = getDataset();
  return issues.map((issue) => ({
    params: { issueId: issue.id },
  }));
};

export const GET: APIRoute = ({ params }) => {
  const { site, issues } = getDataset();
  const issue = issues.find((i) => i.id === params.issueId);
  if (!issue) {
    return new Response('Not found', { status: 404 });
  }
  const png = renderIssueOg(site, issue);
  return new Response(new Uint8Array(png), {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=86400',
    },
  });
};
