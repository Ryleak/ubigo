import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  CommunityMetricsSchema,
  NeighborhoodListSchema,
  PlaceListSchema,
  type ModerationRecord,
} from '../schemas/index.js';
import {
  calculateCommunityMetrics,
  parseCommunityIssue,
  renderCommunityDigestMarkdown,
  triageCommunityIssues,
  type RawCommunityIssue,
} from './index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..', '..');

const NOW = new Date('2026-12-08T10:00:00Z');

describe('Phase 10 — Community Triage, Spam/XSS Protection & Moderation Metrics', () => {
  it('parses valid mekan-oner.yml Issue Form and generates a Zod-valid Place candidate with community badge', async () => {
    const neighborhoods = NeighborhoodListSchema.parse(
      JSON.parse(
        await readFile(path.join(repoRoot, 'data', 'ankara', 'neighborhoods.json'), 'utf8'),
      ) as unknown,
    );
    const existingPlaces = PlaceListSchema.parse(
      JSON.parse(
        await readFile(path.join(repoRoot, 'data', 'ankara', 'places', 'all.json'), 'utf8'),
      ) as unknown,
    );

    const validIssue: RawCommunityIssue = {
      issueNumber: 201,
      title: '[Öneri] Ayrancı Plak & Kahve Köşesi',
      labels: ['öneri', 'inceleme-bekliyor'],
      createdAt: '2026-12-08T04:00:00Z',
      htmlUrl: 'https://github.com/ubigo/ubigo/issues/201',
      body: [
        '### Şehir',
        'Ankara',
        '',
        '### Kategori',
        'Kahve & Çalışma',
        '',
        '### Mekan / Etkinlik Adı',
        'Ayrancı Plak & Kahve Köşesi',
        '',
        '### Semt / İlçe',
        'Çankaya / Ayrancı',
        '',
        '### Harita veya Resmi Sayfa Linki (HTTPS)',
        'https://maps.google.com/?q=Ayranci+Plak+Kahve',
        '',
        '### Neden öneriyorsun? (Ne yenir / ne yapılır / kime uygun?)',
        'Sessiz çalışma masaları, filtre kahvesi ve plak arşiviyle sakin bir mahalle mekanı.',
      ].join('\n'),
    };

    const result = triageCommunityIssues([validIssue], {
      city: 'ankara',
      neighborhoods,
      existingPlaces,
      approveByDefault: true,
      now: NOW,
    });

    expect(result.decisions).toHaveLength(1);
    const decision = result.decisions[0];
    expect(decision?.safety.accepted).toBe(true);
    expect(decision?.status).toBe('approved');
    expect(decision?.recommendedLabels).toEqual(['öneri', 'onaylandi']);
    expect(decision?.placeCandidate).toBeDefined();
    expect(decision?.placeCandidate?.neighborhood).toBe('ayranci');
    expect(decision?.placeCandidate?.badges).toContain('topluluk-onerisi');
    expect(decision?.placeCandidate?.sources[0]?.source).toBe('ubigo-community');
    expect(decision?.placeCandidate?.score).toBeGreaterThanOrEqual(65);
    expect(result.approvedPlaces).toHaveLength(1);
  });

  it('rejects XSS payloads, entity-encoded scripts, unsafe URLs, ad spam, and duplicates safely', async () => {
    const neighborhoods = NeighborhoodListSchema.parse(
      JSON.parse(
        await readFile(path.join(repoRoot, 'data', 'ankara', 'neighborhoods.json'), 'utf8'),
      ) as unknown,
    );
    const existingPlaces = PlaceListSchema.parse(
      JSON.parse(
        await readFile(path.join(repoRoot, 'data', 'ankara', 'places', 'all.json'), 'utf8'),
      ) as unknown,
    );

    const xssScheme = ['java', 'script:alert(1)'].join('');
    const maliciousIssues: RawCommunityIssue[] = [
      {
        issueNumber: 301,
        title: '[Öneri] <script>alert(1)</script> Kafe',
        createdAt: '2026-12-08T05:00:00Z',
        body: `### Şehir\nAnkara\n### Kategori\nYeme & İçme\n### Mekan / Etkinlik Adı\n<img src=x onerror=alert(1)> Kafe\n### Semt / İlçe\nKızılay\n### Harita veya Resmi Sayfa Linki (HTTPS)\n${xssScheme}\n### Neden öneriyorsun?\nHarika yer &#60;script&#62;evil()&#60;/script&#62; kesinlikle gelin.`,
      },
      {
        issueNumber: 302,
        title: '[Öneri] Mega İndirim',
        createdAt: '2026-12-08T05:10:00Z',
        body: '### Şehir\nAnkara\n### Kategori\nYeme & İçme\n### Mekan / Etkinlik Adı\nMega Promo Kafe\n### Semt / İlçe\nTunalı\n### Harita veya Resmi Sayfa Linki (HTTPS)\nhttps://bit.ly/spam-kafe\n### Neden öneriyorsun?\n%50 indirim kupon kodu hemen tıkla fırsatı kaçırma ücretsiz kargo!!!!',
      },
      {
        issueNumber: 303,
        title: '[Öneri] HTTP güvensiz link',
        createdAt: '2026-12-08T05:20:00Z',
        body: '### Şehir\nAnkara\n### Kategori\nKahve & Çalışma\n### Mekan / Etkinlik Adı\nTest Kahvecisi\n### Semt / İlçe\nBahçelievler\n### Harita veya Resmi Sayfa Linki (HTTPS)\nhttp://insecure-example.com/menu\n### Neden öneriyorsun?\nBahçelievler tarafında kahve ve tatlı çeşitleri gayet güzel.',
      },
      {
        issueNumber: 304,
        title: '[Öneri] Düveroğlu Kebap',
        createdAt: '2026-12-08T05:30:00Z',
        body: '### Şehir\nAnkara\n### Kategori\nYeme & İçme\n### Mekan / Etkinlik Adı\nDüveroğlu Kebap\n### Semt / İlçe\nBalgat\n### Harita veya Resmi Sayfa Linki (HTTPS)\n_No response_\n### Neden öneriyorsun?\nBalgat şubesinde kebap ve lahmacun gerçekten çok başarılı.',
      },
    ];

    const result = triageCommunityIssues(maliciousIssues, {
      city: 'ankara',
      neighborhoods,
      existingPlaces,
      approveByDefault: true,
      now: NOW,
    });

    expect(result.approvedPlaces).toHaveLength(0);
    expect(result.changelog.rejectedCount).toBe(4);

    const [xssDecision, adDecision, httpDecision, dupDecision] = result.decisions;
    expect(xssDecision?.safety.reasons).toContain('xss-or-html');
    expect(xssDecision?.safety.reasons).toContain('unsafe-url');
    expect(xssDecision?.status).toBe('spam');
    expect(xssDecision?.recommendedLabels).toContain('spam-reddedildi');
    expect(xssDecision?.moderationReply).not.toContain('<script>');
    expect(xssDecision?.moderationReply).not.toContain('alert(1)');
    expect(xssDecision?.moderationReply).not.toContain('onerror=');
    expect(xssDecision?.record.title).not.toContain('<script>');

    expect(adDecision?.safety.reasons).toContain('advertisement-spam');
    expect(adDecision?.safety.reasons).toContain('unsafe-url');
    expect(adDecision?.status).toBe('spam');

    expect(httpDecision?.safety.reasons).toContain('unsafe-url');
    expect(httpDecision?.status).toBe('spam');

    expect(dupDecision?.safety.reasons).toContain('duplicate-or-incomplete');
    expect(dupDecision?.safety.duplicatePlaceSlug).toBe('duveroglu-kebap-balgat');
    expect(dupDecision?.status).toBe('rejected');
  });

  it('rejects malicious error-report URLs in hata-bildir.yml submissions', async () => {
    const neighborhoods = NeighborhoodListSchema.parse(
      JSON.parse(
        await readFile(path.join(repoRoot, 'data', 'ankara', 'neighborhoods.json'), 'utf8'),
      ) as unknown,
    );

    const badReport: RawCommunityIssue = {
      issueNumber: 401,
      title: '[Bildirim] Bozuk link',
      labels: ['bildirim'],
      createdAt: '2026-12-08T06:00:00Z',
      body: '### Bildirim Türü\nYanlış saat / adres / fiyat / link\n### İlgili Sayfa veya Kayıt Adı\nhttps://t.me/phishing_group\n### Detaylar\nCANLI BAHIS VE KRIPTO SINYAL GRUBUNA KATILIN HEMEN TIKLAYIN!!!',
    };

    const parsed = parseCommunityIssue(badReport);
    expect(parsed.kind).toBe('hata-bildirimi');

    const result = triageCommunityIssues([badReport], { neighborhoods, now: NOW });
    expect(result.decisions[0]?.status).toBe('spam');
    expect(result.decisions[0]?.safety.reasons).toContain('unsafe-url');
    expect(result.decisions[0]?.safety.reasons).toContain('advertisement-spam');
  });

  it('computes average/median turnaround hours, SLA compliance, and renders digest markdown', async () => {
    const records: ModerationRecord[] = [
      {
        id: 'issue-1-a',
        issueNumber: 1,
        kind: 'mekan-onerisi',
        title: 'Mekan A',
        city: 'ankara',
        status: 'published',
        submittedAt: '2026-12-05T00:00:00Z',
        publishedAt: '2026-12-05T12:00:00Z', // 12h
      },
      {
        id: 'issue-2-b',
        issueNumber: 2,
        kind: 'mekan-onerisi',
        title: 'Mekan B',
        city: 'ankara',
        status: 'published',
        submittedAt: '2026-12-05T00:00:00Z',
        publishedAt: '2026-12-06T00:00:00Z', // 24h
      },
      {
        id: 'issue-3-c',
        issueNumber: 3,
        kind: 'hata-bildirimi',
        title: 'Düzeltme C',
        city: 'ankara',
        status: 'published',
        submittedAt: '2026-12-05T00:00:00Z',
        publishedAt: '2026-12-07T12:00:00Z', // 60h (> 48h SLA)
      },
      {
        id: 'issue-4-spam',
        issueNumber: 4,
        kind: 'mekan-onerisi',
        title: 'Engellenen spam',
        city: 'ankara',
        status: 'spam',
        submittedAt: '2026-12-07T08:00:00Z',
        rejectionReason: 'advertisement-spam',
      },
      {
        id: 'issue-5-pending',
        issueNumber: 5,
        kind: 'mekan-onerisi',
        title: 'Bekleyen Kafe',
        city: 'ankara',
        status: 'pending',
        submittedAt: '2026-12-08T08:00:00Z',
      },
    ];

    const metrics = calculateCommunityMetrics(records, { now: NOW, slaTargetHours: 48 });
    expect(metrics.summary.totalSubmissions).toBe(5);
    expect(metrics.summary.publishedCount).toBe(3);
    expect(metrics.summary.pendingCount).toBe(1);
    expect(metrics.summary.rejectedSpamCount).toBe(1);
    expect(metrics.summary.avgHoursToPublish).toBe(32); // (12+24+60)/3
    expect(metrics.summary.medianHoursToPublish).toBe(24);
    expect(metrics.summary.slaCompliancePercent).toBe(66.7); // 2/3 within 48h
    expect(metrics.spamBreakdown.advertisementSpam).toBe(1);

    const digest = renderCommunityDigestMarkdown(metrics);
    expect(digest).toContain('Bekleyen Kafe');
    expect(digest).toContain('32 saat');

    const repoMetricsRaw = JSON.parse(
      await readFile(path.join(repoRoot, 'data', 'ankara', 'community-metrics.json'), 'utf8'),
    ) as unknown;
    const parsedRepoMetrics = CommunityMetricsSchema.parse(repoMetricsRaw);
    // Depodaki dosya yalnız gerçek kayıt içerir; boş başlangıç durumu da geçerlidir
    expect(parsedRepoMetrics.summary.publishedCount).toBe(
      parsedRepoMetrics.records.filter((r) => r.status === 'published').length,
    );
  });
});
