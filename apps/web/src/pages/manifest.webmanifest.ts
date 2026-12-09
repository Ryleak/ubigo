import type { APIRoute } from 'astro';
import { buildManifestObject } from '../lib/pwa';

export const GET: APIRoute = () => {
  const manifest = buildManifestObject(import.meta.env.BASE_URL);
  return new Response(`${JSON.stringify(manifest, null, 2)}\n`, {
    headers: {
      'Content-Type': 'application/manifest+json; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
