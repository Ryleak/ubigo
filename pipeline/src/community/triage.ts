import { computePlaceScore } from '../core/score.js';
import { normalizeTurkish, shortHash, slugifyTurkish } from '../core/text-tr.js';
import {
  ModerationRecordSchema,
  PlaceSchema,
  type CategoryId,
  type CitySlug,
  type ModerationRecord,
  type ModerationStatus,
  type Neighborhood,
  type Place,
  type PlaceKind,
} from '../schemas/index.js';
import {
  parseCommunityIssue,
  type ParsedCommunityIssue,
  type RawCommunityIssue,
} from './parser.js';
import { evaluateCommunitySafety, type SafetyEvaluationResult } from './spam-filter.js';

export interface TriageOptions {
  city?: CitySlug;
  neighborhoods: readonly Neighborhood[];
  existingPlaces?: readonly Place[];
  approveByDefault?: boolean;
  repoSlug?: string;
  now?: Date;
}

export interface CommunityChangelogEntry {
  issueNumber: number;
  kind: ParsedCommunityIssue['kind'];
  action: 'added' | 'updated' | 'rejected' | 'pending-review';
  targetSlug?: string;
  title: string;
  labels: string[];
  reason?: string;
}

export interface TriageDecision {
  issueNumber: number;
  parsed: ParsedCommunityIssue;
  safety: SafetyEvaluationResult;
  status: ModerationStatus;
  recommendedLabels: string[];
  needsGeoReview: boolean;
  placeCandidate?: Place;
  record: ModerationRecord;
  moderationReply: string;
  prSummaryLine: string;
}

export interface CommunityTriageResult {
  generatedAt: string;
  city: CitySlug;
  decisions: TriageDecision[];
  approvedPlaces: Place[];
  changelog: {
    generatedAt: string;
    totalIssues: number;
    approvedCount: number;
    pendingCount: number;
    rejectedCount: number;
    entries: CommunityChangelogEntry[];
  };
  markdownReport: string;
}

function mapCategoryLabel(rawCategory: string): { category: CategoryId; kind: PlaceKind } {
  const norm = normalizeTurkish(rawCategory);
  if (norm.includes('kahve')) return { category: 'kahve', kind: 'place' };
  if (norm.includes('gece') || norm.includes('dans') || norm.includes('icki')) {
    return { category: 'gece-hayati', kind: 'place' };
  }
  if (norm.includes('aktivite') || norm.includes('deneyim')) {
    return { category: 'aktivite', kind: 'activity' };
  }
  if (norm.includes('sinema') || norm.includes('sahne')) {
    return { category: 'sinema', kind: 'place' };
  }
  if (norm.includes('gezilecek') || norm.includes('gizli')) {
    return { category: 'gezilecek', kind: 'sight' };
  }
  if (norm.includes('etkinlik') || norm.includes('kultur') || norm.includes('sanat')) {
    return { category: 'etkinlik', kind: 'place' };
  }
  return { category: 'yemek', kind: 'place' };
}

function matchNeighborhood(
  rawNeighborhoodText: string,
  neighborhoods: readonly Neighborhood[],
): { neighborhood: Neighborhood; needsGeoReview: boolean } {
  const normInput = normalizeTurkish(rawNeighborhoodText);
  for (const n of neighborhoods) {
    if (
      normInput.includes(normalizeTurkish(n.name)) ||
      normInput.includes(normalizeTurkish(n.slug))
    ) {
      return { neighborhood: n, needsGeoReview: false };
    }
  }
  const byDistrict = neighborhoods.find((n) => normInput.includes(normalizeTurkish(n.district)));
  if (byDistrict) {
    return { neighborhood: byDistrict, needsGeoReview: true };
  }
  const fallback = neighborhoods.find((n) => n.slug === 'kizilay') ??
    neighborhoods[0] ?? {
      slug: 'kizilay',
      name: 'Kızılay',
      district: 'Çankaya',
      geo: { lat: 39.9208, lng: 32.8541 },
      neighbors: [],
      vibe: 'Merkez',
    };
  return { neighborhood: fallback, needsGeoReview: true };
}

