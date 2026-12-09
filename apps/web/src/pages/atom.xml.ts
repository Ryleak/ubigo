import type { APIRoute } from 'astro';
import { getCityBundles } from '../lib/data';
import { buildAllFeedEntries, buildAtomXml } from '../lib/seo';

export const GET: APIRoute = ({ site }) => {
  const siteOrigin = (site?.toString() ?? 'https://ubigo.github.io').replace(/\/$/, '');
  const entries = buildAllFeedEntries(siteOrigin, import.meta.env.BASE_URL);
  const latestUpdatedAt =
    getCityBundles()
      .map((b) => b.meta.updatedAt)
      .sort()
      .pop() ?? '2026-12-08T00:00:00.000Z';
  const xml = buildAtomXml(entries, siteOrigin, import.meta.env.BASE_URL, latestUpdatedAt);
  return new Response(xml, {
    headers: {
      'Content-Type': 'application/atom+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
