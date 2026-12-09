import type { APIRoute } from 'astro';
import { getCityBundles } from '../lib/data';
import { buildCanonicalUrl, buildSitemapIndexXml } from '../lib/seo';

export const GET: APIRoute = ({ site }) => {
  const siteOrigin = (site?.toString() ?? 'https://ubigo.github.io').replace(/\/$/, '');
  const sitemapUrl = buildCanonicalUrl(siteOrigin, import.meta.env.BASE_URL, '/sitemap.xml');
  const latestUpdatedAt =
    getCityBundles()
      .map((b) => b.meta.updatedAt)
      .sort()
      .pop() ?? '2026-12-08T00:00:00.000Z';
  const lastmod = latestUpdatedAt.slice(0, 10);
  const xml = buildSitemapIndexXml(sitemapUrl, lastmod);
  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
