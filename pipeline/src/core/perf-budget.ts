import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { MAX_SHARD_GZIP_BYTES } from './shard.js';
import { normalizeTurkish } from './text-tr.js';

export const MAX_INITIAL_JS_GZIP_BYTES = 100 * 1024;
export const MAX_CSS_GZIP_BYTES = 30 * 1024;

export interface PageBudgetReport {
  route: string;
  initialJsBytes: number;
  initialJsGzipBytes: number;
  cssBytes: number;
  cssGzipBytes: number;
  jsFiles: string[];
  cssFiles: string[];
  withinBudget: boolean;
}

export interface DistBudgetSummary {
  pagesChecked: number;
  maxJsPage: PageBudgetReport | null;
  maxCssPage: PageBudgetReport | null;
  violations: PageBudgetReport[];
}

export interface ShardAndQueryBenchmark {
  shardsChecked: number;
  oversizedShards: Array<{ file: string; gzipBytes: number }>;
  synthetic2000PlacesMs: number;
}

async function walkHtmlFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await walkHtmlFiles(full)));
    } else if (entry.name.endsWith('.html')) {
      out.push(full);
    }
  }
  return out;
}

function collectStaticJsImports(
  entryAssetPath: string,
  assetsByPath: ReadonlyMap<string, { raw: number; gz: number; content: string }>,
  visited: Set<string>,
): void {
  if (visited.has(entryAssetPath)) return;
  const asset = assetsByPath.get(entryAssetPath);
  if (!asset) return;
  visited.add(entryAssetPath);

  // Match static ES module imports (`import{...}from"./foo.js"` or `import"./foo.js"`)
  // excluding dynamic `import("./PlacesMap.js")` lazy chunks.
  const staticImportRe = /\bimport\s*(?:[\w*{},\s$]+?\s*from\s*)?["'](\.[^"']+\.js)["']/g;
  let match: RegExpExecArray | null;
  while ((match = staticImportRe.exec(asset.content)) !== null) {
    const relSpec = match[1] ?? '';
    const resolved = path.posix.normalize(
      path.posix.join(path.posix.dirname(entryAssetPath), relSpec),
    );
    collectStaticJsImports(resolved, assetsByPath, visited);
  }
}

/**
 * Inspects every built HTML page in `apps/web/dist` and computes exact initial JS gzip
 * (entrypoints + islands + static ES imports, excluding lazy dynamic `import()` chunks)
 * and CSS gzip sizes.
 */
