import type { APIRoute } from 'astro';
import { getDataset } from '@/lib/data';
import { pngResponse, renderPromptsOg } from '@/lib/og';

export const GET: APIRoute = async () => {
  const ds = getDataset();
  const enItems = ds.promptLibrary.filter((p) => p.enReady);
  const authors = new Set(enItems.map((p) => p.profile.person.id)).size;
  return pngResponse(await renderPromptsOg(ds.site, enItems.length, authors, 'en'));
};
