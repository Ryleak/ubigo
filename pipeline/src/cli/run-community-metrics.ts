import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  calculateCommunityMetrics,
  renderCommunityDigestMarkdown,
  type TriageDecision,
} from '../community/index.js';
import { CommunityMetricsSchema, type CitySlug, type ModerationRecord } from '../schemas/index.js';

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

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const cityArg = args.find((a) => a.startsWith('--city='));
  const city = (cityArg ? cityArg.slice('--city='.length) : 'ankara') as CitySlug;
  const triageArg = args.find((a) => a.startsWith('--triage='));
  const digestOutArg = args.find((a) => a.startsWith('--digest-out='));
  const writeData = !args.includes('--no-write');

  const cityDir = path.join(rootDir, 'data', city);
  const reviewDir = path.join(rootDir, 'pipeline', 'review');
  await mkdir(reviewDir, { recursive: true });

  const metricsPath = path.join(cityDir, 'community-metrics.json');
  const existingMetrics = (await exists(metricsPath))
    ? CommunityMetricsSchema.parse(JSON.parse(await readFile(metricsPath, 'utf8')) as unknown)
    : calculateCommunityMetrics([], { city });

  const recordByIssue = new Map<number, ModerationRecord>();
  for (const r of existingMetrics.records) {
    recordByIssue.set(r.issueNumber, r);
  }

  const livePending: Array<{ issueNumber: number; title: string; submittedAt: string }> = [];
  const triagePath = triageArg
    ? path.resolve(process.cwd(), triageArg.slice('--triage='.length))
    : path.join(reviewDir, 'community-triage.json');

  if (await exists(triagePath)) {
    const triagePayload = JSON.parse(await readFile(triagePath, 'utf8')) as {
      decisions?: TriageDecision[];
    };
    const decisions = Array.isArray(triagePayload.decisions) ? triagePayload.decisions : [];
    for (const d of decisions) {
      const prev = recordByIssue.get(d.issueNumber);
      if (!prev || prev.status !== 'published') {
        recordByIssue.set(d.issueNumber, d.record);
      }
      if (d.status === 'pending' || d.status === 'approved') {
        livePending.push({
          issueNumber: d.issueNumber,
          title: d.record.title,
          submittedAt: d.record.submittedAt,
        });
      }
    }
  }

  const nextMetrics = calculateCommunityMetrics([...recordByIssue.values()], {
    city,
    slaTargetHours: existingMetrics.slaTargetHours,
  });

  if (writeData) {
    await writeFile(metricsPath, `${JSON.stringify(nextMetrics, null, 2)}\n`, 'utf8');
  }

  const digestMd = renderCommunityDigestMarkdown(nextMetrics, livePending);
  const digestPath = digestOutArg
    ? path.resolve(process.cwd(), digestOutArg.slice('--digest-out='.length))
    : path.join(reviewDir, 'community-digest.md');
  await mkdir(path.dirname(digestPath), { recursive: true });
  await writeFile(digestPath, digestMd, 'utf8');

  const avgText =
    nextMetrics.summary.avgHoursToPublish !== null
      ? `${nextMetrics.summary.avgHoursToPublish} sa`
      : 'yok';

  console.log(
    `✓ Topluluk metrikleri güncellendi (${city}): ${nextMetrics.summary.totalSubmissions} kayıt | Yayınlanan: ${nextMetrics.summary.publishedCount} (Ort: ${avgText}) | Bekleyen: ${nextMetrics.summary.pendingCount} | Engellenen spam/XSS: ${nextMetrics.summary.rejectedSpamCount}`,
  );
}

main().catch((err: unknown) => {
  console.error('✗ Topluluk metrikleri hatası:', err);
  process.exit(1);
});