function buildGoogleMapsUrl(
  name: string,
  neighborhoodLabel: string,
  suppliedUrl: string | null,
): { googleMaps: string; website?: string } {
  if (suppliedUrl) {
    try {
      const host = new URL(suppliedUrl).hostname.toLowerCase();
      if (
        host === 'google.com' ||
        host.endsWith('.google.com') ||
        host === 'maps.google.com' ||
        host === 'maps.app.goo.gl'
      ) {
        return { googleMaps: suppliedUrl };
      }
      return {
        googleMaps: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${neighborhoodLabel} Ankara`)}`,
        website: suppliedUrl,
      };
    } catch {
      // Fallback below
    }
  }
  return {
    googleMaps: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${neighborhoodLabel} Ankara`)}`,
  };
}

function inferTagsAndSubcategories(
  category: CategoryId,
  reason: string,
): { subcategories: string[]; tags: Place['tags'] } {
  const norm = normalizeTurkish(reason);
  const tags: Place['tags'] = [];
  if (norm.includes('date') || norm.includes('romantik')) tags.push('date-uygun');
  if (norm.includes('grup') || norm.includes('arkadas')) tags.push('grup-uygun');
  if (norm.includes('aile') || norm.includes('cocuk')) tags.push('aile-dostu');
  if (norm.includes('calisma') || norm.includes('sessiz') || norm.includes('wifi')) {
    tags.push('sessiz-calisma');
  }
  if (norm.includes('bahce') || norm.includes('teras')) tags.push('bahce-teras');
  if (norm.includes('ekonomik') || norm.includes('uygun fiyat') || norm.includes('esnaf')) {
    tags.push('ekonomik');
  }
  if (norm.includes('dans')) tags.push('dans');
  if (norm.includes('canli muzik') || norm.includes('caz')) tags.push('canli-muzik');

  const subByCategory: Record<CategoryId, string[]> = {
    yemek: ['Yerel Lezzet', 'Topluluk Önerisi'],
    kahve: ['Kahve', 'Topluluk Önerisi'],
    'gece-hayati': ['Gece Hayatı', 'Topluluk Önerisi'],
    etkinlik: ['Kültür & Sanat', 'Topluluk Önerisi'],
    aktivite: ['Deneyim', 'Topluluk Önerisi'],
    sinema: ['Sinema', 'Topluluk Önerisi'],
    gezilecek: ['Keşif Noktası', 'Topluluk Önerisi'],
    gunubirlik: ['Günübirlik', 'Topluluk Önerisi'],
    rota: ['Rota', 'Topluluk Önerisi'],
  };

  return {
    subcategories: subByCategory[category],
    tags: tags.slice(0, 8),
  };
}

/**
 * Triages raw GitHub Issue Form entries into spam rejections, moderation replies,
 * Zod-validated `Place` candidates, `ModerationRecord` metrics, and a PR/digest summary.
 */
