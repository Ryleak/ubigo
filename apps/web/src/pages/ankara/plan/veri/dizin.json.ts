import type { APIRoute } from 'astro';
import { PLAN_DATA_VERSION } from '../../../../lib/plan-loader';
import { getPlanDataset } from '../../../../lib/plan-data';

/** Paylaşılan plan bağlantılarında slug → parça eşlemesi (yalnız `?p=`/`?k=` açılırken indirilir). */
export const GET: APIRoute = () => {
  const { index } = getPlanDataset('ankara');
  return new Response(JSON.stringify({ v: PLAN_DATA_VERSION, shards: index }), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
