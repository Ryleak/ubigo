import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CitySlug } from '../schemas/index.js';
import { runCinemaPipeline } from './cinema-runner.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..', '..');

function getArgValue(args: readonly string[], prefix: string): string | undefined {
  const hit = args.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const city = (getArgValue(args, '--city=') ?? 'ankara') as CitySlug;
  const fixturesDirArg = getArgValue(args, '--fixtures-dir=');
  const nowArg = getArgValue(args, '--now=');
  // Fixture ile çalışma yayın verisine asla yazmaz.
  const dryRun = args.includes('--dry-run') || args.some((a) => a.startsWith('--fixtures-dir='));
  const curatedOnly = args.includes('--curated-only');
  const sources = getArgValue(args, '--sources=');

  const outcome = await runCinemaPipeline({
    rootDir,
    city,
    dryRun,
    curatedOnly,
    ...(sources ? { sources } : {}),
    ...(nowArg ? { now: new Date(nowArg) } : {}),
    ...(fixturesDirArg ? { fixturesDir: path.resolve(rootDir, fixturesDirArg) } : {}),
  });

  if (outcome.exitCode !== 0) {
    console.error(outcome.anomalyReport.markdownSummary);
    process.exit(outcome.exitCode);
  }

  console.log(
    `✓ Sinema pipeline tamamlandı (${city}): ${outcome.totalMovies} aktif film (${outcome.newThisWeekCount} bu hafta vizyonda, ${outcome.independentCount} bağımsız), +${outcome.addedCount} yeni, ${outcome.mergedCount} birleştirme, ${outcome.conflictsCount} çakışma.`,
  );
}

main().catch((err: unknown) => {
  console.error('✗ Sinema pipeline hatası:', err);
  process.exit(1);
});
