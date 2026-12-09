import type { APIRoute } from 'astro';
import { buildSitemapXml, getAllSitemapEntries } from '../lib/seo';

export const GET: APIRoute = ({ site }) => {
  const siteOrigin = (site?.toString() ?? 'https://ubigo.github.io').replace(/\/$/, '');
  const entries = getAllSitemapEntries(siteOrigin, import.meta.env.BASE_URL);
  const xml = buildSitemapXml(entries);
  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
