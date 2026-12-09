import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getCityRoutesFileName, getEnabledCities } from '../cities/registry.js';
import {
  MAX_CSS_GZIP_BYTES,
  MAX_INITIAL_JS_GZIP_BYTES,
  auditDistPerformanceBudgets,
  benchmarkShardsAndQueries,
} from '../core/perf-budget.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..', '..');

async function main(): Promise<void> {
  const distDir = path.join(repoRoot, 'apps', 'web', 'dist');
  const cities = await getEnabledCities(repoRoot);

  const distSummary = await auditDistPerformanceBudgets(distDir);
  let totalShardsChecked = 0;
  let slowest2kMs = 0;
  const oversizedShards: Array<{ file: string; gzipBytes: number }> = [];

  for (const city of cities) {
    const dataCityDir = path.join(repoRoot, 'data', city.slug);
    const bench = await benchmarkShardsAndQueries(dataCityDir, getCityRoutesFileName(city));
    totalShardsChecked += bench.shardsChecked;
    slowest2kMs = Math.max(slowest2kMs, bench.synthetic2000PlacesMs);
    for (const s of bench.oversizedShards) {
      oversizedShards.push({ file: `${city.slug}/${s.file}`, gzipBytes: s.gzipBytes });
    }
  }

  if (distSummary.violations.length > 0 || oversizedShards.length > 0) {
    console.error('✗ Performans / boyut bütçesi aşıldı:');
    for (const v of distSummary.violations.slice(0, 10)) {
      console.error(
        `  - ${v.route}: JS ${(v.initialJsGzipBytes / 1024).toFixed(1)} KB gz (limit ${MAX_INITIAL_JS_GZIP_BYTES / 1024} KB), CSS ${(v.cssGzipBytes / 1024).toFixed(1)} KB gz (limit ${MAX_CSS_GZIP_BYTES / 1024} KB)`,
      );
    }
    for (const s of oversizedShards) {
      console.error(`  - shard ${s.file}: ${(s.gzipBytes / 1024).toFixed(1)} KB gz`);
    }
    process.exit(1);
  }

  const maxJsKb = distSummary.maxJsPage
    ? (distSummary.maxJsPage.initialJsGzipBytes / 1024).toFixed(1)
    : '0';
  const maxCssKb = distSummary.maxCssPage
    ? (distSummary.maxCssPage.cssGzipBytes / 1024).toFixed(1)
    : '0';

  console.log(
    `✓ Performans bütçesi yeşil (${cities.length} şehir): ${distSummary.pagesChecked} sayfa tarandı | En ağır ilk JS: ${maxJsKb} KB gz (${distSummary.maxJsPage?.route}) ≤ 100 KB | CSS: ${maxCssKb} KB gz ≤ 30 KB | ${totalShardsChecked} shard ≤ 150 KB gz | 2000 mekan parse+filtre: ${slowest2kMs} ms.`,
  );
}

main().catch((err: unknown) => {
  console.error('✗ Performans bütçesi kontrol hatası:', err);
  process.exit(1);
});
