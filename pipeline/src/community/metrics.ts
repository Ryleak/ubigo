import {
  CommunityMetricsSchema,
  type CitySlug,
  type CommunityMetrics,
  type ModerationRecord,
} from '../schemas/index.js';

export interface CalculateMetricsOptions {
  city?: CitySlug;
  now?: Date;
  slaTargetHours?: number;
}

function computeRecordTurnaroundHours(record: ModerationRecord): number | null {
  if (record.turnaroundHours !== undefined) {
    return record.turnaroundHours;
  }
  if (!record.publishedAt) return null;
  const submittedMs = Date.parse(record.submittedAt);
  const publishedMs = Date.parse(record.publishedAt);
  if (Number.isNaN(submittedMs) || Number.isNaN(publishedMs) || publishedMs < submittedMs) {
    return null;
  }
  return Math.round(((publishedMs - submittedMs) / (60 * 60 * 1000)) * 10) / 10;
}

function roundOne(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Computes transparent moderation turnaround and spam-prevention metrics from moderation records.
 */
export function calculateCommunityMetrics(
  records: readonly ModerationRecord[],
  options: CalculateMetricsOptions = {},
): CommunityMetrics {
  const city = options.city ?? 'ankara';
  const nowIso = (options.now ?? new Date()).toISOString();
  const slaTargetHours = options.slaTargetHours ?? 48;

  const normalizedRecords: ModerationRecord[] = records.map((r) => {
    const hours = computeRecordTurnaroundHours(r);
    return hours !== null && r.turnaroundHours === undefined ? { ...r, turnaroundHours: hours } : r;
  });

  const pendingCount = normalizedRecords.filter((r) => r.status === 'pending').length;
  const approvedCount = normalizedRecords.filter((r) => r.status === 'approved').length;
  const publishedRecords = normalizedRecords.filter((r) => r.status === 'published');
  const rejectedSpamCount = normalizedRecords.filter(
    (r) => r.status === 'rejected' || r.status === 'spam',
  ).length;

  const durations = publishedRecords
    .map((r) => computeRecordTurnaroundHours(r))
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b);

  const avgHoursToPublish =
    durations.length > 0
      ? roundOne(durations.reduce((sum, h) => sum + h, 0) / durations.length)
      : null;

  let medianHoursToPublish: number | null = null;
  if (durations.length > 0) {
    const mid = Math.floor(durations.length / 2);
    const upper = durations[mid] ?? 0;
    const lower = durations[mid - 1] ?? upper;
    medianHoursToPublish = durations.length % 2 === 1 ? upper : roundOne((lower + upper) / 2);
  }

  const slaMetCount = durations.filter((h) => h <= slaTargetHours).length;
  const slaCompliancePercent =
    durations.length > 0 ? roundOne((slaMetCount / durations.length) * 100) : null;

  const spamBreakdown = {
    xssOrHtml: normalizedRecords.filter((r) => r.rejectionReason === 'xss-or-html').length,
    unsafeUrl: normalizedRecords.filter((r) => r.rejectionReason === 'unsafe-url').length,
    advertisementSpam: normalizedRecords.filter((r) => r.rejectionReason === 'advertisement-spam')
      .length,
    duplicateOrIncomplete: normalizedRecords.filter(
      (r) => r.rejectionReason === 'duplicate-or-incomplete' || r.rejectionReason === 'off-topic',
    ).length,
  };

  const sortedRecords = [...normalizedRecords]
    .sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt))
    .slice(0, 200);

  return CommunityMetricsSchema.parse({
    city,
    updatedAt: nowIso,
    slaTargetHours,
    summary: {
      totalSubmissions: normalizedRecords.length,
      pendingCount,
      approvedCount,
      publishedCount: publishedRecords.length,
      rejectedSpamCount,
      avgHoursToPublish,
      medianHoursToPublish,
      slaCompliancePercent,
    },
    spamBreakdown,
    records: sortedRecords,
  });
}

/**
 * Renders the weekly Markdown moderation digest used by `.github/workflows/community-digest.yml`.
 */
export function renderCommunityDigestMarkdown(
  metrics: CommunityMetrics,
  pendingIssues: readonly { issueNumber: number; title: string; submittedAt: string }[] = [],
): string {
  const avgLabel =
    metrics.summary.avgHoursToPublish !== null
      ? `${metrics.summary.avgHoursToPublish} saat`
      : 'Henüz veri yok';

  const lines = [
    `## Ubigo Haftalık Topluluk Moderasyon Özeti (${metrics.city.toUpperCase()})`,
    '',
    `- Güncelleme: \`${metrics.updatedAt}\``,
    `- İnceleme bekleyen açık öneri/bildirim: **${pendingIssues.length > 0 ? pendingIssues.length : metrics.summary.pendingCount}**`,
    `- Yayına alınan katkı: **${metrics.summary.publishedCount}** (Ortalama süre: **${avgLabel}**, SLA hedefi ≤ ${metrics.slaTargetHours} saat)`,
    `- Otomatik reddedilen spam/XSS/bozuk link: **${metrics.summary.rejectedSpamCount}**`,
    '',
  ];

  const effectivePending =
    pendingIssues.length > 0
      ? pendingIssues
      : metrics.records
          .filter((r) => r.status === 'pending' || r.status === 'approved')
          .map((r) => ({
            issueNumber: r.issueNumber,
            title: r.title,
            submittedAt: r.submittedAt,
          }));

  if (effectivePending.length > 0) {
    lines.push('### İnceleme Bekleyenler');
    for (const item of effectivePending) {
      lines.push(`- #${item.issueNumber} — **${item.title}** (${item.submittedAt.slice(0, 10)})`);
    }
  } else {
    lines.push('### İnceleme Bekleyenler', '- Şu anda inceleme bekleyen açık öneri yok.');
  }

  lines.push(
    '',
    '### Sonraki Adım (PR ile Küratörlük)',
    '1. İlgili öneriyi `pnpm community:triage` ile doğrula ve aday JSON çıktısını kontrol et.',
    '2. `data/ankara/curated/places.json` veya ilgili dosyaya ekle, `pnpm data:validate` & `pnpm check` çalıştır.',
    '3. `.github/PULL_REQUEST_TEMPLATE.md` kontrol listesiyle PR aç.',
  );

  return `${lines.join('\n')}\n`;
}
