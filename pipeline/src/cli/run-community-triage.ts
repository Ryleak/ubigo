import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { triageCommunityIssues, type RawCommunityIssue } from '../community/index.js';
import { NeighborhoodListSchema, PlaceListSchema, type CitySlug } from '../schemas/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..', '..');

async function exists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

interface GithubCliIssueShape {
  number?: number;
  issueNumber?: number;
  title?: string;
  body?: string;
  state?: string;
  createdAt?: string;
  updatedAt?: string;
  closedAt?: string | null;
  url?: string;
  htmlUrl?: string;
  labels?: Array<string | { name?: string }>;
}

function normalizeInputIssues(raw: unknown): RawCommunityIssue[] {
  const list = Array.isArray(raw) ? raw : [raw];
  const out: RawCommunityIssue[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as GithubCliIssueShape;
    const issueNumber = obj.issueNumber ?? obj.number;
    if (typeof issueNumber !== 'number' || !Number.isFinite(issueNumber)) continue;

    const labels = (obj.labels ?? [])
      .map((l) => (typeof l === 'string' ? l : (l?.name ?? '')))
      .filter(Boolean);

    const createdAt = obj.createdAt ?? new Date().toISOString();
    out.push({
      issueNumber,
      title: obj.title ?? '',
      body: obj.body ?? '',
      labels,
      state: obj.state?.toLowerCase() === 'closed' ? 'closed' : 'open',
      createdAt,
      ...(obj.updatedAt ? { updatedAt: obj.updatedAt } : {}),
      ...(obj.closedAt ? { closedAt: obj.closedAt } : {}),
      ...((obj.htmlUrl ?? obj.url) ? { htmlUrl: obj.htmlUrl ?? obj.url } : {}),
    });
  }
  return out;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const cityArg = args.find((a) => a.startsWith('--city='));
  const city = (cityArg ? cityArg.slice('--city='.length) : 'ankara') as CitySlug;
  const inputArg = args.find((a) => a.startsWith('--input='));
  const outArg = args.find((a) => a.startsWith('--out='));
  const approveByDefault = args.includes('--approve');

  const cityDir = path.join(rootDir, 'data', city);
  const reviewDir = path.join(rootDir, 'pipeline', 'review');
  await mkdir(reviewDir, { recursive: true });

  const neighborhoods = NeighborhoodListSchema.parse(
    JSON.parse(await readFile(path.join(cityDir, 'neighborhoods.json'), 'utf8')) as unknown,
  );
  const allPlacesPath = path.join(cityDir, 'places', 'all.json');
  const curatedPlacesPath = path.join(cityDir, 'curated', 'places.json');
  const existingPlaces = PlaceListSchema.parse(
    JSON.parse(
      await readFile((await exists(allPlacesPath)) ? allPlacesPath : curatedPlacesPath, 'utf8'),
    ) as unknown,
  );

  let rawIssues: RawCommunityIssue[] = [];
  if (inputArg) {
    const inputPath = path.resolve(process.cwd(), inputArg.slice('--input='.length));
    const parsedJson = JSON.parse(await readFile(inputPath, 'utf8')) as unknown;
    rawIssues = normalizeInputIssues(parsedJson);
  } else {
    const defaultQueuePath = path.join(reviewDir, 'community-issues.json');
    if (await exists(defaultQueuePath)) {
      const parsedJson = JSON.parse(await readFile(defaultQueuePath, 'utf8')) as unknown;
      rawIssues = normalizeInputIssues(parsedJson);
    }
  }

  const result = triageCommunityIssues(rawIssues, {
    city,
    neighborhoods,
    existingPlaces,
    approveByDefault,
  });

  const outJsonPath = outArg
    ? path.resolve(process.cwd(), outArg.slice('--out='.length))
    : path.join(reviewDir, 'community-triage.json');
  const outMdPath = outJsonPath.replace(/\.json$/i, '.md');

  await writeFile(outJsonPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
  await writeFile(outMdPath, result.markdownReport, 'utf8');

  console.log(
    `✓ Topluluk moderasyon taraması tamamlandı (${city}): ${result.decisions.length} issue incelendi | ${result.changelog.approvedCount} onaylı aday, ${result.changelog.pendingCount} beklemede, ${result.changelog.rejectedCount} reddedilen/spam -> ${path.relative(rootDir, outJsonPath)}`,
  );
}

main().catch((err: unknown) => {
  console.error('✗ Topluluk moderasyon hatası:', err);
  process.exit(1);
});
