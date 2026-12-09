import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveCityConfig } from '../cities/registry.js';
import { createMetNorwayCollector, type MetNorwayRawResponse } from '../collectors/met-norway.js';
import { PoliteHttpClient } from '../core/http.js';
import type { CityMeta } from '../core/shard.js';
import { NeighborhoodListSchema, type CitySlug } from '../schemas/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..', '..');

function getArgValue(args: readonly string[], prefix: string): string | undefined {
  const hit = args.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const cityArg = getArgValue(args, '--city=');
  const cityConfig = await resolveCityConfig(rootDir, cityArg);
  const city = cityConfig.slug as CitySlug;
  const fixtureArg = getArgValue(args, '--fixture=');
  const dryRun = args.includes('--dry-run');

  const cityDir = path.join(rootDir, 'data', city);
  const neighborhoods = NeighborhoodListSchema.parse(
    JSON.parse(await readFile(path.join(cityDir, 'neighborhoods.json'), 'utf8')) as unknown,
  );

  const fixtureData = fixtureArg
    ? (JSON.parse(
        await readFile(path.resolve(rootDir, fixtureArg), 'utf8'),
      ) as MetNorwayRawResponse)
    : undefined;

  const collector = createMetNorwayCollector({
    center: cityConfig.center,
    ...(fixtureData ? { fixtureData } : {}),
  });
  const now = new Date();
  const res = await collector.collect({
    city,
    now,
    http: new PoliteHttpClient(),
    neighborhoods,
  });

  if (res.status === 'error') {
    console.error(`✗ Hava durumu hatası: ${res.error}`);
    process.exit(1);
  }

  const forecast = res.items[0];
  if (forecast && !dryRun) {
    await writeFile(
      path.join(cityDir, 'weather.json'),
      `${JSON.stringify(forecast, null, 2)}\n`,
      'utf8',
    );

    const metaPath = path.join(cityDir, 'meta.json');
    const prevMeta = JSON.parse(await readFile(metaPath, 'utf8')) as CityMeta;
    const sources = prevMeta.sources.filter(
      (s) => s.name !== 'met-norway' && s.name !== 'open-meteo',
    );
    sources.push({
      name: 'met-norway',
      status: res.status,
      lastFetchedAt: res.fetchedAt,
      itemCount: forecast.hourly.length,
    });
    const nextMeta: CityMeta = { ...prevMeta, updatedAt: res.fetchedAt, sources };
    await writeFile(metaPath, `${JSON.stringify(nextMeta, null, 2)}\n`, 'utf8');
  }

  console.log(
    `✓ Hava durumu güncellendi (${city}): ${forecast?.hourly.length ?? 0} saatlik kayıt (${res.status}).`,
  );
}

main().catch((err: unknown) => {
  console.error('✗ Hava durumu pipeline hatası:', err);
  process.exit(1);
});
