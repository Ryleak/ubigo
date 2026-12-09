import type { APIRoute } from 'astro';
import { getOgEntries, renderOgCardPng, type OgCardSpec } from '../../lib/og';

export function getStaticPaths() {
  return getOgEntries().map((spec) => ({
    params: { slug: spec.slug },
    props: { spec },
  }));
}

export const GET: APIRoute = ({ props }) => {
  const { spec } = props as { spec: OgCardSpec };
  const pngBytes = Uint8Array.from(renderOgCardPng(spec));
  return new Response(pngBytes, {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
};