export function triageCommunityIssues(
  rawIssues: readonly RawCommunityIssue[],
  options: TriageOptions,
): CommunityTriageResult {
  const now = options.now ?? new Date();
  const nowIso = now.toISOString();
  const city = options.city ?? 'ankara';
  const repoSlug = options.repoSlug ?? 'ubigo/ubigo';
  const existingSlugs = new Set((options.existingPlaces ?? []).map((p) => p.slug));

  const decisions: TriageDecision[] = [];
  const approvedPlaces: Place[] = [];
  const entries: CommunityChangelogEntry[] = [];

  for (const rawIssue of rawIssues) {
    const parsed = parseCommunityIssue(rawIssue);
    const safety = evaluateCommunitySafety(parsed, options.existingPlaces ?? []);
    const normLabels = parsed.labels.map((l) => normalizeTurkish(l));
    const hasApprovedLabel =
      options.approveByDefault === true ||
      normLabels.some((l) => l === 'onaylandi' || l === 'yayinlandi');

    if (!safety.accepted) {
      const isSecurityOrSpam =
        safety.primaryReason === 'xss-or-html' ||
        safety.primaryReason === 'advertisement-spam' ||
        safety.primaryReason === 'unsafe-url';
      const status: ModerationStatus = isSecurityOrSpam ? 'spam' : 'rejected';
      const recommendedLabels = isSecurityOrSpam
        ? ['spam-reddedildi']
        : ['gecersiz-oneri', 'duzeltme-gerekli'];

      const safeId = slugifyTurkish(`issue-${parsed.issueNumber}-${parsed.clean.placeName}`, 90);
      const record = ModerationRecordSchema.parse({
        id: safeId,
        issueNumber: parsed.issueNumber,
        kind: parsed.kind,
        title: parsed.clean.placeName || parsed.clean.title,
        city,
        status,
        submittedAt: parsed.createdAt,
        reviewedAt: nowIso,
        ...(safety.primaryReason ? { rejectionReason: safety.primaryReason } : {}),
        ...(parsed.issueUrl ? { sourceUrl: parsed.issueUrl } : {}),
      });

      const moderationReply = [
        `Merhaba! #${parsed.issueNumber} numaralı bildiriminiz otomatik güvenlik ve moderasyon kontrolünden geçemedi:`,
        ...safety.flags.map((f) => `- ${f}`),
        safety.duplicatePlaceSlug
          ? `Mevcut kayıt: /${city}/mekan/${safety.duplicatePlaceSlug}/`
          : 'Gerekli düzenlemeleri yaptıktan sonra yeni bir form gönderebilirsiniz.',
      ].join('\n');

      decisions.push({
        issueNumber: parsed.issueNumber,
        parsed,
        safety,
        status,
        recommendedLabels,
        needsGeoReview: false,
        record,
        moderationReply,
        prSummaryLine: `- [Reddedildi:${status}] #${parsed.issueNumber} — ${safety.flags[0] ?? 'Geçersiz içerik'}`,
      });
      entries.push({
        issueNumber: parsed.issueNumber,
        kind: parsed.kind,
        action: 'rejected',
        title: record.title,
        labels: recommendedLabels,
        ...(safety.flags[0] ? { reason: safety.flags[0] } : {}),
      });
      continue;
    }

    const status: ModerationStatus = hasApprovedLabel ? 'approved' : 'pending';
    let placeCandidate: Place | undefined;
    let needsGeoReview = false;
    let targetSlug: string | undefined;
    let mappedCategory: CategoryId | undefined;
    let mappedNeighborhood: string | undefined;

    if (parsed.kind === 'mekan-onerisi') {
      const catInfo = mapCategoryLabel(parsed.clean.categoryLabel);
      mappedCategory = catInfo.category;
      const nbMatch = matchNeighborhood(parsed.clean.neighborhoodText, options.neighborhoods);
      mappedNeighborhood = nbMatch.neighborhood.slug;
      needsGeoReview = nbMatch.needsGeoReview;

      const baseSlug = slugifyTurkish(parsed.clean.placeName, 85);
      const candidateSlug = existingSlugs.has(baseSlug)
        ? `${baseSlug}-${shortHash(`issue-${parsed.issueNumber}`, 6)}`
        : baseSlug;
      existingSlugs.add(candidateSlug);
      targetSlug = candidateSlug;

      const links = buildGoogleMapsUrl(
        parsed.clean.placeName,
        nbMatch.neighborhood.name,
        parsed.clean.linkUrl,
      );
      const { subcategories, tags } = inferTagsAndSubcategories(
        catInfo.category,
        parsed.clean.reason,
      );
      const sourceUrl =
        parsed.issueUrl ?? `https://github.com/${repoSlug}/issues/${parsed.issueNumber}`;
      const score = computePlaceScore({
        osmCompleteness: 68,
        verified: hasApprovedLabel,
        sourceCount: 1,
        firstSeen: parsed.createdAt,
        lastSeen: nowIso,
        status: 'active',
        community: {
          approvedSuggestions: hasApprovedLabel ? 1 : 0,
          hasCommunityBadge: true,
          legalSourceCount: 1,
        },
        now,
      });

      placeCandidate = PlaceSchema.parse({
        id: candidateSlug,
        city,
        kind: catInfo.kind,
        name: parsed.clean.placeName,
        slug: candidateSlug,
        category: catInfo.category,
        subcategories,
        summary: parsed.clean.reason.slice(0, 235),
        district: nbMatch.neighborhood.district,
        neighborhood: nbMatch.neighborhood.slug,
        neighborhoodLabel: nbMatch.neighborhood.name,
        address: `${parsed.clean.neighborhoodText || nbMatch.neighborhood.name}, ${nbMatch.neighborhood.district}/Ankara`,
        geo: nbMatch.neighborhood.geo,
        priceLevel: parsed.clean.reason.toLowerCase().includes('ekonomik') ? 1 : 2,
        score,
        badges: ['topluluk-onerisi', 'yeni'],
        tags,
        verified: hasApprovedLabel,
        firstSeen: parsed.createdAt,
        lastSeen: nowIso,
        updatedAt: nowIso,
        status: 'active',
        sources: [
          {
            source: 'ubigo-community',
            externalId: `issue-${parsed.issueNumber}`,
            url: sourceUrl,
            fetchedAt: nowIso,
          },
        ],
        links,
      });

      if (hasApprovedLabel) {
        approvedPlaces.push(placeCandidate);
      }
    }

    const recommendedLabels =
      parsed.kind === 'mekan-onerisi'
        ? hasApprovedLabel
          ? ['öneri', 'onaylandi']
          : ['öneri', 'inceleme-bekliyor']
        : hasApprovedLabel
          ? ['bildirim', 'onaylandi']
          : ['bildirim', 'inceleme-bekliyor'];

    const recordId = slugifyTurkish(`issue-${parsed.issueNumber}-${parsed.clean.placeName}`, 90);
    const record = ModerationRecordSchema.parse({
      id: recordId,
      issueNumber: parsed.issueNumber,
      kind: parsed.kind,
      title: parsed.kind === 'mekan-onerisi' ? parsed.clean.placeName : parsed.clean.pageUrlOrLabel,
      city,
      ...(mappedCategory ? { category: mappedCategory } : {}),
      ...(mappedNeighborhood ? { neighborhood: mappedNeighborhood } : {}),
      ...(targetSlug ? { targetSlug } : {}),
      status,
      submittedAt: parsed.createdAt,
      ...(hasApprovedLabel ? { reviewedAt: nowIso } : {}),
      ...(parsed.issueUrl ? { sourceUrl: parsed.issueUrl } : {}),
    });

    const moderationReply = hasApprovedLabel
      ? `Teşekkürler! #${parsed.issueNumber} numaralı öneriniz doğrulandı ve PR aday listesine eklendi (${targetSlug ?? 'güncelleme'}).`
      : `Teşekkürler! #${parsed.issueNumber} numaralı bildiriminiz güvenlik ve spam kontrolünden geçti ve editör inceleme sırasına alındı.${needsGeoReview ? ' (Not: Koordinat/semt eşleştirmesi PR öncesi doğrulanacaktır.)' : ''}`;

    const prSummaryLine = `- [${hasApprovedLabel ? 'Onaylı Aday' : 'İnceleme Bekliyor'}] #${parsed.issueNumber} **${record.title}** (${mappedNeighborhood ?? (parsed.clean.neighborhoodText || 'genel')})`;

    decisions.push({
      issueNumber: parsed.issueNumber,
      parsed,
      safety,
      status,
      recommendedLabels,
      needsGeoReview,
      ...(placeCandidate ? { placeCandidate } : {}),
      record,
      moderationReply,
      prSummaryLine,
    });

    entries.push({
      issueNumber: parsed.issueNumber,
      kind: parsed.kind,
      action: hasApprovedLabel
        ? parsed.kind === 'mekan-onerisi'
          ? 'added'
          : 'updated'
        : 'pending-review',
      ...(targetSlug ? { targetSlug } : {}),
      title: record.title,
      labels: recommendedLabels,
    });
  }

  const approvedCount = decisions.filter((d) => d.status === 'approved').length;
  const pendingCount = decisions.filter((d) => d.status === 'pending').length;
  const rejectedCount = decisions.filter(
    (d) => d.status === 'rejected' || d.status === 'spam',
  ).length;

  const reportLines = [
    `## Ubigo Topluluk Moderasyon Raporu (${city.toUpperCase()})`,
    `- Tarih: ${nowIso}`,
    `- Toplam incelenen Issue: ${decisions.length} (Onaylı aday: ${approvedCount}, İnceleme bekleyen: ${pendingCount}, Reddedilen/Spam: ${rejectedCount})`,
    '',
    ...(decisions.length > 0
      ? ['### Özet', ...decisions.map((d) => d.prSummaryLine)]
      : ['İncelenecek topluluk bildirimi bulunamadı.']),
  ];

  return {
    generatedAt: nowIso,
    city,
    decisions,
    approvedPlaces,
    changelog: {
      generatedAt: nowIso,
      totalIssues: decisions.length,
      approvedCount,
      pendingCount,
      rejectedCount,
      entries,
    },
    markdownReport: `${reportLines.join('\n')}\n`,
  };
}
