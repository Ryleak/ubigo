import type { APIRoute } from 'astro';
import { PLAN_DATA_VERSION } from '../../../../lib/plan-loader';
import { getPlanDataset } from '../../../../lib/plan-data';

export function getStaticPaths() {
  return getPlanDataset('ankara').manifest.shards.map((shard) => ({
    params: { parca: shard.id },
  }));
}

export const GET: APIRoute = ({ params }) => {
  const places = getPlanDataset('ankara').shards.get(String(params.parca)) ?? [];
  return new Response(JSON.stringify({ v: PLAN_DATA_VERSION, places }), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
