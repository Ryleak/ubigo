import type { APIRoute, GetStaticPaths } from 'astro';

/**
 * Keşif kataloğu shard'larını (pipeline çıktısı `data/<şehir>/places/explore/*.json`) derleme
 * zamanında olduğu gibi statik dosya olarak yayımlar. İstemci yalnız gerektiği kadarını çeker.
 */
const shardModules = import.meta.glob('../../../../../../../data/*/places/explore/*.json', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const SHARD_PATH_RE = /\/data\/([a-z0-9-]+)\/places\/explore\/([a-z0-9-]+)\.json$/;

export const getStaticPaths: GetStaticPaths = () => {
  const paths: Array<{ params: { city: string; file: string }; props: { body: string } }> = [];
  for (const [filePath, body] of Object.entries(shardModules)) {
    const match = SHARD_PATH_RE.exec(filePath.split('\\').join('/'));
    if (!match?.[1] || !match[2]) continue;
    paths.push({ params: { city: match[1], file: match[2] }, props: { body } });
  }
  return paths;
};

export const GET: APIRoute = ({ props }) => {
  const body = typeof props['body'] === 'string' ? props['body'] : '[]';
  return new Response(body, {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
