import { defineMiddleware } from 'astro:middleware';
import { serializeSafeJsonLd } from './lib/seo';

/**
 * Safely embeds schema.org JSON-LD into `<head>` during static rendering
 * without using `set:html` or `innerHTML`, escaping `<`, `>`, `&`, and line separators.
 */
export const onRequest = defineMiddleware(async (context, next) => {
  const response = await next();
  const jsonLd = context.locals.jsonLd;
  if (!jsonLd) return response;

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('text/html')) return response;

  const html = await response.text();
  const safeJson = serializeSafeJsonLd(jsonLd);
  const tag = `<script type="application/ld+json">${safeJson}</script>`;
  const updatedHtml = html.includes('</head>')
    ? html.replace('</head>', `${tag}</head>`)
    : `${html}${tag}`;

  const headers = new Headers(response.headers);
  headers.delete('content-length');

  return new Response(updatedHtml, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
});