export async function auditDistPerformanceBudgets(distDir: string): Promise<DistBudgetSummary> {
  const astroDir = path.join(distDir, '_astro');
  const assetsByPath = new Map<string, { raw: number; gz: number; content: string }>();

  const assetNames = await readdir(astroDir);
  for (const name of assetNames) {
    const full = path.join(astroDir, name);
    const st = await stat(full);
    if (!st.isFile()) continue;
    const buf = await readFile(full);
    const gz = gzipSync(buf).byteLength;
    assetsByPath.set(`/_astro/${name}`, {
      raw: buf.byteLength,
      gz,
      content: name.endsWith('.js') ? buf.toString('utf8') : '',
    });
  }

  const htmlFiles = await walkHtmlFiles(distDir);
  const signatureCache = new Map<string, PageBudgetReport>();
  const violations: PageBudgetReport[] = [];
  let maxJsPage: PageBudgetReport | null = null;
  let maxCssPage: PageBudgetReport | null = null;

  for (const htmlFile of htmlFiles) {
    const rel = `/${path.relative(distDir, htmlFile).replace(/\\/g, '/')}`;
    const html = await readFile(htmlFile, 'utf8');

    const rootJs = new Set<string>();
    const cssSet = new Set<string>();

    const moduleScriptRe = /<script\b[^>]*type=["']module["'][^>]*src=["']([^"']+)["'][^>]*>/gi;
    let m: RegExpExecArray | null;
    while ((m = moduleScriptRe.exec(html)) !== null) {
      const src = m[1] ?? '';
      if (src.startsWith('/_astro/')) rootJs.add(src);
    }

    const islandRe = /<astro-island\b[^>]*>/gi;
    while ((m = islandRe.exec(html)) !== null) {
      const tag = m[0];
      const compMatch = /\bcomponent-url=["']([^"']+)["']/.exec(tag);
      const rendMatch = /\brenderer-url=["']([^"']+)["']/.exec(tag);
      if (compMatch?.[1]?.startsWith('/_astro/')) rootJs.add(compMatch[1]);
      if (rendMatch?.[1]?.startsWith('/_astro/')) rootJs.add(rendMatch[1]);
    }

    const cssRe = /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/gi;
    while ((m = cssRe.exec(html)) !== null) {
      const href = m[1] ?? '';
      if (href.startsWith('/_astro/')) cssSet.add(href);
    }

    const sigKey = `${[...rootJs].sort().join(',')}|${[...cssSet].sort().join(',')}`;
    let cachedReport = signatureCache.get(sigKey);
    if (!cachedReport) {
      const visitedJs = new Set<string>();
      for (const entry of rootJs) {
        collectStaticJsImports(entry, assetsByPath, visitedJs);
      }

      let initialJsBytes = 0;
      let initialJsGzipBytes = 0;
      for (const jsFile of visitedJs) {
        const asset = assetsByPath.get(jsFile);
        if (asset) {
          initialJsBytes += asset.raw;
          initialJsGzipBytes += asset.gz;
        }
      }

      let cssBytes = 0;
      let cssGzipBytes = 0;
      for (const cssFile of cssSet) {
        const asset = assetsByPath.get(cssFile);
        if (asset) {
          cssBytes += asset.raw;
          cssGzipBytes += asset.gz;
        }
      }

      const withinBudget =
        initialJsGzipBytes <= MAX_INITIAL_JS_GZIP_BYTES && cssGzipBytes <= MAX_CSS_GZIP_BYTES;

      cachedReport = {
        route: rel,
        initialJsBytes,
        initialJsGzipBytes,
        cssBytes,
        cssGzipBytes,
        jsFiles: [...visitedJs],
        cssFiles: [...cssSet],
        withinBudget,
      };
      signatureCache.set(sigKey, cachedReport);
    }

    const report: PageBudgetReport = { ...cachedReport, route: rel };
    if (!report.withinBudget) {
      violations.push(report);
    }
    if (!maxJsPage || report.initialJsGzipBytes > maxJsPage.initialJsGzipBytes) {
      maxJsPage = report;
    }
    if (!maxCssPage || report.cssGzipBytes > maxCssPage.cssGzipBytes) {
      maxCssPage = report;
    }
  }

  return {
    pagesChecked: htmlFiles.length,
    maxJsPage,
    maxCssPage,
    violations,
  };
}

/**
 * Verifies every JSON shard stays within `MAX_SHARD_GZIP_BYTES` (150 KB gz) and
 * benchmarks parsing & filtering 2,000 synthetic places to ensure low-end phone responsiveness.
 */
export async function benchmarkShardsAndQueries(
  dataCityDir: string,
  routesFileName = `${path.basename(dataCityDir)}-routes.json`,
): Promise<ShardAndQueryBenchmark> {
  const shardPaths: string[] = [];
  const placesDir = path.join(dataCityDir, 'places');
  const categoriesDir = path.join(placesDir, 'categories');

  // `all.json` kanonik pipeline/derleme girdisidir, istemciye gönderilmez; bütçe dışıdır.
  // İstemcinin tembel yüklediği keşif shard'ları (`places/explore/`) bütçeye tabidir.
  const exploreDir = path.join(placesDir, 'explore');
  for (const dir of [placesDir, categoriesDir, exploreDir]) {
    let names: string[];
    try {
      names = await readdir(dir);
    } catch {
      continue;
    }
    for (const name of names) {
      if (!name.endsWith('.json')) continue;
      if (dir === placesDir && name === 'all.json') continue;
      shardPaths.push(path.join(dir, name));
    }
  }
  shardPaths.push(
    path.join(dataCityDir, 'events', 'current.json'),
    path.join(dataCityDir, 'movies', 'current.json'),
    path.join(dataCityDir, 'routes', routesFileName),
  );

  const oversizedShards: Array<{ file: string; gzipBytes: number }> = [];
  for (const filePath of shardPaths) {
    const raw = await readFile(filePath);
    const gz = gzipSync(raw).byteLength;
    if (gz > MAX_SHARD_GZIP_BYTES) {
      oversizedShards.push({
        file: path.relative(dataCityDir, filePath).replace(/\\/g, '/'),
        gzipBytes: gz,
      });
    }
  }

  // Synthesize 2,000 places from all.json and benchmark parse + normalize + filter + score sort
  const basePlacesRaw = await readFile(path.join(placesDir, 'all.json'), 'utf8');
  const basePlaces = JSON.parse(basePlacesRaw) as Array<{
    name: string;
    category: string;
    neighborhood: string;
    priceLevel: number;
    score: number;
    summary: string;
  }>;

  const synthetic: typeof basePlaces = [];
  while (synthetic.length < 2000) {
    for (const p of basePlaces) {
      synthetic.push(p);
      if (synthetic.length >= 2000) break;
    }
  }
  const serialized2k = JSON.stringify(synthetic);

  const start = performance.now();
  const parsed = JSON.parse(serialized2k) as typeof basePlaces;
  // Sorgu, şehrin kendi verisinden seçilir; böylece her şehirde en az bir eşleşme garanti olur.
  const query = normalizeTurkish(basePlaces[0]?.name ?? '').split(' ')[0] ?? '';
  const filtered = parsed
    .filter((p) => normalizeTurkish(`${p.name} ${p.summary} ${p.neighborhood}`).includes(query))
    .sort((a, b) => b.score - a.score);
  const elapsedMs = Math.round((performance.now() - start) * 100) / 100;
  if (filtered.length === 0) {
    throw new Error('Synthetic 2,000-place benchmark unexpectedly matched 0 items.');
  }

  return {
    shardsChecked: shardPaths.length,
    oversizedShards,
    synthetic2000PlacesMs: elapsedMs,
  };
}
