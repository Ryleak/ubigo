import type { APIRoute } from 'astro';
import { buildCanonicalUrl } from '../lib/seo';

export const GET: APIRoute = ({ site }) => {
  const siteOrigin = (site?.toString() ?? 'https://ubigo.github.io').replace(/\/$/, '');
  const sitemapIndexUrl = buildCanonicalUrl(
    siteOrigin,
    import.meta.env.BASE_URL,
    '/sitemap-index.xml',
  );
  const body = `User-agent: *\nAllow: /\n\nSitemap: ${sitemapIndexUrl}\n`;
  return new Response(body, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
    },
  });
};
