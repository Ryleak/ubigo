import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CitySlug } from '../schemas/index.js';
import { runPlacesPipeline } from './places-runner.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..', '..');

function getArgValue(args: readonly string[], prefix: string): string | undefined {
  const hit = args.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const city = (getArgValue(args, '--city=') ?? 'ankara') as CitySlug;
  const osmFixture = getArgValue(args, '--osm-fixture=');
  const fsqFixture = getArgValue(args, '--fsq-fixture=');
  const curatedOnly = args.includes('--curated-only');
  const dryRun = args.includes('--dry-run');

  const outcome = await runPlacesPipeline({
    rootDir,
    city,
    curatedOnly,
    dryRun,
    ...(osmFixture ? { osmFixturePath: path.resolve(rootDir, osmFixture) } : {}),
    ...(fsqFixture ? { foursquareFixturePath: path.resolve(rootDir, fsqFixture) } : {}),
  });

  if (outcome.exitCode !== 0) {
    console.error(outcome.anomalyReport.markdownSummary);
    process.exit(outcome.exitCode);
  }

  console.log(
    `✓ Mekan pipeline tamamlandı (${city}): ${outcome.totalPlaces} mekan, +${outcome.addedCount} yeni, ${outcome.updatedCount} güncelleme, ${outcome.conflictsCount} çakışma.`,
  );
  if (outcome.oversizedShards.length > 0) {
    console.warn(`! Boyut bütçesini (150 KB gz) aşan shard: ${outcome.oversizedShards.join(', ')}`);
  }
}

main().catch((err: unknown) => {
  console.error('✗ Mekan pipeline hatası:', err);
  process.exit(1);
});
