import type { APIRoute } from 'astro';
import { getDataset } from '@/lib/data';
import { pngResponse, renderPromptsOg } from '@/lib/og';

export const GET: APIRoute = async () => {
  const ds = getDataset();
  const authors = new Set(ds.promptLibrary.map((p) => p.profile.person.id)).size;
  return pngResponse(await renderPromptsOg(ds.site, ds.promptLibrary.length, authors, 'zh'));
};
